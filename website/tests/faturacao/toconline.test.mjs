/* Ligação ao programa de faturação (tarefa 2.1): testa o módulo puro da função do Supabase
   (website/registo/supabase/functions/faturacao/toconline.ts) sem rede, com um TOConline falso (fetch simulado), um
   relógio falso e armazéns em memória. As formas dos pedidos e das respostas do TOConline são as do adaptador, ainda
   por confirmar na tarefa 1.4: estes testes provam a lógica à volta (acesso, renovação, erros, repetições, chave de
   idempotência, quem pode chamar), não a forma da API verdadeira.
   Uso, da raiz do repositório:
     node --experimental-strip-types --test 'website/tests/faturacao/*.test.mjs' */
import test from 'node:test';
import assert from 'node:assert/strict';
import { criaFaturacao, ErroFaturacao, trata, lojaSupabase } from '../../registo/supabase/functions/faturacao/toconline.ts';

const API = 'https://api.toconline.teste';
const TOKEN_URL = 'https://app.toconline.teste/oauth/token';
const CFG = { apiUrl: API, tokenUrl: TOKEN_URL, clientId: 'cliente-de-teste', clientSecret: 'segredo-de-teste', refreshInicial: 'rt-inicial' };

const json = (corpo, status = 200, headers = {}) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });

// Relógio falso: dormir avança o tempo e fica registado.
function relogio(inicio = Date.UTC(2026, 10, 30, 10, 0, 0)) {
  const r = { t: inicio, sonos: [] };
  r.agora = () => r.t;
  r.dormir = async (ms) => { r.sonos.push(ms); r.t += ms; };
  return r;
}

function tokensEmMemoria(inicial = null) {
  const m = { valor: inicial, gravacoes: 0 };
  m.ler = async () => (m.valor ? { ...m.valor } : null);
  m.gravar = async (t) => { m.valor = { ...t }; m.gravacoes++; };
  return m;
}

function idempotenciaEmMemoria() {
  const linhas = new Map();
  return {
    linhas,
    async reservar(chave, acao) {
      if (linhas.has(chave)) return { ...linhas.get(chave), novo: false };
      linhas.set(chave, { acao, estado: 'em_curso', resultado: null });
      return { acao, estado: 'em_curso', resultado: null, novo: true };
    },
    async concluir(chave, resultado) { linhas.set(chave, { ...linhas.get(chave), estado: 'feito', resultado }); },
    async libertar(chave) { if (linhas.get(chave)?.estado === 'em_curso') linhas.delete(chave); },
  };
}

/* TOConline falso. Cada rota pode ter uma fila de respostas forçadas (status, ou 'rede' para o fetch rebentar) antes da
   resposta normal. Guarda cada pedido. */
function toconlineFalso({ relogio: rel } = {}) {
  const s = {
    pedidos: [], clientes: [{ id: 7, nif: '999999990', nome: 'Cliente Já Existente' }], documentos: [], recibos: [],
    access: 'at-1', refresh: 'rt-inicial', proximoAccess: 2, forcar: {}, refreshes: 0,
  };
  const forcado = (rota) => (s.forcar[rota] && s.forcar[rota].length ? s.forcar[rota].shift() : null);
  const base = async (url, init = {}) => {
    const u = new URL(String(url));
    const metodo = (init.method || 'GET').toUpperCase();
    const corpo = init.body ? String(init.body) : '';
    const h = Object.fromEntries(new Headers(init.headers || {}).entries());
    s.pedidos.push({ metodo, url: u.toString(), caminho: u.pathname, h, corpo });
    if (u.toString() === TOKEN_URL) {
      const f = forcado('token');
      if (f === 'rede') throw new TypeError('fetch failed');
      if (f) return json({ error: 'invalid_grant' }, f);
      const p = new URLSearchParams(corpo);
      if (p.get('grant_type') !== 'refresh_token' || p.get('refresh_token') !== s.refresh) return json({ error: 'invalid_grant' }, 400);
      if (h.authorization !== 'Basic ' + btoa('cliente-de-teste:segredo-de-teste')) return json({ error: 'invalid_client' }, 401);
      s.refreshes++;
      s.access = 'at-' + s.proximoAccess++;
      s.refresh = 'rt-' + s.access;
      return json({ access_token: s.access, refresh_token: s.refresh, token_type: 'bearer', expires_in: 3600 });
    }
    if (!u.toString().startsWith(API)) throw new Error('pedido inesperado para ' + u);
    const rota = metodo + ' ' + u.pathname.replace(/\/\d+$/, '/:id');
    let f = forcado(rota);
    // Modos que tratam o pedido a sério e só depois estragam a resposta (o documento fica criado no servidor).
    if (['criado-sem-resposta', 'corpo-partido', 'sem-id'].includes(f)) { s.estragar = f; f = null; }
    if (f === 'rede') throw new TypeError('fetch failed');
    if (f === 401 || (h.authorization !== 'Bearer ' + s.access)) return json({ errors: [{ status: '401', title: 'Unauthorized' }] }, 401);
    if (f === 429) return json({ errors: [{ title: 'Too Many Requests' }] }, 429, s.retryAfter ? { 'retry-after': s.retryAfter } : {});
    if (f === 422) return json({ errors: [{ status: '422', detail: 'O NIF do cliente não é válido' }] }, 422);
    if (f) return json({ errors: [{ title: 'Erro interno' }] }, f);
    if (rota === 'GET /api/customers') {
      const nif = u.searchParams.get('filter[tax_registration_number]');
      return json({ data: s.clientes.filter((c) => c.nif === nif).map((c) => ({ id: String(c.id), type: 'customers', attributes: { tax_registration_number: c.nif, business_name: c.nome } })) });
    }
    if (rota === 'POST /api/customers') {
      const a = JSON.parse(corpo).data.attributes;
      const c = { id: 100 + s.clientes.length, nif: a.tax_registration_number, nome: a.business_name };
      s.clientes.push(c);
      return json({ data: { id: String(c.id), type: 'customers', attributes: a } }, 201);
    }
    if (rota === 'POST /api/v1/commercial_sales_documents') {
      const b = JSON.parse(corpo);
      const d = { id: 500 + s.documentos.length, document_no: `FT 2026/${s.documentos.length + 1}`, ...b };
      s.documentos.push(d);
      return json({ id: d.id, document_no: d.document_no }, 201);
    }
    if (rota === 'GET /api/v1/commercial_sales_documents/:id') {
      const id = Number(u.pathname.split('/').pop());
      const d = s.documentos.find((x) => x.id === id);
      return d ? json({ id: d.id, document_no: d.document_no }) : json({ errors: [{ detail: 'Não existe' }] }, 404);
    }
    if (rota === 'GET /api/url_for_print/:id') {
      return json({ data: { attributes: { url: `${API}/impressao/${u.pathname.split('/').pop()}.pdf` } } });
    }
    if (rota === 'POST /api/v1/commercial_sales_receipts') {
      const r = { id: 900 + s.recibos.length, document_no: `RG 2026/${s.recibos.length + 1}`, ...JSON.parse(corpo) };
      s.recibos.push(r);
      return json({ id: r.id, document_no: r.document_no }, 201);
    }
    return json({ errors: [{ detail: 'rota desconhecida ' + rota }] }, 404);
  };
  s.fetch = async (url, init = {}) => {
    const r = await base(url, init);
    const modo = s.estragar;
    s.estragar = null;
    if (modo === 'criado-sem-resposta') throw new TypeError('fetch failed');
    if (modo === 'corpo-partido') return new Response(new ReadableStream({ start(c) { c.error(new TypeError('ligação cortada a meio do corpo')); } }), { status: r.status });
    if (modo === 'sem-id') return json({}, r.status);
    return r;
  };
  return s;
}

