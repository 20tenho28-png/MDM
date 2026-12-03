/* Registo: importar do Excel (Definições › «Prazos e exportar» › «Importar do Excel»), confirmado no Postgres local
   (website/tests/registo/: SQL de produção, dados inventados, stub do Supabase com RLS a sério).
   Os três ficheiros .xlsx são feitos aqui, em tempo de execução, com dados inventados e um escritor de zip mínimo
   (node:zlib), com as manias dos ficheiros reais: o bloco «2026» na primeira linha e «2025» mais abaixo (folhas de
   obra, o número é só um inteiro), estados com maiúsculas e minúsculas misturadas, números repetidos, datas em texto
   (DD-MM-AAAA) e em número de série do Excel, textos inline e partilhados, uma segunda folha a ignorar e entradas do
   zip guardadas sem compressão.
   - Os ficheiros chegam juntos à caixa «Escolher os ficheiros Excel»; cada tipo mostra a sua linha de contas
     («No Excel: X · A importar: Y · Já no registo: Z · Fechados no Excel: W») e a lista para rever, tudo marcado.
   - Antes de confirmar não se escreve nada na base de dados (nem depois de cancelar a confirmação).
   - «Importar 16 pedidos» + confirmar: a base de dados tem exatamente 16 pedidos novos, com o estado mapeado,
     porConfirmar, origem «outro», dono, próxima ação, os campos dos números (num, pat, folhaExcel; nunca um «folha»
     pela metade, que a folha de obra não saberia abrir) e a nota «Importado do Excel».
   - Depois, as contas mostram tudo como «Já no registo» (o registo bate com o Excel); recarregar e escolher os mesmos
     ficheiros não importa nada.
   - Um ficheiro que não é Excel dá uma mensagem; sem rede só se importa com rede; o técnico não vê o bloco.
   - Uma importação grande (60 linhas) não refaz o pedido aberto, não mostra uma mensagem por linha e pode parar-se
     entre duas linhas (outra, de 20, com os pedidos a demorar); linhas de totais ou sem nada para importar ficam de fora
     e a lista diz quais (linha e texto), tal como as linhas sem número válido; anos fora do normal (no número, na data ou
     na data de envio, ou o ano do número diferente do da data) vêm por marcar, com a razão; com o passo de confirmação
     aberto as caixas ficam desligadas (o número do passo não pode ficar velho); um ficheiro largado que não é .xlsx diz porquê.
   - Nenhum erro de JavaScript nem na consola.
   Uso: node website/tests/registo-importar.mjs (ou website/tests/registo/correr.sh). */
import { xlsx, serie } from './registo/xlsx.mjs';
import { prepara, aparelho, abre, entra, esperaPronto, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED } from './registo/comum.mjs';

/* ---------- Os três ficheiros inventados ---------- */
const palavras = { nome: 'Folha2', linhas: [['Palavra'], ['inventada'], ['outra']] };
const ORC = xlsx([
  { nome: 'Orçamentos', linhas: [
    ['Data', 'Nº ORC', 'Cliente', 'Serviço', 'Data de Envio', 'Estado', 'Observações'],
    ['05-10-2026', '0101/2026', 'Cliente Inventado 01', 'Serviço Inventado A', '06-10-2026', 'Enviado', 'Observação inventada A'],
    [serie('2026-10-07'), '0102/2026', 'Cliente Inventado 02', 'Serviço Inventado B', serie('2026-10-08'), 'enviado ', { inline: 'Observação inventada B' }],
    ['10/10/2026', '0103/2026', 'Cliente Inventado 03', 'Serviço Inventado C', '11/10/2026', 'Adjudicado', null],
    ['12-10-2026', '0104/2026', 'Cliente Inventado 04', 'Serviço Inventado D', null, 'Cancelado', null],
    ['13-10-2026', '0105/2026', 'Cliente Inventado 05', 'Serviço Inventado E', '14-10-2026', 'Não Adjudicado', null],
    ['14-10-2026', '0106/2026', 'Cliente Inventado 06', 'Serviço Inventado F', null, null, null],
    ['15-10-2026', '0107/2026', 'Cliente Inventado 07', 'Serviço Inventado G', '16-10-2026', 'Enviado', null],
    ['16-10-2026', '0107/2026', 'Cliente Inventado 08', 'Serviço Inventado H', '17-10-2026', 'Enviado', null],
    [null, null, null, null, null, null, null],
  ] }, palavras]);
