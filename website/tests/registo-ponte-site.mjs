/* Registo: a ponte do site (netlify/functions/submission-created.mjs) contra a base de dados de teste (Postgres local,
   website/tests/registo/bd.mjs). Só a base de dados, sem browser. A função recebe uma submissão com os campos que o site
   envia e chama pedido_do_site (supabase/site.sql); aqui o fetch dela é trocado por um que corre essa chamada na base de
   teste como o PostgREST a correria (papel anon, argumentos nomeados), e pode falhar de propósito.
   - uma avaria entra como reparação, com prioridade P1, em «novo», com origem «site» e a referência do site;
   - a base falha à primeira e a segunda tentativa entra; a mesma submissão entregue outra vez não duplica;
   - uma instalação entra como instalação, P3; a avaliação técnica entra sem tipo;
   - uma submissão sem referência fica com uma estável (NF-<id do Netlify>) e também não duplica;
   - sem a variável de ambiente a função termina bem e nada entra; com a chave errada é recusada e nada entra.
   Uso: node website/tests/registo-ponte-site.mjs (ou website/tests/registo/correr.sh). */
import crypto from 'node:crypto';
import * as bd from './registo/bd.mjs';
import { handler, entrega, VARIAVEL_CHAVE } from '../netlify/functions/submission-created.mjs';

