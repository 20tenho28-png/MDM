/* Entrada do WhatsApp no registo (netlify/functions/whatsapp-entrada.mjs, tarefa 4.4): a WhatsApp Business Cloud API da
   Meta chama o endereço da função (o «webhook») e a função entrega cada mensagem recebida à função mensagem_whatsapp do
   registo (registo/supabase/whatsapp.sql). Só RECEBE: o registo nunca envia mensagens a clientes.
   Aqui não há rede nem base de dados: o fetch é simulado e as respostas escritas à mão; os pedidos da Meta são feitos no
   próprio teste, com um segredo inventado. O caso com a base de dados de teste está em tests/registo-whatsapp.mjs.
   Uso, da raiz do repositório: node --test 'website/tests/ponte-site/*.test.mjs' */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import atendeDefault, { atende, mensagensDe, assinaturaValida, telefoneEscondido, VARIAVEIS } from '../../netlify/functions/whatsapp-entrada.mjs';

const W = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOKEN = 'token-de-verificacao-inventado';
const SEGREDO = 'segredo-da-app-inventado';
const CHAVE = 'chave-da-entrada-inventada';
const ENV = { WHATSAPP_VERIFY_TOKEN: TOKEN, WHATSAPP_APP_SECRET: SEGREDO, WHATSAPP_ENTRADA_CHAVE: CHAVE };
const URL_F = 'https://sitio-de-teste.invalid/.netlify/functions/whatsapp-entrada';

/* Uma notificação como a Meta a envia (campo «messages»), com dados inventados. */
const contacto = (wa, nome) => ({ profile: { name: nome }, wa_id: wa });
const valor = (mensagens, contactos) => ({ messaging_product: 'whatsapp', metadata: { display_phone_number: '351000000000', phone_number_id: '000000000000001' },
  contacts: contactos, messages: mensagens });
const notificacao = (...valores) => ({ object: 'whatsapp_business_account',
  entry: valores.map((v, i) => ({ id: 'conta-inventada-' + i, changes: [{ field: 'messages', value: v }] })) });
const texto = (id, de, corpo, ts = '1767355200') => ({ from: de, id, timestamp: ts, type: 'text', text: { body: corpo } });

function assina(corpo, segredo = SEGREDO) { return 'sha256=' + crypto.createHmac('sha256', segredo).update(corpo).digest('hex'); }
function post(obj, { assinatura, corpo } = {}) {
  const c = corpo !== undefined ? corpo : JSON.stringify(obj);
  const headers = { 'content-type': 'application/json' };
  const a = assinatura === undefined ? assina(c) : assinatura;
  if (a !== null) headers['x-hub-signature-256'] = a;
  return new Request(URL_F, { method: 'POST', headers, body: c });
}
const get = (q) => new Request(URL_F + '?' + new URLSearchParams(q).toString(), { method: 'GET' });

/* O fetch simulado: guarda cada pedido e responde com a próxima resposta da fila (um Error na fila é uma falha de rede);
   sem fila, responde que a mensagem entrou num pedido inventado. */
function rede(...fila) {
  const pedidos = [];
  const fetch = async (url, init) => {
    pedidos.push({ url: String(url), headers: init.headers, corpo: JSON.parse(init.body) });
    const r = fila.length ? fila.shift() : { corpo: { pedido: 'PED0001_2026', acao: 'novo' } };
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.corpo ?? null), { status: r.status || 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, pedidos };
}
function meios(r, env = ENV) {
  const linhas = [], esperas = [];
  return { linhas, esperas, opcoes: { env, fetch: r.fetch, espera: async (ms) => { esperas.push(ms); }, log: (t) => linhas.push(String(t)) } };
}

test('as variáveis de ambiente têm os nomes combinados', () => {
  assert.deepEqual(VARIAVEIS, { verificacao: 'WHATSAPP_VERIFY_TOKEN', segredo: 'WHATSAPP_APP_SECRET', chave: 'WHATSAPP_ENTRADA_CHAVE' });
  assert.equal(typeof atendeDefault, 'function', 'o Netlify chama a exportação por omissão');
});

test('verificação (GET): com o token certo devolve o desafio, tal e qual', async () => {
  const r = rede(), m = meios(r);
  const res = await atende(get({ 'hub.mode': 'subscribe', 'hub.verify_token': TOKEN, 'hub.challenge': '1158201444' }), m.opcoes);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '1158201444');
  assert.equal(r.pedidos.length, 0, 'a verificação não chama o registo');
});

