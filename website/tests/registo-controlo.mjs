/* Registo: «Controlo da semana» (Definições › «Prazos e exportar» › «Importar do Excel»), confirmado no Postgres local
   (website/tests/registo/: SQL de produção, dados inventados, stub do Supabase com RLS a sério).
   A medida da fase 1: que percentagem dos números emitidos no Excel numa semana (orçamento, folha de obra, PAT) está no
   registo com dono, próxima ação e data. Os três .xlsx são inventados (website/tests/registo/xlsx.mjs), com datas em
   três semanas, e o relógio da página é fixo (quarta-feira, 18/11/2026) para a «última semana completa» ser sempre a mesma.
   - Preparação: o Excel é importado pelo caminho da tarefa 1.2 (menos uma linha, que fica fora do registo) e, na base de
     dados, um pedido fica sem próxima ação, outro sem data da próxima ação e uma folha passa a «resolvido» (fechado: não
     precisa de próxima ação).
   - A semana de 9 a 15 de novembro: contas por tipo e total, a lista do que falta (número, cliente, o que falta) e a ação de
     cada linha; ao recuar, a semana de 2 a 8 (100 %, a verde); a semana em curso diz «em curso» e não avança mais.
   - Marcar uma linha «fora do registo» escolhe-a na lista da importação; uma linha fechada no Excel diz «fechado no Excel».
   - «Guardar a semana» escreve a chave controlo_semanal em config (uma lista, uma entrada por semana, a mesma semana
     substitui), com controlo de versão; só com rede; o histórico mostra as percentagens guardadas.
   - A mensagem «Semana guardada.» apaga-se quando se carregam ficheiros; o histórico mostra o ano (09/11/26); uma semana sem
     números emitidos não se guarda (o botão fica desligado e diz porquê); um número repetido no Excel conta uma só vez.
   - Esta parte nunca escreve em pedidos; o técnico não vê o bloco; nenhum erro de JavaScript.
   Uso: node website/tests/registo-controlo.mjs (ou website/tests/registo/correr.sh). */
import { xlsx, serie } from './registo/xlsx.mjs';
import { prepara, aparelho, abre, entra, esperaPronto, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS } from './registo/comum.mjs';

/* ---------- Os três ficheiros inventados ---------- */
const ORC = xlsx([{ nome: 'Orçamentos', linhas: [
  ['Data', 'Nº ORC', 'Cliente', 'Serviço', 'Data de Envio', 'Estado', 'Observações'],
  ['09-11-2026', '0201/2026', 'Cliente Inventado 01', 'Serviço Inventado A', '10-11-2026', 'Enviado', null],
  [serie('2026-11-10'), '0202/2026', 'Cliente Inventado 02', 'Serviço Inventado B', null, 'Enviado', null],
  ['12-11-2026', '0203/2026', 'Cliente Inventado 03', 'Serviço Inventado C', null, 'Adjudicado', null],
  ['15-11-2026', '0204/2026', 'Cliente Inventado 04', 'Serviço Inventado D', null, 'Enviado', null],
  ['05-11-2026', '0205/2026', 'Cliente Inventado 05', 'Serviço Inventado E', null, 'Enviado', null],
  ['16-11-2026', '0207/2026', 'Cliente Inventado 07', 'Serviço Inventado G', null, 'Enviado', null],
  [null, '0208/2026', 'Cliente Inventado 08', 'Serviço Inventado H', null, 'Cancelado', null],
] }]);
const FO = xlsx([{ nome: 'Folhas', linhas: [
  ['2026', 'Data', 'Nº FO', 'Cliente', 'Designação do Trabalho', 'Estado', 'Observações'],
  [null, '11-11-2026', 190, 'Cliente Inventado 11', 'Trabalho Inventado A', 'Aberta', null],
  [null, '12-11-2026', 191, 'Cliente Inventado 12', 'Trabalho Inventado B', 'Concluído', null],
  [null, '13-11-2026', 193, 'Cliente Inventado 13', 'Trabalho Inventado C', 'Fechado', null],
  [null, '05-11-2026', 192, 'Cliente Inventado 14', 'Trabalho Inventado D', 'Aberta', null],
] }]);
const PAT = xlsx([{ nome: 'PAT', linhas: [
  ['Data', 'Nº PAT', 'Cliente', 'Serviço', 'Visita', 'Estado', 'Observações'],
  ['10-11-2026', '401/2026', 'Cliente Inventado 21', 'Serviço Inventado A', null, 'Por Agendar', null],
  ['11-11-2026', '402/2026', 'Cliente Inventado 22', 'Serviço Inventado B', null, 'Visita Efectuada', null],
  ['14-11-2026', '403/2026', 'Cliente Inventado 23', 'Serviço Inventado C', null, 'Cliente suspendeu processo', null],
  ['03-11-2026', '404/2026', 'Cliente Inventado 24', 'Serviço Inventado D', null, 'Por Agendar', null],
] }]);
const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FICHEIROS = [
  { name: 'orcamentos-inventados.xlsx', mimeType: TIPO, buffer: ORC },
  { name: 'folhas-inventadas.xlsx', mimeType: TIPO, buffer: FO },
  { name: 'pat-inventados.xlsx', mimeType: TIPO, buffer: PAT },
];

