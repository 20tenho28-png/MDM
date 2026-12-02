/* Registo: técnicos, ausências e feriados na agenda (tarefa 3.1; supabase/agenda.sql).
   Parte A, só a base de dados (Postgres local com os SQL de produção, dados inventados, o relógio fixado com «mdm.agora»):
   - a tabela ausencias: anon sem privilégios (42501), chefe e escritório escrevem, o técnico lê mas não escreve (insert
     42501; update e apagar não mudam nenhuma linha), quem não é da equipa não lê nem escreve; tipo, nota de 80 letras e
     fim depois do início; sem coluna de motivo; criado_por é o nome do colaborador; correr o SQL outra vez não apaga nada;
   - feriados: ag_util igual a seg_util com a configuração de origem (2026 a 2028), Santo António ligado por omissão e
     desligável, Carnaval desligado por omissão e ligável, Corpo de Deus e Sexta-feira Santa móveis;
   - agenda_sugerir: nunca propõe um dia de feriado nem um dia (ou parte de um dia) de ausência; uma instalação pára nas
     ausências e continua a saltar fins de semana e feriados; uma ligação do cliente já não oferece nem marca uma opção que
     entretanto caiu numa ausência;
   - agenda_marcar: avisa («confirmar: …», sem gravar) quando o técnico está ausente ou o dia é feriado, grava com
     p_confirmar, a chamada antiga de sete argumentos continua a funcionar, só há uma função agenda_marcar, e a marcação
     gravada por cima fica nos conflitos (ausencia e feriado).
   Parte B, o browser (Chromium, stub do Supabase): o escritório e o técnico veem as ausências e os feriados na grelha, só o
   escritório as junta e apaga (com «Desfazer»), marcar à mão por cima de uma ausência abre o aviso e a confirmação, e
   Definições › Agenda guarda os dias de cada técnico e os feriados. Sem a tabela (SQL por aplicar) a agenda abre na mesma.
   Uso: node website/tests/registo-agenda.mjs (ou website/tests/registo/correr.sh). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED, ANO, W } from './registo/comum.mjs';

const EMAILS = { chefe: CONTAS.chefe.email, escritorio: CONTAS.escritorio.email, tecnico: CONTAS.tecnico.email, intruso: CONTAS.intruso.email };
const ANON = ['anon', { role: 'anon' }];
const equipa = (papel) => ['authenticated', { role: 'authenticated', email: EMAILS[papel] }];
const como = (papel, claims, q) => bd.sql(`begin; set local role ${papel}; set local request.jwt.claims to '${JSON.stringify(claims)}'; ${q}; commit;`);
async function codigo(quem, q) { try { await como(...quem, q); return null; } catch (e) { return e.code; } }
async function falha(quem, q) { try { await como(...quem, q); return null; } catch (e) { return e; } }
const um = async (quem, q) => (await como(...quem, q)).trim();
// Datas e horas em Lisboa, para comparar com o que a página mostra.
const LX = (c) => `to_char(${c} at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI')`;
const AGORA_MAR = `set local mdm.agora = '2028-03-06 10:00+00'`; // segunda-feira, sem feriados nas duas semanas seguintes
const AGORA_JUN = `set local mdm.agora = '2028-06-12 10:00+01'`; // segunda-feira; 13 de junho (terça) e 15 (Corpo de Deus, quinta)
const AGORA_FEV = `set local mdm.agora = '2028-02-28 10:00+00'`; // segunda-feira; 29 de fevereiro de 2028 é terça-feira de Carnaval

async function sugestoes(papel, agora, pedido, tipo, n = 60) {
  const out = await como(...equipa(papel), `${agora}; select ${LX('inicio')} || '|' || ${LX('fim')} from public.agenda_sugerir('${pedido}', ${n}, ${tipo ? `'${tipo}'` : 'null'})`);
  return out.trim().split('\n').filter(Boolean).map((l) => { const [i, f] = l.split('|'); return { i, f, dia: i.slice(0, 10), hora: i.slice(11) }; });
}
const dias = (xs) => [...new Set(xs.map((x) => x.dia))].sort();

try {
  await prepara('registo-agenda');
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  const P1 = PED(1), P2 = PED(2), P3 = PED(3), P4 = PED(4);
  const cfgOrigem = (await bd.json(`select valor from public.config where chave = 'agenda'`))[0].valor;
  const poeCfg = (feriados) => bd.sql(`update public.config set valor = jsonb_set(valor, '{feriados}', '${JSON.stringify(feriados)}'::jsonb) where chave = 'agenda'`);
  const limpaAus = () => bd.sql(`delete from public.ausencias`);
  const ausencia = (tipo, de, ate, extra = '') => bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim ${extra ? ', nota' : ''}) values ('${TEC}', '${tipo}', public.ag_hora('${de}', '00:00'), public.ag_hora(('${ate}'::date + 1), '00:00') ${extra ? `, '${extra}'` : ''})`);
  const ausenciaHoras = (tipo, dia, de, ate) => bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', '${tipo}', public.ag_hora('${dia}', '${de}'), public.ag_hora('${dia}', '${ate}'))`);

  // ---------- 1. A tabela ausencias: colunas, RLS e privilégios ----------
  const colunas = (await bd.json(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'ausencias' order by ordinal_position`)).map((c) => c.column_name);
  ok(colunas.join(',') === 'id,empresa,tecnico,tipo,inicio,fim,nota,criado,criado_por', '1: a tabela ausencias tem só estas colunas, sem motivo nem campo de saúde', colunas);
  const priv = (await bd.json(`select has_table_privilege('anon', 'public.ausencias', 'select') as s, has_table_privilege('anon', 'public.ausencias', 'insert') as i,
    has_table_privilege('anon', 'public.ausencias', 'update') as u, has_table_privilege('anon', 'public.ausencias', 'delete') as d,
    has_sequence_privilege('anon', 'public.ausencias_id_seq', 'usage') as q, (select relrowsecurity from pg_class where oid = 'public.ausencias'::regclass) as rls`))[0];
  ok(!priv.s && !priv.i && !priv.u && !priv.d && !priv.q && priv.rls, '1: anon não tem privilégios em ausencias (nem na sequência) e a RLS está ligada', priv);
  ok(await codigo(ANON, `select * from public.ausencias`) === '42501', '1: anon lê ausencias: recusado (42501)');
  ok(await codigo(ANON, `insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'ferias', now(), now() + interval '1 day')`) === '42501', '1: anon escreve em ausencias: recusado (42501)');
  for (const f of ['ag_ausencia(uuid, timestamptz, timestamptz)', 'ag_feriado(date, jsonb)', 'ag_util(date, jsonb)']) {
    const p = (await bd.json(`select has_function_privilege('anon', 'public.${f}', 'execute') as a, has_function_privilege('authenticated', 'public.${f}', 'execute') as b`))[0];
    ok(!p.a && p.b, `1: ${f}: anon não corre, a equipa corre`, p);
  }

  // Escrever: chefe e escritório sim (e o criado_por é o nome do colaborador).
  for (const papel of ['chefe', 'escritorio']) {
    const nome = papel === 'chefe' ? CONTAS.chefe.nome : CONTAS.escritorio.nome;
    const linha = await um(equipa(papel), `insert into public.ausencias (tecnico, tipo, inicio, fim, nota) values ('${TEC}', 'ferias', '2030-01-07 00:00+00', '2030-01-08 00:00+00', 'Nota curta') returning id, criado_por`);
    ok(new RegExp(`\\|${nome}$`).test(linha.split('\n')[0]), `1: ${papel} junta uma ausência e o criado_por é «${nome}»`, linha);
    const apagadas = await um(equipa(papel), `with d as (delete from public.ausencias where inicio = '2030-01-07 00:00+00' returning 1) select count(*) from d`);
    ok(apagadas === '1', `1: ${papel} apaga a ausência`, apagadas);
  }
  // O técnico lê mas não escreve.
  await bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'falta', '2030-02-04 00:00+00', '2030-02-05 00:00+00')`);
  ok(await um(equipa('tecnico'), `select count(*) from public.ausencias`) === '1', '1: o técnico vê as ausências (a agenda mostra-as)');
  ok(await codigo(equipa('tecnico'), `insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'falta', '2030-03-04 00:00+00', '2030-03-05 00:00+00')`) === '42501', '1: o técnico não junta ausências (RLS, 42501)');
  ok(await um(equipa('tecnico'), `with u as (update public.ausencias set tipo = 'ferias' returning 1) select count(*) from u`) === '0', '1: o técnico não muda ausências (0 linhas)');
  ok(await um(equipa('tecnico'), `with d as (delete from public.ausencias returning 1) select count(*) from d`) === '0', '1: o técnico não apaga ausências (0 linhas)');
  ok((await bd.json(`select tipo from public.ausencias`)).length === 1 && (await bd.json(`select tipo from public.ausencias`))[0].tipo === 'falta', '1: a ausência continua intacta depois das tentativas do técnico');
  // Quem tem sessão mas não é da equipa.
  ok(await um(equipa('intruso'), `select count(*) from public.ausencias`) === '0', '1: quem não está em colaboradores não vê ausências');
  ok(await codigo(equipa('intruso'), `insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'falta', '2030-03-04 00:00+00', '2030-03-05 00:00+00')`) === '42501', '1: quem não está em colaboradores não junta ausências (42501)');
  // As regras da tabela.
  const duro = (extra) => `insert into public.ausencias (tecnico, tipo, inicio, fim, nota) values ('${TEC}', ${extra})`;
  ok(await codigo(equipa('escritorio'), duro(`'doenca', '2030-04-01 00:00+00', '2030-04-02 00:00+00', null`)) === '23514', '1: o tipo «doenca» não existe (não há motivos de saúde)');
  ok(await codigo(equipa('escritorio'), duro(`'falta', '2030-04-01 00:00+00', '2030-04-02 00:00+00', '${'x'.repeat(81)}'`)) === '23514', '1: uma nota de 81 letras é recusada');
  ok(await codigo(equipa('escritorio'), duro(`'falta', '2030-04-01 00:00+00', '2030-04-02 00:00+00', '${'x'.repeat(80)}'`)) === null, '1: uma nota de 80 letras passa');
  ok(await codigo(equipa('escritorio'), duro(`'falta', '2030-04-02 00:00+00', '2030-04-02 00:00+00', null`)) === '23514', '1: fim igual ao início é recusado');
  ok(await codigo(equipa('escritorio'), duro(`'falta', '2030-04-03 00:00+00', '2030-04-02 00:00+00', null`)) === '23514', '1: fim antes do início é recusado');
  await limpaAus();

  // ---------- 2. Feriados ----------
  const par = (await bd.json(`select count(*)::int as n from generate_series('2026-01-01'::date, '2028-12-31'::date, '1 day') g(d)
    where public.ag_util(g.d::date, public.ag_cfg()) is distinct from public.seg_util(g.d::date)`))[0].n;
  ok(par === 0, '2: com a configuração de origem, ag_util dá o mesmo que seg_util em todos os dias de 2026 a 2028', par);
  const f = async (dia, cfg = '{}') => (await bd.sql(`select coalesce(public.ag_feriado('${dia}', '${cfg}'::jsonb), 'nenhum')`)).trim();
  ok(await f('2028-06-13') === 'Santo António', '2: 13 de junho é Santo António por omissão');
  ok(await f('2028-06-13', '{"feriados":{"santoAntonio":false}}') === 'nenhum', '2: 13 de junho deixa de contar com santoAntonio = false');
  ok(await f('2028-02-29') === 'nenhum', '2: o Carnaval não conta por omissão');
  ok(await f('2028-02-29', '{"feriados":{"carnaval":true}}') === 'Carnaval', '2: 29 de fevereiro de 2028 é Carnaval com carnaval = true');
  ok(await f('2028-06-15') === 'Corpo de Deus', '2: 15 de junho de 2028 é Corpo de Deus');
  ok(await f('2027-03-26') === 'Sexta-feira Santa' && await f('2026-12-08') === 'Imaculada Conceição' && await f('2026-04-05') === 'Páscoa', '2: Sexta-feira Santa, Imaculada Conceição e Páscoa');
  ok(await f('2026-12-09') === 'nenhum', '2: um dia normal não é feriado');
  ok((await bd.sql(`select public.ag_util('2028-06-13', '{}'), public.ag_util('2028-07-01', '{"sabado":true}'), public.ag_util('2028-07-01', '{}')`)).trim() === 'f|t|f', '2: ag_util: feriado não é dia útil, sábado só com a configuração');
  ok((cfgOrigem.feriados || {}).santoAntonio === true && (cfgOrigem.feriados || {}).carnaval === false, '2: a configuração de origem traz feriados: santoAntonio ligado e carnaval desligado', cfgOrigem.feriados);

  // A sugestão não marca em feriados (e muda com a definição).
  let s = await sugestoes('escritorio', AGORA_JUN, P1, 'visita');
  ok(s.length > 0 && !dias(s).includes('2028-06-13') && !dias(s).includes('2028-06-15') && dias(s).includes('2028-06-14'), '2: com Santo António ligado, a sugestão não propõe 13 nem 15 de junho (e propõe o 14)', dias(s));
  await poeCfg({ santoAntonio: false, carnaval: false });
  s = await sugestoes('escritorio', AGORA_JUN, P1, 'visita');
  ok(dias(s).includes('2028-06-13') && !dias(s).includes('2028-06-15'), '2: com Santo António desligado, o dia 13 volta e o Corpo de Deus continua de fora', dias(s));
  await poeCfg({ santoAntonio: true, carnaval: false });
  s = await sugestoes('escritorio', AGORA_FEV, P1, 'visita');
  ok(dias(s).includes('2028-02-29'), '2: por omissão o Carnaval (29 de fevereiro de 2028) tem horas livres', dias(s));
  await poeCfg({ santoAntonio: true, carnaval: true });
  s = await sugestoes('escritorio', AGORA_FEV, P1, 'visita');
  ok(s.length > 0 && !dias(s).includes('2028-02-29'), '2: com o Carnaval ligado, 29 de fevereiro fica sem horas', dias(s));
  await poeCfg({ santoAntonio: true, carnaval: false });

  // ---------- 3. A sugestão e as ausências ----------
  const base = await sugestoes('escritorio', AGORA_MAR, P1, 'visita');
  const D = dias(base)[0], D2 = dias(base)[1], D3 = dias(base)[2];
  ok(base.length > 0 && !!D2 && !!D3, '3: sem ausências há horas em vários dias', dias(base));
  await ausencia('ferias', D, D);
  s = await sugestoes('escritorio', AGORA_MAR, P1, 'visita');
  ok(s.length > 0 && !dias(s).includes(D) && dias(s).includes(D2), '3: férias num dia: nenhuma hora nesse dia, e os outros dias continuam', { D, dias: dias(s) });
  await limpaAus();
  await ausenciaHoras('formacao', D2, '09:00', '12:00');
  s = await sugestoes('escritorio', AGORA_MAR, P1, 'visita');
  const nD2 = s.filter((x) => x.dia === D2);
  ok(nD2.length > 0 && nD2.every((x) => x.hora >= '12:00'), '3: formação de manhã: só ficam as horas da tarde nesse dia', nD2);
  ok(dias(s).includes(D), '3: os outros dias não mudam com a ausência de parte de um dia', dias(s));
  await limpaAus();
  // Duas ausências seguidas (férias de vários dias) tiram todos os dias.
  await ausencia('ferias', D, D2);
  s = await sugestoes('escritorio', AGORA_MAR, P1, 'visita');
  ok(!dias(s).includes(D) && !dias(s).includes(D2) && dias(s).includes(D3), '3: férias de dois dias tiram os dois dias', dias(s));
  // O técnico também vê as sugestões sem as ausências (lê a tabela).
  const sT = await sugestoes('tecnico', AGORA_MAR, P1, 'visita');
  ok(!dias(sT).includes(D) && !dias(sT).includes(D2), '3: a sugestão pedida por um técnico também respeita as ausências', dias(sT));
  await limpaAus();

  // Instalações: duas unidades, dois dias seguidos.
  await bd.sql(`update public.pedidos set dados = dados || '{"unidades": 2}' where id = '${P4}'`);
  const inst0 = await sugestoes('escritorio', AGORA_MAR, P4, 'instalacao');
  ok(inst0.length > 0 && inst0.every((x) => x.dia !== x.f.slice(0, 10)), '3: sem ausências, uma instalação de 2 dias ocupa dois dias', inst0);
  await ausencia('falta', '2028-03-09', '2028-03-09'); // quinta-feira
  const inst1 = await sugestoes('escritorio', AGORA_MAR, P4, 'instalacao');
  ok(inst1.length > 0 && !dias(inst1).includes('2028-03-08') && !dias(inst1).includes('2028-03-09'), '3: uma instalação nunca começa na véspera de uma ausência nem no dia dela', dias(inst1));
  ok(dias(inst1).includes('2028-03-07'), '3: a que acaba antes da ausência (terça e quarta) continua possível', dias(inst1));
  const sexta = inst1.find((x) => x.dia === '2028-03-10');
  ok(!!sexta && sexta.f.slice(0, 10) === '2028-03-13', '3: a de sexta salta o fim de semana e acaba na segunda', sexta);
  await limpaAus();
  // Continua a saltar feriados: quarta 14 de junho de 2028, quinta 15 é Corpo de Deus, a obra acaba na sexta 16.
  const instF = await sugestoes('escritorio', AGORA_JUN, P4, 'instalacao');
  const quarta = instF.find((x) => x.dia === '2028-06-14');
  ok(!!quarta && quarta.f.slice(0, 10) === '2028-06-16', '3: uma instalação salta o feriado (Corpo de Deus) sem o contar e acaba na sexta', quarta);
  ok(!instF.some((x) => x.dia === '2028-06-13' || x.dia === '2028-06-15'), '3: nenhuma instalação começa num feriado', dias(instF));
  await bd.sql(`update public.pedidos set dados = dados || '{"unidades": 1}' where id = '${P4}'`);

  // A ligação do cliente: uma opção que cai numa ausência já não se oferece nem se marca.
  const tok = (await bd.sql(`${AGORA_MAR.replace('set local', 'set')}; select public.ag_link('${P1}')`)).trim().split('\n').pop();
  const ops = JSON.parse((await bd.sql(`select opcoes::text from public.agenda_links where token = '${tok}'`)).trim());
  ok(ops.length >= 2, '3: a ligação do cliente tem opções', ops.length);
  const diaOp = (await bd.sql(`select ${LX(`'${ops[0].i}'::timestamptz`)}`)).trim().slice(0, 10);
  const antesM = (await bd.sql(`select count(*) from public.marcacoes`)).trim();
  await ausencia('ferias', diaOp, diaOp);
  const marcar = JSON.parse((await um(ANON, `${AGORA_MAR}; select public.agenda_link_marcar('${tok}', 0)`)));
  ok(marcar.ok === false && marcar.erro === 'ocupada', '3: o cliente escolhe uma opção que caiu numa ausência: «ocupada»', marcar);
  ok((await bd.sql(`select count(*) from public.marcacoes`)).trim() === antesM, '3: nenhuma marcação foi gravada');
  const ver = JSON.parse((await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('${tok}')`)));
  const verDias = [];
  for (const o of ver.opcoes || []) verDias.push((await bd.sql(`select ${LX(`'${o.inicio}'::timestamptz`)}`)).trim().slice(0, 10));
  ok(ver.estado === 'ativa' && !verDias.includes(diaOp), '3: a página do cliente já não mostra o dia da ausência', { diaOp, verDias });
  await limpaAus();
  ok(await codigo(ANON, `select public.ag_ausencia('${TEC}', now(), now())`) === '42501', '3: anon não corre ag_ausencia (42501)');

  // ---------- 4. Marcar à mão avisa e deixa confirmar ----------
  ok((await bd.sql(`select count(*) from pg_proc where proname = 'agenda_marcar' and pronamespace = 'public'::regnamespace`)).trim() === '1', '4: só há uma função agenda_marcar (o PostgREST não vê duas)');
  const DIA = '2028-03-14'; // terça-feira, sem feriado
  await ausencia('ferias', DIA, '2028-03-15');
  const chama = (pedido, dia, h1, h2, extra = '') => `${AGORA_MAR}; select public.agenda_marcar('${pedido}', 'visita', array['${TEC}']::uuid[], public.ag_hora('${dia}', '${h1}'), public.ag_hora('${dia}', '${h2}')${extra})`;
  const n0 = (await bd.sql(`select count(*) from public.marcacoes`)).trim();
  const e1 = await falha(equipa('escritorio'), chama(P2, DIA, '10:00', '11:00'));
  ok(e1 && e1.code === 'P0001' && /^confirmar: /.test(e1.message) && /Técnico Teste/.test(e1.message) && /férias/.test(e1.message), '4: marcar numa ausência avisa («confirmar:», com o técnico e «férias»)', e1 && e1.message);
  ok((await bd.sql(`select count(*) from public.marcacoes`)).trim() === n0, '4: o aviso não grava nada');
  ok(!/[—–]/.test(e1 ? e1.message : ''), '4: o aviso não leva travessões');
  const id = Number(await um(equipa('escritorio'), chama(P2, DIA, '10:00', '11:00', ', null, null, true')));
  ok(id > 0, '4: com p_confirmar a marcação grava-se', id);
  const c1 = await bd.json(`select tipo, texto from public.v_agenda_conflitos where marcacao_id = ${id} order by tipo`);
  ok(c1.some((c) => c.tipo === 'ausencia' && /Técnico Teste/.test(c.texto) && /férias/.test(c.texto)), '4: a marcação por cima da ausência fica nos conflitos (ausencia)', c1);
  // Feriados.
  const e2 = await falha(equipa('escritorio'), chama(P3, '2028-06-15', '10:00', '11:00').replace(AGORA_MAR, AGORA_JUN));
  ok(e2 && /^confirmar: /.test(e2.message) && /15\/06 é feriado \(Corpo de Deus\)/.test(e2.message), '4: marcar num feriado avisa («15/06 é feriado (Corpo de Deus)»)', e2 && e2.message);
  const e3 = await falha(equipa('escritorio'), chama(P3, '2028-06-13', '10:00', '11:00').replace(AGORA_MAR, AGORA_JUN));
  ok(e3 && /13\/06 é feriado \(Santo António\)/.test(e3.message), '4: o mesmo para 13 de junho (Santo António)', e3 && e3.message);
  const idF = Number(await um(equipa('escritorio'), chama(P3, '2028-06-15', '10:00', '11:00', ', null, null, true').replace(AGORA_MAR, AGORA_JUN)));
  const c2 = await bd.json(`select tipo, texto from public.v_agenda_conflitos where marcacao_id = ${idF}`);
  ok(c2.some((c) => c.tipo === 'feriado' && /Corpo de Deus/.test(c.texto)), '4: a marcação num feriado fica nos conflitos (feriado)', c2);
  // A chamada antiga (7 argumentos com nome), num dia livre, continua a funcionar.
  const idV = Number(await um(equipa('escritorio'), `${AGORA_MAR}; select public.agenda_marcar(p_pedido => '${P1}', p_tipo => 'visita', p_tecnicos => array['${TEC}']::uuid[],
    p_inicio => public.ag_hora('2028-03-20', '10:00'), p_fim => public.ag_hora('2028-03-20', '11:00'), p_notas => 'teste', p_id => null)`));
  ok(idV > 0, '4: a chamada antiga, sem p_confirmar, num dia livre continua a funcionar', idV);
  ok((await bd.json(`select tipo from public.v_agenda_conflitos where marcacao_id = ${idV}`)).length === 0, '4: e não deixa conflitos');
  // Uma ausência acrescentada depois por cima de uma marcação que já existia.
  await ausencia('falta', '2028-03-20', '2028-03-20');
  const c3 = await bd.json(`select tipo, texto from public.v_agenda_conflitos where marcacao_id = ${idV}`);
  ok(c3.some((c) => c.tipo === 'ausencia' && /falta/.test(c.texto)), '4: uma ausência junta depois, por cima de uma marcação, mostra-a nos conflitos', c3);
  // Mudar uma marcação (p_id) para outro dia livre não pede nada.
  const idM = Number(await um(equipa('escritorio'), `${AGORA_MAR}; select public.agenda_marcar('${P1}', 'visita', array['${TEC}']::uuid[], public.ag_hora('2028-03-21', '10:00'), public.ag_hora('2028-03-21', '11:00'), null, ${idV})`));
  ok(idM === idV, '4: mudar a marcação para um dia livre não pede confirmação', idM);
  ok(await codigo(ANON, `select public.agenda_marcar('${P1}', 'visita', array['${TEC}']::uuid[], now(), now() + interval '1 hour')`) === '42501', '4: anon não corre agenda_marcar (42501)');
  await limpaAus();
  await bd.sql(`delete from public.marcacoes`);

  // ---------- 5. Correr o SQL outra vez ----------
  await ausenciaHoras('outro', '2030-05-06', '09:00', '12:00');
  const antesAus = await bd.json(`select id, tipo, criado_por from public.ausencias`);
  bd.sqlFicheiro(path.join(W, 'registo/supabase/agenda.sql'), 'registo');
  const depoisAus = await bd.json(`select id, tipo, criado_por from public.ausencias`);
  ok(antesAus.length === 1 && JSON.stringify(antesAus) === JSON.stringify(depoisAus), '5: correr agenda.sql outra vez mantém as ausências', depoisAus);
  const pr2 = (await bd.json(`select has_table_privilege('anon', 'public.ausencias', 'select') as a, has_table_privilege('authenticated', 'public.ausencias', 'insert') as b`))[0];
  ok(!pr2.a && pr2.b, '5: e os privilégios ficam como estavam', pr2);
  ok((await bd.sql(`select count(*) from pg_proc where proname = 'agenda_marcar' and pronamespace = 'public'::regnamespace`)).trim() === '1', '5: continua a haver uma só agenda_marcar');
  ok((await bd.sql(`select count(*) from pg_policies where tablename = 'ausencias'`)).trim() === '4', '5: as quatro regras da tabela (ler, inserir, mudar, apagar) sem duplicados');
  await limpaAus();

  // ======================= Parte B: o browser (acrescentada abaixo) =======================
  await fim();
} catch (e) { await rebentou(e); }