const FO = xlsx([
  { nome: 'Folhas', linhas: [
    ['2026', 'Data', 'Nº FO', 'Cliente', 'Designação do Trabalho', 'Estado', 'Observações'],
    [null, '12-11-2026', 176, 'Cliente Inventado 11', 'Trabalho Inventado A', 'Aberta', 'Observação inventada'],
    [null, serie('2026-11-13'), '177', 'Cliente Inventado 12', 'Trabalho Inventado B', 'CONCLUÍDO', null],
    [null, '14-11-2026', 178, 'Cliente Inventado 13', 'Trabalho Inventado C', 'Fechado', null],
    [null, '15-11-2026', 179, 'Cliente Inventado 14', 'Trabalho Inventado D', 'Cancelado', null],
    [null, '16-11-2026', 180, 'Cliente Inventado 15', 'Trabalho Inventado E', 'aberta', null],
    [null, '17-11-2026', 180, 'Cliente Inventado 16', 'Trabalho Inventado F', 'Concluído', null],
    ['2025'],
    [null, '10-03-2025', 150, 'Cliente Inventado 21', 'Trabalho Inventado G', 'Aberta', null],
    [null, '11-03-2025', 151, 'Cliente Inventado 22', 'Trabalho Inventado H', 'Fechado', null],
  ] }, palavras]);
const PAT = xlsx([
  { nome: 'PAT', linhas: [
    ['Data', 'Nº PAT', 'Cliente', 'Serviço', 'Visita', 'Estado', 'Observações'],
    ['01-09-2026', '301/2026', 'Cliente Inventado 31', 'Serviço Inventado A', null, 'Por Agendar', null],
    ['02-09-2026', '302/2026', 'Cliente Inventado 32', 'Serviço Inventado B', '20-09-2026', 'Visita Efectuada', null],
    ['03-09-2026', '303/2026', 'Cliente Inventado 33', 'Serviço Inventado C', '21-09-2026', 'Orçamento Elaborado', null],
    ['04-09-2026', '304/2026', 'Cliente Inventado 34', 'Serviço Inventado D', null, 'Orçamento Enviado', null],
    ['05-09-2026', '305/2026', 'Cliente Inventado 35', 'Serviço Inventado E', null, 'orçamento executado', null],
    ['06-09-2026', '306/2026', 'Cliente Inventado 36', 'Serviço Inventado F', null, 'Fechado sem Emissão', null],
    ['07-09-2026', '307/2026', 'Cliente Inventado 37', 'Serviço Inventado G', null, 'Cliente suspendeu processo', null],
    ['08-09-2026', '308/2026', 'Cliente Inventado 38', 'Serviço Inventado H', null, 'Estado Inventado Qualquer', null],
    ['09-09-2026', '304/2026', 'Cliente Inventado 39', 'Serviço Inventado I', null, 'Orçamento Enviado', null],
  ] }, palavras]);
