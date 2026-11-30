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
   - Nenhum erro de JavaScript nem na consola.
   Uso: node website/tests/registo-importar.mjs (ou website/tests/registo/correr.sh). */
import zlib from 'node:zlib';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS } from './registo/comum.mjs';

/* ---------- Um .xlsx mínimo (zip com deflate e com «stored») ---------- */
const TAB_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TAB_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(entradas) { // entradas: [{nome, dados: Buffer, guardado?: boolean}]
  const locais = [], centrais = []; let desloca = 0;
  for (const e of entradas) {
    const nome = Buffer.from(e.nome), crc = crc32(e.dados), metodo = e.guardado ? 0 : 8;
    const dados = e.guardado ? e.dados : zlib.deflateRawSync(e.dados);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(metodo, 8);
    l.writeUInt32LE(crc, 14); l.writeUInt32LE(dados.length, 18); l.writeUInt32LE(e.dados.length, 22); l.writeUInt16LE(nome.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(metodo, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(dados.length, 20); c.writeUInt32LE(e.dados.length, 24); c.writeUInt16LE(nome.length, 28); c.writeUInt32LE(desloca, 42);
    locais.push(l, nome, dados); centrais.push(c, nome); desloca += 30 + nome.length + dados.length;
  }
  const cd = Buffer.concat(centrais), fimCd = Buffer.alloc(22);
  fimCd.writeUInt32LE(0x06054b50, 0); fimCd.writeUInt16LE(entradas.length, 8); fimCd.writeUInt16LE(entradas.length, 10); fimCd.writeUInt32LE(cd.length, 12); fimCd.writeUInt32LE(desloca, 16);
  return Buffer.concat([...locais, cd, fimCd]);
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const letra = (i) => String.fromCharCode(65 + i);
// Célula: texto (partilhado), número, {inline: texto}, ou null (vazia).
function xlsx(folhas) {
  const partilhadas = [], indice = new Map();
  const sst = (s) => { if (!indice.has(s)) { indice.set(s, partilhadas.length); partilhadas.push(s); } return indice.get(s); };
  const xmlFolhas = folhas.map((f) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    f.linhas.map((linha, i) => `<row r="${i + 1}">` + linha.map((c, j) => {
      if (c == null) return '';
      const ref = letra(j) + (i + 1);
      if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
      if (c && c.inline != null) return `<c r="${ref}" t="inlineStr"><is><t>${esc(c.inline)}</t></is></c>`;
      return `<c r="${ref}" t="s"><v>${sst(c)}</v></c>`;
    }).join('') + '</row>').join('') + '</sheetData></worksheet>');
  const entradas = [
    { nome: '[Content_Types].xml', dados: Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'), guardado: true },
    { nome: 'xl/workbook.xml', guardado: true, dados: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      folhas.map((f, i) => `<sheet name="${esc(f.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>') },
    { nome: 'xl/_rels/workbook.xml.rels', dados: Buffer.from('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      folhas.map((f, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`) },
    ...xmlFolhas.map((x, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, dados: Buffer.from(x) })),
  ];
  entradas.push({ nome: 'xl/sharedStrings.xml', dados: Buffer.from('<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    partilhadas.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('') + '</sst>') });
  return zip(entradas);
}
// Número de série do Excel de uma data AAAA-MM-DD.
const serie = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 86400000);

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

  ok(ctx.erros.length === 0, 'sem erros de JavaScript (escritório)', ctx.erros);
  ok(ctx.consola.length === 0, 'sem erros na consola (escritório)', ctx.consola);

  // 8. O técnico não vê o bloco.
  const ctxT = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const T = await abre(ctxT);
  await entra(T, CONTAS.tecnico);
  await T.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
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