// Uma faturação pronta: tokens válidos por mais uma hora.
function monta({ tokens, idem, rel, cfg, dormir } = {}) {
  const r = rel || relogio();
  const srv = toconlineFalso();
  const t = tokens || tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: r.t + 3600_000 });
  const i = idem || idempotenciaEmMemoria();
  const f = criaFaturacao({ ...CFG, ...cfg }, { fetch: srv.fetch, agora: r.agora, dormir: dormir || r.dormir, tokens: t, idempotencia: i });
  return { f, srv, rel: r, tokens: t, idem: i };
}

const FATURA = (chave = 'fat-PED0001-1') => ({
  chave, tipo: 'fatura',
  cliente: { nif: '999999990', nome: 'Cliente Já Existente' },
  linhas: [{ descricao: 'Instalação de ar condicionado (teste)', quantidade: 1, preco_unitario: 100, taxa_iva: 23 }],
});

async function erroDe(p) {
  try { await p; } catch (e) { return e; }
  assert.fail('devia ter falhado');
}

test('usa o acesso guardado enquanto não está perto de expirar', async () => {
  const { f, srv } = monta();
  await f.obterDocumento('500').catch(() => {});
  assert.equal(srv.refreshes, 0);
  assert.equal(srv.pedidos[0].h.authorization, 'Bearer at-1');
});

test('renova o acesso antes de expirar e guarda os tokens novos', async () => {
  const rel = relogio();
  const tokens = tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: rel.t + 30_000 });
  const { f, srv } = monta({ tokens, rel });
  const c = await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(c.id, '7');
  assert.equal(srv.refreshes, 1, 'renovou uma vez');
  assert.equal(srv.pedidos[0].url, TOKEN_URL, 'a renovação vem antes do pedido à API');
  assert.equal(srv.pedidos[1].h.authorization, 'Bearer at-2');
  assert.equal(tokens.valor.access_token, 'at-2');
  assert.equal(tokens.valor.refresh_token, 'rt-at-2');
  assert.equal(tokens.valor.expira_em, rel.t + 3600_000);
});

test('sem tokens guardados, começa pelo refresh token inicial dos segredos', async () => {
  const rel = relogio();
  const tokens = tokensEmMemoria(null);
  const { f, srv } = monta({ tokens, rel });
  await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(srv.refreshes, 1);
  assert.equal(tokens.valor.access_token, 'at-2');
});

test('um 401 renova o acesso uma vez e repete o pedido com sucesso', async () => {
  const { f, srv } = monta();
  srv.access = 'at-revogado-no-servidor';
  srv.refresh = 'rt-inicial';
  const c = await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(c.id, '7');
  assert.equal(srv.refreshes, 1);
  const api = srv.pedidos.filter((p) => p.url !== TOKEN_URL);
  assert.equal(api.length, 2);
  assert.equal(api[1].h.authorization, 'Bearer at-2');
});

