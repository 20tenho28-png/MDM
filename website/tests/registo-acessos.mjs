/* Registo: o que um visitante sem sessão (papel anon, a chave publicável que está no código das páginas) alcança na base
   de dados, e o que a equipa com sessão continua a alcançar. Sem browser: só o Postgres local com os SQL de produção
   (migracao, papeis, painel, seguimentos, agenda, contratos, orcamento-calculo, relatorios, faturacao, site).
   - anon não tem privilégios nas tabelas do registo (com as dos contratos, contratos.sql) nem na vista v_funil_canal: ler
     e escrever são recusados (42501), não apenas filtrados pela RLS (achado live-db-2);
   - anon não corre autorizado(), papel(), do_escritorio(), guardar_pedido() nem apagar_pedido(); a equipa continua a
     correr as funções e a RLS continua a deixá-la ler e escrever (live-db-4);
   - o que o público precisa continua a funcionar sem sessão: pedido_do_site() (o formulário do site entra no registo, com
     chave errada é recusado, a mesma referência não duplica) e as três funções das ligações de marcação (live-db-2);
   - ag_cfg() não dá a configuração da agenda a quem tem sessão mas não está em colaboradores, e a agenda continua a
     funcionar para a equipa e para o cliente que abre a ligação (live-db-5);
   - as 11 funções do painel têm search_path fixo (live-db-6);
   - agenda_links.marcacao_id tem índice e a regra dos colaboradores lê (select auth.jwt()) (live-db-8);
   - a tabela ausencias (agenda.sql, tarefa 3.1) também está fechada a anon, e sobrevive a correr o SQL outra vez;
   - segredos, pedido_do_site(), origem_canal() e v_funil_canal estão no repositório (site.sql), a tabela segredos não é
     lida nem escrita por ninguém da API, e site.sql pode correr outra vez sem estragar nada (live-db-3).
   Uso: node website/tests/registo-acessos.mjs (ou website/tests/registo/correr.sh). */
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as bd from './registo/bd.mjs';