let falhas = 0, oks = 0;
const ok = (c, msg, extra) => { if (c) oks++; else { falhas++; console.log('FALHA ' + msg + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

const CHAVE_TESTE = 'chave-de-teste-inventada-do-site';
const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const ARGS = ['p_chave', 'p_referencia', 'p_formulario', 'p_cliente', 'p_telefone', 'p_email', 'p_tipo', 'p_localidade', 'p_descricao'];

/* O fetch da função, a correr na base de teste. falhar = quantas respostas 503 dá antes de deixar passar. */
const chamadas = [];
let falhar = 0;
async function fetchBase(url, init) {
  const corpo = JSON.parse(init.body);
  chamadas.push({ url: String(url), corpo });
  if (falhar > 0) { falhar--; return new Response('{"message":"indisponível"}', { status: 503 }); }
  if (!/\/rest\/v1\/rpc\/pedido_do_site$/.test(String(url)) || !init.headers.apikey) return new Response('{}', { status: 404 });
  try {
    const id = (await bd.sql(`begin; set local role anon; set local request.jwt.claims to '{"role":"anon"}';
      select public.pedido_do_site(${ARGS.map((a) => `${a} => ${lit(corpo[a])}`).join(', ')}); commit;`)).trim();
    return new Response(JSON.stringify(id), { status: 200 });
  } catch (e) {
    return new Response(JSON.stringify({ code: e.code, message: e.message }), { status: e.code === '42501' ? 401 : 400 });
  }
}
const linhas = [];
const opcoes = (env = { [VARIAVEL_CHAVE]: CHAVE_TESTE }) => ({ env, fetch: fetchBase, espera: async () => {}, log: (t) => linhas.push(String(t)) });

function submissao(id, formulario, servico, referencia, extra = {}) {
  return {
    id, form_name: formulario, created_at: '2026-01-02T10:00:00.000Z',
    data: {
      subject: referencia ? `[x] Pedido ${referencia}: ${servico} · Lisboa` : 'Pedido inventado', pagina: '/', triagem: '', potencia: '', estimativa: '',
      nome: 'Cliente Inventado da Ponte', email: 'inventado@exemplo.invalid', telefone: '910 000 000', servico,
      mensagem: (referencia ? [`Referência: ${referencia}`] : []).concat(['Pedido: inventado', 'Localidade: Lisboa', '', 'Detalhes:', "O aparelho inventado d'água não arrefece."]).join('\n'),
      'bot-field': '', ...extra,
    },
  };
}
const pedido = async (id) => ((await bd.json(`select id, dados from public.pedidos where id = ${lit(id)}`))[0] || {}).dados || null;
const conta = async () => Number((await bd.sql(`select count(*) from public.pedidos`)).trim());
const evento = (payload) => ({ httpMethod: 'POST', body: JSON.stringify({ payload, site: {} }) });

let liguei = false;
try {
  if (!bd.ligado()) { bd.arranca(); liguei = true; }
  bd.repoe();
  await bd.sql(`insert into public.segredos (nome, hash) values ('site_entrada', '${crypto.createHash('sha256').update(CHAVE_TESTE).digest('hex')}')
    on conflict (nome) do update set hash = excluded.hash`);
  const inicio = await conta();

  // ---------- Uma avaria entra como reparação, P1 ----------
  const avaria = submissao('idinventado0001', 'orcamento', 'Avaria: Ar condicionado', 'REF-PONTE-1');
  const r1 = await entrega(avaria, opcoes());
  ok(r1.estado === 'entrou' && /^PED\d{4}_\d{4}$/.test(r1.id || ''), 'a avaria do site entra no registo com um número de pedido', r1);
  const p1 = await pedido(r1.id);
  ok(!!p1 && p1.tipo === 'reparacao', 'a avaria entra como reparação', p1 && p1.tipo);
  ok(!!p1 && p1.prioridade === 'P1' && p1.prioridadeEntrada === 'P1', 'com prioridade alta (P1)', p1 && [p1.prioridade, p1.prioridadeEntrada]);
  ok(!!p1 && p1.estado === 'novo' && p1.origem === 'site' && p1.referenciaSite === 'REF-PONTE-1' && p1.formularioSite === 'orcamento',
    'em «novo», com origem «site», a referência e o formulário do site', p1 && [p1.estado, p1.origem, p1.referenciaSite, p1.formularioSite]);
  ok(!!p1 && p1.cliente === 'Cliente Inventado da Ponte' && p1.contacto === '910 000 000' && p1.email === 'inventado@exemplo.invalid' && p1.localidade === 'Lisboa',
    'com o nome, o telefone, o email e a localidade', p1 && [p1.cliente, p1.contacto, p1.email, p1.localidade]);
  ok(!!p1 && /d'água não arrefece/.test(p1.descricao || ''), 'e a descrição que o cliente escreveu', p1 && p1.descricao);
  ok(await conta() === inicio + 1, 'entrou um pedido só', [inicio, await conta()]);

  // ---------- A base falha à primeira: a segunda tentativa entra, sem duplicar ----------
  const antes2 = await conta();
  chamadas.length = 0; falhar = 1;
  const r2 = await entrega(submissao('idinventado0002', 'orcamento', 'Avaria: Bombas de calor', 'REF-PONTE-2'), opcoes());
  ok(r2.estado === 'entrou' && r2.tentativas === 2 && chamadas.length === 2, 'com a base a falhar à primeira, a segunda tentativa entra', [r2, chamadas.length]);
  ok(await conta() === antes2 + 1, 'e fica um pedido só', [antes2, await conta()]);
  // O pior caso: a primeira tentativa gravou mas a resposta perdeu-se; a seguinte devolve o mesmo pedido.
  const r2b = await entrega(submissao('idinventado0002', 'orcamento', 'Avaria: Bombas de calor', 'REF-PONTE-2'), opcoes());
  ok(r2b.estado === 'entrou' && r2b.id === r2.id && await conta() === antes2 + 1, 'a mesma submissão entregue outra vez devolve o mesmo pedido, sem duplicar', [r2.id, r2b.id, await conta()]);
  const h1 = await handler(evento(avaria), {}, opcoes());
  ok(h1.statusCode === 200 && await conta() === antes2 + 1, 'e pelo handler, com a submissão como o Netlify a passa, também não duplica', [h1, await conta()]);

  // ---------- Os pedidos comerciais ----------
  const r3 = await entrega(submissao('idinventado0003', 'orcamento-comercial', 'Instalação: Ar condicionado', 'REF-PONTE-3'), opcoes());
  const p3 = await pedido(r3.id);
  ok(!!p3 && p3.tipo === 'instalacao' && p3.prioridade === 'P3' && p3.formularioSite === 'orcamento-comercial', 'a instalação entra como instalação, P3, pelo formulário comercial', p3 && [p3.tipo, p3.prioridade, p3.formularioSite]);
  const r4 = await entrega(submissao('idinventado0004', 'orcamento-comercial', 'Manutenção: Ar condicionado', 'REF-PONTE-4'), opcoes());
  const p4 = await pedido(r4.id);
  ok(!!p4 && p4.tipo === 'manutencao' && p4.prioridade === 'P3', 'a manutenção entra como manutenção', p4 && [p4.tipo, p4.prioridade]);
  const r5 = await entrega(submissao('idinventado0005', 'orcamento-comercial', 'Aconselhamento: Ainda não sei', 'REF-PONTE-5'), opcoes());
  const p5 = await pedido(r5.id);
  ok(!!p5 && p5.tipo === null && p5.prioridade === 'P3', 'a avaliação técnica entra sem tipo, P3', p5 && [p5.tipo, p5.prioridade]);

  // ---------- Sem referência: uma estável, a partir do id da submissão ----------
  const antes6 = await conta();
  const semRef = submissao('idinventado0006', 'orcamento', 'Avaria: Ar condicionado', null);
  const r6 = await entrega(semRef, opcoes());
  const r6b = await entrega(semRef, opcoes());
  const p6 = await pedido(r6.id);
  ok(r6.estado === 'entrou' && !!p6 && p6.referenciaSite === 'NF-idinventado0006', 'sem referência do site, fica com a do id da submissão do Netlify', p6 && p6.referenciaSite);
  ok(r6b.id === r6.id && await conta() === antes6 + 1, 'e a mesma submissão não duplica', [r6.id, r6b.id]);

  // ---------- Sem a variável de ambiente, e com a chave errada ----------
  const antes7 = await conta();
  chamadas.length = 0; linhas.length = 0;
  const h7 = await handler(evento(submissao('idinventado0007', 'orcamento', 'Avaria: Ar condicionado', 'REF-PONTE-7')), {}, opcoes({}));
  ok(h7.statusCode === 200 && chamadas.length === 0 && await conta() === antes7, 'sem a variável de ambiente a função termina bem, não chama a base e nada entra', [h7, chamadas.length]);
  ok(linhas.some((l) => l.includes(VARIAVEL_CHAVE) && l.includes('REF-PONTE-7')), 'e o registo de execução diz que variável falta e que pedido ficou por entrar', linhas);
  const r8 = await entrega(submissao('idinventado0008', 'orcamento', 'Avaria: Ar condicionado', 'REF-PONTE-8'), opcoes({ [VARIAVEL_CHAVE]: 'chave-errada' }));
  ok(r8.estado === 'recusado' && await conta() === antes7, 'com a chave errada a base recusa e nada entra', r8);
} catch (e) {
  falhas++;
  console.log('FALHA inesperada: ' + (e.stack || e.message));
}
if (liguei) { try { bd.para(); } catch (e) { /* já parado */ } }

console.log(`registo-ponte-site: ${oks} verificações certas, ${falhas} falhadas`);
process.exit(falhas ? 1 : 0);