test('um segundo 401 depois de renovar falha com o código credenciais', async () => {
  const { f, srv } = monta();
  srv.forcar['GET /api/customers'] = [401, 401, 401];
  const e = await erroDe(f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' }));
  assert.ok(e instanceof ErroFaturacao);
  assert.equal(e.codigo, 'credenciais');
  assert.match(e.message, /autoriza/i);
  assert.equal(srv.refreshes, 1, 'só renova uma vez');
  assert.equal(srv.pedidos.filter((p) => p.url !== TOKEN_URL).length, 2, 'só repete uma vez');
});

test('renovação recusada (refresh token inválido) dá credenciais', async () => {
  const rel = relogio();
  const tokens = tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-velho', expira_em: rel.t - 1 });
  const { f } = monta({ tokens, rel });
  const e = await erroDe(f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' }));
  assert.equal(e.codigo, 'credenciais');
});

test('renovação recusada mas outro pedido já renovou: usa os tokens novos do armazém', async () => {
  const rel = relogio();
  const tokens = tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-velho', expira_em: rel.t - 1 });
  const { f, srv } = monta({ tokens, rel });
  srv.access = 'at-do-outro';
  const lerOriginal = tokens.ler;
  let leituras = 0;
  tokens.ler = async () => (++leituras === 1 ? lerOriginal() : { access_token: 'at-do-outro', refresh_token: 'rt-do-outro', expira_em: rel.t + 3600_000 });
  const c = await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(c.id, '7');
});

test('429 e depois sucesso: espera com recuo e repete', async () => {
  const { f, srv, rel } = monta();
  srv.forcar['GET /api/customers'] = [429, 429];
  const c = await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(c.id, '7');
  assert.deepEqual(rel.sonos, [500, 1000]);
});

test('429 com Retry-After: espera o que o servidor pede (com teto)', async () => {
  const { f, srv, rel } = monta();
  srv.forcar['GET /api/customers'] = [429];
  srv.retryAfter = '3';
  await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.deepEqual(rel.sonos, [3000]);
});

test('5xx sempre: esgota as repetições e dá desconhecido', async () => {
  const { f, srv, rel } = monta();
  srv.forcar['GET /api/customers'] = [500, 502, 503, 500, 500];
  const e = await erroDe(f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' }));
  assert.equal(e.codigo, 'desconhecido');
  assert.deepEqual(rel.sonos, [500, 1000, 2000]);
  assert.equal(srv.pedidos.filter((p) => p.url !== TOKEN_URL).length, 4);
});

test('sem rede sempre: esgota as repetições e dá sem_rede', async () => {
  const { f, srv } = monta();
  srv.forcar['GET /api/customers'] = ['rede', 'rede', 'rede', 'rede'];
  const e = await erroDe(f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' }));
  assert.equal(e.codigo, 'sem_rede');
  assert.match(e.message, /ligação/i);
});

test('400/422 não se repete e dá recusado com a explicação do TOConline', async () => {
  const { f, srv, rel } = monta();
  srv.forcar['GET /api/customers'] = [422];
  const e = await erroDe(f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' }));
  assert.equal(e.codigo, 'recusado');
  assert.match(e.message, /NIF do cliente não é válido/);
  assert.deepEqual(rel.sonos, []);
});

test('cliente encontrado pelo NIF é reutilizado; NIF novo cria o cliente', async () => {
  const { f, srv } = monta();
  const a = await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'Outro nome' });
  assert.deepEqual(a, { id: '7', criado: false });
  assert.equal(srv.pedidos.filter((p) => p.metodo === 'POST').length, 0);
  const b = await f.encontrarOuCriarCliente({ nif: '123456789', nome: 'Cliente Novo de Teste' });
  assert.equal(b.criado, true);
  assert.equal(srv.clientes.length, 2);
  const c = await f.encontrarOuCriarCliente({ nif: '123456789', nome: 'Cliente Novo de Teste' });
  assert.deepEqual(c, { id: b.id, criado: false });
});

test('criar fatura: usa o cliente existente e devolve número e PDF', async () => {
  const { f, srv } = monta();
  const r = await f.criarFatura(FATURA());
  assert.equal(r.numero, 'FT 2026/1');
  assert.equal(r.id, '500');
  assert.match(r.pdf, /impressao\/500\.pdf$/);
  assert.equal(srv.clientes.length, 1);
  assert.equal(String(srv.documentos[0].customer_id), '7');
});

test('fatura de adiantamento leva a marca de adiantamento; a fatura normal não', async () => {
  const { f, srv } = monta();
  await f.criarFatura({ ...FATURA('adi-1-PED0001'), tipo: 'fatura_adiantamento' });
  await f.criarFatura(FATURA('nor-1-PED0001'));
  assert.equal(srv.documentos.length, 2);
  assert.match(String(srv.documentos[0].notes), /^Adiantamento\b/);
  assert.doesNotMatch(String(srv.documentos[1].notes ?? ''), /Adiantamento/);
});

test('idempotência: a mesma chave duas vezes cria uma só fatura', async () => {
  const { f, srv } = monta();
  const a = await f.criarFatura(FATURA('fat-X'));
  const b = await f.criarFatura(FATURA('fat-X'));
  assert.equal(srv.documentos.length, 1);
  assert.equal(b.numero, a.numero);
  assert.equal(b.repetido, true);
});

test('idempotência: falha o PDF depois de criar; repetir não cria outra fatura', async () => {
  const { f, srv } = monta();
  srv.forcar['GET /api/url_for_print/:id'] = [404];
  const a = await f.criarFatura(FATURA('fat-Y'));
  assert.equal(a.numero, 'FT 2026/1');
  assert.equal(a.pdf, null);
  const b = await f.criarFatura(FATURA('fat-Y'));
  assert.equal(srv.documentos.length, 1);
  assert.equal(b.numero, 'FT 2026/1');
});

test('idempotência: recusa clara antes de criar liberta a chave para nova tentativa', async () => {
  const { f, srv, idem } = monta();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = [422];
  const e = await erroDe(f.criarFatura(FATURA('fat-Z')));
  assert.equal(e.codigo, 'recusado');
  assert.equal(idem.linhas.has('fat-Z'), false);
  const r = await f.criarFatura(FATURA('fat-Z'));
  assert.equal(r.numero, 'FT 2026/1');
});

test('idempotência: sem rede a meio da criação não se repete nem liberta a chave (pode ter ficado criada)', async () => {
  const { f, srv, idem } = monta();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = ['rede'];
  const e = await erroDe(f.criarFatura(FATURA('fat-W')));
  assert.equal(e.codigo, 'sem_rede');
  assert.equal(srv.pedidos.filter((p) => p.metodo === 'POST' && p.caminho.endsWith('commercial_sales_documents')).length, 1);
  assert.equal(idem.linhas.get('fat-W').estado, 'em_curso');
  const e2 = await erroDe(f.criarFatura(FATURA('fat-W')));
  assert.equal(e2.codigo, 'recusado');
  assert.match(e2.message, /Confirme no TOConline/);
  assert.equal(srv.documentos.length, 0);
});

test('criar fatura: 5xx na criação não se repete às cegas (só 429 e 503)', async () => {
  const { f, srv } = monta();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = [500];
  const e = await erroDe(f.criarFatura(FATURA('fat-V')));
  assert.equal(e.codigo, 'desconhecido');
  assert.equal(srv.pedidos.filter((p) => p.metodo === 'POST' && p.caminho.endsWith('commercial_sales_documents')).length, 1);
  srv.forcar['POST /api/v1/commercial_sales_documents'] = [503];
  const r = await f.criarFatura(FATURA('fat-U'));
  assert.equal(r.numero, 'FT 2026/1');
});

test('obter documento: número e ligação do PDF', async () => {
  const { f } = monta();
  const a = await f.criarFatura(FATURA('fat-D'));
  const d = await f.obterDocumento(a.id);
  assert.deepEqual(d, { id: '500', numero: 'FT 2026/1', pdf: `${API}/impressao/500.pdf` });
});

test('recibo: regista uma vez por chave', async () => {
  const { f, srv } = monta();
  const a = await f.criarFatura(FATURA('fat-R'));
  const r1 = await f.registarRecibo({ chave: 'rec-1', documento_id: a.id, valor: 123, data: '2026-11-30' });
  const r2 = await f.registarRecibo({ chave: 'rec-1', documento_id: a.id, valor: 123, data: '2026-11-30' });
  assert.equal(r1.numero, 'RG 2026/1');
  assert.equal(r2.numero, 'RG 2026/1');
  assert.equal(srv.recibos.length, 1);
});

test('chave de idempotência usada noutra ação é recusada', async () => {
  const { f } = monta();
  const a = await f.criarFatura(FATURA('chave-1'));
  const e = await erroDe(f.registarRecibo({ chave: 'chave-1', documento_id: a.id, valor: 1 }));
  assert.equal(e.codigo, 'recusado');
});

/* ---------- a função HTTP (trata): quem pode chamar ---------- */

const ENV = {
  SUPABASE_URL: 'https://projeto.supabase.teste', SUPABASE_ANON_KEY: 'chave-publica-de-teste', SUPABASE_SERVICE_ROLE_KEY: 'chave-servico-de-teste',
  TOCONLINE_API_URL: API, TOCONLINE_TOKEN_URL: TOKEN_URL, TOCONLINE_CLIENT_ID: 'cliente-de-teste', TOCONLINE_CLIENT_SECRET: 'segredo-de-teste',
  TOCONLINE_REFRESH_TOKEN: 'rt-inicial', FATURACAO_ORIGEM: 'https://registo.teste',
};

// fetch da função: o Supabase (do_escritorio com o token de quem chama) e o TOConline falso.
function fetchFuncao(srv, papelDe) {
  const chamadas = [];
  const f = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith(ENV.SUPABASE_URL)) {
      const h = Object.fromEntries(new Headers(init.headers || {}).entries());
      chamadas.push({ url: u, h });
      if (u === ENV.SUPABASE_URL + '/rest/v1/rpc/do_escritorio') {
        const papel = papelDe[h.authorization];
        if (!papel) return json({ code: 'PGRST301', message: 'JWT inválido' }, 401);
        return json(papel === 'chefe' || papel === 'escritorio');
      }
      return json({ message: 'inesperado' }, 500);
    }
    return srv.fetch(url, init);
  };
  f.chamadas = chamadas;
  return f;
}

const PAPEIS = { 'Bearer jwt-chefe': 'chefe', 'Bearer jwt-escritorio': 'escritorio', 'Bearer jwt-tecnico': 'tecnico' };

function pedidoHttp(token, corpo, metodo = 'POST') {
  const headers = { 'content-type': 'application/json', origin: 'https://registo.teste' };
  if (token) headers.authorization = 'Bearer ' + token;
  return new Request('https://projeto.supabase.teste/functions/v1/faturacao', { method: metodo, headers, body: metodo === 'POST' ? JSON.stringify(corpo) : undefined });
}

function depsFuncao() {
  const rel = relogio();
  const srv = toconlineFalso();
  const fetch = fetchFuncao(srv, PAPEIS);
  const tokens = tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: rel.t + 3600_000 });
  return { srv, deps: { fetch, agora: rel.agora, dormir: rel.dormir, tokens, idempotencia: idempotenciaEmMemoria() } };
}