// Quarta-feira, 18/11/2026, 10:00 em Lisboa (WET, UTC+0 em novembro): a semana em curso é 16 a 22, a última completa 9 a 15.
const AGORA = new Date('2026-11-18T10:00:00Z');
const antes = () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } };

const txt = (page, sel) => page.$eval(sel, (x) => x.innerText.replace(/\s+/g, ' ').trim()).catch(() => null);
const existe = (page, sel) => page.$(sel).then((x) => !!x);
const linhasCtl = (page) => page.$$eval('tr.ctl-l', (xs) => xs.map((x) => ({ tipo: x.dataset.tipo, num: x.dataset.num, sit: x.dataset.sit, texto: x.innerText.replace(/\s+/g, ' ').trim() })));
const config = async () => (await bd.json(`select valor, versao, atualizado_por from config where chave = 'controlo_semanal'`))[0] || null;
const pedidosAgora = async () => bd.json(`select id, versao, dados from pedidos order by id`);

async function paraDefinicoes(page) {
  await page.evaluate(() => { location.hash = '#prazos'; });
  await page.waitForSelector('#v-prazos', { state: 'visible' });
}
async function carregaFicheiros(page) {
  await page.setInputFiles('#impInput', FICHEIROS);
  await page.waitForSelector('#imp-conta-pat');
  await page.waitForSelector('#ctl-total', { timeout: 3000 }).catch(() => {});
}
async function irParaSemana(page, rotulo) {
  await page.waitForFunction((r) => ((document.getElementById('ctlSemana') || {}).textContent || '').indexOf(r) >= 0, rotulo, { timeout: 3000 }).catch(() => {});
}
async function entraComo(ctx, conta) {
  const page = await abre(ctx);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await esperaPronto(page);
  await page.waitForLoadState('networkidle');
  await paraDefinicoes(page);
  return page;
}