test('verificação (GET): token errado, modo errado ou sem desafio é recusado', async () => {
  for (const q of [{ 'hub.mode': 'subscribe', 'hub.verify_token': 'outro', 'hub.challenge': '1' },
    { 'hub.mode': 'unsubscribe', 'hub.verify_token': TOKEN, 'hub.challenge': '1' },
    { 'hub.mode': 'subscribe', 'hub.challenge': '1' }, {}]) {
    const r = rede(), m = meios(r);
    const res = await atende(get(q), m.opcoes);
    assert.equal(res.status, 403, JSON.stringify(q));
    assert.doesNotMatch(await res.text(), /^1$/);
  }
});

test('verificação (GET) sem a variável do token: recusa e diz no registo de execução que variável falta', async () => {
  for (const env of [{}, { ...ENV, WHATSAPP_VERIFY_TOKEN: '' }, { ...ENV, WHATSAPP_VERIFY_TOKEN: '  ' }]) {
    const r = rede(), m = meios(r, env);
    const res = await atende(get({ 'hub.mode': 'subscribe', 'hub.verify_token': '', 'hub.challenge': '7' }), m.opcoes);
    assert.equal(res.status, 403, 'um token vazio nunca serve');
    assert.match(m.linhas.join('\n'), /WHATSAPP_VERIFY_TOKEN/);
  }
});

test('a assinatura: só a do corpo cru com o segredo da app serve', () => {
  const corpo = '{"a":"á"}';
  assert.equal(assinaturaValida(corpo, assina(corpo), SEGREDO), true);
  assert.equal(assinaturaValida(Buffer.from(corpo), assina(corpo), SEGREDO), true, 'também com os bytes');
  assert.equal(assinaturaValida(corpo, assina(corpo).toUpperCase().replace('SHA256=', 'sha256='), SEGREDO), true, 'o hexadecimal em maiúsculas também');
  assert.equal(assinaturaValida(corpo + ' ', assina(corpo), SEGREDO), false, 'outro corpo');
  assert.equal(assinaturaValida(corpo, assina(corpo, 'outro'), SEGREDO), false, 'outro segredo');
  assert.equal(assinaturaValida(corpo, assina(corpo).slice(7), SEGREDO), false, 'sem «sha256=»');
  assert.equal(assinaturaValida(corpo, 'sha256=xyz', SEGREDO), false);
  assert.equal(assinaturaValida(corpo, '', SEGREDO), false);
  assert.equal(assinaturaValida(corpo, null, SEGREDO), false);
  assert.equal(assinaturaValida(corpo, assina(corpo, ''), ''), false, 'sem segredo nada é válido');
});

test('POST sem assinatura válida é recusado antes de tudo e nada chega ao registo', async () => {
  const n = notificacao(valor([texto('wamid.inventado.1', '351910000001', 'Olá')], [contacto('351910000001', 'Cliente Inventado')]));
  const corpo = JSON.stringify(n);
  for (const assinatura of [null, '', 'sha256=00', assina(corpo, 'segredo-errado'), assina(corpo + 'x')]) {
    const r = rede(), m = meios(r);
    const res = await atende(post(n, { assinatura }), m.opcoes);
    assert.equal(res.status, 401, String(assinatura));
    assert.equal(r.pedidos.length, 0);
  }
  // Um corpo que nem é JSON, mal assinado, também é recusado por causa da assinatura (não por causa do JSON).
  const r = rede(), m = meios(r);
  assert.equal((await atende(post(null, { corpo: 'isto não é JSON', assinatura: 'sha256=00' }), m.opcoes)).status, 401);
});

test('POST sem o segredo da app: não aceita nada, responde para a Meta tentar mais tarde e diz que variável falta', async () => {
  const n = notificacao(valor([texto('wamid.inventado.2', '351910000002', 'Olá')], [contacto('351910000002', 'Cliente Inventado')]));
  for (const env of [{ ...ENV, WHATSAPP_APP_SECRET: undefined }, { ...ENV, WHATSAPP_APP_SECRET: ' ' }]) {
    const r = rede(), m = meios(r, env);
    const res = await atende(post(n, { assinatura: assina(JSON.stringify(n), '') }), m.opcoes);
    assert.equal(res.status, 503);
    assert.equal(r.pedidos.length, 0);
    assert.match(m.linhas.join('\n'), /WHATSAPP_APP_SECRET/);
  }
});

