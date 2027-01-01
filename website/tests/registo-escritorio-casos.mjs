/* O secretário no computador: os casos que travavam ou perdiam trabalho (revisão de 28/12/2026). Só dados inventados.
   A. A chamada aceita o contacto como ele se escreve (dois telefones, nota, nome, indicativo) e guarda-o tal e qual;
      «Ligar» e «WhatsApp» usam o primeiro número certo. Um telefone errado não passa, e a mensagem diz como resolver.
   B. A origem do pedido novo está à vista e muda-se num toque; um email no contacto passa-a sozinho a «Email».
      Registar uma chamada normal continua a ter os mesmos passos.
   C. O valor que a página propõe na fatura é aceite, e a soma é a mesma na linha, no total, na folha gravada, no papel e
      na fatura. O mesmo nos outros campos de montante (orçamento, ficha do cliente, objetivos).
   D. Enter numa data confirma o formulário quando não há campo seguinte; com a data errada não confirma.
   E. Um colega mexe no pedido durante a conferência: a folha grava, a mudança dele fica e não se gasta outro número. Se o
      relatório mudou mesmo, não se confere, e o que se escreveu guarda-se.
   F. A folha que já existia antes da visita diz o que o relatório tem a mais e traz isso só quando se pede.
   G. A hora que se está a escrever no relatório ou na folha não se apaga quando o documento se redesenha (o relatório novo
      acaba de se gravar enquanto o técnico já escreve).
   H. Um relatório devolvido não é uma obra por marcar: em «Hoje» lê-se «Com o técnico, a corrigir», com o motivo.
   I. Marcar num dia que já passou pergunta; o ano aparece quando não é o atual; «Remarcar a visita» muda a agenda, também
      quando a marcação é antiga ou está muito longe.
   J. Um cliente com dois telefones reconhece-se por qualquer um deles, na página e na base de dados, com a mesma conta.
   K. «Passar já» não aparece antes da hora da visita nem nos passos de dinheiro, e numa avaria o botão grande não é o orçamento.
   L. Enter grava e a ficha não fica «por guardar». Se um colega grava ao mesmo tempo, diz-se em que botão tocar outra vez.
   M. As datas e as horas escrevem-se como se dizem («9», «14h», «30/12», «amanhã»), e a página diz por extenso o que percebeu.
   N. «Hoje» diz quantas faturas estão por receber e quantas atrasadas, e «Ver todos» abre as que contou.
   O relógio da página está fixo numa quarta-feira às 11:00.
   Uso: node website/tests/registo-escritorio-casos.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, maisDaFicha, CONTAS, PED, REGISTO, ok, bd, fim, rebentou, stub, listasDeHoje } from './registo/comum.mjs';

const DIA = '2028-03-08', ANO = 2028, DM = '08/03';
const TRAV = /[\u2013\u2014]/;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const js = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const ler = async (id) => (await bd.json(`select dados, versao from pedidos where id = '${id}'`))[0];
const dados = async (id) => (await ler(id)).dados;
const porCliente = async (n) => (await bd.json(`select id, dados from pedidos where dados->>'cliente' = '${n}'`));
const contador = async () => Number(((await bd.json(`select valor from config where chave = 'orcamento_numero'`))[0]?.valor.folha || {}).ultimo || 0);

async function sessao(conta = CONTAS.escritorio, ecra = { largura: 1366, altura: 768 }) {
  const ctx = await aparelho(ecra);
  await ctx.clock.setFixedTime(new Date(DIA + 'T11:00:00Z'));
  const p = await abre(ctx);
  p.setDefaultTimeout(8000);
  p.dialogos = [];
  p.on('dialog', (d) => { p.dialogos.push(d.message()); (p.recusa ? d.dismiss() : d.accept()).catch(() => {}); });
  await p.addInitScript(() => { window.__abriu = []; window.open = (u) => { window.__abriu.push(u); return { opener: null }; }; });
  await entra(p, conta); await esperaPronto(p);
  await p.evaluate(() => { window.__abriu = []; window.open = (u) => { window.__abriu.push(u); return { opener: null }; }; });
  return p;
}
const fecha = async (p) => { for (let i = 0; i < 4 && await p.isVisible('#sheetWrap'); i++) { await p.click('#btnClose'); await espera(150); } };
const novo = async (p) => { await fecha(p); await p.click('#btnNovoTab'); await p.waitForSelector('#d-cliente'); await espera(150); };
const origem = (p) => p.evaluate(() => [...document.querySelectorAll('.origem-novo .chip[aria-pressed=true]')].map((b) => b.textContent).join());
const vaiPedido = async (p, id) => { await p.evaluate((x) => { location.hash = '#p/' + x; }, id); await p.waitForFunction((x) => document.getElementById('sheetSub').textContent.includes(x) && !!document.querySelector('#sheetBody .ficha-topo'), id); await espera(250); };

// Um relatório assinado, como o técnico o entrega. horas: [[técnico, início, fim]]; mats: [[nome, quantidade]].
const relatorio = (id, horas, mats = [], obs = 'Trabalho de teste feito') => ({ id, grupo: id, num: '', pag: '1', de: '1', dataInicio: DIA, tecResp: horas[0] ? horas[0][0] : 'Técnico Teste', outrosTec: '', outrosTec2: '',
  cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', contacto: '900 000 009', tipo: {}, tipoOutro: '', linhas: horas.map(([tec, ini, f]) => ({ desc: 'Trabalho de teste', tec, data: DIA, ini, fim: f })), horasNormais: '', horasExtras: '',
  materiais: mats.map(([desc, qtd]) => ({ desc, adq: false, stk: true, cli: false, qtd, vun: '', vtot: '' })), obs: [obs], taxaSim: true, taxaNao: false, concluidaSim: true, concluidaNao: false,
  assTec: PNG, assCli: '', cliNome: '', cliObs: [''], descricao: '', equip: [], guardadoEm: DIA + 'T10:00:00.000Z' });
const folhaFeita = (num, linhas) => ({ num, estado: 'aberta', fatura: '', emissao: DIA, cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', trabalhos: 'Trabalho combinado', observacoes: 'Levar escada', executante: 'Técnico Teste', tipo: '',
  taxaDeslocacao: true, orcamento: '', pat: '', refInterna: '', pedidoPor: '', local: 'Lisboa', instalacao: '', dataExecucao: DIA, guardadaEm: DIA + 'T08:00:00.000Z', linhas });
const L = (g, desc, qtd, custo, venda = null) => ({ g, ref: g === 'mo' ? (/ajudante/.test(desc) ? 'Hora_Ajudante' : 'Hora_Técnico') : g === 'desl' ? 'Deslocação_Lisboa' : '', desc, qtd, custo, venda });
let n = 500; // a descer: os que a página cria continuam a partir do maior
// Um pedido por faturar com um relatório entregue e por conferir.
async function entregue(nome, ris, folha, extra = {}) {
  const id = `PED0${n--}_${ANO}`, ri = ris[ris.length - 1];
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${js({ cliente: nome, contacto: '900 000 009', estado: 'por_faturar', esperaDe: null, esperaMotivo: null, ris,
    entregaTecnica: { ri: ri.id, em: DIA + 'T10:30:00.000Z' }, ...(folha ? { folha } : {}), ...extra })}, 1, now(), atualizado_por from public.pedidos where id = '${PED(2)}'`);
  return id;
}
const relê = async (p) => { const antes = stub.registo.length; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await ateQue(() => stub.registo.slice(antes).some((r) => r.caminho.startsWith('/rest/v1/clientes'))); await espera(250); };
// Do pedido à folha, como o secretário: «Conferir relatório» e «Preparar folha».
async function confere(p, id) {
  await fecha(p); await relê(p);
  await vaiPedido(p, id);
  await p.click('#btnPrincipal');
  await p.waitForSelector('#riPrepararFolha:visible');
  await p.click('#riPrepararFolha');
  await p.waitForSelector('#folhaWrap:not([hidden]) #folha input');
  await espera(150);
}
const aviso = (p, id) => p.evaluate((x) => { const e = document.getElementById(x); return e && !e.hidden ? (e.querySelector('b') || e).textContent.trim() : ''; }, id);
const linhas = (p) => p.evaluate(() => [...document.querySelectorAll('#folha tr[data-g]')].map((tr) => [tr.dataset.g, tr.querySelector('[aria-label="Designação"]').value, tr.querySelector('[aria-label="Quantidade"]').value]));
const fechaFolha = async (p) => { if (await p.isVisible('#folhaWrap')) { await p.click('#folhaFechar'); await espera(150); } };
// Um colega muda o pedido na base de dados, como a página dele faria (sobe a versão).
const colega = (id, expr) => bd.sql(`update public.pedidos set dados = ${expr}, versao = versao + 1, atualizado = now(), atualizado_por = '${CONTAS.chefe.email}' where id = '${id}'`);
// O texto do ecrã com os espaços que não partem trocados por espaços normais.
const texto = async (p, sel) => (await p.innerText(sel)).replace(/\u00a0/g, ' ').trim();

try {
  await prepara('registo-escritorio-casos');
  stub.validade = 4 * 366 * 86400;
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":200,"ultimaFolhaAno":${ANO}}')`);
  await bd.sql(`insert into public.clientes (id, dados) values ('cliente ficticio sigma', '{"nome":"Cliente Fictício Sigma","telefone":"912 000 111 / 213 000 222","morada":"Rua Inventada 70, Lisboa"}'),
    ('cliente ficticio tau', '{"nome":"Cliente Fictício Tau","email":"tau@exemplo.invalid","morada":"Rua Inventada 71, Lisboa","contrato":{"tipo":"preventiva","valor":333.3333333}}')`);
  const p = await sessao();
  const q = '#folha tr[data-g="mo"] input[aria-label="Quantidade"]', pv = '#folha tr[data-g="mo"] input[aria-label="Preço unitário"]';
  // Cada parte vale por si: uma que rebente conta como falha e as outras correm na mesma, com a página limpa.
  const parte = async (nome, fn) => {
    if (process.env.MDM_PARTES && !process.env.MDM_PARTES.split(',').some((x) => nome.startsWith(x))) return;
    try { await fn(); } catch (e) {
      ok(false, `${nome}: parou a meio`, String(e.message).split('\n')[0] + ' ' + (/casos\.mjs:(\d+)/.exec(String(e.stack).split('\n').slice(1).filter((x) => /casos\.mjs/.test(x)).pop() || '') || [])[0]);
      await p.evaluate(() => { location.hash = '#agenda'; }).catch(() => {}); await p.reload(); await esperaPronto(p); await espera(300);
    }
  };

  // ---------- A. Os telefones da chamada ----------
  await parte('A', async () => {
    let k = 0;
    for (const [txt, num] of [['912 000 111 / 213 000 222', '351912000111'], ['912 000 333 (filha Ana)', '351912000333'], ['Sr. Inventado 912.000.444', '351912000444'], ['912000555 213000222', '351912000555'],
      ['(+351) 912 000 666', '351912000666'], ['+34 600 000 000', '34600000000'], ['tau2@exemplo.invalid, 912 000 777', '351912000777']]) {
      const nome = `Cliente Fictício Fone ${++k}`;
      await novo(p);
      await p.fill('#d-cliente', nome); await p.fill('#d-contacto', txt);
      if (txt.includes('@')) await p.click('.origem-novo [data-origem=telefone]');
      await p.fill('#d-localidade', 'Lisboa'); await p.fill('#d-desc', 'Não arrefece');
      await p.press('#d-desc', 'Control+Enter');
      const xs = await ateQue(async () => { const x = await porCliente(nome); return x.length ? x : null; }, 4000);
      ok(xs && xs.length === 1 && xs[0].dados.contacto === txt && xs[0].dados.origem === 'telefone', `A: «${txt}» regista-se como chamada e fica escrito assim`, xs ? xs[0]?.dados.contacto : await p.evaluate(() => document.getElementById('d-err')?.textContent));
      if (!xs) continue;
      await p.waitForSelector('#sheetBody .contacto-rapido'); await espera(100);
      const lig = await p.evaluate(() => { window.__abriu = []; const c = document.querySelector('#sheetBody .contacto-rapido'); [...c.querySelectorAll('button')].find((b) => b.textContent === 'WhatsApp')?.click(); return [c.querySelector('a').getAttribute('href'), window.__abriu[0]]; });
      ok(lig[0] === 'tel:+' + num && lig[1] === 'https://wa.me/' + num, `A: e «Ligar» e «WhatsApp» usam o primeiro número certo de «${txt}»`, lig);
    }
    for (const txt of ['912 000 11', '9120001112', 'ligar ao vizinho', '']) {
      await novo(p);
      await p.fill('#d-cliente', 'Cliente Fictício Sem Fone'); await p.fill('#d-contacto', txt); await p.fill('#d-localidade', 'Lisboa'); await p.fill('#d-desc', 'Não arrefece');
      await p.click('#t-ok'); await espera(200);
      const e = await p.evaluate(() => ({ t: document.getElementById('d-err').textContent, f: document.activeElement.id }));
      ok(e.f === 'd-contacto' && /telefone/.test(e.t) && /«Como chegou»/.test(e.t) && !TRAV.test(e.t) && (await porCliente('Cliente Fictício Sem Fone')).length === 0, `A: «${txt}» não passa, e a mensagem diz as duas saídas`, e);
    }
    await novo(p);
    await p.fill('#d-cliente', 'cliente ficticio sigma');
    await p.locator('#d-cliente-sug .pr-l').first().click(); await espera(150);
    ok(await p.inputValue('#d-contacto') === '912 000 111 / 213 000 222', 'A: a ficha do cliente traz os dois telefones');
    await p.fill('#d-desc', 'Faz barulho'); await p.press('#d-desc', 'Control+Enter');
    ok(await ateQue(async () => (await porCliente('Cliente Fictício Sigma')).length === 1, 4000), 'A: e o pedido grava-se sem mexer no contacto');

  });

  // ---------- B. A origem à vista ----------
  await parte('B', async () => {
    await novo(p);
    const or = await p.evaluate(() => ({ t: [...document.querySelectorAll('.origem-novo .chip')].filter((b) => b.checkVisibility()).map((b) => b.textContent).join(), mais: document.querySelector('details.mais-dados').open,
      cabe: document.getElementById('sheet').scrollHeight <= document.getElementById('sheet').clientHeight + 1 }));
    ok(or.t === 'Telefone,WhatsApp,Email,Site,Outro' && !or.mais && or.cabe && await origem(p) === 'Telefone', 'B: as origens estão à vista sem abrir «Mais dados», com Telefone escolhido, e tudo cabe em 1366x768', or);
    await p.click('.origem-novo [data-origem=whatsapp]');
    ok(await origem(p) === 'WhatsApp' && await p.getAttribute('#d-contacto', 'aria-required') === 'false' && /WhatsApp/.test(await p.innerText('#novoResumo')), 'B: um toque muda a origem, o que é obrigatório e o resumo');
    // Uma chamada só pelo teclado: do nome ao motivo são quatro Tab, como antes, e Ctrl+Enter grava.
    await novo(p);
    ok(await p.evaluate(() => document.activeElement.id) === 'd-cliente', 'B: o foco começa no nome');
    await p.keyboard.type('Cliente Fictício Teclado');
    for (const [campo, txt] of [['d-contacto', '900 000 088'], ['d-localidade', 'Rua Inventada 88, Lisboa'], ['d-tipo', ''], ['d-desc', 'Não liga']]) {
      await p.keyboard.press('Tab');
      ok(await p.evaluate(() => document.activeElement.id) === campo, `B: um Tab leva ao campo seguinte (${campo})`, await p.evaluate(() => document.activeElement.id));
      if (txt) await p.keyboard.type(txt);
    }
    await p.keyboard.press('Control+Enter');
    ok(await ateQue(async () => (await porCliente('Cliente Fictício Teclado'))[0]?.dados.origem === 'telefone', 4000), 'B: a chamada normal regista-se com os passos de sempre, com origem Telefone');
    await p.waitForSelector('.bloco-agenda .ag-s, .bloco-agenda .ag-acao');
    // O email passa a origem sozinho, e volta atrás se o email sair.
    await novo(p);
    await p.fill('#d-cliente', 'Cliente Fictício Correio');
    await p.click('#d-contacto'); await p.keyboard.type('correio@exemplo.invalid');
    let nota = await p.innerText('#d-origem-aux');
    ok(await origem(p) === 'Email' && /Email/.test(nota) && /«Telefone»/.test(nota) && !TRAV.test(nota), 'B: um email no contacto passa a origem a Email e diz porquê', nota);
    await p.fill('#d-contacto', '900 000 077');
    ok(await origem(p) === 'Telefone' && !await p.isVisible('#d-origem-aux'), 'B: trocado por um telefone, a origem volta a Telefone');
    await p.fill('#d-contacto', 'correio@exemplo.invalid'); await p.click('#t-ok');
    const c1 = await ateQue(async () => (await porCliente('Cliente Fictício Correio'))[0], 4000);
    ok(c1 && c1.dados.origem === 'email' && c1.dados.contacto === 'correio@exemplo.invalid' && c1.dados.canal === 'email' && c1.dados.proximaAcao === 'Responder ao cliente', 'B: o pedido por email regista-se sem inventar um telefone', c1 && [c1.dados.origem, c1.dados.canal, c1.dados.proximaAcao]);
    await novo(p);
    await p.fill('#d-cliente', 'Cliente Fictício Site'); await p.click('.origem-novo [data-origem=site]'); await p.fill('#d-contacto', 'sitio@exemplo.invalid');
    ok(await origem(p) === 'Site', 'B: a origem que a pessoa escolheu não muda sozinha');
    await novo(p);
    await p.fill('#d-cliente', 'cliente ficticio tau'); await p.locator('#d-cliente-sug .pr-l').first().click(); await espera(150);
    nota = await p.innerText('#d-origem-aux');
    ok(await origem(p) === 'Telefone' && /Se ligou/.test(nota), 'B: o email que veio da ficha não muda a origem: diz-se o que fazer', nota);

  });

  // ---------- C. A mesma soma em todo o lado ----------
  await parte('C', async () => {
    // Uma varredura no ecrã: 5 minutos a 9 horas, por preço de venda, com a conta certa feita aqui em números inteiros.
    const idC = await entregue('Cliente Fictício Soma', [relatorio('riC', [['Técnico Teste', '09:00', '10:05']])], null);
    await confere(p, idC);
    ok(await p.inputValue(q) === '1,08', 'C: uma hora e cinco vem do relatório como 1,08', await p.inputValue(q));
    const varre = await p.evaluate(() => {
      const e = (g, l) => document.querySelector(`#folha tr[data-g="${g}"] input[aria-label="${l}"]`), poe = (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); };
      const cent = (t) => Math.round(Number(t.replace(/[^\d,-]/g, '').replace(',', '.')) * 100), maus = [];
      let feitas = 0;
      poe(e('desl', 'Preço unitário'), '12,35');
      for (let m = 5; m <= 540; m += 5) for (const preco of ['17,5', '22,35', '27,9', '30', '32,55', '35', '38,99', '42,5', '45,05', '60']) {
        const h = Math.round(m / 60 * 100), linha = Math.round(h * Math.round(Number(preco.replace(',', '.')) * 100) / 100);
        poe(e('mo', 'Quantidade'), String(h / 100).replace('.', ',')); poe(e('mo', 'Preço unitário'), preco); feitas++;
        const vis = [cent(document.querySelector('#folha tr[data-g="mo"] .tot span').textContent), cent(document.getElementById('fto-mo').textContent), cent(document.getElementById('fto-total').textContent), cent(document.getElementById('mdDebito').textContent.split(' · ')[0])];
        if (vis.join() !== [linha, linha, linha + 1235, linha + 1235].join()) maus.push([m, preco, linha, vis]);
      }
      return { feitas, maus: maus.slice(0, 5), quantos: maus.length };
  });
  ok(varre.feitas === 1080 && varre.quantos === 0, 'C: em 1080 combinações de horas e preços, a linha, os totais e o débito batem certo ao cêntimo', varre);
  // O caso da revisão, até à fatura gravada; e outros que davam casas a mais. Cada um grava a folha e abre a fatura.
  await p.fill(q, '1,08'); await p.fill(pv, '35'); await p.fill('#folha tr[data-g="desl"] input[aria-label="Preço unitário"]', '25');
  await p.click('#mdFatura'); await p.waitForSelector('#t-fat-v');
  for (const [horas, preco, cent] of [['1,08', '35', 6280], ['0,58', '45,05', 5113], ['2,42', '32,55', 10377], ['1,17', '38,99', 7062], ['8,92', '27,9', 27387], ['2', '27,5', 8000]]) {
    if (cent !== 6280) {
      await p.click('#sheetBody .tform .row-end .btn-ghost'); await p.waitForSelector('#sheetBody .folha-bloco');
      await p.click('#sheetBody .folha-bloco button'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha input');
      await p.fill(q, horas); await p.fill(pv, preco);
      await p.click('#folhaGuardar');
      await ateQue(async () => Math.round((await dados(idC)).folha.totalDebito * 100) === cent, 5000);
      await p.click('#folhaFaturar'); await p.waitForSelector('#t-fat-v');
    }
    await espera(120);
    const f = (await dados(idC)).folha, prop = await p.inputValue('#t-fat-v'), certo = (cent / 100).toFixed(2).replace('.', ',').replace(/,00$/, '');
    await p.fill('#t-fat-n', ''); await p.click('#t-ok'); await espera(80);
    ok(f.totalDebito === cent / 100 && prop === certo && !await p.isVisible('#t-fat-v-feedback'), `C: ${horas} h a ${preco} €: a folha grava ${certo} e a fatura propõe e aceita o mesmo`, [f.totalDebito, prop, await p.evaluate(() => document.getElementById('t-fat-v-feedback')?.textContent)]);
  }
  await p.click('#sheetBody .tform .row-end .btn-ghost'); await p.waitForSelector('#sheetBody .folha-bloco');
  await p.click('#sheetBody .folha-bloco button'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha input');
  // Guardar várias vezes sem fechar: a última conta que se vê é a que fica.
  for (const h of ['3', '4']) { await p.fill(q, h); await p.click('#folhaGuardar'); await ateQue(async () => Number(String((await dados(idC)).folha.linhas[0].qtd).replace(',', '.')) === Number(h), 2500); }
  const f4 = (await dados(idC)).folha;
  ok(f4.totalDebito === 135 && String(f4.linhas[0].qtd) === '4' && await texto(p, '#fto-total') === '135,00 €', 'C: depois de guardar duas vezes, a linha mudada continua a gravar-se', [f4.totalDebito, f4.linhas[0].qtd, await p.innerText('#fto-total')]);
  // O mesmo com a rede lenta, sem esperar pela primeira gravação: antes a segunda perdia-se por baixo do «guardada» da primeira.
  stub.atraso = 700;
  try {
    await p.fill(q, '5'); await p.click('#folhaGuardar'); await espera(120); await p.fill(q, '6'); await p.click('#folhaGuardar');
    ok(await ateQue(async () => String((await dados(idC)).folha.linhas[0].qtd) === '6', 7000), 'C: com a rede lenta, guardar a folha durante outra gravação espera por ela e guarda a última conta', (await dados(idC)).folha.linhas[0].qtd);
    await espera(1500);
  } finally { stub.atraso = 0; }
  // «1.200» é mil e duzentos: antes lia-se 1,20 € e a folha saía mil vezes mais barata, sem aviso.
  for (const [escrito, total] of [['1.200', '1 225,00 €'], ['1.200,50', '1 225,50 €'], ['1200', '1 225,00 €'], ['12.5', '37,50 €'], ['0.125', '25,13 €']]) {
    await p.fill(q, '1'); await p.fill(pv, escrito);
    const t = (await p.innerText('#fto-total')).replace(/\s/g, ' ');
    ok(t.replace(/ /g, '') === total.replace(/ /g, ''), `C: um preço escrito «${escrito}» dá ${total} com os 25 € da deslocação`, t);
  }
  await p.fill(q, '1,08'); await p.fill(pv, '35');
  await p.evaluate(() => { window.__papel = []; window.print = () => window.__papel.push(document.getElementById('fto-total').textContent.replace(/\u00a0/g, ' ')); });
  await p.click('#folhaImprimir');
  ok(await ateQue(() => p.evaluate(() => window.__papel.length > 0)) && (await p.evaluate(() => window.__papel[0])) === '62,80 €', 'C: no papel sai o mesmo total', await p.evaluate(() => window.__papel));
  await ateQue(() => p.evaluate(() => !document.body.classList.contains('a-imprimir')), 4000);
  await p.click('#folhaFaturar'); await p.waitForSelector('#t-fat-v');
  await p.fill('#t-fat-n', 'TESTE 01/1'); await p.click('#t-ok');
  const dC = await ateQue(async () => { const d = await dados(idC); return d.estado === 'faturado' ? d : null; }, 4000);
  ok(dC && dC.valorFatura === 62.8 && dC.folha.totalDebito === 62.8, 'C: a fatura fica com o valor da folha, ao cêntimo', dC && [dC.valorFatura, dC.folha.totalDebito]);
  });

  // ---------- D. Enter nas datas ----------
  await parte('D', async () => {
    const idD = await entregue('Cliente Fictício Enter', [relatorio('riD', [['Técnico Teste', '09:00', '11:00']])], { ...folhaFeita(`80/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)]), totalDebito: 50, totalCustos: 50 },
      { entregaTecnica: { ri: 'riD', em: DIA + 'T10:30:00.000Z', conferidaEm: DIA + 'T10:40:00.000Z', por: 'Escritório Teste' } });
    await fecha(p); await relê(p); await vaiPedido(p, idD);
    const botao = (t) => p.locator('#sheetBody .passo-bar button').filter({ hasText: t }).first().click();
    await botao('Fatura emitida'); await p.waitForSelector('#t-fat-d-texto'); await espera(150);
    await p.fill('#t-fat-n', 'TESTE 01/2'); await p.fill('#t-fat-d-texto', '07032028'); await p.press('#t-fat-d-texto', 'Enter');
    const dD = await ateQue(async () => { const d = await dados(idD); return d.estado === 'faturado' ? d : null; }, 3000);
    ok(dD && dD.valorFatura === 50 && dD.dataFatura === '2028-03-07', 'D: Enter na data da fatura regista-a com essa data', dD ? [dD.valorFatura, dD.dataFatura] : 'não gravou');
    if (!dD) { await p.click('#t-ok'); await ateQue(async () => (await dados(idD)).estado === 'faturado', 3000); }
    await espera(300);
    await vaiPedido(p, idD); await botao('Pagamento recebido');
    await p.waitForSelector('#t-pag-texto'); await espera(150);
    await p.fill('#t-pag-texto', '31022028'); await p.press('#t-pag-texto', 'Enter'); await espera(400);
    ok(await p.isVisible('#t-pag-aviso') && (await dados(idD)).estado === 'faturado', 'D: Enter com a data errada mostra o erro e não confirma');
    await p.fill('#t-pag-texto', '07032028'); await p.press('#t-pag-texto', 'Enter');
    const dP = await ateQue(async () => { const d = await dados(idD); return d.estado === 'resolvido' ? d : null; }, 3000);
    ok(dP && dP.dataPagamento === '2028-03-07', 'D: Enter com a data certa confirma o pagamento e fecha o pedido', dP ? dP.dataPagamento : 'não gravou');
    await novo(p);
    await p.click('#sheetBody details.mais-dados > summary'); await p.selectOption('#d-origem', 'outro'); await p.fill('#d-cliente', 'Cliente Fictício Data'); await p.fill('#n-data-texto', '10032028'); await p.press('#n-data-texto', 'Enter');
    ok(await ateQue(async () => (await porCliente('Cliente Fictício Data'))[0]?.dados.dataProximaAcao === '2028-03-10', 4000), 'D: no pedido novo, Enter na data regista-o com essa data');

  });

  // ---------- N. Escrever em «Dados do pedido» enquanto a ficha se redesenha ----------
  await parte('N', async () => {
    await fecha(p); const idN = `PED0${n--}_${ANO}`;
    await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${idN}', (dados - 'ris' - 'folha' - 'fatura') || ${js({ cliente: 'Cliente Fictício Redesenha', contacto: '900 000 071', estado: 'visita_por_marcar', tipo: 'reparacao', notas: '', criado: DIA + 'T08:11:00.000Z', dataVisita: null })}, 1, now(), atualizado_por from public.pedidos order by id limit 1`);
    await relê(p); await vaiPedido(p, idN);
    // As horas sugeridas chegam com a pessoa já a escrever noutro sítio da ficha.
    stub.atraso = 1200;
    await p.locator('#sheetBody .passo-bar button').filter({ hasText: 'Marcar a visita' }).first().click(); await espera(150);
    await p.evaluate(() => { document.querySelector('#sheetWrap details.dados').open = true; }); await p.click('#d-notas'); await p.keyboard.type('Tocar à campainha', { delay: 15 });
    await p.waitForSelector('#sheetBody .bloco-agenda .ag-s', { timeout: 8000 }); stub.atraso = 0; await espera(200);
    ok(await p.inputValue('#d-notas') === 'Tocar à campainha' && await p.evaluate(() => document.activeElement.id) === 'd-notas', 'N: as horas da agenda chegam e o que se estava a escrever fica, com o cursor no sítio', [await p.inputValue('#d-notas'), await p.evaluate(() => document.activeElement.id)]);
    await p.keyboard.type(' de baixo'); ok(await p.inputValue('#d-notas') === 'Tocar à campainha de baixo', 'N: e continua-se a escrever', await p.inputValue('#d-notas'));
    // Marcar a visita com isso por guardar: a visita marca-se e o texto continua lá, por guardar.
    await p.locator('#sheetBody .bloco-agenda .ag-s').first().click(); await ateQue(async () => (await dados(idN)).estado === 'visita_marcada', 6000); await espera(500);
    ok((await dados(idN)).estado === 'visita_marcada' && await p.inputValue('#d-notas') === 'Tocar à campainha de baixo', 'N: marcar a visita não o apaga', [(await dados(idN)).estado, await p.inputValue('#d-notas')]);
    await p.locator('#sheetBody button').filter({ hasText: 'Guardar dados' }).click(); await ateQue(async () => (await dados(idN)).notas === 'Tocar à campainha de baixo', 5000);
    const dN = await dados(idN); ok(dN.notas === 'Tocar à campainha de baixo' && dN.estado === 'visita_marcada' && !!dN.dataVisita, 'N: e «Guardar dados» grava-o, com a visita marcada', [dN.notas, dN.estado, dN.dataVisita]);
    await espera(300); const nD = p.dialogos.length; await p.click('#btnClose'); await espera(200); ok(await p.evaluate(() => document.getElementById('sheetWrap').hidden) && p.dialogos.length === nD, 'N: depois de guardar, fechar não pergunta nada', p.dialogos.slice(nD));
    // O cursor posto pela página não se tira a quem já passou a outro campo.
    await vaiPedido(p, idN); await p.evaluate(() => document.activeElement && document.activeElement.blur());
    const foco = await p.evaluate(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true })); const n = document.getElementById('d-notas'); n.focus(); await new Promise((r) => setTimeout(r, 150)); return document.activeElement.id; });
    ok(foco === 'd-notas', 'N: a tecla E põe o cursor no primeiro campo, mas não o tira de outro onde já se está', foco);
    await fecha(p);
  });

  // ---------- C (fim). Os outros montantes que a página propõe ----------
  await parte('C (fim)', async () => {
    const idC = await entregue('Cliente Fictício Montantes', [relatorio('riM', [['Técnico Teste', '09:00', '11:00']])], null, { estado: 'faturado', fatura: 'TESTE 01/3', dataFatura: DIA });
    await bd.sql(`update public.pedidos set dados = dados || '{"valor":1234.5600000000002,"valorFatura":62.800000000000004}'::jsonb where id = '${idC}'`);
    await bd.sql(`update public.config set valor = '{"anual":100000.10000000001,"mensal":8333.333333333334}' where chave = 'objetivos'`);
    await p.reload(); await esperaPronto(p); await vaiPedido(p, idC);
    await p.keyboard.press('e'); await p.waitForSelector('#d-valor');
    ok(await p.inputValue('#d-valor') === '1234,56' && await p.inputValue('#d-fat-v') === '62,80', 'C: o valor do orçamento e o da fatura vêm com dois decimais', [await p.inputValue('#d-valor'), await p.inputValue('#d-fat-v')]);
    await p.fill('#d-notas', 'Nota de teste'); await p.locator('#sheetBody button').filter({ hasText: 'Guardar dados' }).click();
    ok(await ateQue(async () => (await dados(idC)).notas === 'Nota de teste', 12000), 'C: e «Guardar dados» aceita-os', await p.evaluate(() => [(document.querySelector('.toast') || {}).innerText, (document.getElementById('d-err') || {}).textContent, (document.getElementById('d-notas') || {}).value]));
    await fecha(p);
    await bd.sql(`update public.pedidos set dados = dados || '{"cliente":"Cliente Fictício Tau"}'::jsonb where id = '${idC}'`);
    await relê(p); await vaiPedido(p, idC);
    await p.click('#sheetAcoes .mais-b'); await p.locator('.pop [role="menuitem"]', { hasText: 'Ficha do cliente' }).first().click();
    await p.waitForSelector('#ct-valor');
    ok(await p.inputValue('#ct-valor') === '333,33', 'C: o valor do contrato vem com dois decimais', await p.inputValue('#ct-valor'));
    await p.fill('#c-notas', 'Nota da ficha'); await p.locator('#sheetBody button').filter({ hasText: /^Guardar/ }).first().click();
    ok(await ateQue(async () => (await bd.json(`select dados from clientes where id = 'cliente ficticio tau'`))[0].dados.notas === 'Nota da ficha', 4000), 'C: e a ficha do cliente grava');
    await fecha(p);
    await p.evaluate(() => { location.hash = '#prazos'; }); await p.waitForSelector('#obj-anual', { state: 'attached' });
    const obj = await p.evaluate(() => [document.getElementById('obj-anual').value, document.getElementById('obj-mensal').value]);
    ok(obj.join('|') === '100000,10|8333,33', 'C: os objetivos vêm com dois decimais', obj);
    await p.evaluate(() => { location.hash = '#agenda'; });

  });

  // ---------- E. Um colega mexe no pedido a meio da conferência ----------
  let dE;
  await parte('E1', async () => {
    const num0 = await contador();
    const idE = await entregue('Cliente Fictício Nota', [relatorio('riE', [['Técnico Teste', '09:00', '11:00']])], null);
    await confere(p, idE);
    await p.fill('#folha textarea[aria-label="Observações"]', 'Escrito pelo escritório');
    await p.fill(pv, '40');
    // Duas gravações do colega apanham as duas tentativas do primeiro toque; ao segundo toque já grava.
    let bate = 0;
    await p.route('**/rest/v1/rpc/guardar_pedido', async (r) => { if (bate < 2) await colega(idE, `dados || jsonb_build_object('notas', 'Nota do colega ${++bate}')`); await r.fallback(); });
    await p.click('#folhaGuardar');
    ok(await ateQue(async () => /toca outra vez/.test(await p.innerText('#toast').catch(() => '')), 5000) || bate === 1, 'E: se um colega grava ao mesmo tempo, diz-se para tocar outra vez', [bate, await p.innerText('#toast').catch(() => '')]);
    ok(await p.inputValue('#folha textarea[aria-label="Observações"]') === 'Escrito pelo escritório' && await p.inputValue(pv) === '40', 'E: o que se escreveu continua no ecrã');
    if (!(await dados(idE)).folha) await p.click('#folhaGuardar');
    dE = await ateQue(async () => { const d = await dados(idE); return d.folha ? d : null; }, 5000);
    ok(dE && dE.folha.observacoes === 'Escrito pelo escritório' && dE.folha.totalDebito === 105 && dE.entregaTecnica.conferidaEm, 'E: ao segundo toque a folha grava e o relatório fica conferido', dE && [dE.folha.totalDebito, dE.entregaTecnica]);
    ok(dE && dE.notas === `Nota do colega ${bate}`, 'E: a nota do colega fica', [dE && dE.notas, bate]);
    ok(dE && dE.folha.num === `${Math.max(num0, 200) + 1}/${ANO}` && !dE.folha.numProv && await contador() === Math.max(num0, 200) + 1, 'E: o número reservado é o mesmo nas tentativas todas, não se gasta outro', [num0, dE && dE.folha.num, await contador()]);
    await fechaFolha(p); await fecha(p);
  });
  // A página já sabe da nota do colega (chegou pelo tempo real): grava ao primeiro toque.
  await parte('E2', async () => {
    const idE2 = await entregue('Cliente Fictício Nota Dois', [relatorio('riE2', [['Técnico Teste', '09:00', '11:00']])], null);
    await confere(p, idE2);
    await p.fill('#folha textarea[aria-label="Observações"]', 'Segunda escrita');
    await colega(idE2, `dados || '{"notas":"Nota que já chegou"}'`);
    await relê(p);
    await p.click('#folhaGuardar');
    dE = await ateQue(async () => { const d = await dados(idE2); return d.folha ? d : null; }, 5000);
    ok(dE && dE.folha.observacoes === 'Segunda escrita' && dE.notas === 'Nota que já chegou' && dE.entregaTecnica.conferidaEm, 'E: com a mudança do colega já na página, grava ao primeiro toque e ficam as duas', dE && [dE.folha.observacoes, dE.notas]);
    await fechaFolha(p); await fecha(p);
  });
  // Um colega guarda a mesma folha: nada se perde sem se dizer.
  await parte('E3', async () => {
    const idE3 = await entregue('Cliente Fictício Folha Dupla', [relatorio('riE3', [['Técnico Teste', '09:00', '11:00']])], folhaFeita(`90/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)]));
    await confere(p, idE3);
    await p.fill('#folha textarea[aria-label="Observações"]', 'A minha versão');
    await colega(idE3, `jsonb_set(jsonb_set(jsonb_set(dados, '{folha,observacoes}', '"A versão do colega"'), '{folha,totalDebito}', '99'), '{folha,guardadaEm}', '"${DIA}T10:42:00.000Z"')`);
    await p.click('#folhaGuardar');
    ok(await ateQue(async () => /Um colega guardou esta folha/.test(await aviso(p, 'folhaAviso')), 5000) && (await dados(idE3)).folha.observacoes === 'A versão do colega', 'E: se um colega guardou a mesma folha, avisa e não grava por cima', await aviso(p, 'folhaAviso'));
    await p.click('#folhaMudouOk');
    ok(await ateQue(async () => (await dados(idE3)).folha.observacoes === 'A minha versão', 5000), 'E: e só fica a minha se eu o disser');
    await fechaFolha(p); await fecha(p);
    const idE5 = await entregue('Cliente Fictício Folha Nova', [relatorio('riE5', [['Técnico Teste', '09:00', '11:00']])], null), cont = await contador();
    await confere(p, idE5);
    await colega(idE5, `dados || ${js({ folha: folhaFeita(`95/${ANO}`, [L('mo', 'Mão de obra: técnico', 1, 25)]) })}`); await relê(p);
    await p.click('#folhaGuardar'); await p.waitForSelector('#folhaMudouOk'); await p.click('#folhaMudouOk');
    const dE5 = await ateQue(async () => { const d = await dados(idE5); return d.entregaTecnica.conferidaEm ? d : null; }, 5000);
    ok(dE5 && dE5.folha.num === `95/${ANO}` && !dE5.folha.numProv && dE5.folha.linhas[0].qtd === 2 && await contador() === cont, 'E: guardar a minha por cima fica com o número que a folha já tinha', dE5 && [dE5.folha.num, dE5.folha.linhas[0].qtd, cont, await contador()]);
    await fechaFolha(p); await fecha(p);
  });
  // O técnico entregou outra vez, com mais horas: não se confere o relatório antigo, e o que se escreveu guarda-se.
  await parte('E4', async () => {
    const idE4 = await entregue('Cliente Fictício Outra Entrega', [relatorio('riE4', [['Técnico Teste', '09:00', '11:00']])], null);
    await confere(p, idE4);
    await p.fill('#folha textarea[aria-label="Observações"]', 'Não me percas'); await p.fill(pv, '40');
    await colega(idE4, `(dados - 'entregaTecnica') || '{"estado":"em_execucao"}'`);
    await colega(idE4, `dados || ${js({ estado: 'por_faturar', ris: [relatorio('riE4', [['Técnico Teste', '09:00', '14:00']], [['Filtro fictício', '2']])], entregaTecnica: { ri: 'riE4', em: DIA + 'T12:30:00.000Z' } })}`);
    await p.click('#folhaGuardar');
    ok(await ateQue(async () => /O relatório mudou/.test(await aviso(p, 'folhaAviso')), 5000) && !(await dados(idE4)).entregaTecnica.conferidaEm && !(await dados(idE4)).folha, 'E: se o relatório mudou mesmo, não confere e diz porquê', await aviso(p, 'folhaAviso'));
    ok(await p.inputValue('#folha textarea[aria-label="Observações"]') === 'Não me percas', 'E: o que se escreveu continua no ecrã');
    await p.click('#folhaMudouOk');
    await p.waitForSelector('#riPrepararFolha:visible');
    dE = await dados(idE4);
    ok(dE.folha.observacoes === 'Não me percas' && dE.folha.linhas[0].venda === '40' && !dE.entregaTecnica.conferidaEm, 'E: guarda a folha com o que se escreveu, sem a dar por conferida, e abre o relatório novo', [dE.folha.observacoes, dE.entregaTecnica]);
    await p.click('#riPrepararFolha'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha input'); await espera(150);
    ok(await aviso(p, 'folhaFalta') === 'O relatório tem 3:00 de trabalho e 1 material (Filtro fictício) que não estão nesta folha.', 'E e F: ao voltar, a folha diz o que o relatório novo tem a mais', await aviso(p, 'folhaFalta'));
    await p.click('#folhaTraz');
    await p.fill('#folha tr[data-g="mat"] input[aria-label="Preço unitário"]', '10');
    await p.click('#folhaGuardar');
    dE = await ateQue(async () => { const d = await dados(idE4); return d.entregaTecnica.conferidaEm ? d : null; }, 5000);
    ok(dE && dE.folha.totalDebito === 245 && dE.folha.observacoes === 'Não me percas', 'E e F: trazido o que faltava, confere com 5 horas a 40, 2 filtros e a deslocação', dE && dE.folha.totalDebito);
    await fechaFolha(p); await fecha(p);

  });

  // ---------- F. A folha que já existia antes da visita ----------
  await parte('F1', async () => {
    const vazias = [L('mo', 'Mão de obra: técnico', '', 25, '35'), L('mo', 'Mão de obra: ajudante', '', 20), L('desl', 'Deslocação (Lisboa)', 1, 25)];
    const idF = await entregue('Cliente Fictício Antes', [relatorio('riF', [['Técnico Teste', '09:00', '12:00']], [['Filtro fictício', '2'], ['Condensador fictício', '1']])], folhaFeita(`91/${ANO}`, vazias));
    await confere(p, idF);
    const l0 = await linhas(p);
    ok(await aviso(p, 'folhaFalta') === 'O relatório tem 3:00 de trabalho e 2 materiais (Filtro fictício, Condensador fictício) que não estão nesta folha.', 'F: o aviso diz as horas e os materiais que faltam', await aviso(p, 'folhaFalta'));
    ok(l0.length === 3 && l0[0][2] === '', 'F: nada entra sozinho', l0);
    await p.click('#folhaTraz');
    let l1 = await linhas(p);
    ok(l1.length === 5 && l1.filter((x) => x[0] === 'mo' && x[2] === '3').length === 1 && l1.filter((x) => x[0] === 'mat').map((x) => x[1] + x[2]).join() === 'Filtro fictício2,Condensador fictício1', 'F: o botão preenche a linha do técnico e junta os materiais, uma vez cada', l1);
    ok(!await p.isVisible('#folhaFalta') && await texto(p, '#fto-mo') === '105,00 €', 'F: o aviso sai e as horas ficam ao preço que a folha já tinha', await p.innerText('#fto-mo'));
    // O escritório muda o nome a um material e guarda sem conferir (o relatório mudou): ao voltar, não aparece em falta.
    await p.fill('#folha tr[data-g="mat"] input[aria-label="Designação"]', 'Filtro novo, com outro nome');
    await colega(idF, `(dados - 'entregaTecnica') || '{"estado":"em_execucao"}'`);
    await colega(idF, `dados || '{"estado":"por_faturar","entregaTecnica":{"ri":"riF","em":"${DIA}T12:30:00.000Z"}}'`);
    await p.click('#folhaGuardar');
    await p.waitForSelector('#folhaAviso:not([hidden]) button');
    if (await p.isVisible('#folhaSemPrecoOk')) await p.click('#folhaSemPrecoOk');
    await p.waitForSelector('#folhaMudouOk'); await p.click('#folhaMudouOk');
    await p.waitForSelector('#riPrepararFolha:visible'); await p.click('#riPrepararFolha'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha input'); await espera(150);
    l1 = await linhas(p);
    ok(!await p.isVisible('#folhaFalta') && l1.length === 5, 'F: o que já lá está não volta a faltar, mesmo com outro nome', [await aviso(p, 'folhaFalta'), l1]);
    await fechaFolha(p); await fecha(p);
  });
  // As horas já escritas à mão, por outra pessoa ou noutra linha: nada falta. Só parte: falta a diferença.
  const caso = async (nome, ris, ls) => { const id = await entregue(nome, ris, folhaFeita(`${n}/${ANO}`, ls)); await confere(p, id); return id; };
  await parte('F2', async () => {
    await caso('Cliente Fictício Já Lá', [relatorio('riG', [['Técnico Teste', '09:00', '10:05'], ['Ajudante Teste', '09:00', '10:05']])], [L('mo', 'Mão de obra: técnico', '1,08', 25), L('mo', 'Mão de obra: ajudante', '1,08', 20)]);
    ok(!await p.isVisible('#folhaFalta'), 'F: com as horas já na folha não há aviso', await aviso(p, 'folhaFalta'));
    await fechaFolha(p); await fecha(p);
    await caso('Cliente Fictício Nomes', [relatorio('riJ', [['João', '09:00', '11:00'], ['João Pedro', '09:00', '12:00']])], [L('mo', 'Mão de obra: técnico (João)', 2, 25), L('mo', 'Mão de obra: técnico (João Pedro)', 3, 25)]);
    ok(!await p.isVisible('#folhaFalta'), 'F: dois técnicos com nomes parecidos não se confundem', await aviso(p, 'folhaFalta'));
    await fechaFolha(p); await fecha(p);
    const idH = await caso('Cliente Fictício Metade', [relatorio('riH', [['Técnico Teste', '09:00', '12:00'], ['Ajudante Teste', '09:00', '12:00']], [['Cabo fictício', '5']])], [L('mo', 'Mão de obra: técnico (Técnico Teste)', 3, 25), L('mat', 'cabo  FICTÍCIO', 2, 1)]);
    ok(await aviso(p, 'folhaFalta') === 'O relatório tem 3:00 de trabalho e 1 material (Cabo fictício) que não estão nesta folha.', 'F: com dois técnicos, faltam as horas de quem não está', await aviso(p, 'folhaFalta'));
    // Escrever as horas à mão com o aviso aberto: ele acompanha, e «Trazer» só traz o resto.
    await p.locator('#folha tr.grupo button').first().click(); await espera(100);
    await p.locator('#folha tr[data-g="mo"] input[aria-label="Quantidade"]').last().fill('1');
    ok(/^O relatório tem 2:00 de trabalho/.test(await aviso(p, 'folhaFalta')), 'F: o aviso acompanha o que se escreve', await aviso(p, 'folhaFalta'));
    await p.click('#folhaTraz');
    const l1 = await linhas(p);
    ok(l1.filter((x) => x[0] === 'mo').reduce((t, x) => t + Number(x[2].replace(',', '.')), 0) === 6 && l1.filter((x) => x[0] === 'mat').reduce((t, x) => t + Number(x[2]), 0) === 5, 'F: fica a soma do relatório, sem duplicar horas nem material', l1);
    await fechaFolha(p); await fecha(p);
    ok(!(await dados(idH)).entregaTecnica.conferidaEm, 'F: trazer não grava nem confere');
  });
  // Quem decide que está bem assim guarda na mesma.
  await parte('F3', async () => {
    const idI = await caso('Cliente Fictício Assim', [relatorio('riI', [['Técnico Teste', '09:00', '12:00']])], [L('mo', 'Mão de obra: técnico', 1, 25)]);
    ok(await aviso(p, 'folhaFalta') === 'O relatório tem 2:00 de trabalho que não estão nesta folha.', 'F: com uma hora na folha, faltam as outras duas', await aviso(p, 'folhaFalta'));
    await p.click('#folhaFaltaOk');
    ok(!await p.isVisible('#folhaFalta'), 'F: «Está bem assim» tira o aviso');
    await p.click('#folhaGuardar');
    dE = await ateQue(async () => { const d = await dados(idI); return d.entregaTecnica.conferidaEm ? d : null; }, 5000);
    ok(dE && dE.folha.totalDebito === 25 && dE.folha.linhas.length === 1, 'F: e a folha confere-se só com o que lá está', dE && dE.folha.totalDebito);
    await fechaFolha(p); await fecha(p);

  });

  // ---------- G. Um redesenho a meio da escrita ----------
  // «Começar» abre o relatório e grava-o: com a rede lenta, o técnico já está a escrever quando a gravação chega.
  await parte('G', async () => {
    const idG = `PED0${n--}_${ANO}`;
    await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${idG}', dados || ${js({ cliente: 'Cliente Fictício Redesenho', estado: 'visita_marcada', dataVisita: DIA, esperaDe: null, esperaMotivo: null })}, 1, now(), atualizado_por from public.pedidos where id = '${PED(2)}'`);
    const mG = (await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) select '${idG}', 'reparacao', array[t.id], '${DIA} 10:30+00', '${DIA} 12:30+00', 'confirmada', 'escritorio' from public.tecnicos t where nome = 'Técnico Teste' returning id`)).trim().split('\n')[0];
    const t = await sessao(CONTAS.tecnico, { largura: 390, altura: 844, tatil: true });
    const comeca = t.locator(`#hjFila .td-c[data-marc="${mG}"] button`).filter({ hasText: 'Começar' }).first();
    await comeca.waitFor(); await espera(300);
    stub.atraso = 1500;
    await comeca.tap();
    await t.locator('#tmModo:has-text("Relatório completo")').tap(); // no telemóvel «Começar» abre o registo rápido, também sem «Cheguei»
    const ini = t.locator('#ri-hora-0-texto'), fim1 = t.locator('#ri-hora-1-texto');
    await ini.waitFor(); await ini.scrollIntoViewIfNeeded(); await t.evaluate(() => { window.__antes = document.getElementById('ri-hora-0'); });
    await ini.click(); await t.keyboard.press('Control+a'); await t.keyboard.type('246');
    const semGravar = !(await dados(idG)).ris;
    const redesenhou = await ateQue(() => t.evaluate(() => document.getElementById('ri-hora-0') !== window.__antes), 9000);
    stub.atraso = 0;
    ok(semGravar && redesenhou, 'G: o relatório redesenhou-se com a hora a meio', [semGravar, redesenhou]);
    ok(await ini.inputValue() === '246' && await t.evaluate(() => document.activeElement.id) === 'ri-hora-0-texto', 'G: o que se escreveu continua no campo, com o cursor lá', [await ini.inputValue(), await t.evaluate(() => document.activeElement.id)]);
    await t.keyboard.type('0'); await t.keyboard.press('Enter');
    ok(await t.isVisible('#ri-hora-0-aviso') && await ini.inputValue() === '2460', 'G: uma hora impossível é assinalada na linha', await ini.inputValue());
    await t.keyboard.press('Escape');
    ok(await t.isVisible('#riWrap') && !await t.isVisible('#ri-hora-0-aviso'), 'G: Escape repõe a hora e deixa o relatório aberto');
    // Uma hora certa escrita à volta de um redesenho fica no relatório gravado.
    await ini.fill('930'); await ini.press('Enter'); await fim1.click(); await t.keyboard.press('Control+a'); await t.keyboard.type('10');
    await t.evaluate(() => { window.__antes = document.getElementById('ri-hora-0'); });
    await t.evaluate(() => { document.getElementById('riMaq').value = '1'; document.getElementById('riMatAC').click(); });
    ok(await t.evaluate(() => document.getElementById('ri-hora-0') !== window.__antes) && await fim1.inputValue() === '10', 'G: juntar materiais redesenha a folha e não apaga a hora a meio', await fim1.inputValue());
    await t.keyboard.type('45'); await t.keyboard.press('Enter');
    await t.click('#riGuardar');
    const lG = await ateQue(async () => { const l = (await dados(idG)).ris?.[0]?.linhas[0]; return l && l.fim ? l : null; }, 5000);
    ok(lG && lG.ini === '09:30' && lG.fim === '10:45', 'G: e as horas ficam gravadas como se escreveram', lG);
    // «Das» e «às»: o que se mudou não volta à proposta.
    await espera(300);
    if (await t.isVisible('#riIni-texto')) {
      await t.fill('#riIni-texto', '1110'); await t.press('#riIni-texto', 'Enter'); await t.fill('#riFim-texto', '11');
      await t.fill('#riPg input[aria-label="Observações 1"]', 'Nota de teste'); await t.click('#riGuardar');
      await ateQue(async () => (await dados(idG)).ris[0].obs[0] === 'Nota de teste', 5000); await espera(200);
      // «11» passou a ser uma hora certa (28/12/2026): fica 11:00, e não a hora proposta.
      ok(await t.inputValue('#riIni-texto') === '11:10' && await t.inputValue('#riFim-texto') === '11:00', 'G: guardar não repõe «Das» e «às»', [await t.inputValue('#riIni-texto'), await t.inputValue('#riFim-texto')]);
    } else ok(false, 'G: «Das» e «às» estão à vista');
    // Fechar sem guardar deixa o que se escreveu neste aparelho, e di-lo; ao abrir volta, e «Deitar fora» apaga-o de vez.
    const gravada = (await dados(idG)).ris[0].linhas[1]?.ini || '';
    await t.fill('#ri-hora-2-texto', '7'); await t.evaluate(() => document.getElementById('riFechar').click()); await espera(300);
    await t.locator(`#hjFila .td-c[data-marc="${mG}"] button`).filter({ hasText: 'Continuar' }).first().tap(); await t.waitForSelector('#ri-hora-2-texto'); await espera(200);
    ok(await t.inputValue('#ri-hora-2-texto') === '07:00' && /O que escreveste fica neste aparelho/.test(t.dialogos.at(-1) || '') && await t.isVisible('#riRecFora'), 'G: ao abrir outra vez volta o que ficou por guardar', [await t.inputValue('#ri-hora-2-texto'), t.dialogos.at(-1)]);
    await t.click('#riRecFora'); await espera(300);
    ok(gravada !== '07:00' && await t.inputValue('#ri-hora-2-texto') === gravada && await t.inputValue('#ri-hora-0-texto') === '09:30', 'G: e «Deitar fora» volta ao relatório guardado', [gravada, await t.inputValue('#ri-hora-2-texto')]);
    await t.evaluate(() => document.getElementById('riFechar').click()); await espera(300);
    await t.locator(`#hjFila .td-c[data-marc="${mG}"] button`).filter({ hasText: 'Continuar' }).first().tap(); await t.waitForSelector('#ri-hora-2-texto'); await espera(200);
    ok(await t.inputValue('#ri-hora-2-texto') === gravada && !await t.isVisible('#riRecFora'), 'G: ao abrir outra vez não vem o que se deitou fora', await t.inputValue('#ri-hora-2-texto'));
    ok(t.context().erros.length === 0, 'G: sem erros de JavaScript no telemóvel', t.context().erros);
  });

  // ---------- H. O relatório devolvido ----------
  const marca = async (id, ini, f, tipo = 'reparacao', estado = 'confirmada') => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) select '${id}', '${tipo}', array[t.id], '${ini}+00', '${f}+00', '${estado}', 'escritorio' from public.tecnicos t where nome = 'Técnico Teste' returning id`)).trim().split('\n')[0]);
  const marcs = (id) => bd.json(`select id, estado, tipo, to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI') as ini from public.marcacoes where pedido_id = '${id}' order by id`);
  const pedido = async (nome, extra) => {
    const id = `PED0${n--}_${ANO}`;
    await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${js({ cliente: nome, contacto: '900 000 009', esperaDe: null, esperaMotivo: null, ...extra })}, 1, now(), atualizado_por from public.pedidos where id = '${PED(2)}'`);
    return id;
  };
  const vista = async (q, h) => { await fecha(q); await relê(q); await q.evaluate((x) => { location.hash = '#agenda'; location.hash = x; }, h); await espera(500); if (h === '#hoje') await listasDeHoje(q); };
  await parte('H', async () => {
    const id = await pedido('Cliente Fictício Devolvido', { tipo: 'reparacao', estado: 'em_execucao', ris: [{ ...relatorio('riH', [['Técnico Teste', '08:30', '09:30']]), assTec: '' }], proximaAcao: 'Corrigir o relatório: a hora de fim está errada', dataProximaAcao: DIA,
      relatorioDevolvido: { ri: 'riH', motivo: 'a hora de fim está errada', em: DIA + 'T10:50:00.000Z', por: 'Escritório Teste' } });
    await marca(id, `${DIA} 08:30`, `${DIA} 09:30`, 'reparacao', 'feita');
    const obra = await pedido('Cliente Fictício Obra Por Marcar', { tipo: 'instalacao', estado: 'em_execucao', obra: null });
    const naBase = async () => (await bd.json(`select pedido_id from public.v_por_marcar where pedido_id in ('${id}', '${obra}')`)).map((x) => x.pedido_id).join();
    ok(await naBase() === obra, 'H: a base não dá o relatório devolvido como obra por marcar, e continua a dar a que o é', await naBase());
    await vista(p, '#agenda'); await p.waitForSelector('#agPor');
    let t = await texto(p, '#agPor');
    ok(!/Fictício Devolvido/.test(t) && /Fictício Obra Por Marcar/.test(t), 'H: nem a Agenda', (t.match(/Cliente Fictício[^\n]*/g) || []).join());
    await vista(p, '#hoje');
    t = await texto(p, '#hsFat');
    ok(/Cliente Fictício Devolvido\s+Com o técnico, a corrigir: a hora de fim está errada/.test(t), 'H: «Hoje» diz que está com o técnico, e porquê', t.slice(0, 500));
    await vaiPedido(p, id);
    ok(!await p.isVisible('#btnPrincipal') && !/Marcar a instalação|Por marcar/.test(await texto(p, '#sheetBody')), 'H: a ficha não propõe marcar uma instalação', (await texto(p, '#sheetBody')).slice(0, 400));
    // A página nova com a base de antes: a vista ainda traz o pedido, e a página tira-o.
    const def = (await bd.sql(`select pg_get_viewdef('public.v_por_marcar'::regclass)`)).trim().replace(/;$/, ''), antiga = def.replace(/\s+AND\s+\(jsonb_typeof\(\((?:p\.)?dados -> 'relatorioDevolvido'::text\)\) IS DISTINCT FROM 'object'::text\)/i, '');
    ok(antiga !== def, 'H: a vista de antes refaz-se para o teste', def.slice(-500));
    await bd.sql(`create or replace view public.v_por_marcar with (security_invoker = true) as ${antiga}`);
    ok((await naBase()).includes(id), 'H: a base de antes ainda o traz', await naBase());
    await vista(p, '#agenda');
    ok(!/Fictício Devolvido/.test(await texto(p, '#agPor')), 'H: e a página não o mostra por marcar', (await texto(p, '#agPor')).slice(0, 300));
    await bd.sql(`create or replace view public.v_por_marcar with (security_invoker = true) as ${def}`);
  });

  // ---------- I. As datas da agenda ----------
  const marcaMao = async (q, dia, hora) => { await q.fill('#ag-f-dia-texto', dia); await q.press('#ag-f-dia-texto', 'Tab'); await q.fill('#ag-f-hora-texto', hora); await q.press('#ag-f-hora-texto', 'Tab'); };
  const botaoAg = (q, t) => q.locator('.ag-acao').filter({ has: q.locator('#ag-f-dia') }).getByRole('button', { name: t, exact: true });
  await parte('I', async () => {
    const id = await pedido('Cliente Fictício Ano', { tipo: 'reparacao', estado: 'visita_por_marcar' });
    await fecha(p); await relê(p); await vaiPedido(p, id);
    await maisDaFicha(p, 'Escolher dia e técnico'); await p.waitForSelector('#ag-f-tec'); await p.selectOption('#ag-f-tec', { index: 1 });
    await marcaMao(p, '10032027', '1000');
    ok(/quarta-feira, 10 de março de 2027/.test(await texto(p, '.md-resumo')), 'I: o resumo mostra o ano quando não é o atual', await texto(p, '.md-resumo'));
    p.dialogos.length = 0; p.recusa = true;
    await botaoAg(p, 'Marcar').click(); await espera(400);
    ok(p.dialogos.length === 1 && /Este dia já passou: quarta-feira, 10 de março de 2027/.test(p.dialogos[0]) && !TRAV.test(p.dialogos[0]) && (await marcs(id)).length === 0, 'I: um dia que já passou pergunta, e cancelar não marca', [p.dialogos, await marcs(id)]);
    p.recusa = false; await botaoAg(p, 'Marcar').click();
    await ateQue(async () => (await marcs(id)).length === 1, 4000); await espera(500);
    ok(/qua 10\/03\/2027/.test(await p.innerText('#toast')), 'I: marcado mesmo assim, o aviso diz o ano', await p.innerText('#toast'));
    // Uma data deste ano não pergunta nem mostra o ano.
    await fecha(p); await relê(p); await vaiPedido(p, id);
    let t = await texto(p, '.bloco-agenda');
    ok(/qua 10\/03\/2027/.test(t) && await p.locator('.bloco-agenda button', { hasText: 'Mudar' }).count() === 1, 'I: depois de reabrir a ficha, a visita antiga continua lá, com «Mudar»', t);
    await p.locator('.bloco-agenda button', { hasText: 'Mudar' }).click(); await p.locator('.bloco-agenda button', { hasText: 'Escolher à mão' }).click(); await p.waitForSelector('#ag-f-dia-texto');
    ok(await p.inputValue('#ag-f-dia-texto') === '10/03/2027' && await p.inputValue('#ag-f-hora-texto') === '10:00', 'I: e abre com a data que tinha', await p.inputValue('#ag-f-dia-texto'));
    p.dialogos.length = 0; await marcaMao(p, '10032028', '1000'); await botaoAg(p, 'Mudar').click();
    await ateQue(async () => (await marcs(id))[0].ini === '2028-03-10 10:00', 4000); await espera(500);
    ok((await marcs(id)).length === 1 && (await marcs(id))[0].ini === '2028-03-10 10:00' && (await dados(id)).dataVisita === '2028-03-10' && p.dialogos.length === 0 && /sex 10\/03, 10:00/.test(await p.innerText('#toast')), 'I: mudar para um dia certo não pergunta, não duplica e não mostra o ano', [await marcs(id), p.dialogos, await p.innerText('#toast')]);
    // Muito à frente: a agenda não a tem à mão. «Remarcar a visita» muda a marcação, e não só o pedido.
    const longe = await pedido('Cliente Fictício Longe', { tipo: 'manutencao', estado: 'visita_marcada', dataVisita: '2029-01-04', horaVisita: '09:00' }), m = await marca(longe, '2029-01-04 09:00', '2029-01-04 10:00', 'manutencao');
    await fecha(p); await relê(p); await vaiPedido(p, longe); await espera(300);
    t = await texto(p, '#sheetBody');
    ok(/Visita a 04\/01\/2029/.test(t) && /Manutenção: qui 04\/01\/2029/.test(t), 'I: uma visita muito à frente aparece na ficha, com o ano', t.slice(0, 700));
    await maisDaFicha(p, 'Remarcar a visita'); await p.waitForSelector('#ag-f-dia-texto');
    ok(await p.inputValue('#ag-f-dia-texto') === '04/01/2029' && !await p.isVisible('#t-vis'), 'I: «Remarcar a visita» abre a marcação da agenda', await p.inputValue('#ag-f-dia-texto'));
    await marcaMao(p, '09032028', '14h'); await botaoAg(p, 'Mudar').click();
    await ateQue(async () => (await marcs(longe))[0].ini === '2028-03-09 14:00', 4000); await espera(400);
    ok((await marcs(longe)).length === 1 && (await marcs(longe))[0].id === m && (await marcs(longe))[0].ini === '2028-03-09 14:00' && (await dados(longe)).dataVisita === '2028-03-09', 'I: e muda-a, com o pedido a acompanhar', [await marcs(longe), (await dados(longe)).dataVisita]);
    // Sem marcação nenhuma (a data só estava escrita no pedido): passa a haver uma, que é a que o técnico recebe.
    const so = await pedido('Cliente Fictício Só Data', { tipo: 'reparacao', estado: 'visita_marcada', dataVisita: '2028-03-01', horaVisita: '09:00' });
    await fecha(p); await relê(p); await vaiPedido(p, so);
    await maisDaFicha(p, 'Remarcar a visita'); await p.waitForSelector('#ag-f-tec'); await p.selectOption('#ag-f-tec', { index: 1 }); await marcaMao(p, '13032028', '9'); await botaoAg(p, 'Marcar').click();
    await ateQue(async () => (await marcs(so)).length === 1, 4000);
    ok((await marcs(so))[0]?.ini === '2028-03-13 09:00' && (await dados(so)).dataVisita === '2028-03-13' && (await dados(so)).estado === 'visita_marcada', 'I: sem marcação na agenda, «Remarcar a visita» marca-a', [await marcs(so), (await dados(so)).dataVisita]);
    // A nota no histórico, escrita pela base de dados, também leva o ano.
    ok((await dados(id)).historico.some((x) => /10\/03\/2027/.test(x.texto)), 'I: e no histórico', (await dados(id)).historico.slice(-3));
  });

  // ---------- J. Os telefones, um a um ----------
  await parte('J', async () => {
    const html = fs.readFileSync(path.join(REGISTO, 'index.html'), 'utf8'), bloco = (ini) => { const i = html.indexOf(ini); if (i < 0) throw new Error('não encontro ' + ini); return html.slice(i, html.indexOf('\n  }\n', i) + 5); };
    const { telsDe } = new Function(`${bloco('  function telNorm(t)')}\n${bloco('  function telefonesDe(t)')}\n${bloco('  function telsDe(t)')}\nreturn { telsDe };`)();
    const nb = '\u00a0', casos = ['', 'sem número', '912 000 141 / 213 000 242', '912000141 213000242', '912 000 141 213 000 242', '(+351) 912.000.141', '00351 912 000 141', '351912000141', '34600000000', '+34 600 000 000', '0034600000000', '912 000 14', '9120001412',
      '912 000 141 (filha Ana), 213-000-242', 'tau@exemplo.invalid, 912 000 141', 'a912000141@exemplo.invalid', '1990-001 Lisboa 912 000 141', '912 000 141 351 213 000 242', '+351912000141+351213000242', `912${nb}000${nb}141`, '912 000 141 / 912 000 141', '+44 7700 900 123 / 912 000 141', '447700900123', '218 935 050 ext. 12', '12345678', '351 900 000 111', '(21) 300 02 42', '00 351 912 000 141', '+ 912 000 141', '912\t000\n141'];
    // Mais umas centenas de textos feitos ao acaso, sempre os mesmos: bocados de telefones, sinais e palavras.
    let sem = 7; const acaso = (k) => { sem = (sem * 1103515245 + 12345) % 2147483648; return sem % k; };
    const peças = ['912', '000', '141', '213', '242', '351', '+351', '00351', '+34', '600', '00', '001', '9', '21', ' ', ' ', '  ', '/', '-', '.', '(', ')', ',', ';', 'Ana', 'a@b.invalid', nb];
    for (let i = 0; i < 700; i++) casos.push(Array.from({ length: 2 + acaso(12) }, () => peças[acaso(peças.length)]).join(''));
    const naBase = JSON.parse((await bd.sql(`select json_agg(public.tels_norm(x.t) order by x.n) from jsonb_array_elements_text(${js(casos)}) with ordinality x(t, n)`)).trim());
    const dif = casos.map((c, i) => [c, telsDe(c), naBase[i]]).filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b));
    ok(dif.length === 0, `J: a página e a base leem os mesmos telefones em ${casos.length} textos`, dif.slice(0, 6));
    ok(telsDe(casos[2]).join() === '912000141,213000242' && telsDe(casos[8]).join() === telsDe(casos[9]).join(), 'J: dois telefones são dois, e um número de fora é o mesmo com e sem o «+»', [telsDe(casos[2]), telsDe(casos[8]), telsDe(casos[9])]);
    const dois = await pedido('Cliente Fictício Dois Fones', { estado: 'visita_por_marcar', contacto: '912 000 141 / 213 000 242' });
    for (const num of ['912 000 141', '213000242', '+351 213 000 242']) {
      await novo(p); await relê(p); await p.fill('#d-cliente', 'Filha Fictícia'); await p.fill('#d-contacto', num); await p.press('#d-contacto', 'Tab'); await espera(300);
      const a = await p.evaluate(() => [...document.querySelectorAll('#sheetBody .hint.alert')].filter((x) => x.checkVisibility()).map((x) => x.textContent).join(' '));
      ok(a.includes(`Já tem ${dois} aberto`) && /mesmo telefone/.test(a), `J: ao registar «${num}», avisa que já há um pedido desse cliente`, a);
    }
    await novo(p); await p.fill('#d-contacto', '213 000 2'); await espera(400);
    ok(/Cliente Fictício Dois Fones/.test(await p.innerText('#d-contacto-sug').catch(() => '')), 'J: e o segundo número também o sugere', await p.innerText('#d-contacto-sug').catch((e) => e.message));
    await fecha(p);
    await bd.sql(`insert into public.segredos (nome, hash) values ('whatsapp_entrada', encode(sha256('chave-teste'::bytea), 'hex')), ('site_entrada', encode(sha256('chave-teste'::bytea), 'hex')) on conflict (nome) do update set hash = excluded.hash`);
    const wa = JSON.parse((await bd.sql(`select public.mensagem_whatsapp('chave-teste', 'wamid.j1', '351213000242', 'Dois Fones', 'Quando vêm cá?', 'texto', now(), null)`)).trim());
    ok(wa.pedido === dois && wa.acao === 'juntou', 'J: uma mensagem do WhatsApp de qualquer um dos números junta-se ao pedido', wa);
    const site = (await bd.sql(`select public.pedido_do_site('chave-teste', 'ref-j', 'pedido', 'Cliente Do Site', '912000141', null, 'reparacao', 'Lisboa', 'Teste')`)).trim();
    ok((await dados(site)).possivelDuplicado?.de === dois, 'J: e um pedido do site com um dos números diz que pode ser repetido', (await dados(site)).possivelDuplicado);
  });

  // ---------- K. «Passar já» e o botão grande ----------
  const topo = (q) => q.evaluate(() => [...document.querySelectorAll('.ficha-topo .passo-bar button')].filter((b) => b.checkVisibility()).map((b) => b.textContent.trim() + (b.id === 'btnPrincipal' ? ' *' : '')));
  await parte('K', async () => {
    const q = await sessao(); // o relógio desta sessão anda para a frente
    const av = await pedido('Cliente Fictício Avaria', { tipo: 'reparacao', estado: 'visita_marcada', dataVisita: DIA, horaVisita: '11:30' }); await marca(av, `${DIA} 11:30`, `${DIA} 12:30`);
    const orc = await pedido('Cliente Fictício Visita', { tipo: 'instalacao', estado: 'visita_marcada', dataVisita: DIA, horaVisita: '11:30' }); await marca(orc, `${DIA} 11:30`, `${DIA} 12:30`, 'visita');
    const fatu = await pedido('Cliente Fictício Faturado', { estado: 'faturado', fatura: 'TESTE 01/9', dataFatura: DIA, valorFatura: 10 });
    await fecha(q); await relê(q); await vaiPedido(q, av);
    ok((await topo(q)).join() === 'Após a visita · Faturar' && /Visita hoje às 11:30, ainda por fazer/.test(await texto(q, '#fichaFalta')), 'K: antes da hora da visita não há «Passar já» nem botão grande', [await topo(q), await texto(q, '#fichaFalta')]);
    await vaiPedido(q, orc);
    ok((await topo(q)).join() === 'Após a visita · Preparar orçamento', 'K: numa visita para orçamento, o mesmo', await topo(q));
    await q.click('#btnPassoSec'); await q.waitForSelector('#t-ok');
    ok(/A visita é hoje às 11:30 e ainda não aconteceu/.test(await texto(q, '.tform')), 'K: quem a dá por feita antes da hora é avisado', await texto(q, '.tform'));
    await q.click('.tform .row-end .btn-ghost');
    await vaiPedido(q, fatu);
    ok((await topo(q)).join() === 'Pagamento recebido', 'K: num pedido faturado não há «Passar já»: um toque não o dá por pago', await topo(q));
    await fecha(q); await q.evaluate(() => { location.hash = '#gerir'; }); await q.waitForSelector('#tabela .tb-r'); await espera(300);
    ok(await q.evaluate((ids) => ids.every((i) => !document.querySelector(`#tabela .tb-r[data-id="${i}"] [data-ja]`)), [av, orc, fatu]), 'K: nem na Tabela');
    // Depois da visita.
    await q.context().clock.setFixedTime(new Date(DIA + 'T12:45:00Z')); await relê(q); await vaiPedido(q, av); await espera(300);
    ok((await topo(q)).join() === 'Resolvido na visita: faturar *', 'K: numa avaria, o botão grande não é o orçamento', await topo(q));
    ok((await q.evaluate(() => { document.querySelector('#sheetAcoes .mais-b').click(); const t = [...document.querySelectorAll('.pop [role=menuitem]')].map((x) => x.textContent.trim()); return t; })).includes('Visita feita: fazer orçamento'), 'K: o orçamento continua no menu «Mais»');
    await q.keyboard.press('Escape'); await vaiPedido(q, orc); await espera(300);
    ok((await topo(q)).join() === 'Visita feita: fazer orçamento *,Passar já', 'K: na visita para orçamento, o botão grande e o «Passar já» voltam', await topo(q));
    ok(q.context().erros.length === 0, 'K: sem erros de JavaScript', q.context().erros);
    await q.context().close();
  });

  // ---------- L. Gravar com Enter, e com um colega ao mesmo tempo ----------
  await parte('L', async () => {
    const id = await entregue('Cliente Fictício Fecho', [relatorio('riL', [['Técnico Teste', '09:00', '11:00']])], { ...folhaFeita(`70/${ANO}`, [L('mo', 'Mão de obra: técnico', 2, 25)]), totalDebito: 50, totalCustos: 50 }, { entregaTecnica: { ri: 'riL', em: DIA + 'T10:30:00.000Z', conferidaEm: DIA + 'T10:40:00.000Z', por: 'Escritório Teste' } });
    const botao = (t) => p.locator('#sheetBody .passo-bar button').filter({ hasText: t }).first().click();
    await fecha(p); await relê(p); await vaiPedido(p, id);
    await botao('Fatura emitida'); await p.waitForSelector('#t-fat-n'); await espera(200); p.dialogos.length = 0;
    // Um colega grava sempre primeiro: as mudanças não chegam a juntar-se sozinhas, a mensagem diz o botão, e basta tocar outra vez.
    let bate = 0;
    await p.route('**/rest/v1/rpc/guardar_pedido', async (r) => { if (bate >= 0) await colega(id, `dados || '{"notas":"Nota do colega ${++bate}"}'`); await r.fallback(); });
    await p.locator('#t-fat-n').click(); await p.keyboard.type('TESTE 01/77'); await p.keyboard.press('Enter');
    const m = await ateQue(async () => await p.isVisible('#t-err') && texto(p, '#t-err'), 9000), ultima = `Nota do colega ${bate}`; bate = -1;
    ok(/toca outra vez em «Registar fatura»/.test(m || '') && !TRAV.test(m) && await p.inputValue('#t-fat-n') === 'TESTE 01/77', 'L: com um colega a gravar ao mesmo tempo, diz em que botão tocar', m);
    await espera(500); await p.click('#t-ok');
    const d = await ateQue(async () => { const x = await dados(id); return x.estado === 'faturado' ? x : null; }, 5000);
    ok(d && d.fatura === 'TESTE 01/77' && d.notas === ultima, 'L: e ao segundo toque grava, com a nota do colega', d && [d.fatura, d.notas]);
    await p.unroute('**/rest/v1/rpc/guardar_pedido'); await espera(300);
    await vaiPedido(p, id); await botao('Pagamento recebido'); await p.waitForSelector('#t-pag-texto'); await espera(200);
    await p.locator('#t-pag-texto').click(); await p.keyboard.press('Control+a'); await p.keyboard.type('07032028'); await p.keyboard.press('Enter');
    await ateQue(async () => (await dados(id)).estado === 'resolvido', 5000); await espera(400);
    p.dialogos.length = 0; await p.click('#btnClose'); await espera(300);
    ok(!p.dialogos.length && !await p.isVisible('#sheetWrap') && (await dados(id)).dataPagamento === '2028-03-07', 'L: gravado com Enter, a ficha fecha sem dizer que há alterações por guardar', p.dialogos);
    // Com alguma coisa mesmo por guardar, continua a perguntar.
    await relê(p); await vaiPedido(p, id); await p.keyboard.press('e'); await p.waitForSelector('#d-notas'); await p.fill('#d-notas', 'por guardar'); p.dialogos.length = 0; await p.click('#btnClose'); await espera(200);
    ok(p.dialogos.length === 1, 'L: com um campo mudado e por guardar, pergunta', p.dialogos);
  });

  // ---------- M. As datas e as horas como se dizem ----------
  await parte('M', async () => {
    const html = fs.readFileSync(path.join(REGISTO, 'index.html'), 'utf8'), i = html.indexOf('  const DIA_SEM='), f = html.indexOf('  function entradaRapida(', i);
    if (i < 0) throw new Error('a página não percebe datas como se dizem');
    // Com o dia de hoje que se quiser: as contas da página, sem a página.
    const le = (hoje) => new Function(`const pad = (n) => String(n).padStart(2, '0'), iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), today = () => '${hoje}', addDays = (s, k) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + k)); },
      norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); ${html.slice(i, f)}; return interpretaEntrada;`)();
    const hojeT = le(DIA), dez = le('2026-12-28'), jan = le('2027-01-02');
    const horas = { 9: '09:00', 14: '14:00', '14h': '14:00', '9H': '09:00', '14h30': '14:30', '14 h 30': '14:30', '9.30': '09:30', '9 30': '09:30', '9:30': '09:30', 930: '09:30', 1430: '14:30', '00': '00:00', 24: null, 92: null, 2360: null, '14h3': null, '9 horas': null, '-3': null, '': '' };
    for (const [e, v] of Object.entries(horas)) ok(hojeT(e, false) === v, `M: a hora «${e}» é ${v}`, hojeT(e, false));
    for (const [f2, e, v, passado] of [[hojeT, 'hoje', '2028-03-08'], [hojeT, 'Amanhã', '2028-03-09'], [hojeT, 'amanha', '2028-03-09'], [hojeT, 'sexta', '2028-03-10'], [hojeT, 'Sexta-feira', '2028-03-10'], [hojeT, 'seg', '2028-03-13'], [hojeT, 'terça', '2028-03-14'], [hojeT, 'quarta', '2028-03-15'], [hojeT, 'sábado', '2028-03-11'], [hojeT, 'domingo', '2028-03-12'],
      [dez, '30/12', '2026-12-30'], [dez, '30-12', '2026-12-30'], [dez, '28/12', '2026-12-28'], [dez, '4/1', '2027-01-04'], [dez, '27.12', '2027-12-27'], [dez, '29/02', '2028-02-29'], [dez, '31/02', null], [dez, '32/12', null], [dez, '14022027', '2027-02-14'], [dez, '14/02/2027', '2027-02-14'], [dez, '30/12/20', null], [dez, 'ontem à tarde', null], [dez, '', ''],
      // O que já aconteceu (uma fatura, um pagamento) é a última data, e não a próxima.
      [jan, '30/12', '2026-12-30', true], [jan, '30/12', '2027-12-30', false], [jan, '02/01', '2027-01-02', true], [dez, '03/12', '2026-12-03', true], [hojeT, 'sexta', '2028-03-03', true], [hojeT, 'quarta', '2028-03-01', true]])
      ok(f2(e, true, passado) === v, `M: a data «${e}»${passado ? ' num campo do que já aconteceu' : ''} é ${v}`, f2(e, true, passado));
    // Na página: aceita, passa a texto certo e diz por extenso o que percebeu.
    const id = await pedido('Cliente Fictício Datas', { tipo: 'reparacao', estado: 'visita_por_marcar' });
    await fecha(p); await relê(p); await vaiPedido(p, id); await maisDaFicha(p, 'Escolher dia e técnico'); await p.waitForSelector('#ag-f-tec'); await p.selectOption('#ag-f-tec', { index: 1 });
    await marcaMao(p, 'amanhã', '14h');
    ok(await p.inputValue('#ag-f-dia-texto') === '09/03/2028' && await p.inputValue('#ag-f-hora-texto') === '14:00' && /quinta-feira, 9 de março · 14:00/.test(await texto(p, '.md-resumo')), 'M: na agenda, «amanhã» às «14h» lê-se por extenso', [await p.inputValue('#ag-f-dia-texto'), await p.inputValue('#ag-f-hora-texto'), await texto(p, '.md-resumo')]);
    await marcaMao(p, '4/1', '9');
    ok(/quinta-feira, 4 de janeiro de 2029 · 09:00/.test(await texto(p, '.md-resumo')), 'M: sem ano é a próxima data, e o ano vê-se', await texto(p, '.md-resumo'));
    await marcaMao(p, 'sexta', '14h30'); p.dialogos.length = 0; await botaoAg(p, 'Marcar').click();
    await ateQue(async () => (await marcs(id)).length === 1, 4000);
    ok((await marcs(id))[0]?.ini === '2028-03-10 14:30' && !p.dialogos.length, 'M: e marca-se assim, sem perguntas', [await marcs(id), p.dialogos]);
    const fatu = await pedido('Cliente Fictício Datas Fatura', { estado: 'faturado', fatura: 'TESTE 01/8', dataFatura: '2028-02-01', valorFatura: 10 });
    await fecha(p); await relê(p); await vaiPedido(p, fatu); await p.locator('#sheetBody .passo-bar button').filter({ hasText: 'Pagamento recebido' }).first().click(); await p.waitForSelector('#t-pag-texto'); await espera(200);
    await p.fill('#t-pag-texto', '30/12'); ok(await texto(p, '#t-pag-lido') === 'quinta-feira, 30 de dezembro de 2027', 'M: num pagamento, «30/12» é o último 30 de dezembro, e di-lo enquanto se escreve', await texto(p, '#t-pag-lido'));
    await p.fill('#t-pag-texto', 'ontem à noite'); await p.press('#t-pag-texto', 'Tab');
    ok(/Escreve 14\/02, 14\/02\/2027 ou amanhã/.test(await texto(p, '#t-pag-aviso')) && !await p.isVisible('#t-pag-lido'), 'M: o que não se percebe diz como se escreve', await texto(p, '#t-pag-aviso'));
    await p.fill('#t-pag-texto', '7/3'); await p.press('#t-pag-texto', 'Enter');
    await ateQue(async () => (await dados(fatu)).estado === 'resolvido', 4000);
    ok((await dados(fatu)).dataPagamento === '2028-03-07', 'M: e grava-se a data certa', (await dados(fatu)).dataPagamento);
    await fecha(p);
  });

  // ---------- N. «Hoje» e o que falta receber ----------
  await parte('N', async () => {
    await bd.sql(`delete from public.pedidos where dados->>'estado' in ('por_faturar', 'faturado') or dados ? 'relatorioDevolvido'`);
    const hoje = async () => { await vista(p, '#hoje'); return texto(p, '#hsFat'); };
    ok(/^Nada por faturar nem por receber\.$/.test(await hoje()), 'N: sem faturas, não há nada por receber', await hoje());
    const fat = (nome, dia) => pedido(nome, { estado: 'faturado', fatura: 'TESTE ' + dia, dataFatura: dia, valorFatura: 200, entrouNoEstado: dia + 'T10:00:00.000Z' });
    await fat('Cliente Fictício Recente', '2028-02-19');
    let t = await hoje();
    ok(/Nada por faturar\./.test(t) && /1 fatura por receber, nenhuma atrasada/.test(t), 'N: com uma fatura de há 18 dias, diz que falta recebê-la', t);
    for (let i = 0; i < 4; i++) await fat(`Cliente Fictício Atrasado ${i}`, `2028-01-0${i + 1}`);
    for (let i = 0; i < 4; i++) await pedido(`Cliente Fictício Por Faturar ${i}`, { estado: 'por_faturar' });
    await pedido('Cliente Fictício A Corrigir', { estado: 'em_execucao', relatorioDevolvido: { ri: 'x', motivo: 'faltam as horas', em: DIA + 'T10:00:00.000Z', por: 'Escritório Teste' } });
    t = await hoje();
    ok(/5 faturas por receber, 4 atrasadas/.test(t) && /Ver todos \(9\)/.test(t) && await texto(p, '#hsFatCount') === '9', 'N: diz quantas estão por receber e quantas atrasadas', t);
    const naTabela = () => p.evaluate(() => [...document.querySelectorAll('#tabela .tb-r')].map((r) => r.textContent).join('|'));
    await p.locator('#hsFat button', { hasText: 'Ver todos' }).click(); await p.waitForSelector('#tabela .tb-r'); await espera(300);
    let l = await naTabela();
    ok(await p.locator('#tabela .tb-r').count() === 9 && !/Recente/.test(l) && /A Corrigir/.test(l) && /Atrasado 3/.test(l), 'N: «Ver todos» abre as 9 que contou', [await p.locator('#tabela .tb-r').count(), l.slice(0, 400)]);
    await vista(p, '#hoje'); await p.click('#hsReceber'); await p.waitForSelector('#tabela .tb-r'); await espera(300); l = await naTabela();
    ok(await p.locator('#tabela .tb-r').count() === 5 && /Recente/.test(l), 'N: e o que falta receber abre as 5 faturas', [await p.locator('#tabela .tb-r').count(), l.slice(0, 300)]);
  });

  ok(p.context().erros.length === 0, 'sem erros de JavaScript', p.context().erros);
  await fim();
} catch (e) { await rebentou(e); }