test('função: técnico recebe 403 e não chega ao TOConline', async () => {
  const { srv, deps } = depsFuncao();
  const r = await trata(pedidoHttp('jwt-tecnico', { acao: 'criar_fatura', ...FATURA('h-1-PED0001') }), ENV, deps);
  assert.equal(r.status, 403);
  const c = await r.json();
  assert.equal(c.ok, false);
  assert.equal(srv.pedidos.length, 0);
  assert.equal(deps.fetch.chamadas[0].h.apikey, ENV.SUPABASE_ANON_KEY);
  assert.equal(deps.fetch.chamadas[0].h.authorization, 'Bearer jwt-tecnico', 'o papel confirma-se com o token de quem chama');
});

test('função: sem sessão ou com token inválido dá 401', async () => {
  const { srv, deps } = depsFuncao();
  assert.equal((await trata(pedidoHttp(null, { acao: 'documento', id: '1' }), ENV, deps)).status, 401);
  assert.equal((await trata(pedidoHttp('jwt-falso', { acao: 'documento', id: '1' }), ENV, deps)).status, 401);
  assert.equal(srv.pedidos.length, 0);
});

test('função: chefe e escritório faturam; a resposta tem número e PDF', async () => {
  for (const quem of ['jwt-chefe', 'jwt-escritorio']) {
    const { deps } = depsFuncao();
    const r = await trata(pedidoHttp(quem, { acao: 'criar_fatura', ...FATURA('h-2-PED0001') }), ENV, deps);
    assert.equal(r.status, 200, quem);
    const c = await r.json();
    assert.equal(c.ok, true);
    assert.equal(c.numero, 'FT 2026/1');
    assert.equal(r.headers.get('access-control-allow-origin'), 'https://registo.teste');
  }
});