test('POST bem assinado mas sem a chave do registo: nada entra, a Meta volta a tentar e o registo de execução diz qual falta', async () => {
  const n = notificacao(valor([texto('wamid.inventado.3', '351910000003', 'Olá')], [contacto('351910000003', 'Cliente Inventado')]));
  const r = rede(), m = meios(r, { ...ENV, WHATSAPP_ENTRADA_CHAVE: '' });
  const res = await atende(post(n), m.opcoes);
  assert.equal(res.status, 503);
  assert.equal(r.pedidos.length, 0);
  assert.match(m.linhas.join('\n'), /WHATSAPP_ENTRADA_CHAVE/);
});

test('várias mensagens num só POST: cada uma vai ao registo com o seu id, telefone, nome, texto e tipo', async () => {
  const A = '351910000010', B = '351910000011';
  const n = notificacao(
    valor([texto('wamid.inventado.10', A, 'Tenho uma avaria no ar condicionado inventado'),
      { from: A, id: 'wamid.inventado.11', timestamp: '1767355260', type: 'image', image: { id: 'media-inventada', mime_type: 'image/jpeg', sha256: 'x', caption: 'A máquina de fora' } },
      { from: A, id: 'wamid.inventado.12', timestamp: '1767355270', type: 'location', location: { latitude: 38.7, longitude: -9.1, name: 'Sítio inventado', address: 'Rua Inventada' } }],
    [contacto(A, 'Cliente Inventado A')]),
    valor([{ from: B, id: 'wamid.inventado.13', timestamp: '1767355280', type: 'audio', audio: { id: 'media-inventada-2', mime_type: 'audio/ogg', voice: true } },
      { from: B, id: 'wamid.inventado.14', timestamp: '1767355290', type: 'document', document: { id: 'media-inventada-3', filename: 'orcamento-inventado.pdf', caption: 'Segue a planta' } }],
    [contacto(B, 'Cliente Inventado B')]),
  );
  // Uma alteração só com estados de entrega (de mensagens enviadas pela Meta) não tem mensagens: ignora-se.
  n.entry.push({ id: 'conta-inventada-x', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: {}, statuses: [{ id: 'wamid.x', status: 'delivered' }] } }] });
  const r = rede(), m = meios(r);
  const res = await atende(post(n), m.opcoes);
  assert.equal(res.status, 200);
  assert.equal(r.pedidos.length, 5, 'uma chamada por mensagem, nenhuma pelos estados de entrega');
  for (const p of r.pedidos) {
    assert.match(p.url, /^https:\/\/[a-z0-9]+\.supabase\.co\/rest\/v1\/rpc\/mensagem_whatsapp$/);
    assert.ok(p.headers.apikey && p.headers.apikey !== CHAVE, 'leva a chave publicável, não a da entrada');
    assert.equal(p.corpo.p_chave, CHAVE);
    assert.deepEqual(Object.keys(p.corpo).sort(), ['p_chave', 'p_id_mensagem', 'p_nome', 'p_quando', 'p_telefone', 'p_texto', 'p_tipo', 'p_tipo_pedido']);
  }
  const c = Object.fromEntries(r.pedidos.map((p) => [p.corpo.p_id_mensagem, p.corpo]));
  assert.deepEqual([c['wamid.inventado.10'].p_telefone, c['wamid.inventado.10'].p_nome, c['wamid.inventado.10'].p_tipo, c['wamid.inventado.10'].p_texto],
    [A, 'Cliente Inventado A', 'texto', 'Tenho uma avaria no ar condicionado inventado']);
  assert.equal(c['wamid.inventado.10'].p_quando, new Date(1767355200 * 1000).toISOString());
  assert.equal(c['wamid.inventado.10'].p_tipo_pedido, 'reparacao', 'a triagem do site: avaria é reparação');
  assert.deepEqual([c['wamid.inventado.11'].p_tipo, c['wamid.inventado.11'].p_texto], ['imagem', 'A máquina de fora'], 'imagem: só o tipo e a legenda');
  assert.deepEqual([c['wamid.inventado.12'].p_tipo, c['wamid.inventado.12'].p_texto], ['localizacao', null], 'localização: só o tipo');
  assert.deepEqual([c['wamid.inventado.13'].p_tipo, c['wamid.inventado.13'].p_texto, c['wamid.inventado.13'].p_nome], ['audio', null, 'Cliente Inventado B']);
  assert.deepEqual([c['wamid.inventado.14'].p_tipo, c['wamid.inventado.14'].p_texto], ['documento', 'Segue a planta']);
  const tudo = JSON.stringify(r.pedidos.map((p) => p.corpo));
  assert.doesNotMatch(tudo, /media-inventada|orcamento-inventado\.pdf|38\.7|Rua Inventada/, 'nada de ficheiros, nomes de ficheiros nem coordenadas');
});

