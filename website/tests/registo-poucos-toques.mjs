/* Registo: poucos toques, sem diálogos e sem ir a outro ecrã à procura (o teste da secretária cansada, pedido do dono de
   06/12/2026). Cada caso conduz a página como a pessoa certa (escritório ou técnico), conta os toques (toca) e as teclas
   (escreve) e verifica que chega ao destino (por exemplo a folha de obra aberta, do pedido certo) com o número de toques
   do plano ou menos, e sem diálogos do browser, salvo no caso que é mesmo sobre o aviso.
   O relógio do browser fica parado (page.clock.setFixedTime) num dia útil às 10:05 (o próximo dia útil a contar de hoje),
   e num domingo para a agenda ao fim de semana. Os dados são inventados e acrescentados aqui à semente.
   Casos, com os toques do plano:
   - S1 Hoje: «Folha de obra» em cada visita de hoje abre a folha da visita (executante e dia da marcação): 1 toque.
     A obra também diz a hora («14:00 · Obra»).
   - S7 Fechar uma folha só vista não pergunta nada (0 diálogos); com uma alteração, o aviso continua (1 diálogo).
   - S1 Na ficha, a folha vem logo a seguir à próxima ação e vê-se sem deslizar em 1366x768; com a visita daqui a dois
     dias não há «Fechar o trabalho» à vista.
   - S2 Agenda na barra do modo simples e «Folha» no cartão da grelha: 2 toques (Agenda, Folha), sem relatório escrito.
   - O escritório não cria relatórios sem querer: no detalhe, a ação principal é a folha e «Começar o relatório» pergunta
     na própria página antes de escrever.
   - A grelha mostra o domingo quando hoje é domingo (e a visita marcada para esse domingo).
   - S5 Marcar a visita numa sugestão: 1 toque; o aviso oferece «Avisar o cliente» (abre o WhatsApp com o número, sem
     texto: o texto para clientes é do dono) e «Desfazer».
   - S8 Uma mudança de estado tem «Desfazer» no aviso: 1 toque volta ao estado anterior.
   - S3 Pedidos: a pesquisa já tem o foco no computador e cada linha com visita tem «Folha»: 1 toque mais escrever.
   - A Tabela mostra a próxima ação inteira no title da célula.
   - Pesquisa por telefone sem espaços (e com +351), e um pedido fechado encontrado abre-se com 1 toque.
   - T1 Técnico: na folha (só para ler), o aviso «Só para ler» com os trabalhos, as observações e o executante está no
     cimo, à vista, a 16 px: abrir e fechar, 2 toques. («Folha: por preparar» no cartão espera pela decisão do dono sobre
     o que o técnico vê.)
   - S6 Faturar: «Preparar a folha» em Hoje abre a folha já preenchida a partir do RI (horas, material, dia, técnico, «Veio
     do RI»), e «Registar fatura» traz o valor da folha e avisa do RI por assinar: 6 toques ou menos, sem abrir o RI.
   - T2 Chegada às 19:49 numa instalação de um dia: «Cheguei», «Começar», «Preencher horas» sem erro: 3 toques.
   Uso: node website/tests/registo-poucos-toques.mjs (ou website/tests/registo/correr.sh). */
import { aparelho, stub, BASE, entra, ok, fim, rebentou, espera, ateQue, prepara, bd, CONTAS, PED, ANO, contaPassos, zeraPassos, toca, escreve, semDialogos } from './registo/comum.mjs';