test('função: erro do TOConline volta com código e mensagem curta em português', async () => {
  const { srv, deps } = depsFuncao();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = [422];
  const r = await trata(pedidoHttp('jwt-chefe', { acao: 'criar_fatura', ...FATURA('h-3-PED0001') }), ENV, deps);
  const c = await r.json();
  assert.equal(c.ok, false);
  assert.equal(c.codigo, 'recusado');
  assert.match(c.mensagem, /recusou/);
  assert.ok(r.status >= 400);
});

test('função: pedido sem chave de idempotência ou com ação desconhecida dá 400', async () => {
  const { deps } = depsFuncao();
  const semChave = { acao: 'criar_fatura', ...FATURA('x') };
  delete semChave.chave;
  assert.equal((await trata(pedidoHttp('jwt-chefe', semChave), ENV, deps)).status, 400);
  assert.equal((await trata(pedidoHttp('jwt-chefe', { acao: 'apagar_tudo' }), ENV, deps)).status, 400);
});

test('função: OPTIONS responde ao pré-voo do browser sem pedir sessão', async () => {
  const { deps } = depsFuncao();
  const r = await trata(pedidoHttp(null, null, 'OPTIONS'), ENV, deps);
  assert.ok(r.status === 200 || r.status === 204);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://registo.teste');
  assert.match(r.headers.get('access-control-allow-headers') || '', /authorization/i);
});

test('função: falta a configuração do TOConline dá credenciais, sem tocar na rede', async () => {
  const { srv, deps } = depsFuncao();
  const env = { ...ENV };
  delete env.TOCONLINE_API_URL;
  const r = await trata(pedidoHttp('jwt-chefe', { acao: 'documento', id: '1' }), env, deps);
  const c = await r.json();
  assert.equal(c.codigo, 'credenciais');
  assert.match(c.mensagem, /TOCONLINE_API_URL/);
  assert.equal(srv.pedidos.length, 0);
});

/* ---------- armazéns no Supabase (PostgREST com a chave de serviço) ---------- */

test('lojaSupabase: tokens e chaves pelas tabelas de faturacao.sql, com a chave de serviço', async () => {
  const pedidos = [];
  const linhas = { faturacao_ligacao: [], faturacao_pedidos: [] };
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const h = Object.fromEntries(new Headers(init.headers || {}).entries());
    const metodo = (init.method || 'GET').toUpperCase();
    pedidos.push({ metodo, u, h, corpo: init.body ? JSON.parse(init.body) : null });
    const tabela = u.pathname.replace('/rest/v1/', '');
    const t = linhas[tabela];
    const chave = (u.searchParams.get('chave') || '').replace(/^eq\./, '');
    if (metodo === 'GET') return json(tabela === 'faturacao_ligacao' ? t : t.filter((x) => x.chave === chave));
    if (metodo === 'POST') {
      const b = JSON.parse(init.body);
      if (tabela === 'faturacao_ligacao') { linhas.faturacao_ligacao = [b]; return json([b], 201); }
      if (t.some((x) => x.chave === b.chave)) return json([], 201);
      t.push(b); return json([b], 201);
    }
    if (metodo === 'PATCH') { const x = t.find((y) => y.chave === chave); Object.assign(x, JSON.parse(init.body)); return json([x]); }
    if (metodo === 'DELETE') { linhas[tabela] = t.filter((y) => !(y.chave === chave && y.estado === 'em_curso')); return new Response(null, { status: 204 }); }
    return json({}, 500);
  };
  const loja = lojaSupabase(fetch, 'https://projeto.supabase.teste', 'chave-servico-de-teste');
  assert.equal(await loja.tokens.ler(), null);
  await loja.tokens.gravar({ access_token: 'a', refresh_token: 'r', expira_em: Date.UTC(2026, 10, 30, 12) });
  assert.deepEqual(await loja.tokens.ler(), { access_token: 'a', refresh_token: 'r', expira_em: Date.UTC(2026, 10, 30, 12), semente: null });
  const r1 = await loja.idempotencia.reservar('k-1', 'criar_fatura');
  assert.equal(r1.novo, true);
  const r2 = await loja.idempotencia.reservar('k-1', 'criar_fatura');
  assert.equal(r2.novo, false);
  assert.equal(r2.estado, 'em_curso');
  await loja.idempotencia.concluir('k-1', { numero: 'FT 1' });
  const r3 = await loja.idempotencia.reservar('k-1', 'criar_fatura');
  assert.equal(r3.estado, 'feito');
  assert.deepEqual(r3.resultado, { numero: 'FT 1' });
  for (const p of pedidos) {
    assert.equal(p.h.apikey, 'chave-servico-de-teste');
    assert.equal(p.h.authorization, 'Bearer chave-servico-de-teste');
  }
  const ins = pedidos.find((p) => p.metodo === 'POST' && p.u.pathname.endsWith('faturacao_pedidos'));
  assert.match(ins.h.prefer, /resolution=ignore-duplicates/);
  const up = pedidos.find((p) => p.metodo === 'POST' && p.u.pathname.endsWith('faturacao_ligacao'));
  assert.match(up.h.prefer, /resolution=merge-duplicates/);
});