const W = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let falhas = 0, oks = 0;
const ok = (c, msg, extra) => { if (c) oks++; else { falhas++; console.log('FALHA ' + msg + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

const EMAILS = { chefe: 'chefe@registo-teste.invalid', escritorio: 'escritorio@registo-teste.invalid', tecnico: 'tecnico@registo-teste.invalid',
  intruso: 'intruso@registo-teste.invalid' };
const ANON = ['anon', { role: 'anon' }];
const equipa = (papel) => ['authenticated', { role: 'authenticated', email: EMAILS[papel] }];
const como = (papel, claims, q) => bd.sql(`begin; set local role ${papel}; set local request.jwt.claims to '${JSON.stringify(claims)}'; ${q}; commit;`);
async function recusado(quem, q) {
  try { await como(...quem, q); return null; } catch (e) { return e.code; }
}

const TABELAS = ['pedidos', 'clientes', 'colaboradores', 'config', 'eventos', 'faturacao', 'ausencias', 'contratos', 'contrato_visitas'];
const CHAVE_TESTE = 'chave-de-teste-inventada-do-site';
const HASH_TESTE = crypto.createHash('sha256').update(CHAVE_TESTE).digest('hex');
const PEDIDO_SITE = (chave, ref) => `select public.pedido_do_site('${chave}', '${ref}', 'orcamento', 'Cliente Inventado', '910000000', 'inventado@exemplo.invalid', 'instalacao', 'Lisboa', 'Quero um ar condicionado na sala.')`;

try {
  bd.repoe();

  // ---------- live-db-2: anon sem privilégios nas tabelas ----------
  for (const t of [...TABELAS, 'v_funil_canal']) {
    const p = await bd.json(`select has_table_privilege('anon', 'public.${t}', 'select') as s, has_table_privilege('anon', 'public.${t}', 'insert') as i,
      has_table_privilege('anon', 'public.${t}', 'update') as u, has_table_privilege('anon', 'public.${t}', 'delete') as d`);
    ok(p[0] && !p[0].s && !p[0].i && !p[0].u && !p[0].d, `anon não tem privilégios em ${t}`, p);
  }
  ok(await recusado(ANON, `select * from public.pedidos`) === '42501', 'anon: ler pedidos é recusado (não só filtrado)');
  ok(await recusado(ANON, `select * from public.clientes`) === '42501', 'anon: ler clientes é recusado');
  ok(await recusado(ANON, `select * from public.faturacao`) === '42501', 'anon: ler faturação é recusado');
  ok(await recusado(ANON, `select * from public.v_funil_canal`) === '42501', 'anon: ler v_funil_canal é recusado');
  ok(await recusado(ANON, `select * from public.ausencias`) === '42501', 'anon: ler as ausências dos técnicos é recusado');
  ok(await recusado(ANON, `insert into public.eventos (pedido_id, texto) values ('PED0001_2026', 'x')`) === '42501', 'anon: escrever em eventos é recusado');
  ok(await recusado(ANON, `update public.config set valor = '{}'::jsonb`) === '42501', 'anon: mudar config é recusado');
  ok(await recusado(ANON, `delete from public.pedidos`) === '42501', 'anon: apagar pedidos é recusado');
  const seq = await bd.json(`select has_sequence_privilege('anon', 'public.eventos_id_seq', 'usage') as u`);
  ok(seq[0] && !seq[0].u, 'anon não usa a sequência dos eventos', seq);

  // a equipa continua a ler e a escrever, com a RLS por cima
  // (o técnico, pela vista sem valores: valores.sql fecha-lhe a tabela)
  for (const [papel, onde] of [['chefe', 'pedidos'], ['escritorio', 'pedidos'], ['tecnico', 'v_pedidos']]) {
    const n = (await como(...equipa(papel), `select count(*) from public.${onde}`)).trim();
    ok(Number(n) > 0, `${papel} lê os pedidos`, n);
  }
  ok(await recusado(equipa('chefe'), `insert into public.eventos (pedido_id, texto) values ('PED0001_2026', 'nota da equipa')`) === null, 'a equipa acrescenta eventos');
  const intruso = (await como(...equipa('intruso'), `select count(*) from public.pedidos`)).trim();
  ok(intruso === '0', 'quem tem sessão mas não está em colaboradores não vê pedidos', intruso);
  ok((await como(...equipa('intruso'), `select count(*) from public.v_pedidos`)).trim() === '0', 'nem pela vista sem valores');
  for (const t of ['v_pedidos', 'v_clientes', 'v_pedidos_leve', 'pedidos_sinal', 'clientes_sinal']) ok(await recusado(ANON, `select * from public.${t}`) === '42501', `anon: ler ${t} é recusado`);

  // ---------- live-db-4: funções de apoio e de gravação fechadas a anon ----------
  for (const f of ['autorizado()', 'papel()', 'do_escritorio()', 'guardar_pedido(text, jsonb, integer, text)', 'guardar_pedido_tecnico(text, jsonb, integer, text)', 'guardar_cliente(text, jsonb, integer)', 'apagar_pedido(text)']) {
    const p = await bd.json(`select has_function_privilege('anon', 'public.${f}', 'execute') as anon, has_function_privilege('authenticated', 'public.${f}', 'execute') as aut`);
    ok(p[0] && !p[0].anon && p[0].aut, `${f}: anon não corre, authenticated corre`, p);
  }
  ok(await recusado(ANON, `select public.autorizado()`) === '42501', 'anon: autorizado() é recusado');
  ok(await recusado(ANON, `select public.papel()`) === '42501', 'anon: papel() é recusado');
  ok(await recusado(ANON, `select public.do_escritorio()`) === '42501', 'anon: do_escritorio() é recusado');
  ok((await como(...equipa('escritorio'), `select public.autorizado(), public.papel(), public.do_escritorio()`)).trim() === 't|escritorio|t', 'o escritório continua autorizado, com o papel certo');
  ok((await como(...equipa('tecnico'), `select public.autorizado(), public.papel(), public.do_escritorio()`)).trim() === 't|tecnico|f', 'o técnico continua autorizado, sem ser do escritório');
  const ver = (await como(...equipa('escritorio'), `select public.guardar_pedido('PED_ACESSOS_1', '{"estado":"novo"}'::jsonb, 0, 'teste')`)).trim();
  ok(ver === '1', 'a equipa continua a gravar pedidos novos pela função', ver);

  // ---------- live-db-2 e live-db-3: o que o público precisa ----------
  const seg = await bd.json(`select relrowsecurity, has_table_privilege('anon', 'public.segredos', 'select') as a, has_table_privilege('authenticated', 'public.segredos', 'select') as b
    from pg_class where oid = 'public.segredos'::regclass`);
  ok(seg.length === 1 && seg[0].relrowsecurity && !seg[0].a && !seg[0].b, 'segredos existe, com RLS e sem privilégios para anon e authenticated', seg);
  await bd.sql(`insert into public.segredos (nome, hash) values ('site_entrada', '${HASH_TESTE}') on conflict (nome) do update set hash = excluded.hash`);
  ok(await recusado(ANON, `select * from public.segredos`) === '42501', 'anon não lê segredos');
  ok(await recusado(equipa('chefe'), `select * from public.segredos`) === '42501', 'nem a equipa lê segredos');
  ok(await recusado(equipa('chefe'), `insert into public.segredos (nome, hash) values ('x', 'y')`) === '42501', 'nem a equipa escreve em segredos');

  const fn = await bd.json(`select has_function_privilege('anon', 'public.pedido_do_site(text,text,text,text,text,text,text,text,text)', 'execute') as anon,
    has_function_privilege('authenticated', 'public.pedido_do_site(text,text,text,text,text,text,text,text,text)', 'execute') as aut`);
  ok(fn[0] && fn[0].anon && fn[0].aut, 'pedido_do_site: o visitante do site (anon) e a equipa com sessão (como no projeto real) correm-na', fn);
  const antes = Number((await bd.sql(`select count(*) from public.pedidos`)).trim());
  ok(await recusado(ANON, PEDIDO_SITE('chave-errada', 'REF-1')) === '42501', 'o formulário com chave errada é recusado');
  ok(Number((await bd.sql(`select count(*) from public.pedidos`)).trim()) === antes, 'a chave errada não cria pedidos');
  const id1 = (await como(...ANON, PEDIDO_SITE(CHAVE_TESTE, 'REF-SITE-1'))).trim();
  ok(/^PED\d{4}_\d{4}$/.test(id1), 'o formulário do site, sem sessão, cria um pedido com número do registo', id1);
  const id2 = (await como(...ANON, PEDIDO_SITE(CHAVE_TESTE, 'REF-SITE-1'))).trim();
  ok(id2 === id1, 'a mesma referência do site devolve o mesmo pedido, sem duplicar', { id1, id2 });
  const id3 = (await como(...ANON, PEDIDO_SITE(CHAVE_TESTE, 'REF-SITE-2'))).trim();
  ok(/^PED\d{4}_\d{4}$/.test(id3) && id3 !== id1, 'outra referência cria outro pedido', { id1, id3 });
  const ped = await bd.json(`select dados from public.pedidos where id = '${id1}'`);
  ok(ped.length === 1 && ped[0].dados.estado === 'novo' && ped[0].dados.origem === 'site' && ped[0].dados.cliente === 'Cliente Inventado'
    && ped[0].dados.canal === 'telefone', 'o pedido do site entra em «novo», com origem «site»', ped);
  const ev = await bd.json(`select por, estado from public.eventos where pedido_id = '${id1}'`);
  ok(ev.length === 1 && ev[0].por === 'site', 'fica um evento do site no pedido', ev);
  const canal = await bd.json(`select canal, pedidos from public.v_funil_canal where canal = 'site'`);
  ok(canal.length >= 1 && canal.reduce((s, x) => s + Number(x.pedidos), 0) >= 2, 'v_funil_canal conta os pedidos do site', canal);
  ok((await como(...equipa('escritorio'), `select count(*) from public.v_funil_canal`)).trim() !== '', 'a equipa lê v_funil_canal');
  ok((await bd.sql(`select public.origem_canal('formulario do site'), public.origem_canal(null), public.origem_canal('WhatsApp')`)).trim() === 'site|sem_origem|whatsapp',
    'origem_canal() separa os canais');

  // a ligação de marcação (página /marcar/ e o calendário), sem sessão
  for (const f of ['agenda_link_ver(text)', 'agenda_link_marcar(text,integer)', 'agenda_ical(text)']) {
    const p = await bd.json(`select has_function_privilege('anon', 'public.${f}', 'execute') as anon`);
    ok(p[0] && p[0].anon, `${f}: o público continua a poder correr`, p);
  }
  const novo = await bd.json(`select id from public.pedidos where dados ->> 'estado' = 'novo' and id = '${id1}'`);
  const token = (await bd.sql(`select public.ag_link('${novo[0].id}')`)).trim();
  ok(token.length > 20, 'a equipa cria a ligação de marcação', token);
  const inv = (await como(...ANON, `select public.agenda_link_ver('token-que-nao-existe')`)).trim();
  ok(JSON.parse(inv).estado === 'invalida', 'anon: uma ligação desconhecida diz «invalida»', inv);
  const ver1 = JSON.parse((await como(...ANON, `select public.agenda_link_ver('${token}')`)).trim());
  ok(ver1.estado === 'ativa' && Array.isArray(ver1.opcoes), 'anon: a ligação certa mostra as opções (a agenda lê a configuração por dentro)', ver1);
  ok(typeof (await como(...ANON, `select public.agenda_ical('token-que-nao-existe')`)) === 'string', 'anon: agenda_ical responde');

  // ---------- live-db-5: ag_cfg ----------
  const cfgIntruso = (await como(...equipa('intruso'), `select public.ag_cfg()::text`)).trim();
  ok(cfgIntruso === '{}', 'ag_cfg: quem não está em colaboradores não recebe a configuração da agenda', cfgIntruso);
  for (const papel of ['chefe', 'escritorio', 'tecnico']) {
    const c = JSON.parse((await como(...equipa(papel), `select public.ag_cfg()::text`)).trim());
    ok(c.partida === 'PN' && c.duracoes, `ag_cfg: ${papel} recebe a configuração da agenda`, c);
  }
  ok(await recusado(ANON, `select public.ag_cfg()`) === '42501', 'anon não corre ag_cfg');
  const sug = (await como(...equipa('escritorio'), `select count(*) from public.agenda_sugerir('${novo[0].id}', 3, 'visita')`)).trim();
  ok(Number(sug) >= 0, 'a equipa continua a pedir sugestões de agenda', sug);
  const conf = (await como(...equipa('tecnico'), `select count(*) from public.v_agenda_conflitos`)).trim();
  ok(conf !== '', 'o técnico continua a ler os conflitos da agenda (usam ag_cfg)', conf);

  // ---------- live-db-6: search_path fixo nas funções do painel ----------
  const painel = ['data_de', 'instante_de', 'numero_de', 'pascoa', 'dia_util', 'horas_uteis', 'mais_dias_uteis', 'prazos_padrao', 'prazo_de', 'passo_de', 'aguarda_de'];
  const sp = await bd.json(`select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (${painel.map((x) => `'${x}'`).join(',')})`);
  ok(sp.length === painel.length, 'as 11 funções do painel existem', sp.map((x) => x.proname));
  ok(sp.every((x) => Array.isArray(x.proconfig) && x.proconfig.includes('search_path=public')), 'as 11 funções do painel têm search_path = public', sp.filter((x) => !x.proconfig));
  const pasc = (await bd.sql(`select public.pascoa(2027), public.dia_util(date '2027-03-26'), public.mais_dias_uteis(date '2026-12-01', 3)`)).trim();
  ok(pasc === '2027-03-28|f|2026-12-04', 'as funções do painel dão o mesmo resultado', pasc);

  // ---------- live-db-8: índice e regra dos colaboradores ----------
  const ix = await bd.json(`select indexdef from pg_indexes where tablename = 'agenda_links' and indexdef ~ '\\(marcacao_id\\)'`);
  ok(ix.length === 1, 'agenda_links tem índice em marcacao_id', ix);
  const pol = await bd.json(`select qual from pg_policies where tablename = 'colaboradores' and policyname = 'colaboradores: ver a própria conta'`);
  ok(pol.length === 1 && /\(\s*SELECT auth\.jwt\(\)/i.test(pol[0].qual), 'a regra dos colaboradores usa (select auth.jwt())', pol);
  const nome = (await como(...equipa('tecnico'), `select nome from public.colaboradores`)).trim();
  ok(nome !== '', 'a regra dos colaboradores continua a deixar a equipa ler', nome);

  // ---------- live-db-3: site.sql e os SQL todos podem correr outra vez ----------
  await bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim) select id, 'ferias', '2030-01-07 00:00+00', '2030-01-08 00:00+00' from public.tecnicos limit 1`);
  for (const f of ['migracao.sql', 'papeis.sql', 'painel.sql', 'agenda.sql', 'contratos.sql', 'site.sql']) bd.sqlFicheiro(path.join(W, 'registo/supabase', f), 'registo');
  const depois = await bd.json(`select (select count(*) from public.segredos) as segredos, (select count(*) from public.pedidos where dados ->> 'origem' = 'site') as site`);
  ok(depois[0].segredos === 1 && depois[0].site === 2, 'correr os SQL outra vez não apaga linhas', depois);
  ok((await bd.sql(`select count(*) from public.ausencias`)).trim() === '1', 'correr os SQL outra vez não apaga as ausências');
  ok(await recusado(ANON, `select * from public.pedidos`) === '42501' && await recusado(ANON, `select public.autorizado()`) === '42501'
    && await recusado(ANON, `select public.ag_cfg()`) === '42501', 'depois de correr outra vez, anon continua fechado');
  const idDepois = (await como(...ANON, PEDIDO_SITE(CHAVE_TESTE, 'REF-SITE-1'))).trim();
  ok(idDepois === id1, 'depois de correr outra vez, o formulário do site continua a funcionar', idDepois);

  // ---------- Pedido do site sem telefone nem email: entra na mesma, com a ação de completar o contacto ----------
  const SEM_CONTACTO = (ref, tel, email) => `select public.pedido_do_site('${CHAVE_TESTE}', ${ref === null ? 'null' : `'${ref}'`}, 'orcamento', 'Cliente Sem Contacto', '${tel}', '${email}', 'reparacao', 'Lisboa', 'Avaria inventada.')`;
  const idSem = (await como(...ANON, SEM_CONTACTO('REF-SITE-SEM', '  ', ''))).trim();
  const sem = ((await bd.json(`select dados from public.pedidos where id = '${idSem}'`))[0] || {}).dados || {};
  ok(sem.proximaAcao === 'Completar contacto (ver email do Netlify, ref. REF-SITE-SEM)', 'pedido do site sem telefone nem email: a próxima ação é completar o contacto, com a referência', sem.proximaAcao);
  ok(sem.estado === 'novo' && sem.porConfirmar === false && /^\d{4}-\d{2}-\d{2}$/.test(sem.dataProximaAcao || '') && !!sem.entrouNoEstado,
    'e o prazo continua a contar (em «novo», sem «por confirmar», com data na ação)', [sem.estado, sem.porConfirmar, sem.dataProximaAcao]);
  ok((sem.historico || []).some((x) => /sem telefone nem email/.test(x.texto || '')), 'e o histórico diz que veio sem contacto', sem.historico);
  const evSem = await bd.json(`select texto from public.eventos where pedido_id = '${idSem}'`);
  ok(evSem.length === 1 && /sem telefone nem email/.test(evSem[0].texto), 'e o evento também', evSem);
  const idSemRef = (await como(...ANON, SEM_CONTACTO(null, '', ''))).trim();
  const semRef = ((await bd.json(`select dados from public.pedidos where id = '${idSemRef}'`))[0] || {}).dados || {};
  ok(semRef.proximaAcao === 'Completar contacto (ver email do Netlify)', 'sem referência do site, a ação não inventa uma', semRef.proximaAcao);
  const idCom = (await como(...ANON, SEM_CONTACTO('REF-SITE-COM', '', 'inventado@exemplo.invalid'))).trim();
  const com = ((await bd.json(`select dados from public.pedidos where id = '${idCom}'`))[0] || {}).dados || {};
  ok(com.proximaAcao === 'Responder ao cliente' && com.contacto === 'inventado@exemplo.invalid', 'só com email, o pedido continua com «Responder ao cliente»', [com.proximaAcao, com.contacto]);

  // ---------- Entrega 3: o pedido do site nasce com dono, e a primeira resposta em atraso escala uma só vez ----------
  // Decisão do dono (05/12/2026): o dono por omissão é o escritório, escolhido em Definições (config «seguimentos»,
  // «donoSite»); sem ele, o chefe; sem os dois, entra sem dono, como antes. Os nomes são os inventados da semente.
  const SITE3 = (ref, tipo, tel) => `select public.pedido_do_site('${CHAVE_TESTE}', '${ref}', 'orcamento', 'Cliente Fictício Dono ${ref.slice(-2)}', '${tel}', null, '${tipo}', 'Lisboa', 'Pedido inventado.')`;
  const dadosDe = async (id) => ((await bd.json(`select dados from public.pedidos where id = '${id}'`))[0] || {}).dados || {};
  const cfgSeg = (patch) => bd.sql(`update public.config set valor = valor || '${JSON.stringify(patch)}'::jsonb where chave = 'seguimentos'`);
  await cfgSeg({ chefe: '', donoSite: '' });
  const idD0 = (await como(...ANON, SITE3('REF-DONO-00', 'instalacao', '900 000 300'))).trim();
  ok((await dadosDe(idD0)).dono === null, '3: sem dono dos pedidos do site nem chefe na configuração, o pedido entra sem dono (como antes)', (await dadosDe(idD0)).dono);
  await cfgSeg({ chefe: 'Chefe Teste' });
  const idD1 = (await como(...ANON, SITE3('REF-DONO-01', 'instalacao', '900 000 301'))).trim();
  ok((await dadosDe(idD1)).dono === 'Chefe Teste', '3: sem dono dos pedidos do site, fica o chefe', (await dadosDe(idD1)).dono);
  await cfgSeg({ donoSite: 'Escritório Teste' });
  const idD2 = (await como(...ANON, SITE3('REF-DONO-02', 'instalacao', '900 000 302'))).trim();
  const dD2 = await dadosDe(idD2);
  ok(dD2.dono === 'Escritório Teste', '3: com o dono dos pedidos do site na configuração, o pedido nasce com esse dono', dD2.dono);
  ok(/dono Escritório Teste/.test(((dD2.historico || [])[0] || {}).texto || ''), '3: e o histórico diz com que dono entrou', dD2.historico);
  ok((await como(...equipa('escritorio'), `select count(*) from public.v_fila_humana where id = '${idD2}' and e_meu`)).trim() === '1',
    '3: o pedido do site aparece na fila do escritório («A tua fila»)');

  // A tarefa diária, com o relógio do motor fixado: 6 de março de 2028 é segunda-feira (inverno: Lisboa = UTC).
  // Os pedidos entram às 10:00 de segunda; P3 (instalação) tem 18 h úteis de prazo e P1 (avaria) 4 h úteis.
  const idPA = (await como(...ANON, SITE3('REF-ATRASO-1', 'instalacao', '900 000 311'))).trim(); // dono à entrada (Escritório Teste)
  const idPB = (await como(...ANON, SITE3('REF-ATRASO-2', 'instalacao', '900 000 312'))).trim(); // dono mudado à mão: fica
  const idPN = (await como(...ANON, SITE3('REF-ATRASO-3', 'instalacao', '900 000 313'))).trim(); // entrou sem dono (antes da configuração)
  const idPC = (await como(...ANON, SITE3('REF-ATRASO-4', 'instalacao', '900 000 314'))).trim(); // já houve contacto: não escala
  const idP1 = (await como(...ANON, SITE3('REF-ATRASO-5', 'reparacao', '900 000 315'))).trim();  // P1: escala mais cedo
  const meus = [idPA, idPB, idPN, idPC, idP1];
  await bd.sql(`update public.pedidos set dados = dados || '{"criado": "2028-03-06T10:00:00.000Z", "entrouNoEstado": "2028-03-06T10:00:00.000Z", "dataPedido": "2028-03-06"}'::jsonb
      where id in (${meus.map((x) => `'${x}'`).join(', ')});
    update public.pedidos set dados = dados || '{"dono": "Chefe Teste"}'::jsonb where id = '${idPB}';
    update public.pedidos set dados = dados || '{"dono": null}'::jsonb where id = '${idPN}';
    update public.pedidos set dados = dados || '{"ultimoContacto": "2028-03-06T11:00:00.000Z", "primeiroContacto": "2028-03-06T11:00:00.000Z"}'::jsonb where id = '${idPC}';`);
  const diario = async (agora) => JSON.parse((await bd.sql(`select set_config('mdm.agora', '${agora}', false); select public.seg_diario(public.seg_hoje());`)).trim().split('\n').pop());
  const atrasoEv = async (id) => (await bd.json(`select texto from public.eventos where pedido_id = '${id}' and texto like 'Primeira resposta em atraso%'`)).length;
  const versoes = async () => (await bd.json(`select id, versao from public.pedidos where id in (${meus.map((x) => `'${x}'`).join(', ')}) order by id`)).map((x) => x.versao);

  // Terça às 10:00: 9 h úteis. O P1 passou o prazo, os P3 ainda não.
  const c1 = await diario('2028-03-07 10:00+00');
  ok(typeof c1.primeiraResposta === 'number' && c1.primeiraResposta >= 1, '3: a corrida conta os pedidos com a primeira resposta em atraso', c1);
  const p1 = await dadosDe(idP1);
  ok(/^Primeira resposta em atraso/.test(p1.proximaAcao || '') && p1.dataProximaAcao === '2028-03-07', '3: o P1 do site sem resposta passadas 4 h úteis fica com a ação interna «Primeira resposta em atraso» para hoje', [p1.proximaAcao, p1.dataProximaAcao]);
  ok((await atrasoEv(idP1)) === 1, '3: e com um evento', await atrasoEv(idP1));
  ok(!/^Primeira resposta em atraso/.test((await dadosDe(idPA)).proximaAcao || '') && (await atrasoEv(idPA)) === 0, '3: o P3 com 9 h úteis ainda está dentro do prazo (18 h úteis)', (await dadosDe(idPA)).proximaAcao);

  // Quarta às 12:00: 20 h úteis. Os P3 sem contacto passaram o prazo.
  await diario('2028-03-08 12:00+00');
  const pA = await dadosDe(idPA), pB = await dadosDe(idPB), pN = await dadosDe(idPN), pC = await dadosDe(idPC);
  ok(/^Primeira resposta em atraso/.test(pA.proximaAcao || '') && pA.dataProximaAcao === '2028-03-08' && pA.estado === 'novo', '3: dois dias úteis depois, o P3 sem resposta fica com a ação interna, no mesmo estado', [pA.proximaAcao, pA.dataProximaAcao, pA.estado]);
  ok(pA.dono === 'Escritório Teste' && pB.dono === 'Chefe Teste', '3: o dono que o pedido já tinha não muda', [pA.dono, pB.dono]);
  ok(pN.dono === 'Escritório Teste', '3: o pedido que entrou sem dono fica com o dono dos pedidos do site', pN.dono);
  ok(((pA.primeiraRespostaAtraso || {}).em) === '2028-03-08', '3: a escalada fica gravada no pedido', pA.primeiraRespostaAtraso);
  ok((pA.historico || []).some((x) => /^Primeira resposta em atraso/.test(x.texto || '')), '3: e no histórico', pA.historico);
  ok((await atrasoEv(idPA)) === 1 && (await atrasoEv(idPB)) === 1 && (await atrasoEv(idPN)) === 1, '3: um evento por pedido', [await atrasoEv(idPA), await atrasoEv(idPB), await atrasoEv(idPN)]);
  ok(!pC.primeiraRespostaAtraso && (await atrasoEv(idPC)) === 0 && pC.proximaAcao === 'Responder ao cliente', '3: o pedido com contacto feito não escala', [pC.proximaAcao, pC.primeiraRespostaAtraso]);

  // Uma só vez: a mesma corrida e a do dia seguinte não mudam nada.
  const vAntes = await versoes();
  await diario('2028-03-08 15:00+00');
  await diario('2028-03-09 10:00+00');
  ok(JSON.stringify(await versoes()) === JSON.stringify(vAntes), '3: correr outra vez (no dia e no seguinte) não volta a gravar os pedidos', [vAntes, await versoes()]);
  ok((await atrasoEv(idPA)) === 1 && (await atrasoEv(idP1)) === 1, '3: nem repete o evento', [await atrasoEv(idPA), await atrasoEv(idP1)]);

  // «Escalados hoje» no Painel: os pedidos do site em Novo, sem contacto, com o prazo da primeira resposta passado.
  const escalados = async (filtro) => JSON.parse((await bd.sql(`set mdm.agora = '2028-03-09 10:00+00'; select coalesce(json_agg(t order by t.id), '[]'::json) from (
      select id, dono, horas_uteis, prazo_horas, escalado_em::text as escalado_em from public.v_escalados_hoje where ${filtro}) t;`)).trim());
  const esc = await escalados(`id in (${meus.map((x) => `'${x}'`).join(', ')})`);
  ok(esc.length === 4 && !esc.some((x) => x.id === idPC), '3: v_escalados_hoje lista os quatro pedidos sem resposta e não o que teve contacto', esc);
  ok(esc.every((x) => Number(x.horas_uteis) > Number(x.prazo_horas)) && esc.some((x) => x.id === idPA && x.escalado_em === '2028-03-08' && x.dono === 'Escritório Teste'), '3: com as horas, o prazo, o dia da escalada e o dono', esc);
  ok(await recusado(ANON, `select * from public.v_escalados_hoje`) === '42501', '3: anon não lê v_escalados_hoje');
  ok((await como(...equipa('escritorio'), `select count(*) from public.v_escalados_hoje`)).trim() !== '', '3: a equipa lê v_escalados_hoje');
  await bd.sql(`update public.pedidos set dados = dados || '{"estado": "visita_por_marcar"}'::jsonb where id = '${idPA}'`);
  ok((await escalados(`id = '${idPA}'`)).length === 0, '3: quando o pedido avança, sai de «Escalados hoje»');

  // ---------- Entrega 7: o pedido do site com o mesmo telefone ou email de outro aberto fica marcado ----------
  ok((await bd.sql(`select public.tel_norm('+351 912 345 671'), public.tel_norm('00351912345671'), public.tel_norm('912-345-671'), coalesce(public.tel_norm('12 345'), 'nulo'), public.email_norm(' Duplo.Email@Exemplo.INVALID ')`)).trim()
    === '912345671|912345671|912345671|nulo|duplo.email@exemplo.invalid', '7: tel_norm só com os dígitos e sem o 351; email_norm em minúsculas');
  const SITE7 = (ref, tel, email) => `select public.pedido_do_site('${CHAVE_TESTE}', '${ref}', 'orcamento', 'Cliente Fictício Duplo ${ref.slice(-1)}', ${tel === null ? 'null' : `'${tel}'`}, ${email === null ? 'null' : `'${email}'`}, 'instalacao', 'Lisboa', 'Pedido inventado.')`;
  const site7 = async (ref, tel, email) => (await como(...ANON, SITE7(ref, tel, email))).trim();
  const idU1 = await site7('REF-DUP-1', '912 345 671', null);
  const idU2 = await site7('REF-DUP-2', '+351 912345671', null);
  const dU1 = await dadosDe(idU1), dU2 = await dadosDe(idU2);
  ok(!dU1.possivelDuplicado, '7: o primeiro pedido não é duplicado de nada', dU1.possivelDuplicado);
  ok(dU2.estado === 'novo' && idU2 !== idU1, '7: o segundo, com o mesmo telefone noutro formato e outra referência, entra na mesma', [idU1, idU2, dU2.estado]);
  ok(dU2.possivelDuplicado && dU2.possivelDuplicado.de === idU1 && dU2.possivelDuplicado.por === 'telefone', '7: e fica marcado como possível duplicado do primeiro, pelo telefone', dU2.possivelDuplicado);
  ok((dU2.historico || []).some((x) => new RegExp(`Possível duplicado: já há ${idU1} aberto com o mesmo telefone`).test(x.texto || '')), '7: com uma nota no histórico', dU2.historico);
  ok((await bd.json(`select texto from public.eventos where pedido_id = '${idU2}'`)).some((x) => /possível duplicado de/.test(x.texto)), '7: e no evento da entrada');
  ok((await dadosDe(idU1)).historico.length === dU1.historico.length && (await bd.sql(`select versao from public.pedidos where id = '${idU1}'`)).trim() === '1', '7: o primeiro pedido não é tocado (nada se junta)');
  const idU3 = await site7('REF-DUP-3', null, 'Duplo.Email@Exemplo.invalid');
  const idU4 = await site7('REF-DUP-4', '913 000 004', 'duplo.email@exemplo.invalid');
  const dU4 = await dadosDe(idU4);
  ok(!(await dadosDe(idU3)).possivelDuplicado && dU4.possivelDuplicado && dU4.possivelDuplicado.de === idU3 && dU4.possivelDuplicado.por === 'email', '7: o mesmo email com outras maiúsculas também marca, pelo email', dU4.possivelDuplicado);
  await bd.sql(`update public.pedidos set dados = dados || '{"estado": "perdido"}'::jsonb where id in ('${idU1}', '${idU2}')`);
  const idU5 = await site7('REF-DUP-5', '912345671', null);
  ok(!(await dadosDe(idU5)).possivelDuplicado, '7: um pedido fechado (perdido ou resolvido) não conta como duplicado', (await dadosDe(idU5)).possivelDuplicado);

  // ---------- Entrega 8: o primeiro contacto grava-se uma só vez, e o indicador usa-o ----------
  const idC1 = (await como(...ANON, SITE3('REF-PRIM-01', 'instalacao', '914 000 001'))).trim();
  const idC2 = (await como(...ANON, SITE3('REF-PRIM-02', 'instalacao', '914 000 002'))).trim();
  const idC3 = (await como(...ANON, SITE3('REF-PRIM-03', 'instalacao', '914 000 003'))).trim();
  await bd.sql(`update public.pedidos set dados = dados || '{"criado": "2028-03-06T10:00:00.000Z", "entrouNoEstado": "2028-03-06T10:00:00.000Z", "dataPedido": "2028-03-06"}'::jsonb
    where id in ('${idC1}', '${idC2}', '${idC3}')`);
  const prim = async (id) => (await dadosDe(id)).primeiroContacto;
  ok(!(await prim(idC1)), '8: o pedido do site entra sem primeiro contacto', await prim(idC1));
  await bd.sql(`update public.pedidos set dados = dados || '{"ultimoContacto": "2028-03-06T14:00:00.000Z", "contactoCliente": "2028-03-06T14:00:00.000Z"}'::jsonb where id = '${idC1}'`);
  ok((await prim(idC1)) === '2028-03-06T14:00:00.000Z', '8: o primeiro contacto registado grava primeiroContacto com essa hora', await prim(idC1));
  await bd.sql(`update public.pedidos set dados = dados || '{"ultimoContacto": "2028-03-08T10:00:00.000Z", "contactoCliente": "2028-03-08T10:00:00.000Z"}'::jsonb where id = '${idC1}'`);
  ok((await prim(idC1)) === '2028-03-06T14:00:00.000Z' && (await dadosDe(idC1)).ultimoContacto === '2028-03-08T10:00:00.000Z', '8: um segundo contacto noutro dia muda o último contacto, não o primeiro', [await prim(idC1), (await dadosDe(idC1)).ultimoContacto]);
  await bd.sql(`update public.pedidos set dados = (dados - 'primeiroContacto') || '{"notas": "Cópia antiga sem o campo"}'::jsonb where id = '${idC1}'`);
  await bd.sql(`update public.pedidos set dados = dados || '{"primeiroContacto": "2028-03-09T09:00:00.000Z"}'::jsonb where id = '${idC1}'`);
  ok((await prim(idC1)) === '2028-03-06T14:00:00.000Z', '8: nunca se reescreve (nem por uma cópia antiga sem ele, nem por outro valor)', await prim(idC1));
  // «Enviar» no separador Seguimentos é contacto; «Não atendeu» não é.
  const segDe = async (id) => (await bd.sql(`select id from public.seguimentos where pedido_id = '${id}' and numero = 0 and fechado_em is null and estado = 'pendente'`)).trim();
  const s2 = await segDe(idC2), s3 = await segDe(idC3);
  ok(/^\d+$/.test(s2) && /^\d+$/.test(s3), 'preparação: os pedidos do site têm o rascunho do primeiro contacto', [s2, s3]);
  await como(...equipa('escritorio'), `set local mdm.agora to '2028-03-07 10:00+00'; select public.seg_enviar(${s2})`);
  await como(...equipa('escritorio'), `set local mdm.agora to '2028-03-07 10:00+00'; select public.seg_enviar(${s3}, null, null, 'telefone', 'nao_atendeu')`);
  ok((await prim(idC2)) === '2028-03-07T10:00:00.000Z', '8: o seguimento enviado grava o primeiro contacto', await prim(idC2));
  ok(!(await prim(idC3)), '8: «Não atendeu» não conta como contacto', await prim(idC3));
  // Registado à mão (guardar_pedido): o registo não conta; o primeiro contacto depois dele, sim.
  const doc = { cliente: 'Cliente Fictício Balcão', origem: 'telefone', estado: 'novo', prioridade: 'P3', dono: 'Escritório Teste', criado: '2028-03-06T10:00:00.000Z',
    entrouNoEstado: '2028-03-06T10:00:00.000Z', dataPedido: '2028-03-06', ultimoContacto: '2028-03-06T10:00:00.000Z', proximaAcao: 'Ligar', dataProximaAcao: '2028-03-06', historico: [] };
  await como(...equipa('escritorio'), `select public.guardar_pedido('PED0901_2028', '${JSON.stringify(doc)}'::jsonb, 0)`);
  ok(!(await prim('PED0901_2028')), '8: registar o pedido à mão não grava o primeiro contacto (deixa de dar sempre zero)', await prim('PED0901_2028'));
  await como(...equipa('escritorio'), `select public.guardar_pedido('PED0901_2028', '${JSON.stringify({ ...doc, ultimoContacto: '2028-03-06T12:00:00.000Z' })}'::jsonb, 1)`);
  ok((await prim('PED0901_2028')) === '2028-03-06T12:00:00.000Z', '8: o contacto seguinte, gravado pela página, grava-o', await prim('PED0901_2028'));

  // As vistas: v_primeiro_contacto (Painel) e v_funil_canal usam o primeiro contacto. Site: 1 h (PC), 4 h (C1) e 9 h úteis (C2).
  const vista8 = async (q) => JSON.parse((await bd.sql(`set mdm.agora = '2028-03-09 10:00+00'; select coalesce(json_agg(t), '[]'::json) from (${q}) t;`)).trim());
  const pc = await vista8(`select canal, pedidos, com_contacto, mediana_horas_uteis from public.v_primeiro_contacto where canal in ('site', 'telefone') order by canal`);
  const pcSite = pc.find((x) => x.canal === 'site') || {}, pcTel = pc.find((x) => x.canal === 'telefone') || {};
  ok(pcSite.com_contacto === 3 && Number(pcSite.mediana_horas_uteis) === 4, '8: v_primeiro_contacto dá a mediana em horas úteis do site (1, 4 e 9: 4 h)', pc);
  ok(pcTel.com_contacto === 1 && Number(pcTel.mediana_horas_uteis) === 2 && pcSite.pedidos > pcSite.com_contacto, '8: por canal, e conta também os pedidos ainda sem contacto', pc);
  const fc = await vista8(`select horas_ate_contacto, mediana_horas_uteis_ate_contacto from public.v_funil_canal where mes = '2028-03' and canal = 'site'`);
  ok(fc.length === 1 && Number(fc[0].horas_ate_contacto) === 9.7 && Number(fc[0].mediana_horas_uteis_ate_contacto) === 4, '8: v_funil_canal conta até ao primeiro contacto (média 9,7 h; mediana 4 h úteis), não até ao último', fc);
  ok(await recusado(ANON, `select * from public.v_primeiro_contacto`) === '42501', '8: anon não lê v_primeiro_contacto');
  ok((await como(...equipa('escritorio'), `select count(*) from public.v_primeiro_contacto`)).trim() !== '', '8: a equipa lê v_primeiro_contacto');
} catch (e) {
  falhas++;
  console.log('FALHA inesperada: ' + (e.stack || e.message));
}

console.log(`registo-acessos: ${oks} verificações certas, ${falhas} falhadas`);
process.exit(falhas ? 1 : 0);
