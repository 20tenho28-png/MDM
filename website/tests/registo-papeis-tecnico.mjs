/* Registo: o técnico sem orçamentação nem dinheiro, a folha de obra só de leitura e o papel «Admin» (decisões do dono,
   06/12/2026). Postgres local com os SQL de produção e dados inventados, stub do Supabase, Chromium.
   - Técnico: nenhuma entrada para o orçamento (cartão do pedido, «⋯» da Tabela, Definições); em vez disso «Pedir orçamento»,
     que escreve no histórico e põe a próxima ação para o escritório (também sem rede, pela fila do aparelho) e nunca abre
     nada para o cliente. Nenhum «€» nas vistas que abre (Hoje, Seguimentos, Tabela, Quadro, Lista do tablet, Agenda,
     Contactos e ficha, cada pedido, folha de obra e relatório; o rodapé legal do relatório, com o capital social, é do
     papel e não é dinheiro do trabalho), sem as colunas «Valor» e «Previsão» nem o valor em «Dados do pedido».
   - Folha de obra do técnico: o mesmo papel, só para ler (nada editável, sem «Guardar», sem modos, sem preços nem
     totais, sem «Factura Nº»), com os materiais que o escritório escreveu; abrir uma folha que ainda não existe não grava.
     Em «O meu dia», «Começar» numa instalação abre o relatório (que ele preenche) e «Folha de obra» abre a folha para ler.
   - Relatório: o técnico preenche; os valores dos materiais ficam vazios e fechados para ele (sem perder os do escritório).
   - Escritório e Admin: continuam com o orçamento, os valores e a folha editável; o papel «chefe» aparece como «Admin».
   - Base de dados: o técnico não lê a tabela de preços nem as outras chaves do orçamento e das tarifas, e não avança o
     contador dos números do orçamento (REST e Postgres direto). No Storage («relatorios»), só lê os PDF do RI que ele
     próprio gravou (sem valores); os que o escritório grava levam os valores dos materiais e ficam-lhe fechados, também
     no «⋯» do relatório.
   - Técnico escolhido como Admin dos Seguimentos: os números de Hoje sem «Previsão em aberto» nem outro valor em euros.
   - Aceite de um orçamento com várias opções: o técnico escolhe a opção sem ver valores, e as ajudas não falam do valor;
     «Dados do pedido» sem ajudas que o mandem escrever o valor ou mudar o orçamento.
   - Folha de obra que o escritório ainda não preparou: o técnico vê-a vazia, sem número (nem provisório) e sem linhas.
   Uso: node website/tests/registo-papeis-tecnico.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, ANO, PED } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

async function api(page, metodo, caminho, corpo) {
  return page.evaluate(async ({ metodo, caminho, corpo, host }) => {
    const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x));
    const s = JSON.parse(localStorage.getItem(k));
    const r = await fetch(`https://${host}${caminho}`, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { apikey: 'chave-publica', authorization: 'Bearer ' + s.access_token, 'content-type': 'application/json', prefer: 'return=representation' } });
    const t = await r.text();
    let j = null; try { j = JSON.parse(t); } catch (e) { j = t; }
    return { status: r.status, corpo: j };
  }, { metodo, caminho, corpo, host: SUPABASE_HOST });
}
async function entrar(conta, disp = {}) {
  const ctx = await aparelho({ ...disp, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const page = await abre(ctx);
  page.on('dialog', (d) => d.accept());
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
const pedido = async (id) => (await bd.json(`select versao, dados from public.pedidos where id = '${id}'`))[0];
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const HA = (dia, hh) => `public.ag_hora('${dia}', '${hh}')`;
const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const segunda = (iso) => soma(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7));
// Bloco 5 (11/12/2026): no computador o histórico passou para uma coluna ao lado do corpo da ficha (#fichaLado, dentro de
// #sheet). Espera-se por um título em qualquer das duas, e o «sem €» do técnico lê a ficha inteira (corpo e histórico).
const abrePedido = async (page, id) => {
  await page.evaluate((x) => { location.hash = '#p/' + x; }, id);
  await page.waitForSelector('#sheetWrap:not([hidden]) #sheet h3');
  await espera(300);
};
const fechaPedido = async (page) => { await page.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); }); await espera(200); };
const fechaFolha = async (page) => { await page.evaluate(() => { if (!document.getElementById('folhaWrap').hidden) document.getElementById('folhaFechar').click(); }); await espera(250); };
const fechaRI = async (page) => { await page.evaluate(() => { if (!document.getElementById('riWrap').hidden) document.getElementById('riFechar').click(); }); await espera(250); };
const vista = async (page, v) => { await page.evaluate((x) => { location.hash = '#' + x; }, v); await espera(700); return page.$eval('#v-' + v, (b) => (b.hidden ? null : b.textContent)); };
const ORC_ENTRADA = /Fazer orçamento|Fazer o orçamento|Abrir o orçamento|Fazer no registo|Registar orçamento enviado|Orçamento enviado/;

// Um RI inteiro (como riVazio da página), com valores nos materiais escritos pelo escritório.
const riCheio = (num) => ({
  id: 'riTeste1', grupo: 'riTeste1', num, numProv: false, pag: '1', de: '1', dataInicio: hojeLx(), tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '',
  cliente: 'Condomínio Fictício Delta', morada: 'Rua Inventada 4', contacto: '900 000 004', tipo: {}, tipoOutro: '',
  linhas: Array.from({ length: 10 }, () => ({ desc: '', tec: '', data: '', ini: '', fim: '' })), horasNormais: '', horasExtras: '',
  materiais: [{ desc: 'Tubo de teste', adq: true, stk: false, cli: false, qtd: '2', vun: '12,50', vtot: '25,00' }]
    .concat(Array.from({ length: 11 }, () => ({ desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' }))),
  orcSim: false, orcNao: false, orcNum: '', obs: ['', '', '', '', '', ''], taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
  concluidaNao: false, concluidaSim: false, assTec: '', cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: 'Obra de teste', equip: [], guardadoEm: new Date().toISOString(),
});

try {
  await prepara('registo-papeis-tecnico');
  const HOJE = hojeLx();
  const P1 = PED(1), P2 = PED(2), P3 = PED(3), P4 = PED(4);
  // Tabela de preços, contador e tarifas (valores inventados), uma folha com preços, um RI com valores e notas com «€».
  await bd.sql(`insert into public.config (chave, valor) values
    ('orcamento', '{"iva":23,"itens":[{"g":"equip","ref":"TESTE1","desc":"Aparelho inventado","preco":"999"}]}'),
    ('orcamento_numero', '{"ano":${ANO},"n":7}'),
    ('tarifas', '{"ultimaFolha":159,"ultimaFolhaAno":${ANO}}')`);
  const folha = { num: `160/${ANO}`, estado: 'aberta', fatura: '', emissao: HOJE, cliente: 'Condomínio Fictício Delta', morada: 'Rua Inventada 4',
    refInterna: P4, pedidoPor: 'Contacto 4', local: 'Lisboa', instalacao: '', pat: '', orcamento: `ORC0002_${ANO}`, dataExecucao: '',
    trabalhos: 'Execução dos seguintes trabalhos de teste:\n- Montar aparelho inventado', observacoes: 'Levar escadote', executante: 'Técnico Teste', tipo: '', tipoOutro: '', taxaDeslocacao: true,
    linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 3, custo: 25, venda: 30 },
             { g: 'mat', ref: 'MAT1', desc: 'Material inventado da obra', qtd: 2, custo: 40, venda: 55 }],
    guardadaEm: new Date().toISOString(), totalCustos: 155, totalDebito: 200 };
  const notaEur = { em: new Date().toISOString(), texto: `Orçamento ORC0002_${ANO} emitido (rev. 1, 1 opção: 2 500,00 € s/IVA)` };
  const notaFolha = { em: new Date().toISOString(), texto: `Folha de obra 160/${ANO} atualizada (200,00 € a debitar)` };
  const ri4 = riCheio(`160/${ANO}`);
  const PDF_ESC = `${P4}/relatorio-intervencao-escritorio-teste.pdf`;
  ri4.pdf = { caminho: PDF_ESC, em: new Date().toISOString(), por: 'Escritório Teste', de: ri4.guardadoEm };
  await bd.sql(`update public.pedidos set dados = dados || $j$${JSON.stringify({ folha, ris: [ri4] })}$j$::jsonb
    || jsonb_build_object('historico', (dados -> 'historico') || $j$${JSON.stringify([notaEur, notaFolha])}$j$::jsonb) where id = '${P4}'`);
  await bd.sql(`update public.pedidos set dados = dados || jsonb_build_object('historico', (dados -> 'historico') || $j$${JSON.stringify([notaEur])}$j$::jsonb) where id = '${P3}'`);
  await bd.sql(`update public.clientes set dados = dados || '{"equipamentos":[{"id":"eqT1","marca":"Marca Inventada","modelo":"Modelo X1","serie":"SER12345","local":"sala"}]}'::jsonb where id = 'cliente ficticio alfa'`);
  await bd.sql(`update public.pedidos set dados = dados || '{"estado":"visita_marcada","dataVisita":"${HOJE}","horaVisita":"10:00"}'::jsonb where id = '${P1}'`);
  // Um orçamento enviado ao cliente (PDF da revisão 1) com duas opções, à espera da decisão (valores inventados).
  const PORC = `PED0090_${ANO}`;
  const orcC = { num: `ORC0090_${ANO}`, rev: 1, titulo: 'Orçamento de teste', cliente: { nome: 'Cliente Fictício Opções', tipo: 'particular' }, recomendada: 'A', comuns: [], divisoes: [],
    opcoes: [{ k: 'A', titulo: 'Opção inventada um', marca: '', linhas: [{ desc: 'Aparelho inventado um', qtd: 1, preco: 1950, iva: 23 }] },
             { k: 'B', titulo: 'Opção inventada dois', marca: '', linhas: [{ desc: 'Aparelho inventado dois', qtd: 1, preco: 2400, iva: 23 }] }] };
  const orc2 = { ...orcC, emitidoEm: new Date().toISOString(), enviadoRev: 1, ultimoPdf: { rev: 1, conteudo: orcC } };
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${PORC}', dados || jsonb_build_object('cliente', 'Cliente Fictício Opções', 'estado', 'espera_cliente', 'esperaMotivo', 'decisao', 'num', '${orcC.num}', 'valor', 1950)
      || $j$${JSON.stringify({ orcamento: orc2 })}$j$::jsonb, 1, now(), atualizado_por from public.pedidos where id = '${P3}'`);
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  const marca = async (p, tipo, ini, fimM) => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${p}', '${tipo}', array['${TEC}']::uuid[], ${ini}, ${fimM}, 'marcada', 'escritorio') returning id`)).trim().split('\n')[0]);
  await marca(P4, 'instalacao', HA(HOJE, '08:00'), HA(HOJE, '17:00'));
  await marca(P1, 'visita', HA(HOJE, '10:00'), HA(HOJE, '11:00'));
  // Para a grelha da agenda: uma visita no dia útil seguinte (a grelha só tem dias úteis), seja que dia for hoje.
  const UTIL = (await bd.sql(`select to_char(d, 'YYYY-MM-DD') from generate_series('${HOJE}'::date + 1, '${HOJE}'::date + 20, interval '1 day') d
    where public.ag_util(d::date, public.ag_cfg()) order by d limit 1`)).trim();
  const mVis = await marca(P2, 'visita', HA(UTIL, '15:00'), HA(UTIL, '16:00'));

  // ---------- 1. Base de dados: o técnico sem tabela de preços, sem chaves do orçamento e sem o contador ----------
  const T = await entrar(CONTAS.tecnico);
  const E = await entrar(CONTAS.escritorio);
  for (const chave of ['orcamento', 'orcamento_numero', 'orcamento_motor', 'tarifas']) {
    const r = await api(T.page, 'GET', `/rest/v1/config?select=chave,valor&chave=eq.${chave}`);
    ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, `1: o técnico não lê a chave «${chave}»`, r);
  }
  let r = await api(E.page, 'GET', '/rest/v1/config?select=chave&chave=in.(orcamento,orcamento_numero,tarifas)');
  ok(r.status === 200 && r.corpo.length === 3, '1: o escritório lê a tabela de preços, o contador e as tarifas', r);
  r = await api(T.page, 'PATCH', '/rest/v1/config?chave=eq.orcamento_numero', { valor: { ano: ANO, n: 99 } });
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, '1: o técnico não avança o contador do orçamento (nenhuma linha mudada)', r);
  r = await api(E.page, 'PATCH', '/rest/v1/config?chave=eq.orcamento_numero', { valor: { ano: ANO, n: 7 } });
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 1, '1: o escritório continua a avançar o contador do orçamento', r);
  await bd.sql(`delete from public.config where chave = 'orcamento_numero'`);
  r = await api(T.page, 'POST', '/rest/v1/config', { chave: 'orcamento_numero', valor: { ano: ANO, n: 1 } });
  ok(r.status === 403, '1: o técnico não cria o contador do orçamento (403)', r);
  await bd.sql(`insert into public.config (chave, valor) values ('orcamento_numero', '{"ano":${ANO},"n":7}') on conflict (chave) do update set valor = excluded.valor`);
  const comoTecnico = (q) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${CONTAS.tecnico.email}"}'; ${q}; commit;`);
  ok((await comoTecnico(`select count(*) from public.config where chave in ('orcamento', 'orcamento_numero', 'orcamento_motor', 'tarifas', 'objetivos')`)).trim() === '0',
    '1: no Postgres, o técnico conta 0 linhas das chaves do orçamento e das tarifas');
  let codigo = null;
  try { await comoTecnico(`update public.config set valor = '{"n":100}'::jsonb where chave = 'orcamento_numero' returning chave`); } catch (e) { codigo = e.code; }
  const n7 = await bd.json(`select valor from public.config where chave = 'orcamento_numero'`);
  ok(n7[0].valor.n === 7, '1: no Postgres, o update do técnico ao contador não muda nada', [codigo, n7]);
  codigo = null;
  try { await comoTecnico(`insert into public.config (chave, valor) values ('orcamento_numero_x', '{}')`); } catch (e) { codigo = e.code; }
  ok(codigo === '42501', '1: no Postgres, o técnico não escreve em config (42501)', codigo);
  ok((await comoTecnico(`select count(*) from public.config where chave = 'probabilidades'`)).trim() === '1', '1: o técnico continua a ler as outras chaves');
  // Storage: o PDF do RI que o escritório grava leva os valores dos materiais; o técnico só lê os que ele gravou.
  const armazem = (page, caminho, corpo, tipo) => page.evaluate(async ({ caminho, corpo, tipo, host }) => {
    const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x));
    const s = JSON.parse(localStorage.getItem(k));
    const r = await fetch(`https://${host}${caminho}`, { method: 'POST', body: corpo, headers: { apikey: 'chave-publica', authorization: 'Bearer ' + s.access_token, 'content-type': tipo } });
    return { status: r.status, corpo: await r.text() };
  }, { caminho, corpo, tipo, host: SUPABASE_HOST });
  const PDF_TEC = `${P4}/relatorio-intervencao-tecnico-teste.pdf`;
  const assina = (page, cam) => armazem(page, `/storage/v1/object/sign/relatorios/${cam}`, JSON.stringify({ expiresIn: 60 }), 'application/json');
  r = await armazem(E.page, `/storage/v1/object/relatorios/${PDF_ESC}`, '%PDF-1.4 escritorio Val. Unit. 12,50', 'application/pdf');
  ok(r.status === 200, '1: o escritório grava o PDF do RI', r);
  r = await assina(T.page, PDF_ESC);
  ok(r.status === 404 && !/token=/.test(r.corpo), '1: o técnico não consegue o link do PDF que o escritório gravou (com valores)', r);
  r = await armazem(T.page, `/storage/v1/object/relatorios/${PDF_TEC}`, '%PDF-1.4 tecnico', 'application/pdf');
  ok(r.status === 200, '1: o técnico continua a gravar o PDF do RI dele', r);
  r = await assina(T.page, PDF_TEC);
  ok(r.status === 200 && /token=/.test(r.corpo), '1: e a abrir o PDF que ele gravou', r);
  r = await assina(E.page, PDF_TEC);
  ok(r.status === 200 && /token=/.test(r.corpo), '1: o escritório abre o PDF do técnico', r);
  const subTec = (await bd.sql(`select owner from storage.objects where name = '${PDF_TEC}'`)).trim();
  const vistos = (await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${CONTAS.tecnico.email}","sub":"${subTec}"}';
    select string_agg(name, ',') from storage.objects where bucket_id = 'relatorios' and name like '${P4}/%'; commit;`)).trim();
  ok(subTec && vistos === PDF_TEC, '1: no Postgres, o técnico só vê o PDF que ele gravou', [subTec, vistos]);

  // ---------- 2. Técnico: nenhum «€» nas vistas e nenhuma entrada para o orçamento ----------
  // O escritório escolheu este técnico como Admin dos Seguimentos (recebe a cobrança): Hoje mostra-lhe os números.
  await bd.sql(`update public.config set valor = jsonb_set(valor, '{chefe}', to_jsonb('${CONTAS.tecnico.nome}'::text)) where chave = 'seguimentos'`);
  await T.page.reload(); await T.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome); await T.page.waitForLoadState('networkidle');
  for (const v of ['hoje', 'seguimentos', 'gerir', 'pipeline', 'agenda', 'contactos']) {
    const t = await vista(T.page, v);
    ok(t !== null && !t.includes('€'), `2: sem «€» na vista ${v} do técnico`, t && t.slice(Math.max(0, t.indexOf('€') - 120), t.indexOf('€') + 20));
  }
  await vista(T.page, 'hoje');
  const dono2 = await T.page.$eval('#hjDono', (b) => ({ hidden: b.hidden, txt: b.textContent }));
  ok(!dono2.hidden && /Para decidir/.test(dono2.txt) && !dono2.txt.includes('€') && !/Previsão|Faturado|Por pagar/.test(dono2.txt),
    '2: o técnico escolhido como Admin dos Seguimentos vê os números de Hoje sem valores em euros', dono2);
  await bd.sql(`update public.config set valor = jsonb_set(valor, '{chefe}', '""'::jsonb) where chave = 'seguimentos'`);
  await vista(T.page, 'gerir');
  const cols = await T.page.$$eval('#tabela thead th', (xs) => xs.map((x) => x.textContent.replace('⋯', '').trim()));
  ok(cols.includes('Cliente') && !cols.includes('Valor') && !cols.includes('Previsão'), '2: a Tabela do técnico sem «Valor» nem «Previsão»', cols);
  ok(await T.page.$eval('#v-prazos', (x) => x.hidden) && !(await T.page.$eval('#orcCfg', (x) => x.offsetParent !== null)), '2: Definições e a tabela de preços (#orcCfg) fechadas ao técnico');
  for (const id of [P1, P2, P3, P4, PED(5), PED(6)]) {
    await abrePedido(T.page, id);
    const t = await T.page.$eval('#sheet', (b) => b.textContent);
    const bts = await T.page.$$eval('#sheetWrap button', (xs) => xs.map((x) => x.textContent.trim()));
    ok(!t.includes('€'), `2: sem «€» no pedido ${id} do técnico`, t.slice(Math.max(0, t.indexOf('€') - 120), t.indexOf('€') + 20));
    ok(!bts.some((b) => ORC_ENTRADA.test(b)), `2: o pedido ${id} do técnico sem botões do orçamento`, bts.filter((b) => ORC_ENTRADA.test(b)));
    if (id !== PED(6)) ok(bts.includes('Pedir orçamento'), `2: o pedido ${id} do técnico tem «Pedir orçamento»`, bts);
    await T.page.click('#sheetWrap details.dados summary'); await espera(150);
    ok(!(await T.page.$('#d-valor')), `2: «Dados do pedido» ${id} sem o valor`);
    await T.page.click('#sheetAcoes .mais-b'); await espera(150);
    const its = await T.page.$$eval('[role=menuitem]', (xs) => xs.map((x) => x.textContent.trim()));
    ok(!its.some((x) => ORC_ENTRADA.test(x)), `2: o «⋯» do passo do pedido ${id} sem orçamento`, its);
    await T.page.keyboard.press('Escape'); await espera(100);
    await fechaPedido(T.page);
  }
  // O «⋯» da linha da Tabela (onde estava «Fazer o orçamento»).
  await vista(T.page, 'gerir');
  const maisTb = await T.page.$(`#tabela tr[data-id="${P3}"] .mais-b`);
  if (maisTb) {
    await maisTb.click(); await espera(150);
    const its = await T.page.$$eval('[role=menuitem]', (xs) => xs.map((x) => x.textContent.trim()));
    ok(!its.some((x) => ORC_ENTRADA.test(x)), '2: o «⋯» da linha da Tabela do técnico sem orçamento', its);
    await T.page.keyboard.press('Escape');
  }
  // Ficha do cliente (Contactos).
  await vista(T.page, 'contactos');
  await T.page.click('#cliTabela button:has-text("Gama")'); await espera(400);
  const ficha = await T.page.$eval('#sheetBody', (b) => b.textContent);
  ok(!ficha.includes('€'), '2: sem «€» na ficha do cliente', ficha.slice(Math.max(0, ficha.indexOf('€') - 120), ficha.indexOf('€') + 20));
  await fechaPedido(T.page);

  // ---------- 2b. Aceite de um orçamento com duas opções; «Dados do pedido»; o PDF do RI do escritório ----------
  await abrePedido(T.page, PORC);
  ok(!(await T.page.$eval('#sheet', (b) => b.textContent)).includes('€'), '2b: sem «€» no pedido com o orçamento de duas opções');
  await T.page.click('#sheetWrap details.dados summary'); await espera(150);
  const dados2b = await T.page.$eval('#sheetWrap details.dados', (b) => b.textContent);
  ok(!/escreve-se aqui|mudam-se lá|O número vem do orçamento|não foi enviado nem aceite/.test(dados2b) && !(await T.page.$('#d-num-aux')),
    '2b: «Dados do pedido» do técnico sem a ajuda do valor e do orçamento', dados2b.slice(0, 400));
  let btAceitou = await T.page.$('#sheetWrap button:has-text("Aceitou: começar o trabalho")');
  if (!btAceitou) {
    await T.page.click('#sheetAcoes .mais-b'); await espera(150);
    btAceitou = await T.page.$('[role=menuitem]:has-text("Aceitou: começar o trabalho")');
  }
  ok(!!btAceitou, '2b: o técnico tem «Aceitou: começar o trabalho»');
  if (btAceitou) {
    await btAceitou.click();
    await T.page.waitForSelector('#t-opcao', { timeout: 5000 }).catch(() => {});
    const op2b = await T.page.$$eval('#t-opcao option', (xs) => xs.map((x) => x.textContent));
    const form2b = await T.page.$eval('#sheetBody', (b) => b.textContent);
    ok(op2b.length === 2 && op2b.every((x) => !x.includes('€') && !/\d/.test(x.replace(/^Opção [AB]/, ''))) && /Opção inventada um/.test(op2b[0]),
      '2b: «Que opção aceitou» sem valores para o técnico', op2b);
    ok(!form2b.includes('€') && !/o valor do pedido|o valor da opção/i.test(form2b), '2b: o passo do aceite sem «€» e sem falar do valor', form2b.slice(0, 500));
  }
  await fechaPedido(T.page);
  ok(((await pedido(PORC)).dados.estado === 'espera_cliente'), '2b: ver o passo do aceite não grava nada');
  // O RI de P4 tem o PDF que o escritório gravou: o técnico não tem «Abrir o PDF» (nem «Preparar envio») no «⋯».
  await abrePedido(T.page, P4);
  ok((await T.page.$$('#sheetWrap .ri-lst .mais-b')).length === 0, '2b: sem o «⋯» do PDF do RI que o escritório gravou');
  await fechaPedido(T.page);

  // ---------- 3. «Pedir orçamento»: histórico e próxima ação para o escritório, com rede e sem rede ----------
  const paginas0 = T.ctx.pages().length;
  await abrePedido(T.page, P2);
  await T.page.click('#sheetWrap button:has-text("Pedir orçamento")');
  await T.page.waitForSelector('#po-notas');
  await T.page.fill('#po-notas', 'Duas salas, ver tubagem');
  await T.page.click('#po-ok');
  const d3 = await ateQue(async () => { const x = (await pedido(P2)).dados; return /^Pedido de orçamento do técnico/.test(x.historico.slice(-1)[0].texto) ? x : null; });
  ok(d3 && d3.historico.slice(-1)[0].texto === 'Pedido de orçamento do técnico: Duas salas, ver tubagem', '3: «Pedir orçamento» escreve a nota no histórico', d3 && d3.historico.slice(-1)[0]);
  ok(d3 && d3.proximaAcao === 'Fazer orçamento (pedido pelo técnico)' && d3.dataProximaAcao === HOJE, '3: e a próxima ação para o escritório, para hoje', d3 && [d3.proximaAcao, d3.dataProximaAcao]);
  ok(d3 && d3.estado === 'visita_por_marcar' && !d3.orcamento, '3: o passo não muda e não nasce nenhum orçamento', d3 && d3.estado);
  ok(T.ctx.pages().length === paginas0, '3: nada se abre para o cliente (nenhuma janela nova)');
  await fechaPedido(T.page);
  // Sem rede: fica na fila do aparelho e grava quando a rede volta.
  await T.ctx.setOffline(true);
  await abrePedido(T.page, P3);
  await T.page.click('#sheetWrap button:has-text("Pedir orçamento")');
  await T.page.waitForSelector('#po-notas');
  await T.page.click('#po-ok');
  await espera(800);
  ok(!/^Pedido de orçamento do técnico/.test((await pedido(P3)).dados.historico.slice(-1)[0].texto), '3: sem rede, ainda nada na base de dados');
  await fechaPedido(T.page);
  await T.ctx.setOffline(false);
  await T.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const d3b = await ateQue(async () => { const x = (await pedido(P3)).dados; return /^Pedido de orçamento do técnico/.test(x.historico.slice(-1)[0].texto) ? x : null; }, 15000);
  ok(d3b && d3b.historico.slice(-1)[0].texto === 'Pedido de orçamento do técnico' && d3b.proximaAcao === 'Fazer orçamento (pedido pelo técnico)', '3: com a rede de volta, o pedido de orçamento sem notas grava-se', d3b && d3b.historico.slice(-1)[0]);

  // ---------- 4. Folha de obra do técnico: o mesmo papel, só para ler, sem dinheiro ----------
  const v4 = (await pedido(P4)).versao;
  await abrePedido(T.page, P4);
  await T.page.click('#sheetWrap .acao:has-text("Folha de obra") button');
  await T.page.waitForSelector('#folhaWrap:not([hidden]) #folha');
  await espera(300);
  const f4 = await T.page.evaluate(() => {
    const els = [...document.querySelectorAll('#folha input, #folha select, #folha textarea')];
    const vis = (s) => { const e = document.querySelector(s); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' && e.offsetParent !== null; };
    return { editaveis: els.filter((e) => !e.disabled && !e.readOnly).map((e) => e.getAttribute('aria-label') || e.name), txt: document.getElementById('folhaWrap').textContent,
      valores: els.map((e) => e.value).join('|'), guardar: vis('#folhaGuardar'), modos: vis('#folhaModos'), add: document.querySelectorAll('#folha .f-add, #folha .f-tab .x').length,
      precos: [...document.querySelectorAll('#folha input[aria-label="Preço unitário"]')].map((e) => e.value), totais: [...document.querySelectorAll('#folha .f-tots td[id]')].map((e) => e.textContent),
      fatura: !!document.getElementById('f-fatura'), titulo: document.querySelector('#folha .f-tit') && document.querySelector('#folha .f-tit').textContent };
  });
  ok(f4.editaveis.length === 0, '4: nada é editável na folha do técnico', f4.editaveis);
  ok(!f4.guardar && !f4.modos && f4.add === 0, '4: sem «Guardar», sem modos, sem «+ linha» nem «×»', f4);
  ok(!f4.txt.includes('€') && !/€/.test(f4.valores) && f4.precos.every((x) => x === '') && f4.totais.every((x) => x === ''), '4: sem preços, sem totais e sem «€»', [f4.precos, f4.totais]);
  ok(!f4.fatura && !/Factura/.test(f4.txt), '4: sem «Factura Nº»');
  ok(/Folha de Obra/.test(f4.titulo || '') && /Material inventado da obra/.test(f4.valores) && /Montar aparelho inventado/.test(f4.valores) && /Levar escadote/.test(f4.valores),
    '4: o mesmo papel, com o que fazer, os materiais e as notas do escritório', f4.valores.slice(0, 300));
  await fechaFolha(T.page);
  await fechaPedido(T.page);
  ok((await pedido(P4)).versao === v4, '4: ler a folha não grava nada');

  // ---------- 5. O meu dia: «Começar» numa instalação abre o relatório; a folha abre-se para ler ----------
  await vista(T.page, 'hoje');
  await T.page.waitForSelector('#hjFila .td-hoje .td-c');
  const cardP1 = T.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Cliente Fictício Alfa' });
  await cardP1.locator('button:has-text("Folha de obra")').click();
  await T.page.waitForSelector('#folhaWrap:not([hidden]) #folha');
  await espera(300);
  const f5 = await T.page.evaluate(() => ({ editaveis: [...document.querySelectorAll('#folha input, #folha select, #folha textarea')].filter((e) => !e.disabled && !e.readOnly).length,
    nota: (document.querySelector('#folhaWrap .f-nota') || {}).textContent || '', txt: document.getElementById('folhaWrap').textContent }));
  ok(f5.editaveis === 0 && !f5.txt.includes('€'), '5: a folha de uma visita, a partir do cartão, abre-se só para ler', f5);
  ok(/Marca Inventada/.test(f5.nota) && /10:00/.test(f5.nota), '5: com a visita marcada e os equipamentos do cliente', f5.nota);
  const f5b = await T.page.evaluate(() => ({ num: (document.querySelector('#folha input[aria-label="Número da folha"]') || {}).value, prov: !!document.querySelector('#folha .f-prov'),
    linhas: document.querySelectorAll('#folha tr[data-g]').length, barra: document.getElementById('folhaBarTitulo').textContent, nota: (document.querySelector('#folhaWrap .f-nota') || {}).textContent || '' }));
  ok(f5b.num === '' && !f5b.prov && !/provisória/.test(f5b.barra) && f5b.linhas === 0, '5: a folha que o escritório ainda não preparou não inventa número nem linhas', f5b);
  ok(/ainda não foi preparada pelo escritório/.test(f5b.nota), '5: e diz que ainda não foi preparada', f5b.nota);
  await fechaFolha(T.page);
  ok(!(await pedido(P1)).dados.folha, '5: abrir a folha que ainda não existe não a grava');
  const cardP4 = T.page.locator('#hjFila .td-hoje .td-c', { hasText: 'Condomínio Fictício Delta' });
  await cardP4.locator('button:has-text("Começar")').click();
  await T.page.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  await espera(300);
  const ri5 = await T.page.evaluate(() => ({ cli: document.querySelector('#riPg input[aria-label="Cliente"]').readOnly, guardar: !document.getElementById('riGuardar').hidden }));
  ok(!ri5.cli && ri5.guardar, '5: «Começar» numa instalação abre o relatório, para preencher', ri5);
  await fechaRI(T.page);
  const d5 = await ateQue(async () => { const x = (await pedido(P4)).dados; return (x.ris || []).length === 2 ? x : null; });
  ok(d5 && d5.folha.num === `160/${ANO}` && d5.folha.totalDebito === 200, '5: o relatório grava-se e a folha fica como estava', d5 && d5.folha);

  // Na agenda, o detalhe da marcação: «Começar» (o relatório) e a folha de obra só para ler.
  await T.page.evaluate(() => { location.hash = '#agenda'; });
  await T.page.waitForSelector('#agSemana .ag-grid', { timeout: 8000 });
  await espera(400);
  if (segunda(UTIL) !== segunda(HOJE)) { await T.page.click('#agNext'); await espera(400); }
  await T.page.click(`#agSemana .ag-c[data-id="${mVis}"] .ag-cb`);
  await T.page.waitForSelector('#agDet .ag-det', { timeout: 5000 });
  const btsAg = await T.page.$$eval('#agDet .sg-b > button', (xs) => xs.map((x) => x.textContent.trim()));
  ok(btsAg.includes('Começar') && btsAg.includes('Folha de obra'), '5: o detalhe da marcação na agenda tem «Começar» e «Folha de obra»', btsAg);
  await T.page.click('#agDet .sg-b > button:has-text("Folha de obra")');
  await T.page.waitForSelector('#folhaWrap:not([hidden]) #folha');
  const fAg = await T.page.evaluate(() => ({ editaveis: [...document.querySelectorAll('#folha input, #folha select, #folha textarea')].filter((e) => !e.disabled && !e.readOnly).length,
    txt: document.getElementById('folhaWrap').textContent }));
  ok(fAg.editaveis === 0 && !fAg.txt.includes('€'), '5: a folha aberta da agenda é só para ler, sem «€»', fAg.editaveis);
  await fechaFolha(T.page);
  ok(!(await pedido(P2)).dados.folha, '5: e continua sem gravar nada');

  // ---------- 6. Relatório: o técnico preenche, sem valores dos materiais ----------
  await abrePedido(T.page, P4);
  await T.page.click('#sheetWrap .ri-lst button:has-text("Abrir")');
  await T.page.waitForSelector('#riWrap:not([hidden]) #riPg input');
  await espera(300);
  const ri6 = await T.page.evaluate(() => {
    const vals = (l) => [...document.querySelectorAll(`#riPg input[aria-label="${l}"]`)].map((e) => ({ v: e.value, ro: e.readOnly }));
    const corpo = document.getElementById('riWrap').cloneNode(true); corpo.querySelectorAll('.ri-pfoot').forEach((x) => x.remove());
    return { vun: vals('Valor unitário'), vtot: vals('Valor total'), tot: document.getElementById('riMatTotal').value, txt: corpo.textContent,
      mat: (document.querySelector('#riPg input[aria-label="Material"]') || {}).value, matRo: (document.querySelector('#riPg input[aria-label="Material"]') || {}).readOnly };
  });
  ok(ri6.vun.every((x) => x.v === '' && x.ro) && ri6.vtot.every((x) => x.v === '' && x.ro) && ri6.tot === '', '6: os valores dos materiais vazios e fechados para o técnico', [ri6.vun[0], ri6.vtot[0], ri6.tot]);
  ok(!ri6.txt.includes('€'), '6: sem «€» no relatório (além do rodapé legal do papel)');
  ok(ri6.mat === 'Tubo de teste' && ri6.matRo === false, '6: o resto continua editável (materiais)', ri6);
  await T.page.fill('#riPg input[aria-label="Observações 1"]', 'Nota de teste do técnico');
  await T.page.click('#riGuardar');
  const d6 = await ateQue(async () => { const x = (await pedido(P4)).dados; const k = x.ris.find((y) => y.id === 'riTeste1'); return k && k.obs[0] === 'Nota de teste do técnico' ? k : null; });
  ok(d6 && d6.materiais[0].vun === '12,50' && d6.materiais[0].vtot === '25,00', '6: guardar o relatório não apaga os valores que o escritório escreveu', d6 && d6.materiais[0]);
  await fechaRI(T.page); await fechaPedido(T.page);
  ok(T.ctx.erros.length === 0, '6: sem erros de JavaScript no técnico', T.ctx.erros);

  // ---------- 7. Tablet do técnico: a Lista e Hoje sem «€» ----------
  const TT = await entrar(CONTAS.tecnico, { largura: 820, altura: 1180, tatil: true });
  for (const v of ['hoje', 'gerir']) {
    const t = await vista(TT.page, v);
    ok(t !== null && !t.includes('€'), `7: sem «€» na vista ${v} do tablet do técnico`, t && t.slice(Math.max(0, t.indexOf('€') - 120), t.indexOf('€') + 20));
  }
  await TT.ctx.close();

  // ---------- 8. Escritório e Admin: tudo como estava, e «Admin» em vez de «Chefe» ----------
  await E.page.reload(); await E.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome); await E.page.waitForLoadState('networkidle');
  await abrePedido(E.page, P3);
  let bts = await E.page.$$eval('#sheetWrap button', (xs) => xs.map((x) => x.textContent.trim()));
  ok(bts.some((b) => /Fazer orçamento|Fazer no registo|Abrir/.test(b)) && !bts.includes('Pedir orçamento'), '8: o escritório continua a fazer o orçamento', bts);
  ok((await E.page.$eval('#sheetBody', (b) => b.textContent)).includes('€'), '8: o escritório vê os valores no pedido');
  await E.page.click('#sheetWrap details.dados summary'); await espera(150);
  ok(!!(await E.page.$('#d-valor')), '8: e o valor em «Dados do pedido»');
  await fechaPedido(E.page);
  await abrePedido(E.page, P4);
  await E.page.click('#sheetWrap .ri-lst .mais-b').catch(() => {}); await espera(150);
  const itsE = await E.page.$$eval('[role=menuitem]', (xs) => xs.map((x) => x.textContent.trim()));
  ok(itsE.includes('Abrir o PDF'), '8: o escritório continua com «Abrir o PDF» do RI', itsE);
  await E.page.keyboard.press('Escape'); await espera(100);
  await E.page.click('#sheetWrap .acao:has-text("Folha de obra") button');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha');
  const fE = await E.page.evaluate(() => ({ guardar: !document.getElementById('folhaGuardar').hidden, modos: !document.getElementById('folhaModos').hidden,
    editaveis: [...document.querySelectorAll('#folha input')].filter((e) => !e.disabled).length, txt: document.getElementById('folhaWrap').textContent }));
  ok(fE.guardar && fE.modos && fE.editaveis > 5 && fE.txt.includes('€'), '8: a folha do escritório continua editável, com custos e débito', fE.guardar);
  await fechaFolha(E.page); await fechaPedido(E.page);
  await vista(E.page, 'gerir');
  const colsE = await E.page.$$eval('#tabela thead th', (xs) => xs.map((x) => x.textContent.replace('⋯', '').trim()));
  ok(colsE.includes('Valor'), '8: a Tabela do escritório com «Valor»', colsE);
  ok(E.ctx.erros.length === 0, '8: sem erros de JavaScript no escritório', E.ctx.erros);
  const A = await entrar(CONTAS.chefe);
  await vista(A.page, 'prazos');
  // Os emails de teste (chefe@...) e o nome «Chefe Teste» são dados inventados, não o nome do papel.
  const def = (await A.page.$eval('#v-prazos', (b) => b.innerText)).replace(/\S+@\S+/g, '');
  ok(/Admin \(recebe a cobrança em atraso\)/.test(def) && !/\bChefe\b(?! Teste)/.test(def) && !/\bchefe\b/.test(def), '8: Definições dizem «Admin», nunca «chefe»',
    def.split('\n').filter((l) => /chefe|Admin/i.test(l)));
  ok(await A.page.$eval('#orcCfg', (x) => x.offsetParent !== null), '8: o Admin tem a tabela de preços em Definições');
  const ajuda = await A.page.$eval('body', (b) => b.textContent);
  ok(!/Escritório e chefe|o chefe os validar/.test(ajuda), '8: as ajudas dizem «Admin»');
  ok(A.ctx.erros.length === 0, '8: sem erros de JavaScript no Admin', A.ctx.erros);
  await A.ctx.close();

  await fim();
} catch (e) { await rebentou(e); }