const FICHEIROS = [
  { name: 'orcamentos-inventados.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: ORC },
  { name: 'folhas-inventadas.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: FO },
  { name: 'pat-inventados.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: PAT },
];

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xl = (name, buffer) => ({ name, mimeType: TIPO_XLSX, buffer });
const ANO_REAL = new Date().getFullYear(), FUTURO = ANO_REAL + 5; // nada aqui depende do ano em que o teste corre
const CAB_PAT = ['Data', 'Nº PAT', 'Cliente', 'Serviço', 'Visita', 'Estado', 'Observações'];
const patDe = (linhas) => xlsx([{ nome: 'PAT', linhas: [CAB_PAT, ...linhas] }]);
const linhasPat = (de, n, rot) => Array.from({ length: n }, (_, i) => ['01-09-2026', `${de + i}/2026`, `${rot} ${i + 1}`, 'Serviço Inventado', null, 'Por Agendar', null]);

/* ---------- O que se espera ---------- */
const CONTAS_ESPERADAS = {
  orc: 'No Excel: 8 · A importar: 4 · Já no registo: 0 · Fechados no Excel: 4',
  fo: 'No Excel: 8 · A importar: 5 · Já no registo: 0 · Fechados no Excel: 3',
  pat: 'No Excel: 9 · A importar: 7 · Já no registo: 0 · Fechados no Excel: 2',
};
const JA_NO_REGISTO = {
  orc: 'No Excel: 8 · A importar: 0 · Já no registo: 4 · Fechados no Excel: 4',
  fo: 'No Excel: 8 · A importar: 0 · Já no registo: 5 · Fechados no Excel: 3',
  pat: 'No Excel: 9 · A importar: 0 · Já no registo: 7 · Fechados no Excel: 2',
};
// [campo do número, valor, estado, cliente, dataPedido, dataEnvio]
const ESPERADOS = [
  ['num', 'ORC0101_2026', 'espera_cliente', 'Cliente Inventado 01', '2026-10-05', '2026-10-06'],
  ['num', 'ORC0102_2026', 'espera_cliente', 'Cliente Inventado 02', '2026-10-07', '2026-10-08'],
  ['num', 'ORC0107_2026', 'espera_cliente', 'Cliente Inventado 07', '2026-10-15', '2026-10-16'],
  ['num', 'ORC0107_2026', 'espera_cliente', 'Cliente Inventado 08', '2026-10-16', '2026-10-17'],
  ['folhaExcel', '176/2026', 'em_execucao', 'Cliente Inventado 11', '2026-11-12'],
  ['folhaExcel', '177/2026', 'por_faturar', 'Cliente Inventado 12', '2026-11-13'],
  ['folhaExcel', '180/2026', 'em_execucao', 'Cliente Inventado 15', '2026-11-16'],
  ['folhaExcel', '180/2026', 'por_faturar', 'Cliente Inventado 16', '2026-11-17'],
  ['folhaExcel', '150/2025', 'em_execucao', 'Cliente Inventado 21', '2025-03-10'],
  ['pat', '301/2026', 'visita_por_marcar', 'Cliente Inventado 31', '2026-09-01'],
  ['pat', '302/2026', 'orcamento_por_fazer', 'Cliente Inventado 32', '2026-09-02'],
  ['pat', '303/2026', 'orcamento_por_fazer', 'Cliente Inventado 33', '2026-09-03'],
  ['pat', '304/2026', 'espera_cliente', 'Cliente Inventado 34', '2026-09-04'],
  ['pat', '305/2026', 'espera_cliente', 'Cliente Inventado 35', '2026-09-05'],
  ['pat', '308/2026', 'novo', 'Cliente Inventado 38', '2026-09-08'],
  ['pat', '304/2026', 'espera_cliente', 'Cliente Inventado 39', '2026-09-09'],
];

const novosNaBd = async () => (await bd.json(`select id, versao, dados from pedidos order by id`)).filter((p) => /^Importado do Excel/.test(((p.dados.historico || [])[0] || {}).texto || ''));
const total = async () => (await bd.json(`select count(*)::int as n from pedidos`))[0].n;
const contaTxt = (page, tipo) => page.$eval(`#imp-conta-${tipo}`, (x) => x.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function paraDefinicoes(page) {
  await page.evaluate(() => { location.hash = '#prazos'; });
  await page.waitForSelector('#v-prazos', { state: 'visible' });
}

try {
  await prepara('registo-importar');
  const semente = await total();
  const ctx = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const page = await abre(ctx);
  await entra(page, CONTAS.escritorio);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await esperaPronto(page);
  await page.waitForLoadState('networkidle');
  await paraDefinicoes(page);

  // 1. O bloco existe para o escritório; escolher os três ficheiros mostra as contas e a lista.
  ok(await page.$eval('#impSec', (x) => !x.hidden && getComputedStyle(x).display !== 'none').catch(() => false), '1: o escritório vê o bloco «Importar do Excel»');
  ok(/Importar do Excel/.test(await page.textContent('#impSec').catch(() => '')), '1: o bloco chama-se «Importar do Excel»');
  ok(/Escolher os ficheiros Excel/.test(await page.textContent('#impDrop').catch(() => '')), '1: uma caixa «Escolher os ficheiros Excel»');
  stub.limpa();
  await page.setInputFiles('#impInput', FICHEIROS);
  await page.waitForSelector('#imp-conta-pat');
  for (const t of ['orc', 'fo', 'pat']) ok(await contaTxt(page, t) === CONTAS_ESPERADAS[t], `1: as contas dos ${t} batem com o Excel`, await contaTxt(page, t));
  const marcadas = await page.$$eval('input.imp-ck', (xs) => xs.filter((x) => x.checked && !x.disabled).length);
  ok(marcadas === 16, '1: as 16 linhas a importar vêm todas marcadas', marcadas);
  ok((await page.textContent('#impBtn')).trim() === 'Importar 16 pedidos', '1: o botão principal diz «Importar 16 pedidos»', await page.textContent('#impBtn'));
  const repetidas = await page.$$eval('.imp-tag', (xs) => xs.filter((x) => /número repetido no Excel/.test(x.textContent)).length);
  ok(repetidas === 6, '1: os 6 números repetidos vêm marcados «número repetido no Excel»', repetidas);
  const lista = await page.$eval('#impSec', (x) => x.innerText);
  ok(/Cliente Inventado 01/.test(lista) && /Cliente Inventado 21/.test(lista) && /Cliente Inventado 39/.test(lista), '1: a lista mostra os clientes do Excel');
  ok(/Enviado\s*→\s*À espera do cliente/.test(lista) && /Aberta\s*→\s*Em execução/.test(lista) && /Por Agendar\s*→\s*Visita por marcar/.test(lista),
    '1: cada linha mostra o estado no Excel e o estado no registo');
  ok(!/Cliente Inventado 03|Cliente Inventado 36|Cliente Inventado 13/.test(lista), '1: o que está fechado no Excel não entra na lista');
  ok(await total() === semente, '1: nada foi escrito antes de confirmar', await total());

  // 2. Cancelar a confirmação também não escreve nada; desmarcar tira a linha da conta.
  await page.click('#impBtn');
  await page.waitForSelector('#impConfirma');
  ok(await total() === semente, '2: com o passo de confirmação aberto ainda não há nada escrito');
  await page.click('#impNao');
  await espera(200);
  ok(!(await page.$('#impConfirma')) && await total() === semente, '2: cancelar a confirmação não escreve nada');
  await page.click('tr.imp-l[data-tipo="orc"] input.imp-ck >> nth=0');
  ok((await page.textContent('#impBtn')).trim() === 'Importar 15 pedidos', '2: desmarcar uma linha baixa o botão para 15', await page.textContent('#impBtn'));
  await page.click('tr.imp-l[data-tipo="orc"] input.imp-ck >> nth=0');
  ok((await page.textContent('#impBtn')).trim() === 'Importar 16 pedidos', '2: marcar outra vez volta a 16');

  // 3. Importar.
  stub.limpa();
  await page.click('#impBtn');
  await page.waitForSelector('#impConfirma');
  await page.click('#impSim');
  const novos = await ateQue(async () => { const n = await novosNaBd(); return n.length >= 16 ? n : null; }, 25000) || await novosNaBd();
  ok(novos.length === 16, '3: a base de dados tem exatamente 16 pedidos novos do Excel', novos.length);
  ok(await total() === semente + 16, '3: e mais nenhum', await total());
  ok(novos.every((p) => p.versao === 1), '3: todos na versão 1 (gravados pelo caminho normal, com controlo de versão)');
  ok(stub.registo.filter((r) => r.caminho === '/rest/v1/rpc/guardar_pedido' && r.status === 200 && r.email === CONTAS.escritorio.email).length === 16,
    '3: 16 gravações pelo RPC guardar_pedido com a sessão do escritório');
  const falta = [];
  const resto = novos.slice();
  for (const [campo, valor, estado, cliente, dataPedido, dataEnvio] of ESPERADOS) {
    const i = resto.findIndex((p) => p.dados[campo] === valor && p.dados.cliente === cliente);
    if (i < 0) { falta.push([valor, cliente]); continue; }
    const d = resto.splice(i, 1)[0].dados;
    const errado = [];
    if (d.estado !== estado) errado.push(['estado', d.estado, estado]);
    if (d.dataPedido !== dataPedido) errado.push(['dataPedido', d.dataPedido, dataPedido]);
    if (dataEnvio && d.dataEnvio !== dataEnvio) errado.push(['dataEnvio', d.dataEnvio, dataEnvio]);
    if (d.porConfirmar !== true) errado.push(['porConfirmar', d.porConfirmar]);
    if (d.origem !== 'outro') errado.push(['origem', d.origem]);
    if (d.dono !== CONTAS.escritorio.nome) errado.push(['dono', d.dono]);
    if (d.proximaAcao !== 'Confirmar os dados importados do Excel') errado.push(['proximaAcao', d.proximaAcao]);
    if (d.dataProximaAcao !== hoje()) errado.push(['dataProximaAcao', d.dataProximaAcao]);
    if (d.acumuladoH !== 0 || d.seguimentos !== 0 || d.escalado !== false) errado.push(['contadores', d.acumuladoH, d.seguimentos, d.escalado]);
    if (!/^Importado do Excel \((orçamento|folha de obra|PAT) n\.º /.test(d.historico[0].texto)) errado.push(['historico', d.historico[0].texto]);
    if (d.folha != null) errado.push(['folha', d.folha]);
    if (d.tipo != null) errado.push(['tipo', d.tipo]);
    if (campo === 'num' && !(d.seq > 0 && d.ano === 2026)) errado.push(['seq/ano', d.seq, d.ano]);
    if (!d.descricao || !/Inventado/.test(d.descricao)) errado.push(['descricao', d.descricao]);
    if (errado.length) falta.push([valor, cliente, errado]);
  }
  ok(falta.length === 0, '3: cada pedido novo tem o estado, os números, as datas e os campos esperados', falta);
  ok(resto.length === 0, '3: não há pedidos importados a mais', resto.map((p) => p.id));
  const umaFo = novos.find((p) => p.dados.folhaExcel === '176/2026');
  ok(umaFo && /Trabalho Inventado A/.test(umaFo.dados.descricao) && /Observação inventada/.test(umaFo.dados.descricao) && /Importado do Excel \(folha de obra n\.º 176\/2026\)/.test(umaFo.dados.historico[0].texto),
    '3: a designação e as observações vão para a descrição e o número para a nota', umaFo && [umaFo.dados.descricao, umaFo.dados.historico]);

  // 4. Depois de importar, as contas mostram que o registo bate com o Excel.
  await page.waitForFunction(() => /Já no registo: 4/.test((document.getElementById('imp-conta-orc') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  for (const t of ['orc', 'fo', 'pat']) ok(await contaTxt(page, t) === JA_NO_REGISTO[t], `4: depois de importar, as contas dos ${t} mostram tudo no registo`, await contaTxt(page, t));
  ok(await page.$eval('#impBtn', (b) => b.disabled || b.hidden).catch(() => true), '4: já não há nada para importar (o botão fica desligado)');
  const novosOutraVez = await page.$eval('#impSec', (x) => x.innerText);
  ok(/Já no registo/.test(novosOutraVez), '4: a lista marca as linhas como «Já no registo»');

  // 5. Recarregar e escolher os mesmos ficheiros: tudo «Já no registo», nada se importa.
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await esperaPronto(page);
  await page.waitForLoadState('networkidle');
  await paraDefinicoes(page);
  await page.setInputFiles('#impInput', FICHEIROS);
  await page.waitForSelector('#imp-conta-pat');
  for (const t of ['orc', 'fo', 'pat']) ok(await contaTxt(page, t) === JA_NO_REGISTO[t], `5: os mesmos ficheiros outra vez: ${t} tudo «Já no registo»`, await contaTxt(page, t));
  ok(await page.$eval('#impBtn', (b) => b.disabled || b.hidden).catch(() => true), '5: nada a importar na segunda vez');
  ok(await total() === semente + 16, '5: a base de dados continua com os mesmos 16 pedidos novos', await total());

  // 6. Um ficheiro que não é Excel, e um Excel sem as colunas dos números.
  await page.setInputFiles('#impInput', [{ name: 'lixo.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('isto não é um zip') }]);
  await page.waitForFunction(() => /lixo\.xlsx/.test((document.getElementById('impMsg') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/lixo\.xlsx/.test(await page.textContent('#impMsg')) && /não consegui ler/i.test(await page.textContent('#impMsg')), '6: um ficheiro que não é Excel dá uma mensagem', await page.textContent('#impMsg'));
  await page.setInputFiles('#impInput', [{ name: 'sem-colunas.xlsx', mimeType: 'application/octet-stream', buffer: xlsx([{ nome: 'X', linhas: [['A', 'B'], ['1', '2']] }]) }]);
  await page.waitForFunction(() => /sem-colunas\.xlsx/.test((document.getElementById('impMsg') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/não reconheci/i.test(await page.textContent('#impMsg')), '6: um Excel sem a coluna Nº ORC, Nº FO ou Nº PAT diz que não o reconheceu', await page.textContent('#impMsg'));
  ok(await total() === semente + 16, '6: nenhum dos dois escreveu nada');

  // 7. Sem rede só se importa com rede.
  await ctx.setOffline(true);
  await page.setInputFiles('#impInput', FICHEIROS);
  await page.waitForFunction(() => /Sem rede/.test((document.getElementById('impMsg') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/Sem rede: só se importa com rede/.test(await page.textContent('#impMsg')), '7: sem rede diz «Sem rede: só se importa com rede»', await page.textContent('#impMsg'));
  await ctx.setOffline(false);
  ok(await total() === semente + 16, '7: sem rede nada se escreve');

  // 9. Uma importação grande: o pedido aberto não é refeito linha a linha, não há uma mensagem por linha e vê-se o fim numa só.
  const antes9 = await total();
  await page.setInputFiles('#impInput', [xl('pat-grande.xlsx', patDe(linhasPat(500, 60, 'Cliente Grande')))]);
  await page.waitForFunction(() => /A importar: 60/.test((document.getElementById('imp-conta-pat') || {}).textContent || ''), null, { timeout: 5000 });
  stub.atraso = 60; // cada gravação demora, para dar tempo de abrir o pedido e de o observar
  await page.click('#impBtn');
  await page.waitForSelector('#impConfirma');
  await page.click('#impSim');
  await page.waitForFunction(() => /A importar [1-9]/.test((document.getElementById('impProgresso') || {}).textContent || ''), null, { timeout: 8000 });
  await page.evaluate((id) => { location.hash = '#p/' + id; }, PED(2));
  await page.waitForSelector('#sheetBody details.dados', { state: 'attached' });
  await page.evaluate(() => {
    window.__refeito = 0; window.__avisos = [];
    new MutationObserver((ms) => { ms.forEach((m) => { if (m.removedNodes.length) window.__refeito++; }); }).observe(document.getElementById('sheetBody'), { childList: true });
    new MutationObserver(() => { window.__avisos.push(document.getElementById('toast').textContent); }).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true });
  });
  await page.click('#sheetBody details.dados > summary');
  await espera(150);
  await page.waitForFunction(() => /60 pedidos importados/.test((document.getElementById('impMsg') || {}).textContent || ''), null, { timeout: 60000 });
  stub.atraso = 0;
  const refeito = await page.evaluate(() => window.__refeito), avisos = await page.evaluate(() => window.__avisos);
  ok(await total() === antes9 + 60, '9: a importação grande criou os 60 pedidos', await total() - antes9);
  ok(refeito <= 3, '9: durante a importação o pedido aberto não é refeito a cada linha (no máximo 3 vezes)', refeito);
  ok(!avisos.some((t) => /^PED\d{4}_\d{4} importado$/.test(t)), '9: não há uma mensagem por pedido importado', avisos.filter((t) => /importado/.test(t)).length);
  ok(avisos.filter((t) => /60 pedidos importados/.test(t)).length >= 1, '9: no fim há uma só mensagem com o resumo');
  ok(await page.$eval('#sheetBody details.dados', (d) => d.open).catch(() => false), '9: «Dados do pedido», aberto durante a importação, continua aberto');
  await paraDefinicoes(page);

  // 10. Parar a meio: o botão «Parar» pára entre duas linhas; o que ficou por importar continua na lista.
  const antes10 = await total();
  await page.setInputFiles('#impInput', [xl('pat-parar.xlsx', patDe(linhasPat(600, 20, 'Cliente Parar')))]);
  await page.waitForFunction(() => /A importar: 20/.test((document.getElementById('imp-conta-pat') || {}).textContent || ''), null, { timeout: 5000 });
  ok(!(await page.$('#impParar')), '10: sem importação a correr não há botão «Parar»');
  stub.atraso = 150;
  await page.click('#impBtn');
  await page.waitForSelector('#impConfirma');
  await page.click('#impSim');
  await page.waitForFunction(() => /A importar [1-9]/.test((document.getElementById('impProgresso') || {}).textContent || ''), null, { timeout: 8000 });
  ok(!!(await page.$('#impParar')), '10: com a importação a correr há um botão «Parar»');
  await page.click('#impParar');
  await page.waitForFunction(() => /Parou/.test((document.getElementById('impMsg') || {}).textContent || ''), null, { timeout: 15000 });
  stub.atraso = 0;
  const n10 = await total() - antes10;
  const msg10 = await page.textContent('#impMsg');
  ok(n10 > 0 && n10 < 20, '10: parou antes do fim, depois de importar alguns', n10);
  ok(new RegExp(`^${n10} (pedido importado|pedidos importados)`).test(msg10.trim()), '10: a mensagem diz quantos ficaram importados', [n10, msg10]);
  ok((await page.textContent('#impBtn')).trim() === `Importar ${20 - n10} ${20 - n10 === 1 ? 'pedido' : 'pedidos'}`, '10: o que faltava continua para importar', await page.textContent('#impBtn'));
  ok(!(await page.$('#impParar')), '10: depois de parar o botão «Parar» desaparece');

  // 11. Linhas de totais e linhas sem nada para importar ficam de fora, e a lista diz quais (como as sem número válido).
  await page.setInputFiles('#impInput', [xl('pat-totais.xlsx', patDe([
    ['01-09-2026', '701/2026', 'Cliente Totais 1', 'Serviço Inventado', null, 'Por Agendar', null],
    ['02-09-2026', '702/2026', 'Cliente Totais 2', 'Serviço Inventado', null, 'Por Agendar', null],
    [null, 4, 'Total', null, null, null, null],
    [null, 'abc', 'Cliente Sem Número', null, null, 'Por Agendar', null],
    [null, 3],
  ]))]);
  await page.waitForFunction(() => /A importar: [0-9]/.test((document.getElementById('imp-conta-pat') || {}).textContent || '') && /Totais 1/.test(document.getElementById('imp-pat').innerText), null, { timeout: 5000 });
  ok(await contaTxt(page, 'pat') === 'No Excel: 2 · A importar: 2 · Já no registo: 0 · Fechados no Excel: 0', '11: a linha de totais e a linha vazia não entram nas contas', await contaTxt(page, 'pat'));
  const clientes11 = await page.$$eval('tr.imp-l[data-tipo="pat"]', (xs) => xs.map((x) => x.innerText));
  ok(clientes11.length === 2 && !clientes11.some((t) => /\bTotal\b/.test(t)), '11: nenhum pedido «Total» na lista', clientes11);
  const fora11 = (await page.textContent('#imp-fora-pat').catch(() => '')) || '';
  ok(/3 linhas ficaram de fora/.test(fora11), '11: diz quantas linhas ficaram de fora', fora11);
  ok(/linha 4 \(«Total»/.test(fora11) && /linha 5 \(«abc»/.test(fora11) && /linha 6 \(/.test(fora11), '11: e quais (número da linha no Excel e o texto)', fora11);

  // 12. Anos fora do normal: ficam por marcar, com a razão, e a pessoa decide.
  await page.setInputFiles('#impInput', [xl('orcamentos-anos.xlsx', xlsx([{ nome: 'Orçamentos', linhas: [
    ['Data', 'Nº ORC', 'Cliente', 'Serviço', 'Data de Envio', 'Estado', 'Observações'],
    [`05-10-${ANO_REAL}`, `0801/${ANO_REAL}`, 'Cliente Anos 1', 'Serviço Inventado', null, 'Enviado', null],
    [`26-11-${ANO_REAL}`, `0802/${FUTURO}`, 'Cliente Anos 2', 'Serviço Inventado', null, 'Enviado', null],
    [`27-11-${FUTURO}`, `0803/${ANO_REAL}`, 'Cliente Anos 3', 'Serviço Inventado', null, 'Enviado', null],
    [`10-10-${ANO_REAL - 1}`, `0804/${ANO_REAL}`, 'Cliente Anos 4', 'Serviço Inventado', null, 'Enviado', null],
    [`15-10-${ANO_REAL}`, `0805/${ANO_REAL}`, 'Cliente Anos 5', 'Serviço Inventado', `16-10-${FUTURO}`, 'Enviado', null],
  ] }]))]);
  await page.waitForFunction(() => /Cliente Anos 1/.test((document.getElementById('imp-orc') || { innerText: '' }).innerText), null, { timeout: 5000 });
  ok(await page.$$eval('tr.imp-l[data-tipo="orc"] input.imp-ck', (xs) => xs.length) === 5, '12: as 5 linhas têm caixa');
  const marcadas12 = await page.$$eval('tr.imp-l[data-tipo="orc"]', (xs) => xs.filter((x) => x.querySelector('input.imp-ck').checked).map((x) => x.innerText));
  ok(marcadas12.length === 1 && /Cliente Anos 1/.test(marcadas12[0]), '12: só a linha normal vem marcada (as de ano fora do normal ficam por marcar)', marcadas12);
  ok((await page.textContent('#impBtn')).trim() === 'Importar 3 pedidos', '12: o botão diz «Importar 3 pedidos» (1 destes orçamentos e os 2 PAT da secção 11)', await page.textContent('#impBtn'));
  const razoes = await page.$$eval('tr.imp-l[data-tipo="orc"]', (xs) => xs.map((x) => (x.querySelector('.imp-tags') || { innerText: '' }).innerText.replace(/\s+/g, ' ').trim()));
  ok(razoes[0] === '' && razoes.slice(1).every((t) => /confirma/i.test(t)), '12: as outras 4 dizem porque ficaram por marcar', razoes);
  ok(razoes.length === 5 && [1, 2, 4].every((i) => razoes[i].indexOf(String(FUTURO)) >= 0) && /diferente/.test(razoes[3]), '12: a razão nomeia o ano ou a data em causa', razoes);
  ok(/4 linhas/.test((await page.textContent('#imp-duvida-orc').catch(() => '')) || ''), '12: o cabeçalho diz quantas linhas precisam de um olhar');
  await page.click('tr.imp-l[data-tipo="orc"] input.imp-ck >> nth=1');
  ok((await page.textContent('#impBtn')).trim() === 'Importar 4 pedidos', '12: a pessoa pode marcar uma delas à mão', await page.textContent('#impBtn'));

  // 13. Com o passo de confirmação aberto as caixas ficam desligadas: o número do passo não fica velho.
  await page.click('#impBtn');
  await page.waitForSelector('#impConfirma');
  const caixas13 = await page.$$eval('#impBody input.imp-ck, #impBody input.ctl-ck', (xs) => ({ n: xs.length, ligadas: xs.filter((x) => !x.disabled).length }));
  ok(caixas13.n > 0 && caixas13.ligadas === 0, '13: com a confirmação aberta nenhuma caixa se pode mexer', caixas13);
  ok(/Criar 4 pedidos/.test(await page.textContent('#impConfirma')) && /Sim, importar 4/.test(await page.textContent('#impSim')), '13: o passo diz 4 e o botão também');
  await page.click('#impNao');
  await page.waitForFunction(() => !document.getElementById('impConfirma'), null, { timeout: 3000 });
  ok(await page.$$eval('#impBody input.imp-ck', (xs) => xs.length > 0 && xs.every((x) => !x.disabled)), '13: ao cancelar as caixas voltam a poder mexer-se');
  ok(await total() === antes10 + n10, '13: nada se escreveu', await total());

  // 14. Um ficheiro largado que não é .xlsx diz porque foi ignorado.
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['x'], 'pat-antigo.xls'));
    document.getElementById('impDrop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(() => /pat-antigo\.xls/.test((document.getElementById('impMsg') || {}).textContent || ''), null, { timeout: 3000 }).catch(() => {});
  ok(/pat-antigo\.xls/.test(await page.textContent('#impMsg')) && /\.xlsx/.test(await page.textContent('#impMsg')), '14: um .xls largado na caixa diz que só se leem .xlsx', await page.textContent('#impMsg'));

  ok(ctx.erros.length === 0, 'sem erros de JavaScript (escritório)', ctx.erros);
  ok(ctx.consola.length === 0, 'sem erros na consola (escritório)', ctx.consola);

  // 8. O técnico não vê o bloco.
  const ctxT = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const T = await abre(ctxT);
  await entra(T, CONTAS.tecnico);
  await T.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
  await esperaPronto(T);
  await T.waitForLoadState('networkidle');
  await T.evaluate(() => { location.hash = '#prazos'; });
  await espera(400);
  const visivelT = await T.evaluate(() => { const s = document.getElementById('impSec'); return !!s && !s.hidden && getComputedStyle(s).display !== 'none' && s.getClientRects().length > 0; });
  ok(!visivelT, '8: o técnico não vê o bloco «Importar do Excel»');
  ok(!(await T.$('#impInput')), '8: o técnico nem tem a caixa de ficheiros na página');
  ok(await T.$eval('#v-prazos', (x) => x.hidden), '8: a vista das definições não abre ao técnico');
  ok(ctxT.erros.length === 0 && ctxT.consola.length === 0, 'sem erros no aparelho do técnico', [ctxT.erros, ctxT.consola]);

  await fim();
} catch (e) { await rebentou(e); }