const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const dow = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();
const segunda = (iso) => soma(iso, -((dow(iso) + 6) % 7));
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const pedido = async (id) => (await bd.json(`select dados from public.pedidos where id = '${id}'`))[0].dados;
const HA = (dia, hh) => `public.ag_hora('${dia}', '${hh}')`;
const instante = async (dia, hh) => (await bd.sql(`select to_char(${HA(dia, hh)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)).trim();
const TRAV = /[\u2014\u2013]/;

// Um aparelho com o relógio parado e a pessoa já dentro, com os passos a contar.
async function entrar(conta, quando, disp = {}, simples = true) {
  const ctx = await aparelho({ ...disp, antes: simples ? undefined : () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date(quando));
  await page.goto(`${BASE}/registo/index.html`);
  contaPassos(page);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  await espera(400);
  zeraPassos(page);
  return { ctx, page };
}
const hoje = async (page) => { await page.evaluate(() => { location.hash = '#hoje'; }); await espera(400); };
const folhaAberta = (page) => page.evaluate(() => !document.getElementById('folhaWrap').hidden);
const fechaFolhaJa = async (page) => { page.once('dialog', () => {}); await page.evaluate(() => { if (!document.getElementById('folhaWrap').hidden) document.getElementById('folhaFechar').click(); }); await espera(250); };
const fechaFicha = async (page) => { await page.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); }); await espera(250); };
const nRis = async (id) => ((await pedido(id)).ris || []).length;
const marcEstado = async (id) => (await bd.sql(`select estado from public.marcacoes where id = ${id}`)).trim();
const visivel = (page, sel) => page.locator(sel).locator('visible=true').count().then((n) => n > 0);

try {
  await prepara('registo-poucos-toques');
  stub.validade = 10 * 86400; // o relógio do browser fica parado noutro dia: a sessão não pode expirar por isso
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":159,"ultimaFolhaAno":${ANO}}')`);
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  // O dia dos testes: o próximo dia útil (segunda a sexta) a contar de hoje, e o domingo antes dessa semana.
  let DIA = hojeLx(); while (dow(DIA) === 0 || dow(DIA) === 6) DIA = soma(DIA, 1);
  const DOM = soma(segunda(DIA), -1);
  const FUT = (await bd.sql(`select to_char(d, 'YYYY-MM-DD') from generate_series('${DIA}'::date + 2, '${DIA}'::date + 20, interval '1 day') d
    where public.ag_util(d::date, public.ag_cfg()) order by d limit 1`)).trim();
  const DM = DIA.slice(8, 10) + '/' + DIA.slice(5, 7);
  const poe = (p, extra) => bd.sql(`update public.pedidos set dados = dados || $j$${JSON.stringify(extra)}$j$::jsonb where id = '${p}'`);
  const marca = async (p, tipo, ini, fimM) => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${p}', '${tipo}', array['${TEC}']::uuid[], ${ini}, ${fimM}, 'marcada', 'escritorio') returning id`)).trim().split('\n')[0]);
  const P1 = PED(1), P2 = PED(2), P3 = PED(3), P4 = PED(4), P5 = PED(5), P6 = PED(6);
  // Uma reparação às 10:00 e uma instalação de um dia às 14:00, hoje; uma visita daqui a dois dias úteis; uma manutenção ao domingo.
  await poe(P2, { estado: 'visita_marcada', dataVisita: DIA, horaVisita: '10:00' });
  const mRep = await marca(P2, 'reparacao', HA(DIA, '10:00'), HA(DIA, '11:00'));
  const mObra = await marca(P4, 'instalacao', HA(DIA, '14:00'), HA(DIA, '17:00'));
  await poe(P3, { estado: 'visita_marcada', dataVisita: FUT, horaVisita: '10:00' });
  const mFut = await marca(P3, 'visita', HA(FUT, '10:00'), HA(FUT, '11:00'));
  const mDom = await marca(P5, 'manutencao', HA(DOM, '11:00'), HA(DOM, '12:00'));
  // A instalação já tem a folha preparada pelo escritório (sem preços: o técnico lê-a).
  await poe(P4, { folha: { num: `160/${ANO}`, estado: 'aberta', fatura: '', emissao: DIA, cliente: 'Condomínio Fictício Delta', morada: 'Rua Inventada 4', refInterna: P4,
    pedidoPor: 'Contacto 4', local: 'Lisboa', instalacao: '', pat: '', orcamento: '', dataExecucao: DIA, trabalhos: 'Execução dos seguintes trabalhos de teste:\n- Montar aparelho inventado',
    observacoes: 'Levar escadote', executante: 'Técnico Teste', tipo: '', tipoOutro: '', taxaDeslocacao: true, linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 3, custo: 25, venda: null }],
    guardadaEm: new Date().toISOString() } });
  // Um trabalho por faturar com o RI do técnico (1:15 h e um material inventado), sem folha e sem a assinatura do cliente.
  const vazias = (n, o) => Array.from({ length: n }, () => ({ ...o }));
  const riP1 = { id: 'riUx1', grupo: 'riUx1', num: '', numProv: false, pag: '1', de: '1', dataInicio: DIA, tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '',
    cliente: 'Cliente Fictício Alfa', morada: 'Rua Inventada 1', contacto: '900 000 001', tipo: {}, tipoOutro: '',
    linhas: [{ desc: '', tec: 'Técnico Teste', data: DIA, ini: '10:00', fim: '11:15' }].concat(vazias(9, { desc: '', tec: '', data: '', ini: '', fim: '' })), horasNormais: '', horasExtras: '',
    materiais: [{ desc: 'Condensador fictício', adq: true, stk: false, cli: false, qtd: '1', vun: '', vtot: '' }].concat(vazias(11, { desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })),
    orcSim: false, orcNao: false, orcNum: '', obs: ['Trocado o condensador fictício', '', '', '', '', ''], taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
    concluidaNao: false, concluidaSim: true, assTec: '', cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: 'Pedido de teste n.º 1', equip: [], guardadoEm: new Date().toISOString() };
  await poe(P1, { estado: 'por_faturar', valor: 100, ris: [riP1] });
  const AS_1005 = await instante(DIA, '10:05');
  // Um pedido por marcar (visita), para marcar numa sugestão e avisar o cliente.
  const P7 = `PED0007_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${P7}', dados || '{"cliente":"Cliente Fictício Eta","contacto":"900 000 007","estado":"visita_por_marcar","tipo":"reparacao","localidade":"Rua Inventada 7, 1000-007 Lisboa"}'::jsonb, 1, now(), atualizado_por
    from public.pedidos where id = '${P2}'`);

  // ---------- S1 Hoje: a folha de uma visita num toque ----------
  const E = await entrar(CONTAS.escritorio, AS_1005, { largura: 1366, altura: 768 });
  await hoje(E.page);
  await E.page.waitForSelector('#hjVis .hj-l', { timeout: 8000 });
  const linhasVis = await E.page.$$eval('#hjVis .hj-l', (ls) => ls.map((l) => l.innerText.replace(/\s+/g, ' ').trim()));
  ok(linhasVis.some((t) => /^14:00 · Obra · Condomínio Fictício Delta/.test(t)), 'S1: a obra de hoje diz a hora («14:00 · Obra · cliente»)', linhasVis);
  ok(await E.page.locator('#hjVis .hj-l').filter({ hasText: '10:00' }).locator('.hj-folha').count() === 1, 'S1: a visita das 10:00 tem «Folha de obra» à vista', linhasVis);
  await toca(E.page, '#hjVis .hj-l:has-text("10:00 · Cliente Fictício Beta") .hj-folha');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  const f1 = await E.page.evaluate(() => ({ tit: document.getElementById('folhaBarTitulo').textContent,
    exec: document.querySelector('#folha input[aria-label="Executante"]').value, data: document.getElementById('f-dataExecucao').value }));
  ok(/Cliente Fictício Beta/.test(f1.tit) && f1.exec === 'Técnico Teste' && f1.data === DIA, 'S1: abre a folha do pedido certo, com o técnico e o dia da visita', f1);
  ok(E.page.__toques === 1, 'S1: Hoje até à folha de obra: 1 toque', E.page.__toques);

  // ---------- S7 Fechar a folha só vista não pergunta nada; com alterações, o aviso continua ----------
  zeraPassos(E.page);
  await toca(E.page, '#folhaFechar');
  await espera(250);
  ok(!(await folhaAberta(E.page)) && semDialogos(E.page), 'S7: fechar uma folha nova só vista fecha sem diálogo', E.page.__dialogos);
  ok(((await pedido(P2)).folha || null) === null, 'S7: e não grava nada');
  await toca(E.page, '#hjVis .hj-l:has-text("10:00 · Cliente Fictício Beta") .hj-folha');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  await escreve(E.page, '#folha textarea[aria-label="Observações"]', 'Levar escadote');
  zeraPassos(E.page);
  await toca(E.page, '#folhaFechar');
  await espera(250);
  ok(E.page.__dialogos.length === 1 && /alterações por guardar/.test(E.page.__dialogos[0]), 'S7: com uma alteração, fechar avisa (o aviso verdadeiro fica)', E.page.__dialogos);
  await fechaFolhaJa(E.page);

  // ---------- S1 Na ficha: a folha logo a seguir à próxima ação, à vista sem deslizar ----------
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P2);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .acao', { timeout: 6000 });
  await espera(300);
  const fb = await E.page.evaluate(() => {
    const blocos = [...document.querySelectorAll('#sheetBody > *')];
    const iAcao = blocos.findIndex((b) => b.classList.contains('acao') && !b.classList.contains('folha-bloco') && !b.classList.contains('fechar-t'));
    const iFolha = blocos.findIndex((b) => b.classList.contains('folha-bloco'));
    const f = blocos[iFolha], bt = f && f.querySelector('button'), r = bt && bt.getBoundingClientRect();
    return { iAcao, iFolha, entre: blocos.slice(iAcao + 1, iFolha).map((b) => b.className), tit: f ? f.querySelector('.what').textContent : '', fundo: r ? r.bottom : 9999, alto: window.innerHeight };
  });
  ok(fb.iFolha > fb.iAcao && fb.entre.every((c) => /contacto-rapido/.test(c)), 'S1: na ficha, a folha vem logo a seguir à próxima ação (só os contactos pelo meio)', fb);
  ok(/Visita hoje às 10:00 · Folha de obra/.test(fb.tit), 'S1: o título da folha diz a visita de hoje', fb.tit);
  ok(fb.fundo <= fb.alto, 'S1: o botão da folha vê-se sem deslizar em 1366x768', fb);
  zeraPassos(E.page);
  await toca(E.page, '#sheetBody .folha-bloco button');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  ok(E.page.__toques === 1, 'S1: da ficha até à folha: 1 toque');
  await fechaFolhaJa(E.page);
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P3);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .acao', { timeout: 6000 });
  await espera(300);
  ok(!(await visivel(E.page, '#btnFecharT')), 'S5: com a visita daqui a dois dias, a ficha não tem «Fechar o trabalho» à vista');
  await fechaFicha(E.page);
  ok(semDialogos(E.page), 'S1: sem diálogos', E.page.__dialogos);

  // ---------- S2 Agenda na barra do modo simples, «Folha» no cartão: 2 toques, sem relatório ----------
  await hoje(E.page);
  ok(await E.page.evaluate(() => document.documentElement.classList.contains('simples')), 'S2: o escritório está no modo simples');
  ok(await visivel(E.page, '#rail-agenda'), 'S2: a Agenda está na barra do modo simples');
  const ris2 = await nRis(P2);
  zeraPassos(E.page);
  await toca(E.page, '#rail-agenda');
  await E.page.waitForSelector(`#agSemana .ag-c[data-id="${mRep}"] .ag-folha`, { timeout: 8000 });
  await toca(E.page, `#agSemana .ag-c[data-id="${mRep}"] .ag-folha`);
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  const f2 = await E.page.evaluate(() => ({ tit: document.getElementById('folhaBarTitulo').textContent, exec: document.querySelector('#folha input[aria-label="Executante"]').value }));
  ok(/Cliente Fictício Beta/.test(f2.tit) && f2.exec === 'Técnico Teste', 'S2: o cartão da agenda abre a folha da visita, com o técnico', f2);
  ok(E.page.__toques === 2, 'S2: Hoje, Agenda, folha: 2 toques', E.page.__toques);
  await fechaFolhaJa(E.page);
  await espera(400);
  ok(await nRis(P2) === ris2 && (await marcEstado(mRep)) === 'marcada', 'S2: abrir a folha não escreve relatório nem muda a marcação');

  // ---------- S5 Marcar numa sugestão: 1 toque, e «Avisar o cliente» abre o WhatsApp com o número, sem enviar nada ----------
  await E.page.evaluate(() => { window.__abertos = []; window.open = (u) => { window.__abertos.push(String(u)); return { opener: null }; }; });
  await E.page.click('#agPor .sg:has-text("Cliente Fictício Eta") button:has-text("Sugerir")');
  await E.page.waitForSelector('#agPor .ag-s', { timeout: 6000 });
  zeraPassos(E.page);
  const nM5 = Number((await bd.sql(`select count(*) from public.marcacoes where pedido_id = '${P7}'`)).trim());
  await toca(E.page, '#agPor .ag-s');
  await ateQue(async () => Number((await bd.sql(`select count(*) from public.marcacoes where pedido_id = '${P7}'`)).trim()) > nM5, 6000);
  await E.page.waitForSelector('#toast:not([hidden]) button:has-text("Avisar o cliente")', { timeout: 6000 });
  const t5 = await E.page.$eval('#toast', (x) => x.innerText);
  ok(/^Marcado: /.test(t5) && /Avisar o cliente/.test(t5) && /Desfazer/.test(t5), 'S5: depois de marcar, o aviso tem «Avisar o cliente» e «Desfazer»', t5);
  ok(E.page.__toques === 1, 'S5: marcar numa sugestão: 1 toque', E.page.__toques);
  await toca(E.page, '#toast button:has-text("Avisar o cliente")');
  const ab5 = await E.page.evaluate(() => window.__abertos);
  ok(ab5.length === 1 && ab5[0] === 'https://wa.me/351900000007', 'S5: «Avisar o cliente» abre a conversa do WhatsApp com o número, sem texto e sem enviar nada', ab5);
  ok(semDialogos(E.page), 'S5: sem diálogos', E.page.__dialogos);

  // ---------- O escritório não cria relatórios sem querer ----------
  await E.page.click(`#agSemana .ag-c[data-id="${mRep}"] .ag-cb`);
  await E.page.waitForSelector('#agDet .ag-det', { timeout: 5000 });
  const bts = await E.page.$$eval('#agDet .sg-b > button.btn', (xs) => xs.map((x) => ({ t: x.textContent.trim(), cheio: !x.classList.contains('btn-ghost') })));
  ok(bts.length && bts[0].t === 'Folha de obra' && bts[0].cheio, 'S2: no detalhe, a ação principal do escritório é a folha de obra', bts);
  ok(!bts.some((b) => b.t === 'Começar'), 'S2: «Começar» já não está à vista para o escritório', bts);
  await E.page.click('#agDet .sg-b .mais-b');
  await E.page.click('[role="menuitem"]:has-text("Começar o relatório")');
  await E.page.waitForSelector('#agDet .ag-conf-ri', { timeout: 4000 });
  const conf = await E.page.$eval('#agDet .ag-conf-ri', (x) => x.innerText);
  ok(/relatório de intervenção/.test(conf) && /Em curso/.test(conf), 'S2: «Começar o relatório» pergunta na página antes de escrever', conf);
  await E.page.click('#agDet .ag-conf-ri button:has-text("Cancelar")');
  await espera(500);
  ok(await nRis(P2) === ris2 && (await marcEstado(mRep)) === 'marcada' && await E.page.$('#agDet .ag-conf-ri') === null, 'S2: cancelar não escreve nada');
  ok(semDialogos(E.page), 'S2: sem diálogos', E.page.__dialogos);

  // ---------- S3 Pedidos: foco na pesquisa e «Folha» na linha ----------
  await E.page.click('#rail-gerir');
  await espera(500);
  ok(await E.page.evaluate(() => document.activeElement && document.activeElement.id === 'q'), 'S3: no computador, abrir Pedidos põe o foco na pesquisa');
  zeraPassos(E.page);
  await escreve(E.page, '#q', 'beta');
  await espera(400);
  // Em qualquer letra e largura, o «Folha» de cada linha tem de ficar à vista dentro da célula (a célula corta o que passa).
  // Com uma letra mais larga (a DejaVu Sans dos servidores Linux, que já tapou o botão nos testes do GitHub), também.
  const largas = await E.page.addStyleTag({ content: '.tb *{font-family:"DejaVu Sans",sans-serif !important}' });
  await espera(200);
  const tapadosLarga = await E.page.evaluate(() => [...document.querySelectorAll('.tb .tb-folha')].filter(b => b.offsetParent).filter(b => {
    const q = b.getBoundingClientRect(), el = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return !(el && b.contains(el)) || q.right > b.closest('td').getBoundingClientRect().right + 0.5;
  }).length);
  await largas.evaluate((n) => n.remove());
  await espera(200);
  ok(tapadosLarga === 0, 'S3: com uma letra mais larga, o «Folha» da linha continua inteiro e à vista', tapadosLarga);
  const tapados = await E.page.evaluate(() => [...document.querySelectorAll('.tb .tb-folha')].filter(b => b.offsetParent).filter(b => {
    const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, el = document.elementFromPoint(x, y);
    const cel = b.closest('td').getBoundingClientRect();
    return !(el && b.contains(el)) || q.right > cel.right + 0.5;
  }).length);
  ok(tapados === 0, 'S3: o «Folha» da linha fica à vista na célula do cliente, sem nada por cima', tapados);
  await toca(E.page, '.tb-folha');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  const f3 = await E.page.evaluate(() => ({ tit: document.getElementById('folhaBarTitulo').textContent, exec: document.querySelector('#folha input[aria-label="Executante"]').value,
    ficha: !document.getElementById('sheetWrap').hidden }));
  ok(/Cliente Fictício Beta/.test(f3.tit) && f3.exec === 'Técnico Teste' && !f3.ficha, 'S3: «Folha» na linha abre a folha da visita, sem abrir a ficha', f3);
  ok(E.page.__toques === 1 && E.page.__teclas === 4, 'S3: 1 toque e 4 letras', [E.page.__toques, E.page.__teclas]);
  await fechaFolhaJa(E.page);
  ok(await E.page.locator('.tb-folha').locator('visible=true').count() === 1, 'S3: só as linhas com visita têm «Folha»');

  const tit = await E.page.$$eval('#tbWrap td[title], .tb td[title]', (xs) => xs.map((x) => x.title));
  ok(tit.includes('Ligar ao cliente de teste'), 'Tabela: a próxima ação inteira lê-se no title da célula, sem abrir o pedido', tit);
  // ---------- Pesquisa: telefone sem espaços, com +351, e os pedidos fechados ----------
  const conta = () => E.page.$eval('#listaCount', (x) => x.textContent.trim());
  await escreve(E.page, '#q', '900000002'); await espera(400);
  ok(await conta() === '1 pedido', 'Pesquisa: «900000002» encontra o pedido do 900 000 002', await conta());
  await escreve(E.page, '#q', '+351900000002'); await espera(400);
  ok(await conta() === '1 pedido', 'Pesquisa: «+351900000002» também', await conta());
  await escreve(E.page, '#q', 'zeta'); await espera(400);
  const vz = await E.page.locator('.vazio-fechados').locator('visible=true').first().textContent().catch(() => '');
  ok(/1 pedido fechado/.test(vz) && /Cliente Fictício Zeta/.test(vz), 'Pesquisa: sem pedidos abertos, diz que há um fechado', vz);
  zeraPassos(E.page);
  await toca(E.page, '.vazio-fechados');
  await E.page.waitForSelector('#sheetWrap:not([hidden])', { timeout: 5000 });
  ok(/Cliente Fictício Zeta/.test(await E.page.$eval('#sheetTitle', (x) => x.textContent)) && E.page.__toques === 1, 'Pesquisa: o pedido fechado abre-se com 1 toque');
  await fechaFicha(E.page);
  await escreve(E.page, '#q', '');
  ok(semDialogos(E.page), 'Pesquisa: sem diálogos', E.page.__dialogos);

  // ---------- S6 Faturar a partir do RI: Hoje, folha preenchida, fatura com o valor da folha ----------
  await hoje(E.page);
  await E.page.waitForSelector('#hsFat .hj-l', { timeout: 6000 });
  const lf = E.page.locator('#hsFat .hj-l', { hasText: 'Cliente Fictício Alfa' });
  const lfT = await lf.innerText();
  ok(/RI por assinar/.test(lfT) && /Preparar a folha/.test(lfT), 'S6: a linha por faturar diz que o RI está por assinar e o botão é «Preparar a folha»', lfT);
  zeraPassos(E.page);
  let riAbriu = false;
  await E.page.exposeFunction('__riAbriu', () => { riAbriu = true; });
  await E.page.evaluate(() => { new MutationObserver(() => { if (!document.getElementById('riWrap').hidden) window.__riAbriu(); }).observe(document.getElementById('riWrap'), { attributes: true }); });
  await toca(E.page, '#hsFat .hj-l:has-text("Cliente Fictício Alfa") button:has-text("Preparar a folha")');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  await espera(300);
  const f6 = await E.page.evaluate(() => {
    const linhas = [...document.querySelectorAll('#folha tr[data-g]')].map((tr) => ({ g: tr.dataset.g, desc: (tr.querySelector('input[aria-label="Designação"]') || {}).value,
      qtd: (tr.querySelector('input[aria-label="Quantidade"]') || {}).value }));
    return { linhas, exec: document.querySelector('#folha input[aria-label="Executante"]').value, data: document.getElementById('f-dataExecucao').value,
      trab: document.querySelector('#folha textarea[aria-label="Trabalhos"]').value, bar: document.getElementById('folhaBarEstado').textContent };
  });
  ok(f6.linhas.some((l) => l.g === 'mo' && l.qtd === '1,25'), 'S6: a mão de obra vem do RI (1,25 h)', f6.linhas);
  ok(f6.linhas.some((l) => l.g === 'mat' && /Condensador fictício/.test(l.desc) && l.qtd === '1'), 'S6: o material vem do RI, sem preço', f6.linhas);
  ok(f6.exec === 'Técnico Teste' && f6.data === DIA, 'S6: o executante e o dia de execução vêm do RI', f6);
  ok(/Trocado o condensador fictício/.test(f6.trab), 'S6: os trabalhos levam o que foi feito', f6.trab);
  ok(/Veio do RI/.test(f6.bar), 'S6: a barra diz que veio do RI', f6.bar);
  await escreve(E.page, '#folha tr[data-g="mat"] input[aria-label="Preço unitário"]', '50');
  await toca(E.page, '#folhaGuardar');
  const g6 = await ateQue(async () => { const d = await pedido(P1); return d.folha && d.folha.guardadaEm ? d : null; }, 8000);
  ok(g6 && g6.folha.totalDebito > 0, 'S6: «Guardar» grava a folha com o total', g6 && g6.folha);
  await toca(E.page, '#folhaFechar');
  await espera(400);
  await E.page.waitForSelector('#hsFat .hj-l:has-text("Cliente Fictício Alfa") button:has-text("Registar fatura")', { timeout: 6000 });
  await toca(E.page, '#hsFat .hj-l:has-text("Cliente Fictício Alfa") button:has-text("Registar fatura")');
  await E.page.waitForSelector('#t-fat-v', { timeout: 5000 });
  const v6 = await E.page.$eval('#t-fat-v', (x) => x.value);
  ok(g6 && v6 === String(g6.folha.totalDebito).replace('.', ','), 'S6: «Registar fatura» traz o valor da folha', [v6, g6 && g6.folha.totalDebito]);
  ok(/Da folha/.test(await E.page.$eval('#sheetBody', (x) => x.innerText)), 'S6: e diz de onde veio o valor');
  const nota6 = await E.page.$eval('#t-fat-nota', (x) => x.textContent).catch(() => '');
  ok(/ainda não assinou o RI/.test(nota6), 'S6: avisa, sem bloquear, que o cliente ainda não assinou o RI', nota6);
  await escreve(E.page, '#t-fat-n', 'FT 9/TESTE');
  await toca(E.page, '#t-ok');
  const d6 = await ateQue(async () => { const d = await pedido(P1); return d.estado === 'faturado' ? d : null; }, 8000);
  ok(d6 && d6.fatura === 'FT 9/TESTE' && g6 && d6.valorFatura === g6.folha.totalDebito, 'S6: a fatura fica registada com o valor da folha', d6 && [d6.fatura, d6.valorFatura]);
  ok(E.page.__toques <= 6, 'S6: do Hoje à fatura registada: 6 toques ou menos', E.page.__toques);
  ok(!riAbriu, 'S6: sem abrir o RI (nada a ir ver a outro ecrã)');
  ok(semDialogos(E.page), 'S6: sem diálogos', E.page.__dialogos);

  // ---------- S8 Uma mudança de estado tem «Desfazer» no aviso: 1 toque para voltar atrás ----------
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P3);
  await E.page.waitForSelector('#sheetWrap:not([hidden]) .passo-bar .trans > button.btn', { timeout: 6000 });
  await E.page.click('#sheetBody .passo-bar .trans > button.btn >> nth=0');
  await E.page.waitForSelector('#t-ok', { timeout: 5000 });
  await E.page.click('#t-ok');
  const d8 = await ateQue(async () => { const d = await pedido(P3); return d.estado !== 'visita_marcada' ? d : null; }, 8000);
  ok(d8, 'S8: a mudança de estado grava', d8 && d8.estado);
  zeraPassos(E.page);
  await toca(E.page, '#toast button:has-text("Desfazer")');
  const d8b = await ateQue(async () => { const d = await pedido(P3); return d.estado === 'visita_marcada' ? d : null; }, 8000);
  ok(d8b && /^Desfeito: voltou a Visita marcada/.test(d8b.historico.slice(-1)[0].texto), 'S8: «Desfazer» volta ao estado anterior, com uma linha no histórico', d8b && d8b.historico.slice(-1)[0]);
  ok(E.page.__toques === 1 && semDialogos(E.page), 'S8: 1 toque, sem diálogos', [E.page.__toques, E.page.__dialogos]);
  await fechaFicha(E.page);
  ok(!TRAV.test(await E.page.evaluate(() => document.body.innerText)), 'sem travessões no que se vê');
  ok(E.ctx.erros.length === 0, 'escritório: nenhum erro de JavaScript', E.ctx.erros);
  await E.ctx.close();

  // ---------- Agenda ao domingo: a coluna aparece com a visita desse dia ----------
  const D = await entrar(CONTAS.escritorio, await instante(DOM, '10:05'), { largura: 1366, altura: 768 });
  await D.page.click('#rail-agenda');
  await D.page.waitForSelector('#agSemana .ag-grid', { timeout: 8000 });
  await espera(400);
  ok(await D.page.$(`#agSemana .ag-c[data-id="${mDom}"]`) !== null, 'Agenda: ao domingo, a grelha mostra o domingo e a visita desse dia');
  ok(D.ctx.erros.length === 0, 'domingo: nenhum erro de JavaScript', D.ctx.erros);
  await D.ctx.close();

  // ---------- T1 Técnico: a folha por preparar não abre em branco; com folha, o aviso no cimo ----------
  const T = await entrar(CONTAS.tecnico, AS_1005, { largura: 820, altura: 1180, tatil: true });
  await hoje(T.page);
  await T.page.waitForSelector('#hjFila .td-hoje .td-c', { timeout: 8000 });
  const cDelta = T.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Condomínio Fictício Delta' });
  zeraPassos(T.page);
  await cDelta.locator('.td-b button:has-text("Folha de obra")').click(); T.page.__toques++;
  await T.page.waitForSelector('#folhaWrap:not([hidden]) #folha', { timeout: 6000 });
  await espera(300);
  const av = await T.page.evaluate(() => { const a = document.querySelector('#folhaWrap .f-aviso-topo'); if (!a) return null; const r = a.getBoundingClientRect();
    return { y: r.y, h: r.height, px: parseFloat(getComputedStyle(a).fontSize), t: a.innerText }; });
  ok(av && av.y >= 0 && av.y < 900 && av.h > 0 && av.px >= 16, 'T1: o aviso «Só para ler» está no cimo da folha, à vista, a 16 px', av);
  ok(av && /Só para ler/.test(av.t) && /Montar aparelho inventado/.test(av.t) && /Técnico Teste/.test(av.t), 'T1: com os trabalhos e o executante', av && av.t);
  await toca(T.page, '#folhaFechar');
  ok(T.page.__toques === 2 && semDialogos(T.page), 'T1: abrir e fechar a folha: 2 toques, sem diálogos', [T.page.__toques, T.page.__dialogos]);
  ok(T.ctx.erros.length === 0, 'técnico: nenhum erro de JavaScript', T.ctx.erros);
  await T.ctx.close();

  // ---------- T2 Chegada às 19:49 numa instalação de um dia: «Preencher horas» aceita ----------
  const T2 = await entrar(CONTAS.tecnico, await instante(DIA, '19:49'), { largura: 820, altura: 1180, tatil: true });
  await hoje(T2.page);
  await T2.page.waitForSelector('#hjFila .td-hoje .td-c', { timeout: 8000 });
  const c2 = () => T2.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Condomínio Fictício Delta' });
  zeraPassos(T2.page);
  await c2().locator('.td-b button:has-text("Cheguei")').click(); T2.page.__toques++;
  await ateQue(async () => /Chegou/.test(await c2().innerText()), 6000);
  await c2().locator('.td-b button:has-text("Começar")').click(); T2.page.__toques++;
  await T2.page.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  await espera(300);
  await toca(T2.page, '#riAjuda button:has-text("Preencher horas")');
  await espera(300);
  const h2 = await T2.page.evaluate(() => ({ das: document.getElementById('riIni').value, as: document.getElementById('riFim').value,
    linha: [...document.querySelectorAll('#riPg .ri-tp')].slice(0, 2).map((x) => x.textContent), toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent }));
  ok(h2.das === '19:45' && h2.as > '19:45', 'T2: «Das» é a chegada (19:45) e «às» fica depois', h2);
  ok(h2.linha[0] === '19:45' && h2.linha[1] > '19:45' && !/antes do início|Escolhe/.test(h2.toast), 'T2: «Preencher horas» preenche sem erro', h2);
  ok(T2.page.__toques === 3, 'T2: Cheguei, Começar, Preencher horas: 3 toques', T2.page.__toques);
  ok(T2.ctx.erros.length === 0, 'T2: nenhum erro de JavaScript', T2.ctx.erros);
  await T2.ctx.close();

  await fim();
} catch (e) { await rebentou(e); }