test('mensagensDe: só o campo «messages», sem mensagens repetidas na mesma notificação, e os tipos que a Meta usa', () => {
  const A = '351910000020';
  const n = notificacao(valor([texto('wamid.r.1', A, 'Olá'), texto('wamid.r.1', A, 'Olá'),
    { from: A, id: 'wamid.r.2', timestamp: '1767355200', type: 'video', video: { id: 'm', caption: 'Barulho' } },
    { from: A, id: 'wamid.r.3', timestamp: '1767355200', type: 'sticker', sticker: { id: 'm' } },
    { from: A, id: 'wamid.r.4', timestamp: '1767355200', type: 'button', button: { text: 'Sim', payload: 'x' } },
    { from: A, id: 'wamid.r.5', timestamp: '1767355200', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'x', title: 'Quero visita' } } },
    { from: A, id: 'wamid.r.6', timestamp: '1767355200', type: 'tipo_novo_inventado' },
    { id: 'wamid.r.7', timestamp: '1767355200', type: 'text', text: { body: 'sem remetente' } }], [contacto(A, 'Nome Inventado')]));
  n.entry.push({ id: 'y', changes: [{ field: 'account_update', value: { messages: [texto('wamid.r.8', A, 'outro campo')] } }] });
  const ms = mensagensDe(n);
  assert.deepEqual(ms.map((x) => [x.id, x.tipo, x.texto]), [['wamid.r.1', 'texto', 'Olá'], ['wamid.r.2', 'video', 'Barulho'], ['wamid.r.3', 'autocolante', null],
    ['wamid.r.4', 'botao', 'Sim'], ['wamid.r.5', 'botao', 'Quero visita'], ['wamid.r.6', 'outro', null]]);
  assert.deepEqual(mensagensDe(null), []);
  assert.deepEqual(mensagensDe({ object: 'page', entry: [] }), []);
  assert.deepEqual(mensagensDe({ object: 'whatsapp_business_account' }), []);
});

test('o registo falha à primeira (503): a nova tentativa leva o mesmo id da mensagem, para a base não duplicar', async () => {
  const n = notificacao(valor([texto('wamid.inventado.30', '351910000030', 'Olá')], [contacto('351910000030', 'Cliente Inventado')]));
  const r = rede({ status: 503, corpo: { message: 'indisponível' } }, { corpo: { pedido: 'PED0002_2026', acao: 'juntou' } });
  const m = meios(r);
  const res = await atende(post(n), m.opcoes);
  assert.equal(res.status, 200);
  assert.equal(r.pedidos.length, 2);
  assert.equal(r.pedidos[0].corpo.p_id_mensagem, r.pedidos[1].corpo.p_id_mensagem);
  assert.equal(m.esperas.length, 1);
  assert.ok(m.esperas[0] > 0 && m.esperas[0] <= 2000, 'uma espera curta');
});

test('sem conseguir entregar ao fim de três tentativas, responde erro para a Meta voltar a enviar mais tarde', async () => {
  const n = notificacao(valor([texto('wamid.inventado.31', '351910000031', 'Olá')], [contacto('351910000031', 'Cliente Inventado')]));
  const r = rede(new Error('sem rede'), { status: 502, corpo: null }, new Error('sem rede'));
  const m = meios(r);
  const res = await atende(post(n), m.opcoes);
  assert.equal(res.status, 500);
  assert.equal(r.pedidos.length, 3);
  assert.match(m.linhas.join('\n'), /wamid\.inventado\.31/, 'diz que mensagem ficou por entrar, pelo id');
});

