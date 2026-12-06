/* Registo: entrada das mensagens do WhatsApp (tarefa 4.4). Postgres local com os SQL de produção e dados inventados
   (website/tests/registo/), stub do Supabase, Chromium. A função do Netlify (netlify/functions/whatsapp-entrada.mjs)
   recebe notificações como as da Meta, assinadas aqui com um segredo inventado, e chama mensagem_whatsapp
   (supabase/whatsapp.sql); o fetch dela é trocado por um que corre essa chamada na base de teste como o PostgREST a
   correria (papel anon, argumentos nomeados). Só RECEBE: nada é enviado a ninguém.
   - Base de dados: uma mensagem de um telefone com pedido aberto junta-se ao histórico desse pedido, regista o contacto
     do cliente (os seguimentos ativos fecham: já não fica perdido por silêncio) e põe «Responder no WhatsApp» para hoje;
     um telefone novo cria um pedido «Novo» com origem WhatsApp, o dono dos pedidos do site, a prioridade pela triagem e
     a marca de possível duplicado pelo nome; um pedido fechado com o mesmo telefone não recebe a mensagem; a mesma
     mensagem duas vezes não duplica nada; a chave errada é recusada; anon não lê a tabela nova, a equipa lê; o SQL
     corre outra vez sem mudar nada.
   - Página: a caixa de leads mostra «Mensagem nova no WhatsApp» até alguém marcar como vista ou registar o contacto;
     «Responder» abre a ligação wa.me do cliente, sem texto (a pessoa escreve e envia); o histórico do pedido mostra as
     mensagens com o ícone do WhatsApp.
   Uso: node website/tests/registo-whatsapp.mjs (ou website/tests/registo/correr.sh). */
import crypto from 'node:crypto';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, PED, W } from './registo/comum.mjs';
import { atende, VARIAVEIS } from '../netlify/functions/whatsapp-entrada.mjs';

const CHAVE = 'chave-de-teste-inventada-do-whatsapp';
const SEGREDO = 'segredo-da-app-inventado';
const ENV = { [VARIAVEIS.verificacao]: 'token-inventado', [VARIAVEIS.segredo]: SEGREDO, [VARIAVEIS.chave]: CHAVE };
const ARGS = ['p_chave', 'p_id_mensagem', 'p_telefone', 'p_nome', 'p_texto', 'p_tipo', 'p_quando', 'p_tipo_pedido'];
const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const isoHa = (horas) => new Date(Date.now() - horas * 3600000).toISOString();