/* ---------- revisão da 2.1: defeitos encontrados, um teste por cada ---------- */

const postsDocumento = (srv) => srv.pedidos.filter((p) => p.metodo === 'POST' && p.caminho.endsWith('commercial_sales_documents')).length;
const postsRecibo = (srv) => srv.pedidos.filter((p) => p.metodo === 'POST' && p.caminho.endsWith('commercial_sales_receipts')).length;

test('revisão 1: 201 com o corpo cortado a meio prende a chave; repetir não cria segunda fatura', async () => {
  const { f, srv, idem } = monta();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = ['corpo-partido'];
  const e = await erroDe(f.criarFatura(FATURA('fat-corpo-1')));
  assert.ok(e instanceof ErroFaturacao, 'erro da faturação, não um TypeError solto');
  assert.equal(e.codigo, 'sem_rede');
  assert.equal(idem.linhas.get('fat-corpo-1')?.estado, 'em_curso');
  const e2 = await erroDe(f.criarFatura(FATURA('fat-corpo-1')));
  assert.match(e2.message, /Confirme no TOConline/);
  assert.equal(postsDocumento(srv), 1);
  assert.equal(srv.documentos.length, 1);
});

test('revisão 1: recibo com o corpo cortado a meio também prende a chave', async () => {
  const { f, srv } = monta();
  const a = await f.criarFatura(FATURA('fat-corpo-2'));
  srv.forcar['POST /api/v1/commercial_sales_receipts'] = ['corpo-partido'];
  await erroDe(f.registarRecibo({ chave: 'rec-corpo-2', documento_id: a.id, valor: 10 }));
  await erroDe(f.registarRecibo({ chave: 'rec-corpo-2', documento_id: a.id, valor: 10 }));
  assert.equal(postsRecibo(srv), 1);
});

test('revisão 1: um erro inesperado (não da faturação) a meio não liberta a chave', async () => {
  const tokens = tokensEmMemoria(null);
  tokens.ler = async () => { throw new RangeError('erro inesperado no armazém'); };
  const { f, idem } = monta({ tokens });
  const e = await erroDe(f.criarFatura(FATURA('fat-inesperado')));
  assert.ok(!(e instanceof ErroFaturacao));
  assert.equal(idem.linhas.get('fat-inesperado')?.estado, 'em_curso');
});

test('revisão 2: 500 durante a criação prende a chave; repetir não volta a enviar', async () => {
  const { f, srv, idem } = monta();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = [500];
  const e = await erroDe(f.criarFatura(FATURA('fat-500-1')));
  assert.equal(e.codigo, 'desconhecido');
  assert.equal(idem.linhas.get('fat-500-1')?.estado, 'em_curso');
  const e2 = await erroDe(f.criarFatura(FATURA('fat-500-1')));
  assert.match(e2.message, /Confirme no TOConline/);
  assert.equal(postsDocumento(srv), 1);
});

test('revisão 2: criado mas a resposta perdeu-se na rede: chave presa, nada repetido', async () => {
  const { f, srv, idem } = monta();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = ['criado-sem-resposta'];
  const e = await erroDe(f.criarFatura(FATURA('fat-perdida')));
  assert.equal(e.codigo, 'sem_rede');
  assert.equal(idem.linhas.get('fat-perdida')?.estado, 'em_curso');
  await erroDe(f.criarFatura(FATURA('fat-perdida')));
  assert.equal(srv.documentos.length, 1);
  assert.equal(postsDocumento(srv), 1);
});

test('revisão 3: falha a gravar a chave depois de criar: devolve o documento com aviso', async () => {
  const idem = idempotenciaEmMemoria();
  idem.concluir = async () => { throw new Error('base de dados em baixo'); };
  const { f, srv } = monta({ idem });
  const erros = [];
  const consola = console.error;
  console.error = (...a) => erros.push(a.join(' '));
  let r;
  try { r = await f.criarFatura(FATURA('fat-concluir')); } finally { console.error = consola; }
  assert.equal(r.numero, 'FT 2026/1');
  assert.equal(r.id, '500');
  assert.match(r.aviso, /Documento criado no TOConline, mas não ficou registado localmente/);
  assert.equal(srv.documentos.length, 1);
  assert.ok(erros.length >= 1, 'fica registado no registo da função');
});

test('revisão 3: sem rede para a base de dados é erro da base de dados, não do TOConline', async () => {
  const loja = lojaSupabase(async () => { throw new TypeError('fetch failed'); }, 'https://projeto.supabase.teste', 'chave-servico-de-teste');
  const e = await erroDe(loja.idempotencia.reservar('k-rede', 'criar_fatura'));
  assert.ok(e instanceof ErroFaturacao);
  assert.equal(e.codigo, 'sem_rede');
  assert.match(e.message, /base de dados/);
  assert.doesNotMatch(e.message, /TOConline/);
});

test('revisão 4: criação com resposta sem id fica incerta (chave presa), não grava «undefined»', async () => {
  const { f, srv, idem } = monta();
  srv.forcar['POST /api/v1/commercial_sales_documents'] = ['sem-id'];
  const e = await erroDe(f.criarFatura(FATURA('fat-sem-id')));
  assert.match(e.message, /Confirme no TOConline/);
  assert.equal(idem.linhas.get('fat-sem-id')?.estado, 'em_curso');
  await erroDe(f.criarFatura(FATURA('fat-sem-id')));
  assert.equal(postsDocumento(srv), 1);
});