try {
  await prepara('registo-controlo');
  const ctx = await aparelho({ antes });
  await ctx.clock.setFixedTime(AGORA);
  let page = await entraComo(ctx, CONTAS.escritorio);

  // 1. Sem ficheiros não há controlo; com os ficheiros aparece por cima das listas da importação.
  ok(!(await existe(page, '#ctl')), '1: sem ficheiros carregados não há «Controlo da semana»');
  await carregaFicheiros(page);
  ok(await existe(page, '#ctl'), '1: com os ficheiros carregados aparece o «Controlo da semana»');
  ok(/Controlo da semana/.test((await txt(page, '#ctl')) || ''), '1: o bloco chama-se «Controlo da semana»');
  const antesDasListas = await page.evaluate(() => { const a = document.getElementById('ctl'), b = document.getElementById('imp-orc'); return !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
  ok(antesDasListas, '1: o controlo fica por cima das listas da importação');
  ok(await page.$eval('#impSec', (s) => s.contains(document.getElementById('ctl'))).catch(() => false), '1: está dentro do bloco «Importar do Excel»');
  ok(/9 a 15 de novembro de 2026/.test((await txt(page, '#ctlSemana')) || ''), '1: por omissão mostra a última semana completa (9 a 15 de novembro)', await txt(page, '#ctlSemana'));
  ok(!/em curso/.test((await txt(page, '#ctlSemana')) || ''), '1: a semana completa não diz «em curso»');
  ok(/1 linha sem data/.test((await txt(page, '#ctl')) || ''), '1: diz «1 linha sem data» (o orçamento 0208)', await txt(page, '#ctl'));

  // 2. Nada importado ainda: tudo «fora do registo»; marcar uma linha da lista de falta escolhe-a na importação.
  ok(/0 de 10 · 0 %/.test((await txt(page, '#ctl-total')) || ''), '2: antes de importar, 0 de 10 · 0 % (as 10 linhas da semana, fechadas incluídas)', await txt(page, '#ctl-total'));
  const fora0 = (await linhasCtl(page)).filter((l) => l.sit === 'fora');
  ok(fora0.length === 10, '2: as 10 linhas aparecem como «fora do registo»', fora0.length);
  const fechadas0 = fora0.filter((l) => /fechado no Excel/.test(l.texto)).map((l) => l.num).sort();
  ok(JSON.stringify(fechadas0) === JSON.stringify(['0203/2026', '193/2026', '403/2026']), '2: as linhas fechadas no Excel dizem «fechado no Excel» e não têm caixa', fechadas0);
  ok(await page.$$eval('tr.ctl-l[data-sit="fora"] input.ctl-ck', (xs) => xs.length) === 7, '2: as 7 linhas em curso têm a caixa de escolha');
  const caixaImp = 'tr.imp-l input.imp-ck[aria-label="Importar orçamento 0204/2026"]';
  const caixaCtl = 'tr.ctl-l[data-num="0204/2026"] input.ctl-ck';
  ok(await page.$eval(caixaCtl, (x) => x.checked).catch(() => null) === true, '2: a linha em curso vem escolhida, como na lista da importação');
  await page.click(caixaImp);
  ok(await page.$eval(caixaCtl, (x) => x.checked).catch(() => null) === false, '2: desmarcar na importação desmarca na lista do controlo');
  ok((await txt(page, '#impBtn')) === 'Importar 10 pedidos', '2: o botão da importação desce para 10', await txt(page, '#impBtn'));
  await page.click(caixaCtl);
  ok(await page.$eval(caixaImp, (x) => x.checked) === true, '2: marcar na lista do controlo escolhe-a na lista da importação');
  ok((await txt(page, '#impBtn')) === 'Importar 11 pedidos', '2: o botão da importação sobe para 11', await txt(page, '#impBtn'));
  await page.click(caixaCtl);
  ok((await txt(page, '#impBtn')) === 'Importar 10 pedidos', '2: desmarcar no controlo volta a 10 (o 0204 fica de fora)');
  const semPedidos = await pedidosAgora();
  const semente = semPedidos.length;

  // 3. Importar as 10 linhas (o 0204 fica de fora) pelo caminho da tarefa 1.2.
  await page.click('#impBtn');
  await page.waitForSelector('#impConfirma');
  await page.click('#impSim');
  const importados = await ateQue(async () => { const n = (await pedidosAgora()).length - semente; return n >= 10 ? n : null; }, 25000);
  ok(importados === 10, '3: a importação criou 10 pedidos', importados);

  // 4. Mexer na base de dados: 0202 sem próxima ação, 402 sem data da próxima ação, folha 191 resolvida e sem próxima ação.
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{proximaAcao}', '""'), versao = versao + 1 where dados->>'num' = 'ORC0202_2026'`);
  await bd.sql(`update pedidos set dados = dados - 'dataProximaAcao', versao = versao + 1 where dados->>'pat' = '402/2026'`);
  await bd.sql(`update pedidos set dados = jsonb_set(jsonb_set(dados, '{estado}', '"resolvido"'), '{proximaAcao}', 'null'), versao = versao + 1 where dados->>'folhaExcel' = '191/2026'`);
  const fixos = await pedidosAgora();
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await esperaPronto(page);
  await page.waitForLoadState('networkidle');
  await paraDefinicoes(page);
  await carregaFicheiros(page);

  // 5. A semana de 9 a 15 de novembro.
  ok(/9 a 15 de novembro de 2026/.test((await txt(page, '#ctlSemana')) || ''), '5: continua na semana de 9 a 15 de novembro');
  ok(/1 de 4 · 25 %/.test((await txt(page, '#ctl-orc')) || '') && /Orçamentos/.test((await txt(page, '#ctl-orc')) || ''), '5: orçamentos 1 de 4 · 25 %', await txt(page, '#ctl-orc'));
  ok(/2 de 3 · 67 %/.test((await txt(page, '#ctl-fo')) || '') && /Folhas de obra/.test((await txt(page, '#ctl-fo')) || ''), '5: folhas de obra 2 de 3 · 67 % (a resolvida conta como completa)', await txt(page, '#ctl-fo'));
  ok(/1 de 3 · 33 %/.test((await txt(page, '#ctl-pat')) || '') && /PAT/.test((await txt(page, '#ctl-pat')) || ''), '5: PAT 1 de 3 · 33 %', await txt(page, '#ctl-pat'));
  ok((await txt(page, '#ctl-total')) === '4 de 10 · 40 %', '5: o número da semana é 4 de 10 · 40 %', await txt(page, '#ctl-total'));
  ok(!(await page.$eval('#ctl-total', (x) => x.classList.contains('ok')).catch(() => true)), '5: abaixo de 90 % não é verde');
  const l5 = await linhasCtl(page);
  ok(l5.length === 6, '5: a lista do que falta tem 6 linhas', l5.map((l) => l.num));
  const de = (num) => l5.find((l) => l.num === num) || { texto: '', sit: '' };
  ok(de('0202/2026').sit === 'incompleto' && /Cliente Inventado 02/.test(de('0202/2026').texto) && /próxima ação/.test(de('0202/2026').texto) && !/data da próxima ação/.test(de('0202/2026').texto), '5: o 0202 está incompleto: falta a próxima ação', de('0202/2026'));
  ok(de('402/2026').sit === 'incompleto' && /Cliente Inventado 22/.test(de('402/2026').texto) && /data da próxima ação/.test(de('402/2026').texto), '5: o PAT 402 está incompleto: falta a data da próxima ação', de('402/2026'));
  ok(de('0204/2026').sit === 'fora' && /Cliente Inventado 04/.test(de('0204/2026').texto), '5: o 0204 está fora do registo');
  ok(['0203/2026', '193/2026', '403/2026'].every((n) => de(n).sit === 'fora' && /fechado no Excel/.test(de(n).texto)), '5: o 0203, a folha 193 e o PAT 403 estão fora, fechados no Excel');
  ok(!l5.some((l) => ['0201/2026', '190/2026', '191/2026', '401/2026'].includes(l.num)), '5: os completos (0201, 190, 191 resolvida, 401) não estão na lista');
  ok(await page.$eval('tr.ctl-l[data-num="0204/2026"] input.ctl-ck', (x) => x.checked).catch(() => null) === true, '5: depois de recarregar, o 0204 vem escolhido (como tudo o que está em curso)');
  ok((await txt(page, '#impBtn')) === 'Importar 1 pedido', '5: e a importação só tem esse pedido: «Importar 1 pedido»', await txt(page, '#impBtn'));
  await page.click('tr.ctl-l[data-num="0204/2026"] input.ctl-ck');
  ok(await page.$eval('tr.imp-l input.imp-ck[aria-label="Importar orçamento 0204/2026"]', (x) => !x.checked).catch(() => false) && (await txt(page, '#impBtn')) === 'Importar 0 pedidos', '5: desmarcar o 0204 no controlo tira-o da lista da importação', await txt(page, '#impBtn'));
  await page.click('tr.ctl-l[data-num="0204/2026"] input.ctl-ck');
  const ligacao = await page.$eval('tr.ctl-l[data-num="0202/2026"] a.ctl-abrir', (a) => a.getAttribute('href')).catch(() => null);
  const id0202 = (await bd.json(`select id from pedidos where dados->>'num' = 'ORC0202_2026'`))[0].id;
  ok(ligacao === '#p/' + id0202, '5: a linha incompleta tem a ligação para abrir o pedido', [ligacao, id0202]);

  // 6. Recuar uma semana: 2 a 8 de novembro, tudo completo, a verde; e avançar até à semana em curso.
  await page.click('#ctlAnt');
  await irParaSemana(page, '2 a 8 de novembro');
  ok(/2 a 8 de novembro de 2026/.test((await txt(page, '#ctlSemana')) || ''), '6: «‹ semana anterior» mostra 2 a 8 de novembro', await txt(page, '#ctlSemana'));
  ok((await txt(page, '#ctl-total')) === '3 de 3 · 100 %', '6: nessa semana, 3 de 3 · 100 %', await txt(page, '#ctl-total'));
  ok(await page.$eval('#ctl-total', (x) => x.classList.contains('ok')).catch(() => false), '6: a partir de 90 % é verde');
  ok((await linhasCtl(page)).length === 0 && /Nada em falta/.test((await txt(page, '#ctl')) || ''), '6: não falta nada nessa semana');
  await page.click('#ctlSeg');
  await irParaSemana(page, '9 a 15');
  await page.click('#ctlSeg');
  await irParaSemana(page, 'em curso');
  ok(/16 a 22 de novembro de 2026/.test((await txt(page, '#ctlSemana')) || '') && /em curso/.test((await txt(page, '#ctlSemana')) || ''), '6: a semana atual (16 a 22) diz «em curso»', await txt(page, '#ctlSemana'));
  ok((await txt(page, '#ctl-total')) === '1 de 1 · 100 %', '6: na semana em curso há o orçamento 0207: 1 de 1 · 100 %', await txt(page, '#ctl-total'));
  ok(/0 de 0/.test((await txt(page, '#ctl-fo')) || ''), '6: sem emitidos, o tipo diz 0 de 0', await txt(page, '#ctl-fo'));
  ok(await page.$eval('#ctlSeg', (b) => b.disabled).catch(() => false), '6: não se avança para além da semana em curso');
  await page.click('#ctlAnt');
  await irParaSemana(page, '9 a 15');

  // 7. Guardar a semana: escreve a chave controlo_semanal; guardar outra vez a mesma semana substitui.
  ok(!(await config()), '7: antes de guardar não há a chave controlo_semanal');
  await page.click('#ctlGuardar');
  const c1 = await ateQue(config, 8000);
  ok(!!c1 && Array.isArray(c1.valor) && c1.valor.length === 1, '7: guardar a semana cria a lista com uma entrada', c1);
  const e1 = (c1 && c1.valor[0]) || {};
  ok(e1.semana === '2026-11-09' && JSON.stringify(e1.orc) === '[1,4]' && JSON.stringify(e1.fo) === '[2,3]' && JSON.stringify(e1.pat) === '[1,3]' && JSON.stringify(e1.total) === '[4,10]',
    '7: a entrada tem a segunda-feira e os pares [completos, emitidos] de cada tipo e do total', e1);
  ok(e1.por === CONTAS.escritorio.email && /^2026-11-18T10:00:00/.test(e1.em || ''), '7: e quem guardou e quando', e1);
  ok(c1 && c1.versao === 1 && c1.atualizado_por === CONTAS.escritorio.email, '7: a linha de config está na versão 1, por quem guardou');
  ok(/09\/11[^·]*40 %/.test((await txt(page, '#ctlHist')) || ''), '7: o histórico mostra 09/11 · 40 %', await txt(page, '#ctlHist'));
  await page.click('#ctlGuardar');
  const c2 = await ateQue(async () => { const c = await config(); return c && c.versao === 2 ? c : null; }, 8000);
  ok(!!c2 && c2.valor.length === 1 && c2.valor[0].semana === '2026-11-09', '7: guardar outra vez a mesma semana substitui (continua uma entrada, versão 2)', c2);
  await page.click('#ctlAnt');
  await irParaSemana(page, '2 a 8');
  await page.click('#ctlGuardar');
  const c3 = await ateQue(async () => { const c = await config(); return c && c.versao === 3 ? c : null; }, 8000);
  ok(!!c3 && c3.valor.length === 2 && JSON.stringify(c3.valor.map((x) => x.semana).sort()) === '["2026-11-02","2026-11-09"]', '7: outra semana acrescenta (duas entradas, versão 3)', c3);
  ok(c3 && JSON.stringify((c3.valor.find((x) => x.semana === '2026-11-02') || {}).total) === '[3,3]', '7: a semana de 2 a 8 ficou com [3,3]');
  const hist = (await txt(page, '#ctlHist')) || '';
  ok(/02\/11[^·]*100 %/.test(hist) && /09\/11[^·]*40 %/.test(hist) && hist.indexOf('02/11') < hist.indexOf('09/11'), '7: o histórico mostra as duas semanas, da mais antiga para a mais recente', hist);

  // 8. Sem rede só se guarda com rede.
  await ctx.setOffline(true);
  await page.click('#ctlGuardar');
  await page.waitForFunction(() => /Sem rede/.test((document.getElementById('ctlMsg') || {}).textContent || ''), null, { timeout: 4000 }).catch(() => {});
  ok(/Sem rede: só se guarda com rede/.test((await txt(page, '#ctlMsg')) || ''), '8: sem rede diz «Sem rede: só se guarda com rede»', await txt(page, '#ctlMsg'));
  await ctx.setOffline(false);
  ok((await config()).versao === 3, '8: sem rede nada se escreveu');

  // 9. Nada disto escreveu em pedidos (e o único pedido que a importação criou foi escolhido por ela, não pelo controlo).
  const fim9 = await pedidosAgora();
  ok(JSON.stringify(fim9.map((p) => [p.id, p.versao])) === JSON.stringify(fixos.map((p) => [p.id, p.versao])), '9: ver, mudar de semana e guardar não escreveram em pedidos');
  ok(ctx.erros.length === 0, 'sem erros de JavaScript (escritório)', ctx.erros);
  ok(ctx.consola.length === 0, 'sem erros na consola (escritório)', ctx.consola);

  // 10. O chefe também vê e guarda; o técnico não vê nada do bloco.
  const ctxC = await aparelho({ antes });
  await ctxC.clock.setFixedTime(AGORA);
  const C = await entraComo(ctxC, CONTAS.chefe);
  await carregaFicheiros(C);
  ok(!!(await existe(C, '#ctl-total')) && !!(await existe(C, '#ctlGuardar')), '10: o chefe vê o controlo e o botão «Guardar a semana»');
  await C.click('#ctlGuardar');
  const c4 = await ateQue(async () => { const c = await config(); return c && c.versao === 4 ? c : null; }, 8000);
  ok(!!c4 && c4.valor.length === 2 && c4.atualizado_por === CONTAS.chefe.email, '10: o chefe guarda na versão seguinte e a mesma semana não duplica', c4);
  await C.click('tr.ctl-l[data-num="0202/2026"] a.ctl-abrir');
  await espera(300);
  ok(await C.evaluate(() => location.hash) === '#p/' + id0202, '10: «Abrir o pedido» abre o pedido pelo endereço #p/…', await C.evaluate(() => location.hash));
  ok(ctxC.erros.length === 0 && ctxC.consola.length === 0, 'sem erros no aparelho do chefe', [ctxC.erros, ctxC.consola]);

  const ctxT = await aparelho({ antes });
  await ctxT.clock.setFixedTime(AGORA);
  const T = await abre(ctxT);
  await entra(T, CONTAS.tecnico);
  await T.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
  await esperaPronto(T);
  await T.waitForLoadState('networkidle');
  await T.evaluate(() => { location.hash = '#prazos'; });
  await espera(400);
  ok(!(await existe(T, '#ctl')) && !(await existe(T, '#ctlGuardar')) && !(await existe(T, '#impInput')), '10: o técnico não tem o controlo da semana nem a caixa de ficheiros na página');
  ok(ctxT.erros.length === 0 && ctxT.consola.length === 0, 'sem erros no aparelho do técnico', [ctxT.erros, ctxT.consola]);

  // 11. A mensagem «Semana guardada.» não fica velha, e o histórico mostra o ano.
  await page.click('#ctlGuardar');
  await page.waitForFunction(() => /Semana guardada/.test((document.getElementById('ctlMsg') || {}).textContent || ''), null, { timeout: 5000 });
  ok(/02\/11\/26[^·]*100 %/.test((await txt(page, '#ctlHist')) || '') && /09\/11\/26[^·]*40 %/.test((await txt(page, '#ctlHist')) || ''), '11: o histórico mostra o ano (02/11/26, 09/11/26)', await txt(page, '#ctlHist'));
  await page.setInputFiles('#impInput', FICHEIROS);
  await page.waitForFunction(() => !/Semana guardada/.test((document.getElementById('ctlMsg') || {}).textContent || ''), null, { timeout: 3000 }).catch(() => {});
  ok(!/Semana guardada/.test((await txt(page, '#ctlMsg')) || ''), '11: carregar ficheiros outra vez apaga o «Semana guardada.» (os números podem ter mudado)', await txt(page, '#ctlMsg'));

  // 12. Uma semana sem números emitidos não se guarda.
  const antes12 = await config();
  await page.click('#ctlAnt');
  await irParaSemana(page, '26 de outubro');
  ok((await txt(page, '#ctl-total')) === '0 de 0', '12: a semana de 26 de outubro a 1 de novembro não tem números', await txt(page, '#ctl-total'));
  ok(await page.$eval('#ctlGuardar', (b) => b.disabled).catch(() => false), '12: o botão «Guardar a semana» fica desligado');
  ok(/não tem números emitidos/.test((await txt(page, '#ctlMsg')) || ''), '12: e diz porquê', await txt(page, '#ctlMsg'));
  const depois12 = await config();
  ok(antes12 && depois12 && depois12.versao === antes12.versao && depois12.valor.length === antes12.valor.length, '12: nada se guardou', [antes12 && antes12.versao, depois12 && depois12.versao]);

  // 13. Um número repetido no Excel conta uma só vez.
  await page.click('#ctlSeg');
  await irParaSemana(page, '2 a 8');
  await page.click('#ctlSeg');
  await irParaSemana(page, '9 a 15');
  const orcAntes = await txt(page, '#ctl-orc'), totalAntes = await txt(page, '#ctl-total');
  const ORC_REPETIDO = xlsx([{ nome: 'Orçamentos', linhas: [
    ['Data', 'Nº ORC', 'Cliente', 'Serviço', 'Data de Envio', 'Estado', 'Observações'],
    ['09-11-2026', '0201/2026', 'Cliente Inventado 01', 'Serviço Inventado A', '10-11-2026', 'Enviado', null],
    ['09-11-2026', '0201/2026', 'Cliente Repetido', 'Serviço Inventado A', null, 'Enviado', null],
    [serie('2026-11-10'), '0202/2026', 'Cliente Inventado 02', 'Serviço Inventado B', null, 'Enviado', null],
    ['12-11-2026', '0203/2026', 'Cliente Inventado 03', 'Serviço Inventado C', null, 'Adjudicado', null],
    ['15-11-2026', '0204/2026', 'Cliente Inventado 04', 'Serviço Inventado D', null, 'Enviado', null],
  ] }]);
  await page.setInputFiles('#impInput', [{ name: 'orcamentos-repetidos.xlsx', mimeType: TIPO, buffer: ORC_REPETIDO }]);
  await page.waitForFunction(() => /Cliente Repetido/.test((document.getElementById('imp-orc') || { innerText: '' }).innerText), null, { timeout: 5000 });
  ok(/1 de 4/.test((await txt(page, '#ctl-orc')) || '') && (await txt(page, '#ctl-orc')) === orcAntes, '13: o 0201 aparece duas vezes no Excel e conta uma vez: orçamentos 1 de 4', [orcAntes, await txt(page, '#ctl-orc')]);
  ok((await txt(page, '#ctl-total')) === totalAntes, '13: o total da semana não muda', [totalAntes, await txt(page, '#ctl-total')]);

  ok(ctx.erros.length === 0 && ctx.consola.length === 0, 'sem erros no aparelho do escritório até ao fim', [ctx.erros, ctx.consola]);

  await fim();
} catch (e) { await rebentou(e); }