/* O fetch da função, a correr na base de teste. */
const chamadas = [];
async function fetchBase(url, init) {
  const corpo = JSON.parse(init.body);
  chamadas.push(corpo);
  if (!/\/rest\/v1\/rpc\/mensagem_whatsapp$/.test(String(url)) || !init.headers.apikey) return new Response('{}', { status: 404 });
  try {
    const r = (await bd.sql(`begin; set local role anon; set local request.jwt.claims to '{"role":"anon"}';
      select public.mensagem_whatsapp(${ARGS.map((a) => `${a} => ${lit(corpo[a])}`).join(', ')}); commit;`)).trim();
    return new Response(r, { status: 200 });
  } catch (e) {
    return new Response(JSON.stringify({ code: e.code, message: e.message }), { status: e.code === '42501' ? 401 : 400 });
  }
}
const linhasLog = [];
const opcoes = (env = ENV) => ({ env, fetch: fetchBase, espera: async () => {}, log: (t) => linhasLog.push(String(t)) });
const ts = (horas) => String(Math.floor((Date.now() - horas * 3600000) / 1000));
function notificacao(de, nome, mensagens) {
  return { object: 'whatsapp_business_account', entry: [{ id: 'conta-inventada', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { display_phone_number: '351000000000', phone_number_id: '000000000000001' },
    contacts: [{ profile: { name: nome }, wa_id: de }], messages: mensagens.map((m) => ({ from: de, ...m })) } }] }] };
}
function post(obj) {
  const corpo = JSON.stringify(obj);
  return new Request('https://sitio-de-teste.invalid/.netlify/functions/whatsapp-entrada', { method: 'POST', body: corpo,
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', SEGREDO).update(corpo).digest('hex') } });
}
const pedido = async (id) => ((await bd.json(`select dados from public.pedidos where id = ${lit(id)}`))[0] || {}).dados || null;
const conta = async (t) => Number((await bd.sql(`select count(*) from public.${t}`)).trim());
const ativos = async (id) => Number((await bd.sql(`select count(*) from public.seguimentos where pedido_id = ${lit(id)} and fechado_em is null`)).trim());

// Os pedidos de teste: inventados, sem preços.
const K = PED(401), Z = PED(402), D = PED(403);
const TEL_K = '351912000401', TEL_NOVO = '351912000402';

const prendeLigacoes = () => {
  window.__ligacoes = [];
  window.open = (u) => { window.__ligacoes.push(String(u)); return {}; };
  const clique = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (/^(mailto|tel|https?):/.test(this.href) && !/127\.0\.0\.1/.test(this.href)) { window.__ligacoes.push(this.href); return; } return clique.call(this); };
};
async function entrar(conta) {
  const ctx = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  await ctx.addInitScript(prendeLigacoes);
  const page = await abre(ctx);
  page.on('dialog', (d) => d.accept());
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
async function leads(page) {
  await page.evaluate(() => { location.hash = '#leads'; });
  await page.waitForSelector('#v-leads:not([hidden]) .ld-l', { timeout: 10000 });
  await espera(300);
}
const linhaDe = (page, id) => page.$eval(`#ldLista .ld-l[data-id="${id}"]`, (l) => ({
  t: l.innerText.replace(/\s+/g, ' ').trim(),
  sinais: [...l.querySelectorAll('.ld-sinal')].map((s) => s.innerText.replace(/\s+/g, ' ').trim()),
  bts: [...l.querySelectorAll('.ld-b > button:not(.mais-b)')].filter((b) => b.offsetParent !== null).map((b) => b.innerText.trim()),
})).catch(() => null);
const SINAL = 'Mensagem nova no WhatsApp';

try {
  await prepara('registo-whatsapp');
  const HOJE = hojeLx();
  await bd.sql(`insert into public.segredos (nome, hash) values ('whatsapp_entrada', '${crypto.createHash('sha256').update(CHAVE).digest('hex')}')
    on conflict (nome) do update set hash = excluded.hash`);
  // O dono dos pedidos do site (Definições › Seguimentos) também é o dos pedidos novos do WhatsApp.
  await bd.sql(`update public.config set valor = valor || '{"donoSite":"Escritório Teste"}'::jsonb where chave = 'seguimentos'`);
  const base = (cliente, extra) => Object.assign({ cliente, localidade: 'Rua Inventada, 1000-000 Lisboa', tipo: 'instalacao', prioridade: 'P3', prioridadeEntrada: 'P3',
    descricao: 'Pedido de teste (dados inventados)', dataPedido: HOJE, criado: isoHa(2), entrouNoEstado: isoHa(0.5), acumuladoH: 0, seguimentos: 0, escalado: false,
    porConfirmar: false, num: null, valor: null, dataImposta: false, dono: 'Escritório Teste', proximaAcao: 'Ligar ao cliente', dataProximaAcao: HOJE,
    historico: [{ em: isoHa(2), texto: 'Pedido de teste registado' }] }, extra);
  const poe = (id, d) => `insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values ('${id}', '${JSON.stringify(d)}'::jsonb, 1, now(), 'chefe@registo-teste.invalid');`;
  await bd.sql([
    poe(K, base('Cliente Inventado Conhecido', { estado: 'novo', origem: 'telefone', canal: 'telefone', contacto: '912 000 401' })),
    poe(Z, base('Cliente Inventado Fechado', { estado: 'perdido', motivo: 'Preço', origem: 'telefone', canal: 'telefone', contacto: '912 000 402' })),
    poe(D, base('Cliente Inventado Duplo', { estado: 'novo', origem: 'email', canal: 'email', contacto: 'duplo.inventado@exemplo.invalid' })),
  ].join('\n'));
  await bd.sql(`select public.seg_diario(public.seg_hoje())`);

  // ---------- 1. Telefone conhecido: junta ao pedido aberto e trava a perda ----------
  const antesK = await pedido(K);
  const nAtivos = await ativos(K);
  ok(nAtivos > 0, '1: (antes) o pedido conhecido tem seguimentos ativos', nAtivos);
  const pedidosAntes = await conta('pedidos');
  const n1 = notificacao(TEL_K, 'Nome Do Perfil Inventado', [
    { id: 'wamid.teste.1', timestamp: ts(0.2), type: 'text', text: { body: 'Olá, ainda querem marcar a visita inventada?' } },
    { id: 'wamid.teste.2', timestamp: ts(0.1), type: 'image', image: { id: 'media-inventada', caption: 'Foto inventada da parede' } }]);
  const r1 = await atende(post(n1), opcoes());
  ok(r1.status === 200, '1: a função aceita a notificação assinada', r1.status);
  const k1 = await pedido(K);
  ok(await conta('pedidos') === pedidosAntes, '1: não cria pedido novo', [pedidosAntes, await conta('pedidos')]);
  const novas = (k1.historico || []).slice((antesK.historico || []).length);
  ok(novas.some((x) => x.canal === 'whatsapp' && /Olá, ainda querem marcar a visita inventada\?/.test(x.texto)), '1: a mensagem de texto entra no histórico do pedido, marcada como WhatsApp', novas);
  ok(novas.some((x) => x.canal === 'whatsapp' && /imagem/.test(x.texto) && /Foto inventada da parede/.test(x.texto)), '1: a imagem entra só com o tipo e a legenda', novas);
  ok(!JSON.stringify(k1).includes('media-inventada'), '1: o ficheiro da imagem não é descarregado nem guardado');
  ok(!!k1.contactoCliente, '1: regista o contacto do cliente', k1.contactoCliente);
  ok(!k1.primeiroContacto, '1: uma mensagem do cliente não conta como primeiro contacto da MDM (a primeira resposta continua por dar)', k1.primeiroContacto);
  ok(await ativos(K) === 0, '1: e os seguimentos ativos fecham: o pedido já não fica perdido por silêncio', await ativos(K));
  ok(k1.proximaAcao === 'Responder no WhatsApp' && k1.dataProximaAcao === HOJE, '1: a próxima ação interna passa a «Responder no WhatsApp», para hoje', [k1.proximaAcao, k1.dataProximaAcao]);
  ok(novas.some((x) => /Ligar ao cliente/.test(x.texto)), '1: a ação que lá estava fica escrita no histórico', novas.map((x) => x.texto));
  ok(k1.whatsappNovo && k1.whatsappNovo.n === 2 && !k1.whatsappNovo.visto, '1: fica a marca da mensagem nova por ver (duas)', k1.whatsappNovo);
  ok(k1.estado === 'novo' && k1.dono === 'Escritório Teste' && k1.cliente === 'Cliente Inventado Conhecido', '1: o estado, o dono e o nome do cliente não mudam', [k1.estado, k1.dono, k1.cliente]);
  const m1 = await bd.json(`select id_mensagem, pedido_id, tipo, texto, pedido_novo from public.mensagens_whatsapp order by id_mensagem`);
  ok(m1.length === 2 && m1.every((x) => x.pedido_id === K && !x.pedido_novo), '1: as duas mensagens ficam na tabela, ligadas ao pedido', m1);
  const ev1 = await bd.json(`select texto from public.eventos where pedido_id = '${K}' and por = 'whatsapp'`);
  ok(ev1.length === 2, '1: e um evento por mensagem', ev1);

  // ---------- 2. A mesma mensagem outra vez (a Meta repete): nada duplica ----------
  const versaoK = (await bd.json(`select versao from public.pedidos where id = '${K}'`))[0].versao;
  const r2 = await atende(post(n1), opcoes());
  const k2 = await pedido(K);
  ok(r2.status === 200, '2: a repetição também responde 200 (a Meta deixa de a repetir)', r2.status);
  ok(await conta('mensagens_whatsapp') === 2 && (k2.historico || []).length === (k1.historico || []).length && k2.whatsappNovo.n === 2,
    '2: a mesma mensagem duas vezes não duplica nada', [await conta('mensagens_whatsapp'), (k2.historico || []).length]);
  ok((await bd.json(`select versao from public.pedidos where id = '${K}'`))[0].versao === versaoK, '2: e o pedido nem é gravado outra vez');
  const direto = JSON.parse((await bd.sql(`select public.mensagem_whatsapp(${lit(CHAVE)}, 'wamid.teste.1', ${lit(TEL_K)}, 'x', 'x', 'texto', now(), null)`)).trim());
  ok(direto.pedido === K && direto.acao === 'repetida', '2: chamada diretamente, diz que é repetida e devolve o pedido', direto);

  // ---------- 3. Telefone novo: cria o pedido ----------
  const antes3 = await conta('pedidos');
  const r3 = await atende(post(notificacao(TEL_NOVO, 'Cliente Inventado Duplo', [
    { id: 'wamid.teste.3', timestamp: ts(0.05), type: 'text', text: { body: 'Tenho uma avaria inventada no ar condicionado' } }])), opcoes());
  ok(r3.status === 200 && await conta('pedidos') === antes3 + 1, '3: um telefone sem pedido aberto cria um pedido novo (o fechado com o mesmo telefone não conta)', [r3.status, antes3, await conta('pedidos')]);
  const nId = (await bd.json(`select pedido_id from public.mensagens_whatsapp where id_mensagem = 'wamid.teste.3'`))[0].pedido_id;
  const N = await pedido(nId);
  ok(/^PED\d{4}_\d{4}$/.test(nId) && nId !== Z, '3: com o número seguinte do ano', nId);
  ok(N.estado === 'novo' && N.origem === 'whatsapp' && N.canal === 'whatsapp', '3: em «Novo», com origem e canal WhatsApp', [N.estado, N.origem, N.canal]);
  ok(N.cliente === 'Cliente Inventado Duplo' && N.contacto === '+' + TEL_NOVO, '3: com o nome do perfil e o telefone', [N.cliente, N.contacto]);
  ok(N.dono === 'Escritório Teste', '3: com o dono por omissão dos pedidos do site', N.dono);
  ok(N.tipo === 'reparacao' && N.prioridade === 'P1' && N.prioridadeEntrada === 'P1', '3: a triagem de sempre: avaria é reparação, P1', [N.tipo, N.prioridade]);
  ok(N.proximaAcao === 'Responder no WhatsApp' && N.dataProximaAcao === HOJE, '3: a próxima ação é responder no WhatsApp, hoje', [N.proximaAcao, N.dataProximaAcao]);
  ok(/avaria inventada/.test(N.descricao || '') && (N.historico || []).some((x) => x.canal === 'whatsapp' && /avaria inventada/.test(x.texto)), '3: a mensagem fica na descrição e no histórico', N.historico);
  ok(N.possivelDuplicado && N.possivelDuplicado.de === D && N.possivelDuplicado.por === 'nome', '3: o mesmo nome de outro pedido aberto dá a marca de possível duplicado', N.possivelDuplicado);
  ok(N.whatsappNovo && N.whatsappNovo.n === 1 && N.atualizadoPor === 'whatsapp', '3: com a marca da mensagem nova', [N.whatsappNovo, N.atualizadoPor]);
  ok(!N.contactoCliente && !N.primeiroContacto, '3: um pedido novo não conta como contacto da MDM', [N.contactoCliente, N.primeiroContacto]);
  const z = await pedido(Z);
  ok(!(z.historico || []).some((x) => x.canal === 'whatsapp') && z.estado === 'perdido', '3: o pedido fechado não é tocado', z.estado);
  // Uma segunda mensagem do mesmo número junta-se ao pedido que acabou de nascer.
  await atende(post(notificacao(TEL_NOVO, 'Cliente Inventado Duplo', [{ id: 'wamid.teste.4', timestamp: ts(0.04), type: 'audio', audio: { id: 'media-x', voice: true } }])), opcoes());
  const N2 = await pedido(nId);
  ok(await conta('pedidos') === antes3 + 1 && N2.whatsappNovo.n === 2 && (N2.historico || []).some((x) => x.canal === 'whatsapp' && /áudio/.test(x.texto)), '3: a mensagem seguinte junta-se a esse pedido', N2.whatsappNovo);

  // ---------- 4. Chave, permissões e SQL a correr outra vez ----------
  let erro = null;
  try { await bd.sql(`begin; set local role anon; select public.mensagem_whatsapp('chave-errada', 'wamid.teste.9', '351912000409', 'x', 'x', 'texto', now(), null); commit;`); } catch (e) { erro = e.code; }
  ok(erro === '42501' && !(await bd.json(`select 1 from public.mensagens_whatsapp where id_mensagem = 'wamid.teste.9'`)).length, '4: com a chave errada, recusa e nada entra', erro);
  const rErr = await atende(post(notificacao('351912000410', 'x', [{ id: 'wamid.teste.10', timestamp: ts(0), type: 'text', text: { body: 'x' } }])), opcoes({ ...ENV, [VARIAVEIS.chave]: 'outra' }));
  ok(rErr.status === 500, '4: pela função, a chave errada dá erro para a Meta tentar mais tarde', rErr.status);
  erro = null;
  try { await bd.sql(`begin; set local role anon; set local request.jwt.claims to '{"role":"anon"}'; select * from public.mensagens_whatsapp; commit;`); } catch (e) { erro = e.code; }
  ok(erro === '42501', '4: anon não lê as mensagens', erro);
  const perm = await bd.json(`select relrowsecurity as rls, has_table_privilege('anon', 'public.mensagens_whatsapp', 'select') as anon_s,
    has_table_privilege('authenticated', 'public.mensagens_whatsapp', 'select') as aut_s, has_table_privilege('authenticated', 'public.mensagens_whatsapp', 'insert') as aut_i,
    has_table_privilege('authenticated', 'public.mensagens_whatsapp', 'update') as aut_u, has_table_privilege('authenticated', 'public.mensagens_whatsapp', 'delete') as aut_d,
    has_function_privilege('anon', 'public.mensagem_whatsapp(text,text,text,text,text,text,timestamptz,text)', 'execute') as anon_f
    from pg_class where oid = 'public.mensagens_whatsapp'::regclass`);
  ok(perm[0] && perm[0].rls && !perm[0].anon_s && perm[0].aut_s && !perm[0].aut_i && !perm[0].aut_u && !perm[0].aut_d && perm[0].anon_f,
    '4: RLS ligada, só leitura para a equipa, e a entrada protegida por chave aberta a anon', perm);
  const lida = (await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${CONTAS.escritorio.email}"}';
    select count(*) from public.mensagens_whatsapp; commit;`)).trim();
  ok(lida === '4', '4: a equipa autenticada lê as mensagens', lida);
  const intruso = (await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"intruso@registo-teste.invalid"}';
    select count(*) from public.mensagens_whatsapp; commit;`)).trim();
  ok(intruso === '0', '4: quem tem sessão mas não é da equipa não lê nada', intruso);
  const antesSQL = JSON.stringify(await bd.json(`select id, versao from public.pedidos order by id`)) + await conta('mensagens_whatsapp');
  for (const f of ['site.sql', 'whatsapp.sql']) bd.sqlFicheiro(path.join(W, 'registo/supabase', f), 'registo');
  ok(JSON.stringify(await bd.json(`select id, versao from public.pedidos order by id`)) + await conta('mensagens_whatsapp') === antesSQL, '4: correr o SQL outra vez não muda nenhuma linha');
  ok(!linhasLog.join('\n').match(/visita inventada|avaria inventada|912000401|912000402|Nome Do Perfil/), '4: o registo de execução não leva textos nem telefones', linhasLog);

  // ---------- 5. Página: o sinal na caixa de leads, «Responder» e «Marcar como vista» ----------
  const E = await entrar(CONTAS.escritorio);
  const ep = E.page;
  await leads(ep);
  let lk = await linhaDe(ep, K), ln = await linhaDe(ep, nId);
  ok(lk && lk.sinais.includes(SINAL), '5: a lead com mensagem nova tem o sinal «Mensagem nova no WhatsApp»', lk);
  ok(ln && ln.sinais.includes(SINAL) && /WhatsApp/.test(ln.t), '5: o pedido novo do WhatsApp também, com a origem WhatsApp', ln);
  ok(ln && ln.sinais.includes(`Possível duplicado de ${D}`), '5: e a marca de possível duplicado', ln && ln.sinais);
  ok(!(await linhaDe(ep, D)).sinais.includes(SINAL), '5: uma lead sem mensagem não tem o sinal');
  const cont = await ep.$eval('#ldSinais button[data-sinal="wa"] .n', (x) => Number(x.textContent)).catch(() => null);
  ok(cont === 2, '5: o contador do sinal no topo', cont);
  ok(lk.bts.length === 1 && lk.bts[0] === 'Responder', '5: a ação principal é «Responder»', lk.bts);
  await ep.evaluate(() => { window.__ligacoes.length = 0; });
  await ep.click(`#ldLista .ld-l[data-id="${K}"] .ld-b > button:not(.mais-b)`);
  await espera(300);
  const lg = await ep.evaluate(() => window.__ligacoes.slice());
  ok(lg.length === 1 && lg[0] === 'https://wa.me/' + TEL_K, '5: «Responder» abre a ligação wa.me do cliente, sem texto (quem envia é a pessoa)', lg);
  ok(!!(await pedido(K)).whatsappNovo && !(await pedido(K)).whatsappNovo.visto, '5: abrir a conversa não apaga o sinal sozinho');
  await ep.click(`#ldLista .ld-l[data-id="${K}"] .ld-b .mais-b`);
  await ep.waitForSelector('.pop.menu [role=menuitem]');
  const menu = await ep.$$eval('.pop.menu [role=menuitem]', (xs) => xs.map((x) => x.innerText.trim()));
  ok(menu.includes('Marcar como vista'), '5: o «⋯» tem «Marcar como vista»', menu);
  await ep.click('.pop.menu [role=menuitem]:has-text("Marcar como vista")');
  const kv = await ateQue(async () => { const d = await pedido(K); return d.whatsappNovo && d.whatsappNovo.visto ? d : null; });
  ok(!!kv, '5: «Marcar como vista» grava no pedido', kv && kv.whatsappNovo);
  ok(kv && (kv.historico || []).some((x) => /Mensagem do WhatsApp vista/.test(x.texto)), '5: com uma nota no histórico');
  await ateQue(async () => { const l = await linhaDe(ep, K); return l && !l.sinais.includes(SINAL); }, 5000);
  ok(!(await linhaDe(ep, K)).sinais.includes(SINAL), '5: e o sinal sai da caixa');
  // Registar o contacto (depois de responder) também tira o sinal.
  await ep.click(`#ldLista .ld-l[data-id="${nId}"] .ld-b .mais-b`);
  await ep.waitForSelector('.pop.menu [role=menuitem]');
  await ep.click('.pop.menu [role=menuitem]:has-text("Registar contacto com o cliente")');
  const nv = await ateQue(async () => { const d = await pedido(nId); return d.whatsappNovo && d.whatsappNovo.visto ? d : null; });
  ok(!!nv && !!nv.contactoCliente, '5: registar o contacto com o cliente também tira o sinal', nv && nv.whatsappNovo);
  // Uma mensagem nova depois de vista volta a acender o sinal.
  await atende(post(notificacao(TEL_K, 'Nome Do Perfil Inventado', [{ id: 'wamid.teste.5', timestamp: ts(0.01), type: 'text', text: { body: 'Mais uma pergunta inventada' } }])), opcoes());
  const k5 = await pedido(K);
  ok(k5.whatsappNovo && !k5.whatsappNovo.visto && k5.whatsappNovo.n === 1, '5: uma mensagem depois de vista volta a acender o sinal', k5.whatsappNovo);

  // ---------- 6. O histórico do pedido mostra as mensagens com o ícone do WhatsApp ----------
  // A mensagem do passo 5 chegou à base depois da leitura da página: lê-se outra vez, abrindo o pedido pelo endereço.
  await ep.goto(`${ep.url().split('#')[0]}#p/${K}`);
  await ep.reload();
  await ep.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await ep.waitForSelector('.hist li', { timeout: 10000 });
  await espera(800);
  const hist = await ep.$$eval('.hist li.hist-wa', (ls) => ls.map((l) => ({ t: l.innerText.replace(/\s+/g, ' ').trim(), svg: !!l.querySelector('.ic svg'), rot: l.querySelector('.ic') && l.querySelector('.ic').getAttribute('aria-label') })));
  ok(hist.length >= 3 && hist.every((x) => x.svg && x.rot === 'WhatsApp'), '6: cada mensagem no histórico tem o ícone do WhatsApp', hist);
  ok(hist.some((x) => /Olá, ainda querem marcar a visita inventada\?/.test(x.t)) && hist.some((x) => /Mais uma pergunta inventada/.test(x.t)), '6: com o texto da mensagem', hist);
  const outras = await ep.$$eval('.hist li:not(.hist-wa)', (ls) => ls.filter((l) => l.querySelector('.ic')).length);
  ok(outras === 0, '6: as outras linhas do histórico ficam como estavam', outras);

  const textoTodo = await ep.evaluate(() => document.body.innerText);
  ok(!/[\u2014\u2013]/.test(textoTodo), '7: sem travessões no ecrã');
  ok(!E.ctx.erros.length, '7: sem erros de JavaScript', E.ctx.erros);
  ok(!chamadas.some((c) => /graph\.facebook/.test(JSON.stringify(c))), '7: nada foi enviado');
  await E.ctx.close();
  await fim();
} catch (e) { await rebentou(e); }