test('revisão 5: a data da fatura é a de Lisboa, não a de UTC', async () => {
  // 30/06/2026 às 23:30 UTC já é 1/07/2026 em Lisboa (verão, UTC+1).
  const rel = relogio(Date.UTC(2026, 5, 30, 23, 30, 0));
  const { f, srv } = monta({ rel });
  await f.criarFatura(FATURA('fat-lisboa'));
  assert.equal(srv.documentos[0].date, '2026-07-01');
});

test('revisão 6: criar cliente não se repete num 500 e a fatura fica livre para nova tentativa', async () => {
  const { f, srv, idem } = monta();
  srv.forcar['POST /api/customers'] = [500];
  const e = await erroDe(f.criarFatura({ ...FATURA('fat-cli-500'), cliente: { nif: '123456789', nome: 'Cliente Novo de Teste' } }));
  assert.equal(e.codigo, 'desconhecido');
  assert.equal(srv.pedidos.filter((p) => p.metodo === 'POST' && p.caminho === '/api/customers').length, 1, 'um só POST de cliente');
  assert.equal(idem.linhas.has('fat-cli-500'), false, 'a fatura não chegou a ser pedida: a chave fica livre');
});

test('revisão 6: cliente criado mas a resposta perdeu-se: volta a procurar pelo NIF e usa-o', async () => {
  const { f, srv } = monta();
  srv.forcar['POST /api/customers'] = ['criado-sem-resposta'];
  const r = await f.criarFatura({ ...FATURA('fat-cli-perdido'), cliente: { nif: '123456789', nome: 'Cliente Novo de Teste' } });
  assert.equal(r.numero, 'FT 2026/1');
  assert.equal(srv.clientes.filter((c) => c.nif === '123456789').length, 1, 'um só cliente');
  assert.equal(srv.pedidos.filter((p) => p.metodo === 'POST' && p.caminho === '/api/customers').length, 1);
});

test('revisão 7: duas renovações ao mesmo tempo: a que perde espera pelos tokens novos da outra', async () => {
  const rel = relogio();
  // A gravação dos tokens demora (base de dados): a renovação recusada tem de esperar por ela.
  const tokens = tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: rel.t - 1 });
  const gravar = tokens.gravar;
  tokens.gravar = (t) => new Promise((ok) => setTimeout(() => gravar(t).then(ok), 15));
  const dormir = (ms) => { rel.sonos.push(ms); return new Promise((ok) => setTimeout(ok, 10)); };
  const { f, srv } = monta({ tokens, rel, dormir });
  const [a, b] = await Promise.all([
    f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' }),
    f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' }),
  ]);
  assert.equal(a.id, '7');
  assert.equal(b.id, '7');
  assert.equal(srv.refreshes, 1);
});

test('revisão 8: refresh token novo nos segredos substitui o guardado (nova autorização)', async () => {
  const { createHash } = await import('node:crypto');
  const resumo = (x) => createHash('sha256').update(x).digest('hex');
  const rel = relogio();
  const tokens = tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-antigo', expira_em: rel.t + 3600_000, semente: resumo('rt-inicial') });
  const { f, srv } = monta({ tokens, rel, cfg: { refreshInicial: 'rt-reautorizado' } });
  srv.refresh = 'rt-reautorizado';
  await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(srv.refreshes, 1, 'renovou com o segredo novo');
  assert.equal(tokens.valor.semente, resumo('rt-reautorizado'));
  // Com o mesmo segredo, não volta a usar a semente (o refresh token já rodou).
  await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(srv.refreshes, 1);
});

test('revisão 8: sem semente guardada, o segredo não se sobrepõe aos tokens que já rodaram', async () => {
  const rel = relogio();
  const tokens = tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: rel.t + 3600_000 });
  const { f, srv } = monta({ tokens, rel, cfg: { refreshInicial: 'rt-outro' } });
  await f.encontrarOuCriarCliente({ nif: '999999990', nome: 'X' });
  assert.equal(srv.refreshes, 0);
});

test('revisão 8: a semente vai para a base de dados e volta', async () => {
  let linha = null;
  const fetch = async (url, init = {}) => {
    const metodo = (init.method || 'GET').toUpperCase();
    if (metodo === 'POST') { linha = JSON.parse(init.body); return new Response(null, { status: 201 }); }
    return json(linha ? [linha] : []);
  };
  const loja = lojaSupabase(fetch, 'https://projeto.supabase.teste', 'chave-servico-de-teste');
  await loja.tokens.gravar({ access_token: 'a', refresh_token: 'r', expira_em: Date.UTC(2026, 10, 30, 12), semente: 'resumo-de-teste' });
  assert.equal((await loja.tokens.ler()).semente, 'resumo-de-teste');
});

test('revisão 10: cliente em falta, sem NIF ou linhas mal feitas dão 400, não 500', async () => {
  for (const cliente of [undefined, null, 'texto', { nome: 'Sem NIF' }]) {
    const { srv, deps } = depsFuncao();
    const r = await trata(pedidoHttp('jwt-chefe', { acao: 'criar_fatura', ...FATURA('h-4-PED0001'), cliente }), ENV, deps);
    assert.equal(r.status, 400, JSON.stringify(cliente));
    assert.equal((await r.json()).codigo, 'pedido_invalido');
    assert.equal(srv.pedidos.length, 0);
    assert.equal(deps.idempotencia.linhas.size, 0, 'nem chega a reservar a chave');
  }
  const { deps } = depsFuncao();
  const r = await trata(pedidoHttp('jwt-chefe', { acao: 'criar_fatura', ...FATURA('h-5-PED0001'), linhas: [{ descricao: 'x' }] }), ENV, deps);
  assert.equal(r.status, 400);
});

