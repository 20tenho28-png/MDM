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
   O relógio da página está fixo numa quarta-feira às 11:00.
   Uso: node website/tests/registo-escritorio-casos.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, CONTAS, PED, ok, bd, fim, rebentou, stub } from './registo/comum.mjs';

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
  p.on('dialog', (d) => { p.dialogos.push(d.message()); d.accept().catch(() => {}); });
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
    try { await fn(); } catch (e) {
      ok(false, `${nome}: parou a meio`, String(e.message).split('\n')[0]);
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
    await t.evaluate(() => { document.getElementById('riMaq').value = '1'; [...document.querySelectorAll('#riAjuda button')].find((b) => /manutenção AC/.test(b.textContent)).click(); });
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
      ok(await t.inputValue('#riIni-texto') === '11:10' && await t.inputValue('#riFim-texto') === '11', 'G: guardar não repõe «Das» e «às»', [await t.inputValue('#riIni-texto'), await t.inputValue('#riFim-texto')]);
    } else ok(false, 'G: «Das» e «às» estão à vista');
    // Fechar e abrir outra vez não traz restos do que ficou por escrever.
    await t.fill('#ri-hora-2-texto', '7'); await t.evaluate(() => document.getElementById('riFechar').click()); await espera(300);
    await t.locator(`#hjFila .td-c[data-marc="${mG}"] button`).filter({ hasText: 'Continuar' }).first().tap(); await t.waitForSelector('#ri-hora-2-texto'); await espera(200);
    ok(await t.inputValue('#ri-hora-2-texto') === '', 'G: ao abrir outra vez não vem o que se deitou fora', await t.inputValue('#ri-hora-2-texto'));
    ok(t.context().erros.length === 0, 'G: sem erros de JavaScript no telemóvel', t.context().erros);
  });

  ok(p.context().erros.length === 0, 'sem erros de JavaScript', p.context().erros);
  await fim();
} catch (e) { await rebentou(e); }