test('com a chave errada (401) não se repete, e a resposta pede à Meta para tentar mais tarde', async () => {
  const n = notificacao(valor([texto('wamid.inventado.32', '351910000032', 'Olá')], [contacto('351910000032', 'Cliente Inventado')]));
  const r = rede({ status: 401, corpo: { code: '42501', message: 'sem permissão' } });
  const m = meios(r);
  const res = await atende(post(n), m.opcoes);
  assert.equal(res.status, 500);
  assert.equal(r.pedidos.length, 1);
  assert.match(m.linhas.join('\n'), /WHATSAPP_ENTRADA_CHAVE/);
});

test('uma notificação sem mensagens (só estados de entrega) responde 200 sem chamar o registo', async () => {
  const n = { object: 'whatsapp_business_account', entry: [{ id: 'x', changes: [{ field: 'messages', value: { statuses: [{ id: 'wamid.y', status: 'read' }] } }] }] };
  const r = rede(), m = meios(r);
  const res = await atende(post(n), m.opcoes);
  assert.equal(res.status, 200);
  assert.equal(r.pedidos.length, 0);
});

test('outros métodos são recusados', async () => {
  const r = rede(), m = meios(r);
  const res = await atende(new Request(URL_F, { method: 'PUT', body: 'x' }), m.opcoes);
  assert.equal(res.status, 405);
  assert.equal(r.pedidos.length, 0);
});

test('o registo de execução nunca leva o texto, o telefone completo, o nome, a chave nem o segredo', async () => {
  const tel = '351919876543';
  const n = notificacao(valor([texto('wamid.inventado.40', tel, 'Texto secreto inventado do cliente')], [contacto(tel, 'Nome Muito Inventado')]));
  const r = rede({ status: 500, corpo: null }, { corpo: { pedido: 'PED0003_2026', acao: 'novo' } });
  const m = meios(r);
  await atende(post(n), m.opcoes);
  await atende(post(n, { assinatura: 'sha256=00' }), m.opcoes);
  const tudo = m.linhas.join('\n');
  assert.ok(tudo.length > 0);
  assert.doesNotMatch(tudo, /Texto secreto|Nome Muito Inventado|919876543|9876543/);
  assert.doesNotMatch(tudo, new RegExp([CHAVE, SEGREDO, TOKEN].join('|')));
  assert.match(tudo, /PED0003_2026/);
  assert.equal(telefoneEscondido(tel), '…543');
  assert.equal(telefoneEscondido(''), '…');
});

test('sem as opções de teste, a função lê o ambiente verdadeiro e, sem as variáveis, recusa sem rebentar', async () => {
  const antes = Object.fromEntries(Object.values(VARIAVEIS).map((k) => [k, process.env[k]]));
  Object.values(VARIAVEIS).forEach((k) => { delete process.env[k]; });
  const avisos = [];
  const original = console.warn;
  console.warn = (t) => avisos.push(String(t));
  try {
    const g = await atendeDefault(get({ 'hub.mode': 'subscribe', 'hub.verify_token': 'x', 'hub.challenge': '1' }));
    assert.equal(g.status, 403);
    const p = await atendeDefault(post({ object: 'whatsapp_business_account', entry: [] }));
    assert.equal(p.status, 503);
    assert.match(avisos.join('\n'), /WHATSAPP_VERIFY_TOKEN/);
    assert.match(avisos.join('\n'), /WHATSAPP_APP_SECRET/);
  } finally {
    console.warn = original;
    for (const [k, v] of Object.entries(antes)) if (v !== undefined) process.env[k] = v;
  }
});

test('o ficheiro da função só recebe: não traz segredos nem nada que envie mensagens', () => {
  const t = fs.readFileSync(path.join(W, 'netlify/functions/whatsapp-entrada.mjs'), 'utf8');
  for (const v of Object.values(VARIAVEIS)) assert.match(t, new RegExp(v));
  assert.doesNotMatch(t, /graph\.facebook\.com|\/messages\b/i, 'não chama a API de envio da Meta');
  assert.doesNotMatch(t, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'nenhum JWT');
  assert.doesNotMatch(t, /\b[A-Fa-f0-9]{32,}\b/, 'nenhuma chave em hexadecimal');
  assert.doesNotMatch(t, /sb_secret_|service_role/i, 'nenhuma chave de serviço');
  assert.doesNotMatch(t, /[\u2013\u2014]/, 'sem travessões');
  assert.doesNotMatch(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'), /[\u2013\u2014]/, 'nem neste teste');
});