test('revisão 11: identificadores de documento só com letras, algarismos, hífen e sublinhado', async () => {
  for (const id of ['.', '..', '../customers', 'a/b', '']) {
    const { srv, deps } = depsFuncao();
    const r = await trata(pedidoHttp('jwt-chefe', { acao: 'documento', id }), ENV, deps);
    assert.equal(r.status, 400, id);
    const r2 = await trata(pedidoHttp('jwt-chefe', { acao: 'recibo', chave: 'rec-ids-PED0001', documento_id: id, valor: 1 }), ENV, deps);
    assert.equal(r2.status, 400, id);
    assert.equal(srv.pedidos.length, 0);
  }
  const { f } = monta();
  const e = await erroDe(f.obterDocumento('..'));
  assert.equal(e.codigo, 'recusado');
});

/* Segunda revisão (nível 3): defeitos que as correções da primeira revisão abriram. */
const quebrado = (status) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"err')); c.error(new TypeError('ligação cortada a meio do corpo')); } }), { status });

test('revisão 3: 500 com o corpo cortado ao criar prende a chave; repetir não volta a enviar', async () => {
  const r = relogio(), srv = toconlineFalso(), idem = idempotenciaEmMemoria();
  let primeira = true;
  const fetch = async (url, init = {}) => {
    if (primeira && (init.method || '').toUpperCase() === 'POST' && String(url).includes('commercial_sales_documents')) { primeira = false; await srv.fetch(url, init); return quebrado(500); }
    return srv.fetch(url, init);
  };
  const f = criaFaturacao(CFG, { fetch, agora: r.agora, dormir: r.dormir, tokens: tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: r.t + 3600_000 }), idempotencia: idem });
  await erroDe(f.criarFatura(FATURA('fat-500-partido')));
  assert.equal(idem.linhas.get('fat-500-partido')?.estado, 'em_curso');
  await erroDe(f.criarFatura(FATURA('fat-500-partido')));
  assert.equal(postsDocumento(srv), 1);
});

test('revisão 3: 4xx com o corpo cortado ao criar liberta a chave (recusa clara)', async () => {
  const r = relogio(), srv = toconlineFalso(), idem = idempotenciaEmMemoria();
  let primeira = true;
  const fetch = async (url, init = {}) => {
    if (primeira && (init.method || '').toUpperCase() === 'POST' && String(url).includes('commercial_sales_documents')) { primeira = false; return quebrado(422); }
    return srv.fetch(url, init);
  };
  const f = criaFaturacao(CFG, { fetch, agora: r.agora, dormir: r.dormir, tokens: tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: r.t + 3600_000 }), idempotencia: idem });
  await erroDe(f.criarFatura(FATURA('fat-422-partido')));
  assert.equal(idem.linhas.has('fat-422-partido'), false);
});

test('revisão 3: um erro inesperado antes de criar (segredo com carácter fora do Latin-1) não prende a chave', async () => {
  const { f, srv, idem } = monta({ tokens: tokensEmMemoria(null), cfg: { clientSecret: 'seg€' } });
  const e = await erroDe(f.criarFatura(FATURA('fat-btoa')));
  assert.ok(e instanceof ErroFaturacao);
  assert.equal(e.codigo, 'credenciais');
  assert.equal(idem.linhas.has('fat-btoa'), false);
  assert.equal(postsDocumento(srv), 0);
});

test('revisão 3: expires_in absurdo não rebenta a gravação dos tokens', async () => {
  const r = relogio(), srv = toconlineFalso(), t = tokensEmMemoria(null), idem = idempotenciaEmMemoria();
  srv.access = 'at-9';
  const fetch = async (url, init = {}) => (String(url).startsWith(TOKEN_URL) ? json({ access_token: 'at-9', refresh_token: 'rt-9', expires_in: 'Infinity' }) : srv.fetch(url, init));
  const gravar = t.gravar; t.gravar = async (x) => { new Date(x.expira_em).toISOString(); return gravar(x); };
  const f = criaFaturacao(CFG, { fetch, agora: r.agora, dormir: r.dormir, tokens: t, idempotencia: idem });
  const res = await f.criarFatura(FATURA('fat-inf'));
  assert.ok(res.id);
  assert.ok(Number.isFinite(t.valor.expira_em));
});

test('revisão 3: ids que não são texto nem inteiro (true, [\"abc\"]) não contam como documento criado', async () => {
  for (const mau of [true, ['abc']]) {
    const r = relogio(), srv = toconlineFalso(), idem = idempotenciaEmMemoria();
    const fetch = async (url, init = {}) => {
      if ((init.method || '').toUpperCase() === 'POST' && String(url).includes('commercial_sales_documents')) { await srv.fetch(url, init); return json({ id: mau, document_no: 'FT X' }, 201); }
      return srv.fetch(url, init);
    };
    const f = criaFaturacao(CFG, { fetch, agora: r.agora, dormir: r.dormir, tokens: tokensEmMemoria({ access_token: 'at-1', refresh_token: 'rt-inicial', expira_em: r.t + 3600_000 }), idempotencia: idem });
    await erroDe(f.criarFatura(FATURA('fat-id-' + String(mau))));
    assert.notEqual(idem.linhas.get('fat-id-' + String(mau))?.estado, 'feito');
  }
});

test('revisão 3: se libertar a chave falhar, o erro original do TOConline chega a quem chamou', async () => {
  const idem = idempotenciaEmMemoria();
  idem.libertar = async () => { throw new Error('base de dados em baixo'); };
  const { f, srv } = monta({ idem });
  srv.forcar['POST /api/v1/commercial_sales_documents'] = [422];
  const e = await erroDe(f.criarFatura(FATURA('fat-lib')));
  assert.equal(e.codigo, 'recusado');
});
