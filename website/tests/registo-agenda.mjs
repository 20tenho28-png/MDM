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
   - agenda e pedido a dizer o mesmo (entrega 6): a vista de conflitos avisa a marcação futura sem técnico, a de um técnico
     desativado e a visita futura de um pedido que mudou de estado (sem cancelar nada; os pedidos de contrato contam);
     agenda_marcar avisa a sobreposição com outra marcação do mesmo técnico; e duas escolhas ao mesmo tempo pela ligação
     para a mesma vaga dão «ocupada» à segunda.
   - visita sem becos (entrega 4): cancelar a marcação de uma instalação tira a data e a equipa da obra, deixa a ação
     «Remarcar a obra» para hoje e põe o pedido em «Por marcar»; a ligação do cliente oferece vagas com a duração do
     trabalho (manutenção de 4 unidades, 180 minutos) e não se cria nem serve para um pedido já aceite; uma ligação que
     falha (expirada ou sem horas) deixa uma nota e a ação interna para hoje, uma só vez, sem mudar o que o cliente vê.
   Parte B, o browser (Chromium, stub do Supabase): o escritório e o técnico veem as ausências e os feriados na grelha, só o
   escritório as junta e apaga (com «Desfazer»), marcar à mão por cima de uma ausência abre o aviso e a confirmação, e
   Definições › Agenda guarda os dias de cada técnico e os feriados. Sem a tabela (SQL por aplicar) a agenda abre na mesma.
   «Feita» abre «Fechar o trabalho» e o fecho marca a visita como feita (também sem rede), «Hoje» alerta a visita sem técnico
   e a de um pedido que mudou de estado, marcar à mão por cima de outra visita pede confirmação, e desativar um técnico diz
   quantas marcações futuras ele tem. Cancelar a instalação na folha do pedido devolve o botão «Marcar a instalação» e
   põe a obra em «Por marcar», e num pedido já aceite «Enviar ligação» explica porque não há ligação (entrega 4).
   Calendário interativo (tarefa 4.1): «Por marcar» num painel ao lado da semana; arrastar um pedido para uma vaga (rato e
   toque) marca-o depois de uma confirmação curta e o pedido passa a «Visita marcada»; arrastar uma marcação remarca;
   cancelar a confirmação não grava; as vagas sugeridas acendem; a vaga de uma ausência fica em cinzento e não aceita;
   por cima de outra visita pergunta como hoje; sem rede diz porquê e não perde nada; o técnico não arrasta; a
   alternativa por toques (a pega e depois a vaga) no iPad; a legenda e os estados com ícone, texto e contraste.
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
  // Nem por tabela: apagar uma linha de técnicos e voltar a pô-la não pode levar as ausências atrás (a chave estrangeira não apaga em
  // cascata; a página nunca apaga técnicos, desativa-os). A tabela só a muda o Admin e o escritório; ao técnico, nem a linha dele.
  ok((await bd.sql(`select confdeltype from pg_constraint where conrelid = 'public.ausencias'::regclass and contype = 'f'`)).trim() !== 'c', '1: apagar um técnico não apaga as ausências em cascata');
  const repoeLinha = `create temp table t_tec on commit drop as select * from public.tecnicos where id = '${TEC}'; delete from public.tecnicos where id = '${TEC}'; insert into public.tecnicos select * from t_tec`, eCasc = await codigo(equipa('escritorio'), repoeLinha);
  ok(await codigo(equipa('tecnico'), repoeLinha) === '42501', '1: o técnico não mexe na equipa, nem para apagar e repor a sua linha');
  // A chave é «on delete restrict»: o Postgres 16 responde 23503 (chave estrangeira) e os mais novos 23001 (restrict); os dois recusam.
  ok(eCasc === '23503' || eCasc === '23001', '1: o escritório apaga e repõe a linha de um técnico: recusado enquanto tem ausências (23503 ou 23001)', eCasc);
  ok((await bd.json(`select tipo from public.ausencias`)).length === 1 && (await bd.json(`select id from public.tecnicos where id = '${TEC}'`)).length === 1, '1: a ausência e o técnico continuam lá');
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
  // Férias longas (três semanas, mais do que os 10 dias de procura): os dias em que ninguém pode ir não gastam a procura,
  // e a sugestão e a ligação do cliente propõem os dias depois das férias.
  await ausencia('ferias', '2028-03-07', '2028-03-24');
  s = await sugestoes('escritorio', AGORA_MAR, P1, 'visita');
  ok(s.length > 0 && dias(s).every((d) => d > '2028-03-24') && dias(s).includes('2028-03-27'), '3: férias de três semanas: a sugestão propõe os dias depois delas', dias(s));
  const tokL = (await bd.sql(`${AGORA_MAR.replace('set local', 'set')}; select public.ag_link('${P1}')`)).trim().split('\n').pop();
  const opsL = JSON.parse((await bd.sql(`select opcoes::text from public.agenda_links where token = '${tokL}'`)).trim());
  ok(opsL.length >= 2, '3: e a ligação do cliente feita nessa altura tem opções', opsL.length);
  await bd.sql(`delete from public.agenda_links where pedido_id = '${P1}'`);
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
  // Com o sábado ligado, um técnico que só trabalha aos sábados nunca fecha uma obra (as instalações não contam o sábado):
  // a sugestão tem de acabar e não propor esse técnico (antes ficava a rodar até o tempo da instrução acabar).
  await bd.sql(`update public.config set valor = jsonb_set(valor, '{sabado}', 'true') where chave = 'agenda'`);
  await bd.sql(`insert into public.tecnicos (nome, horario) values ('Só Sábados', '{"inicio":"08:00","fim":"17:00","cliente":"09:00","almoco":["12:00","13:00"],"dias":[6]}')`);
  const eSab = await falha(equipa('escritorio'), `set local statement_timeout = '15s'; ${AGORA_MAR}; select count(*) from public.agenda_sugerir('${P4}', 10, 'instalacao')`);
  ok(eSab === null, '3: um técnico só de sábados, com o sábado ligado, não faz a sugestão de instalações rodar sem fim', eSab && eSab.message);
  const sSab = await sugestoes('escritorio', AGORA_MAR, P4, 'instalacao');
  ok(sSab.length > 0, '3: e os outros técnicos continuam a ter sugestões de instalação', sSab);
  await bd.sql(`delete from public.tecnicos where nome = 'Só Sábados'; update public.config set valor = jsonb_set(valor, '{sabado}', 'false') where chave = 'agenda'`);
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
  ok(!/[\u2014\u2013]/.test(e1 ? e1.message : ''), '4: o aviso não leva travessões');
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
  // Com um técnico e um ajudante, o feriado é um conflito só (é do dia, não de cada técnico).
  const AJ = (await bd.sql(`insert into public.tecnicos (nome) values ('Ajudante Teste') returning id`)).trim().split('\n')[0];
  const idF2 = (await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, origem) values ('${P3}', 'visita', array['${TEC}', '${AJ}']::uuid[], public.ag_hora('2028-06-15', '14:00'), public.ag_hora('2028-06-15', '15:00'), 'escritorio') returning id`)).trim().split('\n')[0];
  const nFer = (await bd.json(`select count(*)::int as n from public.v_agenda_conflitos where marcacao_id = ${idF2} and tipo = 'feriado'`))[0].n;
  ok(nFer === 1, '4: uma marcação com dois técnicos num feriado dá um só conflito de feriado', nFer);
  await bd.sql(`delete from public.marcacoes where id = ${idF2}; delete from public.tecnicos where id = '${AJ}'`);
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
  // Uma instalação de sexta a segunda: uma ausência só num sábado ou domingo não é um choque (a obra salta o fim de semana).
  await limpaAus();
  await bd.sql(`delete from public.marcacoes`);
  await ausencia('formacao', '2028-03-11', '2028-03-12');
  const inst = (extra = '') => `${AGORA_MAR}; select public.agenda_marcar('${P4}', 'instalacao', array['${TEC}']::uuid[], public.ag_hora('2028-03-10', '08:00'), public.ag_hora('2028-03-13', '17:00')${extra})`;
  const idI = Number(await um(equipa('escritorio'), inst()));
  ok(idI > 0, '4: uma ausência só no fim de semana do meio de uma instalação não pede confirmação', idI);
  ok((await bd.json(`select tipo from public.v_agenda_conflitos where marcacao_id = ${idI} and tipo = 'ausencia'`)).length === 0, '4: e não é um conflito');
  await ausencia('falta', '2028-03-13', '2028-03-13');
  const eI = await falha(equipa('escritorio'), inst(`, null, ${idI}`));
  ok(eI && eI.code === 'P0001' && /falta/.test(eI.message), '4: uma ausência num dia de obra (a segunda-feira) continua a pedir confirmação', eI && eI.message);
  ok((await bd.json(`select tipo from public.v_agenda_conflitos where marcacao_id = ${idI} and tipo = 'ausencia'`)).length === 1, '4: e a obra já marcada mostra o conflito dessa ausência');
  await limpaAus();
  await bd.sql(`delete from public.marcacoes`);

  // ---------- 4b. Agenda e pedido a dizer o mesmo: a vista de conflitos (entrega 6) ----------
  const poeEstado = (pedido, estado, extra = {}) => bd.sql(`update public.pedidos set dados = dados || '${JSON.stringify({ estado, ...extra })}'::jsonb where id = '${pedido}'`);
  const marca = async (pedido, tipo, tecs, ini, fimM, estado = 'marcada') => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${pedido}', '${tipo}', array[${tecs.map((t) => `'${t}'`).join(',')}]::uuid[], ${ini}, ${fimM}, '${estado}', 'escritorio') returning id`)).trim().split('\n')[0]);
  const conflitos = (id) => bd.json(`select tipo, texto, nome from public.v_agenda_conflitos where marcacao_id = ${id} order by tipo`);
  const FUT = (h) => `public.ag_hora('2028-03-22', '${h}')`;   // quarta-feira, no futuro de qualquer relógio destes testes
  await poeEstado(P2, 'visita_marcada');
  // Sem técnico: só as que ainda não acabaram; as canceladas e as feitas não contam.
  const mSem = await marca(P2, 'visita', [], FUT('10:00'), FUT('11:00'));
  let cf = await conflitos(mSem);
  ok(cf.length === 1 && cf[0].tipo === 'sem_tecnico' && /^Sem técnico/.test(cf[0].texto), '4b: uma marcação futura sem técnico dá uma linha «sem_tecnico» na vista de conflitos', cf);
  ok(!/[\u2014\u2013]/.test(cf.map((c) => c.texto).join(' ')), '4b: o texto não leva travessões');
  const mSemPass = await marca(P2, 'visita', [], `now() - interval '3 days'`, `now() - interval '3 days' + interval '1 hour'`);
  ok((await conflitos(mSemPass)).length === 0, '4b: uma marcação sem técnico que já passou não é alerta', await conflitos(mSemPass));
  await bd.sql(`update public.marcacoes set estado = 'cancelada' where id = ${mSem}`);
  ok((await conflitos(mSem)).length === 0, '4b: cancelada, a marcação sem técnico deixa de ser alerta');
  await bd.sql(`delete from public.marcacoes`);
  // Técnico desativado: as visitas futuras dele ficam em alerta; as passadas não.
  const SAIDO = (await bd.sql(`insert into public.tecnicos (nome, ativo) values ('Técnico Saído', false) returning id`)).trim().split('\n')[0];
  const mIna = await marca(P2, 'visita', [SAIDO], FUT('10:00'), FUT('11:00'));
  cf = await conflitos(mIna);
  ok(cf.some((c) => c.tipo === 'inativo' && /Técnico Saído/.test(c.texto) && /desativado/.test(c.texto)), '4b: uma marcação futura de um técnico desativado dá uma linha «inativo», com o nome', cf);
  const mInaPass = await marca(P2, 'visita', [SAIDO], `now() - interval '3 days'`, `now() - interval '3 days' + interval '1 hour'`);
  ok(!(await conflitos(mInaPass)).some((c) => c.tipo === 'inativo'), '4b: uma marcação passada de um técnico desativado não é alerta');
  await bd.sql(`update public.tecnicos set ativo = true where id = '${SAIDO}'`);
  ok(!(await conflitos(mIna)).some((c) => c.tipo === 'inativo'), '4b: com o técnico outra vez ativo, o alerta desaparece');
  await bd.sql(`delete from public.marcacoes; delete from public.tecnicos where id = '${SAIDO}'`);
  // O pedido muda de estado e a visita futura fica: a vista avisa, e nada se cancela sozinho.
  const mEst = await marca(P2, 'reparacao', [TEC], FUT('10:00'), FUT('11:00'));
  ok(!(await conflitos(mEst)).some((c) => c.tipo === 'estado'), '4b: pedido em «Visita marcada» com a visita futura: sem alerta de estado', await conflitos(mEst));
  await poeEstado(P2, 'visita_por_marcar');
  cf = await conflitos(mEst);
  ok(cf.filter((c) => c.tipo === 'estado').length === 1 && /já não está em Visita marcada: cancelar ou repor/.test(cf.find((c) => c.tipo === 'estado').texto),
    '4b: o pedido volta a «Visita por marcar» com a visita futura marcada: uma linha «estado» («já não está em Visita marcada: cancelar ou repor»)', cf);
  ok((await bd.sql(`select estado from public.marcacoes where id = ${mEst}`)).trim() === 'marcada', '4b: a marcação não é cancelada sozinha, só há o aviso');
  await poeEstado(P2, 'espera_cliente', { esperaDe: 'visita_marcada', esperaMotivo: 'pausa' });
  ok((await conflitos(mEst)).some((c) => c.tipo === 'estado'), '4b: em pausa («À espera do cliente») com a visita futura marcada: o alerta continua');
  // Um pedido de contrato segue os mesmos estados (visita por marcar, visita marcada): fica dentro do alerta.
  await poeEstado(P2, 'visita_por_marcar', { contrato: { id: 'contrato-inventado', visita: 1, ano: 2028, n: 1 } });
  ok((await conflitos(mEst)).some((c) => c.tipo === 'estado'), '4b: um pedido de contrato também avisa (segue os mesmos estados)');
  await bd.sql(`update public.pedidos set dados = dados - 'contrato' - 'esperaDe' - 'esperaMotivo' where id = '${P2}'`);
  await poeEstado(P2, 'visita_marcada');
  ok(!(await conflitos(mEst)).some((c) => c.tipo === 'estado'), '4b: reposto o estado «Visita marcada», o alerta desaparece');
  // Só as visitas que ainda não começaram: a de hoje, já começada, e as feitas não avisam.
  await poeEstado(P2, 'por_faturar');
  const mEstCom = await marca(P2, 'reparacao', [TEC], `now() - interval '10 minutes'`, `now() + interval '50 minutes'`);
  ok(!(await conflitos(mEstCom)).some((c) => c.tipo === 'estado'), '4b: uma visita que já começou não dá alerta de estado (o trabalho pode estar a ser fechado nessa hora)');
  await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${mEst}`);
  ok(!(await conflitos(mEst)).some((c) => c.tipo === 'estado'), '4b: uma marcação feita não dá alerta de estado');
  await bd.sql(`delete from public.marcacoes`);
  // Instalações: o pedido tem de estar em execução (ou à espera de peça).
  const mObra = await marca(P4, 'instalacao', [TEC], `public.ag_hora('2028-03-23', '08:00')`, `public.ag_hora('2028-03-23', '17:00')`);
  ok(!(await conflitos(mObra)).some((c) => c.tipo === 'estado'), '4b: instalação futura com o pedido «Em execução»: sem alerta de estado', await conflitos(mObra));
  await poeEstado(P4, 'espera_fornecedor', { esperaDe: 'em_execucao' });
  ok(!(await conflitos(mObra)).some((c) => c.tipo === 'estado'), '4b: nem com o pedido à espera de peça');
  await poeEstado(P4, 'por_faturar');
  cf = await conflitos(mObra);
  ok(cf.some((c) => c.tipo === 'estado' && /já não está em execução: cancelar ou repor/.test(c.texto)), '4b: instalação futura com o pedido já «Por faturar»: alerta de estado', cf);
  await bd.sql(`update public.pedidos set dados = dados - 'esperaDe' where id = '${P4}'`);
  await poeEstado(P4, 'em_execucao');
  await bd.sql(`delete from public.marcacoes`);
  ok((await bd.sql(`select has_table_privilege('anon', 'public.v_agenda_conflitos', 'select'), has_table_privilege('authenticated', 'public.v_agenda_conflitos', 'select')`)).trim() === 'f|t', '4b: a vista continua fechada a anon e aberta à equipa');

  // ---------- 4c. Marcar por cima de outra visita pede confirmação; pela ligação, a mesma vaga não serve dois clientes ----------
  await poeEstado(P1, 'novo'); await poeEstado(P2, 'visita_por_marcar');
  const idB = Number(await um(equipa('escritorio'), chama(P2, '2028-03-22', '10:00', '11:00')));
  ok(idB > 0, '4c: a primeira marcação do técnico, numa hora livre, grava-se sem perguntar nada', idB);
  const nB = (await bd.sql(`select count(*) from public.marcacoes`)).trim();
  const eS = await falha(equipa('escritorio'), chama(P1, '2028-03-22', '10:30', '11:30'));
  ok(eS && eS.code === 'P0001' && /^confirmar: /.test(eS.message) && /Técnico Teste/.test(eS.message) && /outra marcação/.test(eS.message), '4c: marcar por cima de outra visita do mesmo técnico avisa («confirmar:», com o técnico e «outra marcação»)', eS && eS.message);
  ok(!/[\u2014\u2013]/.test(eS ? eS.message : ''), '4c: o aviso não leva travessões');
  ok((await bd.sql(`select count(*) from public.marcacoes`)).trim() === nB, '4c: o aviso não grava nada');
  ok((await bd.json(`select dados ->> 'estado' as e from public.pedidos where id = '${P1}'`))[0].e === 'novo', '4c: nem muda o pedido');
  const idMesmo = Number(await um(equipa('escritorio'), `${AGORA_MAR}; select public.agenda_marcar('${P2}', 'visita', array['${TEC}']::uuid[], public.ag_hora('2028-03-22', '10:30'), public.ag_hora('2028-03-22', '11:30'), null, ${idB})`));
  ok(idMesmo === idB, '4c: mudar a própria marcação meia hora não pede confirmação (não choca consigo mesma)', idMesmo);
  const idLado = Number(await um(equipa('escritorio'), chama(P3, '2028-03-22', '14:00', '15:00')));
  ok(idLado > 0, '4c: uma hora livre do mesmo dia continua a marcar-se sem perguntar', idLado);
  const idS = Number(await um(equipa('escritorio'), chama(P1, '2028-03-22', '10:30', '11:30', ', null, null, true')));
  ok(idS > 0 && (await conflitos(idS)).some((c) => c.tipo === 'sobreposicao'), '4c: com p_confirmar grava-se, e fica nos conflitos (sobreposicao)', idS);
  await bd.sql(`delete from public.marcacoes; delete from public.agenda_links`);
  // Dois clientes, duas ligações com a mesma vaga (o mesmo técnico e a mesma hora), a escolher ao mesmo tempo: o primeiro
  // fica com ela e o segundo recebe «ocupada». O primeiro pedido fica aberto 3 s depois de marcar (pg_sleep), e o segundo
  // só começa quando a base de dados diz que o primeiro está nessa espera: não depende da velocidade da máquina.
  await poeEstado(P1, 'novo'); await poeEstado(P2, 'visita_por_marcar');
  const VAGA = `jsonb_build_array(jsonb_build_object('t', '${TEC}', 'i', public.ag_hora('2028-03-22', '10:00'), 'f', public.ag_hora('2028-03-22', '11:00')))`;
  await bd.sql(`insert into public.agenda_links (token, pedido_id, opcoes, expira_em) values ('ligacao-teste-um', '${P1}', ${VAGA}, '2029-01-01'), ('ligacao-teste-dois', '${P2}', ${VAGA}, '2029-01-01')`);
  const escolhe = (token, espera) => bd.sql(`begin; set local role anon; set local request.jwt.claims to '{"role":"anon"}'; ${AGORA_MAR}; select public.agenda_link_marcar('${token}', 0); ${espera ? 'select pg_sleep(3);' : ''} commit;`);
  const primeiro = escolhe('ligacao-teste-um', true);
  const aEspera = await ateQue(async () => (await bd.json(`select 1 from pg_stat_activity where datname = 'registo' and wait_event = 'PgSleep'`)).length === 1, 10000);
  ok(aEspera, '4c: o primeiro cliente já marcou e a sua transação ainda está aberta');
  const r2 = JSON.parse((await escolhe('ligacao-teste-dois', false)).trim().split('\n')[0]);
  const r1 = JSON.parse((await primeiro).trim().split('\n')[0]);
  ok(r1.ok === true, '4c: o primeiro cliente fica com a vaga', r1);
  ok(r2.ok === false && r2.erro === 'ocupada', '4c: o segundo cliente, na mesma vaga ao mesmo tempo, recebe «ocupada»', r2);
  const nVaga = (await bd.json(`select count(*)::int as n from public.marcacoes where '${TEC}' = any(tecnicos) and estado <> 'cancelada'`))[0].n;
  ok(nVaga === 1, '4c: fica uma só marcação nessa vaga', nVaga);
  ok((await bd.json(`select dados ->> 'estado' as e from public.pedidos where id = '${P2}'`))[0].e === 'visita_por_marcar' && (await bd.json(`select usado_em from public.agenda_links where token = 'ligacao-teste-dois'`))[0].usado_em === null,
    '4c: o pedido do segundo cliente fica por marcar e a ligação dele continua a servir para outra hora');
  await bd.sql(`delete from public.marcacoes; delete from public.agenda_links`);
  await poeEstado(P1, 'visita_marcada'); await poeEstado(P2, 'visita_marcada');

  // ---------- 4d. Visita sem becos (entrega 4) ----------
  const dadosDe = async (pedido) => (await bd.json(`select dados from public.pedidos where id = '${pedido}'`))[0].dados;
  const notas = (d, re) => (d.historico || []).filter((x) => re.test(x.texto || ''));
  const HOJE_MAR = '2028-03-06';
  const P5A = PED(5);
  // Cancelar a marcação de uma instalação: a obra volta a «Por marcar», sem a data antiga, com a ação para hoje.
  await poeEstado(P4, 'em_execucao');
  const instMarca = (dia) => `${AGORA_MAR}; select public.agenda_marcar('${P4}', 'instalacao', array['${TEC}']::uuid[], public.ag_hora('${dia}', '08:00'), public.ag_hora('${dia}', '17:00'))`;
  const idObra = Number(await um(equipa('escritorio'), instMarca('2028-03-23')));
  let dObra = await dadosDe(P4);
  ok(idObra > 0 && dObra.obra && dObra.obra.dataInstalacao === '2028-03-23' && /Técnico Teste/.test(dObra.obra.equipa || ''), '4d: marcar a instalação escreve a data e a equipa na obra', dObra.obra);
  ok(!(await bd.json(`select pedido_id from public.v_por_marcar where pedido_id = '${P4}'`)).length, '4d: marcada, a obra não está em «Por marcar»');
  await como(...equipa('escritorio'), `${AGORA_MAR}; select public.agenda_cancelar(${idObra})`);
  dObra = await dadosDe(P4);
  ok(!(dObra.obra || {}).dataInstalacao && !(dObra.obra || {}).equipa, '4d: cancelar a instalação tira a data e a equipa antigas da obra', dObra.obra);
  ok(dObra.proximaAcao === 'Remarcar a obra' && dObra.dataProximaAcao === HOJE_MAR, '4d: e deixa a ação interna «Remarcar a obra» para hoje', [dObra.proximaAcao, dObra.dataProximaAcao]);
  ok(dObra.estado === 'em_execucao', '4d: o pedido continua em execução', dObra.estado);
  ok(notas(dObra, /^Instalação de 23\/03 cancelada/).length === 1, '4d: o histórico diz que a instalação de 23/03 foi cancelada', (dObra.historico || []).slice(-2));
  const porM = await como(...equipa('escritorio'), `select tipo from public.v_por_marcar where pedido_id = '${P4}'`);
  ok(porM.trim() === 'instalacao', '4d: o pedido aparece em «Por marcar» como instalação', porM);
  ok(!/[\u2014\u2013]/.test(JSON.stringify(dObra.historico || []) + dObra.proximaAcao), '4d: os textos não levam travessões');
  // Cancelar outra marcação de instalação que não é a data da obra não mexe na data nem na ação.
  const idObra2 = Number(await um(equipa('escritorio'), instMarca('2028-03-24')));
  const idSobra = await marca(P4, 'instalacao', [TEC], `public.ag_hora('2028-03-28', '08:00')`, `public.ag_hora('2028-03-28', '17:00')`);
  await como(...equipa('escritorio'), `${AGORA_MAR}; select public.agenda_cancelar(${idSobra})`);
  dObra = await dadosDe(P4);
  ok(dObra.obra.dataInstalacao === '2028-03-24' && dObra.proximaAcao === 'Instalar e trazer o RI assinado', '4d: cancelar uma marcação que não é a data da obra deixa a data e a ação como estavam', [dObra.obra, dObra.proximaAcao]);
  // Num pedido que já seguiu (por faturar), cancelar uma instalação que sobrou não pede para remarcar.
  await poeEstado(P4, 'por_faturar');
  await como(...equipa('escritorio'), `${AGORA_MAR}; select public.agenda_cancelar(${idObra2})`);
  dObra = await dadosDe(P4);
  ok(dObra.proximaAcao !== 'Remarcar a obra' && dObra.obra.dataInstalacao === '2028-03-24', '4d: num pedido já por faturar, cancelar a instalação não pede para remarcar', [dObra.obra, dObra.proximaAcao]);
  await bd.sql(`delete from public.marcacoes; update public.pedidos set dados = dados - 'obra' where id = '${P4}'`);
  await poeEstado(P4, 'em_execucao');

  // A ligação do cliente oferece vagas com a duração do trabalho: manutenção de 4 unidades, 180 minutos.
  const MIN = (o) => (Date.parse(o.f) - Date.parse(o.i)) / 60000;
  const ultima = async (q) => (await bd.sql(`${AGORA_MAR.replace('set local', 'set')}; ${q}`)).trim().split('\n').pop();
  await poeEstado(P5A, 'visita_por_marcar', { unidades: 4 });
  const opsMan = JSON.parse(await ultima(`select public.ag_opcoes('${P5A}')::text`));
  ok(opsMan.length >= 2 && opsMan.every((o) => MIN(o) === 180), '4d: manutenção de 4 unidades: a ligação oferece vagas de 180 minutos', opsMan.map(MIN));
  const opsRep = JSON.parse(await ultima(`select public.ag_opcoes('${P2}')::text`));
  ok(opsRep.length >= 2 && opsRep.every((o) => MIN(o) === 90), '4d: reparação: vagas de 90 minutos', opsRep.map(MIN));
  const opsVis = JSON.parse(await ultima(`select public.ag_opcoes('${P1}')::text`));
  ok(opsVis.length >= 2 && opsVis.every((o) => MIN(o) === 60), '4d: visita (instalação por orçamentar): vagas de 60 minutos, como antes', opsVis.map(MIN));
  // De ponta a ponta: a ligação nova e a escolha do cliente gravam a manutenção com 180 minutos.
  const tokMan = await ultima(`select public.ag_link('${P5A}')`);
  const mMan = JSON.parse(await um(ANON, `${AGORA_MAR}; select public.agenda_link_marcar('${tokMan}', 0)`));
  const gravMan = (await bd.json(`select tipo, extract(epoch from fim - inicio)::int / 60 as min from public.marcacoes where pedido_id = '${P5A}'`))[0];
  ok(mMan.ok === true && gravMan && gravMan.tipo === 'manutencao' && gravMan.min === 180, '4d: o cliente escolhe pela ligação e a manutenção fica com 180 minutos', { mMan, gravMan });
  await bd.sql(`delete from public.marcacoes; delete from public.agenda_links; update public.pedidos set dados = dados || '{"unidades": 1}' where id = '${P5A}'`);
  await poeEstado(P5A, 'faturado');

  // Um pedido já aceite não recebe ligação nova, e uma ligação antiga desse pedido deixa de marcar.
  await poeEstado(P1, 'novo'); await poeEstado(P2, 'visita_por_marcar', { dataAceite: '2028-03-01' });
  const links = await como(...equipa('escritorio'), `${AGORA_MAR}; select pedido_id from public.agenda_links_para(array['${P1}', '${P2}'])`);
  ok(links.trim() === P1, '4d: agenda_links_para dá ligação ao pedido novo e não ao pedido já aceite', links);
  ok((await bd.json(`select token from public.agenda_links where pedido_id = '${P2}'`)).length === 0, '4d: nenhuma ligação foi criada para o pedido aceite');
  const VAGA2 = `jsonb_build_array(jsonb_build_object('t', '${TEC}', 'i', public.ag_hora('2028-03-22', '10:00'), 'f', public.ag_hora('2028-03-22', '11:00')))`;
  await bd.sql(`insert into public.agenda_links (token, pedido_id, opcoes, expira_em) values ('ligacao-aceite', '${P2}', ${VAGA2}, '2029-01-01')`);
  const vAce = JSON.parse(await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('ligacao-aceite')`));
  const mAce = JSON.parse(await um(ANON, `${AGORA_MAR}; select public.agenda_link_marcar('ligacao-aceite', 0)`));
  ok(vAce.estado === 'expirada' && mAce.ok === false && mAce.erro === 'expirada', '4d: a ligação antiga de um pedido aceite já não serve (a página do cliente diz que não é válida)', { vAce, mAce });
  ok((await bd.json(`select id from public.marcacoes where pedido_id = '${P2}'`)).length === 0, '4d: e não grava nenhuma marcação');
  await bd.sql(`delete from public.agenda_links; update public.pedidos set dados = dados - 'dataAceite' where id = '${P2}'`);

  // A ligação falha (expirada, ou sem horas): nota no histórico e ação interna para hoje, uma só vez por ligação.
  await bd.sql(`update public.pedidos set dados = dados || '{"proximaAcao": "Ação de teste", "dataProximaAcao": "2028-03-20"}' where id in ('${P1}', '${P2}')`);
  await bd.sql(`insert into public.agenda_links (token, pedido_id, opcoes, expira_em) values ('ligacao-expirada', '${P1}', ${VAGA2}, '2028-03-01')`);
  const ev0 = (await bd.json(`select count(*)::int as n from public.eventos where pedido_id = '${P1}'`))[0].n;
  const vExp1 = await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('ligacao-expirada')`);
  const vExp2 = await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('ligacao-expirada')`);
  const mExp = JSON.parse(await um(ANON, `${AGORA_MAR}; select public.agenda_link_marcar('ligacao-expirada', 0)`));
  ok(JSON.stringify(JSON.parse(vExp1)) === '{"estado":"expirada"}' && vExp1 === vExp2 && mExp.erro === 'expirada', '4d: ao cliente, a ligação expirada responde como antes (nada novo lhe é mostrado)', [vExp1, vExp2, mExp]);
  let dL = await dadosDe(P1);
  ok(notas(dL, /ligação para marcar/).length === 1 && /já não era válida/.test(notas(dL, /ligação para marcar/)[0].texto), '4d: ligação expirada aberta: uma só nota no histórico', notas(dL, /ligação/));
  ok(dL.proximaAcao === 'Ligação de marcação expirada: ligar ao cliente' && dL.dataProximaAcao === HOJE_MAR, '4d: e a ação interna «Ligação de marcação expirada: ligar ao cliente» para hoje', [dL.proximaAcao, dL.dataProximaAcao]);
  ok((await bd.json(`select count(*)::int as n from public.eventos where pedido_id = '${P1}'`))[0].n === ev0 + 1, '4d: e um só evento');
  ok(dL.estado === 'novo', '4d: o estado do pedido não muda', dL.estado);
  // Sem horas: nenhum técnico disponível nos dias de procura.
  await bd.sql(`update public.tecnicos set ativo = false`);
  await bd.sql(`insert into public.agenda_links (token, pedido_id, opcoes, expira_em) values ('ligacao-sem-horas', '${P2}', '[]', '2029-01-01')`);
  const vSem1 = JSON.parse(await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('ligacao-sem-horas')`));
  await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('ligacao-sem-horas')`);
  await bd.sql(`update public.tecnicos set ativo = true`);
  ok(vSem1.estado === 'ativa' && Array.isArray(vSem1.opcoes) && vSem1.opcoes.length === 0 && Object.keys(vSem1).sort().join() === 'estado,localidade,nome,opcoes', '4d: ao cliente, a ligação sem horas responde como antes', vSem1);
  dL = await dadosDe(P2);
  ok(notas(dL, /ligação para marcar a visita e não havia horas livres/).length === 1, '4d: ligação sem horas: uma só nota no histórico', notas(dL, /ligação/));
  ok(dL.proximaAcao === 'Ligação de marcação sem vagas: ligar ao cliente' && dL.dataProximaAcao === HOJE_MAR, '4d: e a ação interna «Ligação de marcação sem vagas: ligar ao cliente» para hoje', [dL.proximaAcao, dL.dataProximaAcao]);
  ok(!/[\u2014\u2013]/.test(JSON.stringify(dL.historico || []) + dL.proximaAcao), '4d: as notas não levam travessões');
  // Uma ligação que funciona não deixa nota; um pedido que já tem a visita marcada também não.
  await bd.sql(`delete from public.agenda_links; update public.pedidos set dados = dados || '{"proximaAcao": "Ação de teste"}' where id in ('${P1}', '${P2}')`);
  await bd.sql(`insert into public.agenda_links (token, pedido_id, opcoes, expira_em) values ('ligacao-boa', '${P1}', ${VAGA2}, '2029-01-01')`);
  const vBoa = JSON.parse(await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('ligacao-boa')`));
  ok(vBoa.estado === 'ativa' && vBoa.opcoes.length > 0 && (await dadosDe(P1)).proximaAcao === 'Ação de teste', '4d: uma ligação com horas não deixa nota nem muda a ação', vBoa);
  await poeEstado(P2, 'visita_marcada');
  await bd.sql(`insert into public.agenda_links (token, pedido_id, opcoes, expira_em) values ('ligacao-marcada', '${P2}', ${VAGA2}, '2028-03-01')`);
  const nNotas = notas(await dadosDe(P2), /ligação para marcar/).length;
  await um(ANON, `${AGORA_MAR}; select public.agenda_link_ver('ligacao-marcada')`);
  ok(notas(await dadosDe(P2), /ligação para marcar/).length === nNotas && (await dadosDe(P2)).proximaAcao === 'Ação de teste', '4d: num pedido que já tem a visita marcada, a ligação expirada não deixa nota');
  ok((await bd.sql(`select has_function_privilege('anon', 'public.ag_link_falhou(text, text)', 'execute'), has_function_privilege('authenticated', 'public.ag_link_falhou(text, text)', 'execute')`)).trim() === 'f|f', '4d: a função interna que deixa a nota não está aberta a ninguém');
  await bd.sql(`delete from public.marcacoes; delete from public.agenda_links`);
  await poeEstado(P1, 'visita_marcada'); await poeEstado(P2, 'visita_marcada');

  // ---------- 5. Correr o SQL outra vez ----------
  await ausenciaHoras('outro', '2030-05-06', '09:00', '12:00');
  const antesAus = await bd.json(`select id, tipo, criado_por from public.ausencias`);
  await bd.sql(`insert into public.agenda_links (token, pedido_id, opcoes, expira_em, falha_em) values ('ligacao-falhada', '${P1}', '[]', '2028-03-01', '2028-03-06 10:00+00')`);
  bd.sqlFicheiro(path.join(W, 'registo/supabase/agenda.sql'), 'registo');
  ok((await bd.json(`select falha_em from public.agenda_links where token = 'ligacao-falhada'`)).filter((x) => x.falha_em).length === 1, '5: correr agenda.sql outra vez mantém a marca da ligação que já falhou (não volta a deixar nota)');
  await bd.sql(`delete from public.agenda_links`);
  const depoisAus = await bd.json(`select id, tipo, criado_por from public.ausencias`);
  ok(antesAus.length === 1 && JSON.stringify(antesAus) === JSON.stringify(depoisAus), '5: correr agenda.sql outra vez mantém as ausências', depoisAus);
  const pr2 = (await bd.json(`select has_table_privilege('anon', 'public.ausencias', 'select') as a, has_table_privilege('authenticated', 'public.ausencias', 'insert') as b`))[0];
  ok(!pr2.a && pr2.b, '5: e os privilégios ficam como estavam', pr2);
  ok((await bd.sql(`select count(*) from pg_proc where proname = 'agenda_marcar' and pronamespace = 'public'::regnamespace`)).trim() === '1', '5: continua a haver uma só agenda_marcar');
  ok((await bd.sql(`select count(*) from pg_policies where tablename = 'ausencias'`)).trim() === '4', '5: as quatro regras da tabela (ler, inserir, mudar, apagar) sem duplicados');
  await limpaAus();

  // ======================= Parte B: o browser =======================
  bd.repoe();
  const SUPABASE_HOST = (await import('./registo/stub-supabase.mjs')).SUPABASE_HOST;
  // Um pedido REST feito de dentro da página, com a sessão que o supabase-js guardou (passa pelo stub, como a app).
  const api = (page, metodo, caminho, corpo) => page.evaluate(async ({ metodo, caminho, corpo, host }) => {
    const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x));
    const sessao = JSON.parse(localStorage.getItem(k));
    const r = await fetch(`https://${host}${caminho}`, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { apikey: 'chave-publica', authorization: 'Bearer ' + sessao.access_token, 'content-type': 'application/json', prefer: 'return=representation' } });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { j = t; }
    return { status: r.status, corpo: j };
  }, { metodo, caminho, corpo, host: SUPABASE_HOST });
  const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
  const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, d + n)); return x.toISOString().slice(0, 10); };
  const segunda = (iso) => { const [y, m, d] = iso.split('-').map(Number); const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return soma(iso, -((wd + 6) % 7)); };
  const semanasAte = (de, ate) => Math.round((Date.parse(segunda(ate)) - Date.parse(segunda(de))) / (7 * 864e5));
  const dm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const pascoaIso = (y) => {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
    return `${y}-${String(Math.floor((hh + l - 7 * m + 114) / 31)).padStart(2, '0')}-${String(((hh + l - 7 * m + 114) % 31) + 1).padStart(2, '0')}`;
  };
  const FIXOS = { '01-01': 'Ano Novo', '04-25': 'Dia da Liberdade', '05-01': 'Dia do Trabalhador', '06-10': 'Dia de Portugal', '06-13': 'Santo António', '08-15': 'Assunção de Nossa Senhora',
    '10-05': 'Implantação da República', '11-01': 'Todos os Santos', '12-01': 'Restauração da Independência', '12-08': 'Imaculada Conceição', '12-25': 'Natal' };
  const nomeFeriado = (iso) => { const p = pascoaIso(Number(iso.slice(0, 4))); return FIXOS[iso.slice(5)] || (iso === soma(p, -2) ? 'Sexta-feira Santa' : iso === p ? 'Páscoa' : iso === soma(p, 60) ? 'Corpo de Deus' : null); };
  const diaSemana = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();

  async function entrar(conta, extra = {}) {
    const ctx = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
    const page = await abre(ctx);
    if (extra.rotas) await extra.rotas(page);
    await entra(page, conta);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
    await page.waitForLoadState('networkidle');
    return { ctx, page };
  }
  async function agenda(page) {
    await page.evaluate(() => { location.hash = '#agenda'; });
    await page.waitForSelector('#v-agenda', { state: 'visible', timeout: 5000 });
    await page.waitForSelector('#agSemana .ag-grid', { timeout: 5000 });
    await espera(300);
  }
  async function semanaDe(page, dia) {
    await page.click('#agHoje');
    const k = semanasAte(hojeLx(), dia);
    for (let i = 0; i < Math.abs(k); i++) await page.click(k > 0 ? '#agNext' : '#agPrev');
    await espera(300);
  }
  // As caixas de «Feriados» estão numa secção que se recolhe: toca-se pela página, sem depender de estar aberta.
  const caixa = (page, id, ligada) => page.evaluate(([i, v]) => { const x = document.getElementById(i); if (x.checked !== v) x.click(); }, [id, ligada]);
  const textoGrelha = (page) => page.$eval('#agSemana', (x) => x.innerText);

  // O primeiro dia em que a avaria (PED0002, P1, a primeira de «Por marcar») tem horas livres, pela própria base de dados.
  const sugD = (await bd.json(`select to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD') as dia from public.agenda_sugerir('${P2}', 60, null) order by inicio limit 1`))[0];
  const DB1 = sugD.dia, DB2 = soma(DB1, 1);
  ok(!!DB1, 'B: a base de dados propõe horas para a avaria', sugD);

  // ---------- 6. O escritório junta uma ausência pela agenda ----------
  const E = await entrar(CONTAS.escritorio);
  await agenda(E.page);
  ok(await E.page.$eval('#agAusSec', (x) => !x.hidden), '6: o escritório vê a secção «Ausências»');
  ok(/Sem ausências/.test(await E.page.$eval('#agAus', (x) => x.innerText)), '6: sem ausências a lista diz que não há');
  await E.page.click('#ag-a-nova');
  await formularioPronto(E.page, '#ag-a-de');
  const campos = await E.page.evaluate(() => ({ tec: document.getElementById('ag-a-tec').value, nota: document.getElementById('ag-a-nota').maxLength,
    aux: document.getElementById('ag-a-nota-aux').textContent, fonte: ['ag-a-tec', 'ag-a-de', 'ag-a-ate', 'ag-a-nota'].map((i) => parseFloat(getComputedStyle(document.getElementById(i)).fontSize)),
    tipos: [...document.querySelectorAll('.ag-aus-f .chip')].map((c) => c.textContent + ':' + c.getAttribute('aria-pressed')) }));
  ok(campos.nota === 80 && /Sem motivos de saúde/.test(campos.aux), '6: a nota tem 80 letras no máximo e o aviso «Sem motivos de saúde»', campos);
  ok(campos.tipos.join() === 'Férias:true,Falta:false,Formação:false,Outro:false', '6: os quatro tipos, com Férias escolhido', campos.tipos);
  ok(campos.fonte.every((f) => f >= 16), '6: os campos do formulário têm 16 px ou mais', campos.fonte);
  ok(await E.page.$eval('#ag-a-parte', (x) => x.checked === false), '6: «Só parte do dia» começa desligado');
  // Validações.
  await E.page.fill('#ag-a-de', DB1); await E.page.fill('#ag-a-ate', DB2);
  await E.page.fill('#ag-a-ate', soma(DB1, -1));
  await E.page.click('#ag-a-ok');
  ok(/não pode ser antes/.test(await E.page.$eval('#ag-a-err', (x) => x.hidden ? '' : x.textContent)), '6: o último dia antes do primeiro dá erro');
  await E.page.fill('#ag-a-ate', DB1);
  await E.page.fill('#ag-a-nota', 'f\u00e9rias \u2014 mar');
  await E.page.click('#ag-a-ok');
  ok(/travess/.test(await E.page.$eval('#ag-a-err', (x) => x.hidden ? '' : x.textContent)), '6: a nota com travessão é recusada');
  ok((await bd.json(`select id from public.ausencias`)).length === 0, '6: os erros não gravam nada');
  // Parte do dia só quando é um dia.
  ok(await E.page.$eval('#ag-a-parte', (x) => x.closest('.f').offsetParent !== null), '6: com De = Até aparece «Só parte do dia»');
  await E.page.fill('#ag-a-ate', DB2);
  ok(await E.page.$eval('#ag-a-parte', (x) => x.closest('.f').offsetParent === null), '6: com mais de um dia, «Só parte do dia» desaparece');
  // Sem rede: o formulário fica como está e diz porquê.
  await E.page.fill('#ag-a-nota', 'Teste de rede');
  await E.ctx.setOffline(true);
  await E.page.click('#ag-a-ok');
  ok(/Sem rede/.test(await E.page.$eval('#ag-a-err', (x) => x.hidden ? '' : x.textContent)), '6: sem rede, o formulário diz «Sem rede»');
  const valores = await E.page.evaluate(() => ({ de: document.getElementById('ag-a-de').value, ate: document.getElementById('ag-a-ate').value, nota: document.getElementById('ag-a-nota').value }));
  ok(valores.de === DB1 && valores.ate === DB2 && valores.nota === 'Teste de rede', '6: sem rede, o que se escreveu fica no ecrã', valores);
  await E.ctx.setOffline(false);
  await espera(300);
  ok((await bd.json(`select id from public.ausencias`)).length === 0, '6: sem rede nada se grava');
  // Guardar.
  await E.page.fill('#ag-a-nota', 'Férias de teste');
  await E.page.click('#ag-a-ok');
  const aus = await ateQue(async () => { const r = await bd.json(`select tipo, nota, criado_por, to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI') as i, to_char(fim at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI') as f from public.ausencias`); return r.length ? r : null; });
  ok(aus && aus.length === 1 && aus[0].tipo === 'ferias' && aus[0].i === `${DB1} 00:00` && aus[0].f === `${soma(DB2, 1)} 00:00` && aus[0].criado_por === CONTAS.escritorio.nome && aus[0].nota === 'Férias de teste',
    '6: a ausência fica gravada (férias, meia-noite de Lisboa, criada por «Escritório Teste»)', aus);
  await E.page.waitForSelector('#agAus .sg[data-aus]', { timeout: 5000 });
  const lista = await E.page.$eval('#agAus', (x) => x.innerText);
  ok(/Técnico Teste/.test(lista) && /Férias/.test(lista) && new RegExp('férias de ' + dm(DB1) + ' a ' + dm(DB2)).test(lista), '6: a lista mostra o técnico, o tipo e as datas', lista);
  // A grelha.
  await semanaDe(E.page, DB1);
  const grelha = await textoGrelha(E.page);
  ok(/Férias/.test(grelha), '6: a grelha mostra «Férias» na semana da ausência', grelha);
  ok(await E.page.$eval('#agSemana .ag-aus', (x) => getComputedStyle(x).borderTopStyle === 'dashed'), '6: o cartão da ausência é discreto (traço interrompido)');
  // «Sugerir» já não propõe os dias da ausência.
  stub.limpa();
  await E.page.click('#agPor .sg:has-text("Cliente Fictício Beta") button:has-text("Sugerir")');
  await E.page.waitForSelector('#agPor .ag-s', { timeout: 5000 });
  const sug = await E.page.$$eval('#agPor .ag-s b', (xs) => xs.map((x) => x.textContent));
  ok(sug.length > 0 && sug.every((t) => !t.includes(dm(DB1)) && !t.includes(dm(DB2))), '6: «Sugerir» não propõe nenhum dia da ausência', sug);
  await E.page.click('#agPor .sg:has-text("Cliente Fictício Beta") button:has-text("Fechar")');
  // Tocar no cartão abre a ausência, com «Apagar».
  await E.page.click('#agSemana button.ag-aus');
  ok(/Técnico Teste/.test(await E.page.$eval('#agDet', (x) => x.innerText)) && await E.page.$('#agDet .mais-b') !== null, '6: tocar no cartão da ausência abre-a, com o menu ⋯');
  await E.page.click('#agDet .mais-b');
  ok(/Apagar/.test(await E.page.$eval('.pop', (x) => x.innerText)) && !/Apagar/.test(await E.page.$eval('#agDet', (x) => x.innerText)), '6: «Apagar» está no menu ⋯ e não como botão à vista');
  await E.page.keyboard.press('Escape');
  await E.page.click('#agDet button:has-text("Fechar")');
  // Apagar pelo menu ⋯ e Desfazer.
  await E.page.click('#agAus .sg[data-aus] .mais-b');
  await E.page.click('.pop button:has-text("Apagar")');
  const apagou = await ateQue(async () => (await bd.json(`select id from public.ausencias`)).length === 0);
  ok(apagou, '6: «Apagar» tira a ausência da base de dados');
  ok(await E.page.$eval('#toast', (x) => !x.hidden && /Ausência apagada/.test(x.innerText) && /Desfazer/.test(x.innerText)), '6: o aviso tem «Desfazer»');
  await E.page.click('#toast button:has-text("Desfazer")');
  const volta = await ateQue(async () => { const r = await bd.json(`select tipo, nota from public.ausencias`); return r.length ? r : null; });
  ok(volta && volta.length === 1 && volta[0].tipo === 'ferias' && volta[0].nota === 'Férias de teste', '6: «Desfazer» repõe a ausência', volta);
  await E.page.waitForSelector('#agAus .sg[data-aus]', { timeout: 5000 });

  // Parte de um dia, e o aviso das marcações que já lá estavam.
  const OUTRO = soma(DB1, 7);
  await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, origem) values ('${P3}', 'visita', array['${TEC}']::uuid[], public.ag_hora('${OUTRO}', '15:00'), public.ag_hora('${OUTRO}', '16:00'), 'escritorio')`);
  await E.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // a página lê as marcações outra vez
  await ateQue(async () => { await semanaDe(E.page, OUTRO); return /Cliente Fictício Gama/.test(await textoGrelha(E.page)); }, 8000);
  await E.page.click('#ag-a-nova');
  await formularioPronto(E.page, '#ag-a-de');
  await E.page.fill('#ag-a-de', OUTRO); await E.page.fill('#ag-a-ate', OUTRO);
  await E.page.click('.ag-aus-f .chip:has-text("Formação")');
  await E.page.check('#ag-a-parte');
  ok(await E.page.$eval('#ag-a-h1', (x) => x.offsetParent !== null), '6: «Só parte do dia» mostra as horas');
  await E.page.fill('#ag-a-h1', '14:00'); await E.page.fill('#ag-a-h2', '17:00');
  await E.page.click('#ag-a-ok');
  const parte = await ateQue(async () => { const r = await bd.json(`select tipo, to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI') as i, to_char(fim at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI') as f from public.ausencias where tipo = 'formacao'`); return r.length ? r : null; });
  ok(parte && parte[0].i === `${OUTRO} 14:00` && parte[0].f === `${OUTRO} 17:00`, '6: uma ausência de parte do dia guarda as horas desse dia', parte);
  ok(await ateQue(() => E.page.$eval('#toast', (x) => !x.hidden && /Há 1 marcação de Técnico Teste nesses dias: muda-a na agenda\./.test(x.innerText)), 5000), '6: o aviso diz quantas marcações do técnico já estavam nesses dias');
  await semanaDe(E.page, OUTRO);
  ok(/Formação\s+14:00 a 17:00/.test(await textoGrelha(E.page)), '6: a grelha mostra «Formação» com as horas', await textoGrelha(E.page));
  ok((await E.page.$$eval('#agSemana .ag-c.conf', (xs) => xs.length)) >= 1, '6: a marcação que ficou por cima da ausência aparece com o «!» de conflito');
  await bd.sql(`delete from public.ausencias where tipo = 'formacao'; delete from public.marcacoes`);
  // Férias marcadas com muitos meses de avanço (para lá da janela da grelha) aparecem na lista e apagam-se.
  const LONGE = soma(hojeLx(), 220);
  await E.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await espera(500);
  await E.page.click('#ag-a-nova');
  await formularioPronto(E.page, '#ag-a-de');
  await E.page.fill('#ag-a-de', LONGE); await E.page.fill('#ag-a-ate', soma(LONGE, 4));
  await E.page.fill('#ag-a-nota', 'Verão');
  // uma marcação já combinada nesses dias, para lá das marcações que a grelha leu: o aviso também a conta
  await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, origem) values ('${P3}', 'visita', array['${TEC}']::uuid[], public.ag_hora('${soma(LONGE, 1)}', '10:00'), public.ag_hora('${soma(LONGE, 1)}', '11:00'), 'escritorio')`);
  await E.page.click('#ag-a-ok');
  await ateQue(async () => (await bd.json(`select id from public.ausencias where nota = 'Verão'`)).length === 1, 5000);
  ok(await ateQue(() => E.page.$eval('#toast', (x) => !x.hidden && /Há 1 marcação de Técnico Teste nesses dias/.test(x.innerText)), 5000), '6: o aviso conta as marcações desses dias mesmo muito à frente', await E.page.$eval('#toast', (x) => x.innerText));
  await bd.sql(`delete from public.marcacoes`);
  const longe = await ateQue(() => E.page.$eval('#agAus', (x, d) => x.innerText.includes(d) && /Verão/.test(x.innerText), dm(LONGE)), 6000);
  ok(longe, '6: férias marcadas com mais de quatro meses de avanço aparecem na lista logo depois de guardar', await E.page.$eval('#agAus', (x) => x.innerText));
  await E.page.click('#agAus .sg[data-aus]:has-text("Verão") .mais-b');
  await E.page.click('.pop button:has-text("Apagar")');
  ok(await ateQue(async () => (await bd.json(`select id from public.ausencias where nota = 'Verão'`)).length === 0, 5000), '6: e apagam-se a partir da lista');
  await semanaDe(E.page, DB1);

  // ---------- 7. O técnico vê, mas não escreve ----------
  const T = await entrar(CONTAS.tecnico);
  await agenda(T.page);
  await semanaDe(T.page, DB1);
  ok(/Férias/.test(await textoGrelha(T.page)), '7: o técnico vê «Férias» na grelha');
  ok(await T.page.$('#agSemana button.ag-aus') === null && (await T.page.$$('#agSemana .ag-aus')).length > 0, '7: o cartão da ausência não é interativo para o técnico');
  ok(await T.page.$('#ag-a-nova') === null && await T.page.$('#agAus .mais-b') === null && await T.page.$eval('#agAusSec', (x) => x.hidden), '7: o técnico não tem «Nova ausência» nem «Apagar»');
  const tIns = await api(T.page, 'POST', '/rest/v1/ausencias', { tecnico: TEC, tipo: 'falta', inicio: '2030-06-03T00:00:00Z', fim: '2030-06-04T00:00:00Z' });
  ok(tIns.status === 403 && /row-level security/.test(JSON.stringify(tIns.corpo)), '7: o técnico não consegue juntar uma ausência pela API (403)', tIns);
  const tDel = await api(T.page, 'DELETE', '/rest/v1/ausencias?id=gt.0');
  ok(tDel.status === 200 && Array.isArray(tDel.corpo) && tDel.corpo.length === 0, '7: nem apagar (nenhuma linha)', tDel);
  ok((await bd.json(`select id from public.ausencias`)).length === 1, '7: a ausência continua lá');
  ok(!/Nova ausência/.test(await T.page.evaluate(() => document.body.innerText)), '7: o texto «Nova ausência» não está em lado nenhum da página do técnico');

  // ---------- 8. Marcar à mão por cima de uma ausência ----------
  await E.page.click('#agPor .sg:has-text("Cliente Fictício Alfa") .mais-b');
  await E.page.click('.pop button:has-text("Escolher à mão")');
  await formularioPronto(E.page, '#ag-f-tec');
  await E.page.selectOption('#ag-f-tec', TEC);
  await E.page.fill('#ag-f-dia', DB1);
  await E.page.fill('#ag-f-hora', '10:00');
  const dialogos = [];
  let aceita = false;
  E.page.on('dialog', async (dlg) => { dialogos.push(dlg.message()); if (aceita) await dlg.accept(); else await dlg.dismiss(); });
  const nMarc = (await bd.json(`select count(*)::int as n from public.marcacoes`))[0].n;
  stub.limpa();
  await E.page.click('.ag-acao button:has-text("Marcar")');
  await ateQue(() => dialogos.length > 0, 5000);
  ok(dialogos.length === 1 && /Técnico Teste/.test(dialogos[0]) && /férias/.test(dialogos[0]) && /Marcar mesmo assim/.test(dialogos[0]), '8: marcar por cima de uma ausência abre o aviso, com o técnico e «férias»', dialogos);
  ok(!/[\u2014\u2013]/.test(dialogos[0] || ''), '8: o aviso não leva travessões');
  await espera(400);
  ok((await bd.json(`select count(*)::int as n from public.marcacoes`))[0].n === nMarc, '8: cancelar o aviso não grava nada');
  const vals = await E.page.evaluate(() => ({ tec: document.getElementById('ag-f-tec').value, dia: document.getElementById('ag-f-dia').value, hora: document.getElementById('ag-f-hora').value }));
  ok(vals.tec === TEC && vals.dia === DB1 && vals.hora === '10:00', '8: o formulário fica aberto, com os mesmos valores', vals);
  ok(!(await E.page.$eval('#toast', (x) => !x.hidden && /Não foi possível|autorização/.test(x.innerText))), '8: cancelar não mostra erro');
  aceita = true;
  await E.page.click('.ag-acao button:has-text("Marcar")');
  const marcada = await ateQue(async () => (await bd.json(`select count(*)::int as n from public.marcacoes`))[0].n > nMarc, 5000);
  ok(marcada, '8: aceitar grava a marcação');
  const chamadas = stub.registo.filter((x) => /rpc\/agenda_marcar/.test(x.caminho));
  // Cancelar o aviso deixa o formulário aberto: o segundo «Marcar» repete sem p_confirmar (outro aviso, agora aceite) e só a repetição leva p_confirmar.
  ok(chamadas.length === 3 && chamadas.slice(0, 2).every((x) => x.status === 400 && !('p_confirmar' in x.args)) && chamadas[2].status === 200 && chamadas[2].args.p_confirmar === true,
    '8: as chamadas pedidas por cliques vão sem p_confirmar e só a repetição depois do aviso aceite leva p_confirmar = true', chamadas.map((x) => [x.status, x.args && x.args.p_confirmar]));
  await semanaDe(E.page, DB1);
  // A grelha volta a ler a agenda depois de gravar: espera-se pelo cartão novo em vez de olhar uma única vez (numa corrida
  // completa, com a máquina carregada, a grelha ainda podia estar a mostrar a leitura de antes).
  await ateQue(async () => (await E.page.$$eval('#agSemana .ag-c .ag-w', (xs) => xs.length)) >= 1, 5000);
  ok((await E.page.$$eval('#agSemana .ag-c .ag-w', (xs) => xs.length)) >= 1, '8: o cartão da marcação mostra o «!» de conflito');
  ok(/férias/.test(await E.page.$$eval('#agSemana .ag-c.conf', (xs) => xs.map((x) => x.title).join('|'))), '8: o aviso do conflito diz «férias»');
  // Clicar numa sugestão (sempre livre) nunca abre um aviso.
  dialogos.length = 0;
  await E.page.click('#agHoje');
  await E.page.click('#agPor .sg:has-text("Cliente Fictício Beta") button:has-text("Sugerir")');
  await E.page.waitForSelector('#agPor .ag-s', { timeout: 5000 });
  await E.page.click('#agPor .ag-s >> nth=0');
  await ateQue(async () => (await bd.json(`select count(*)::int as n from public.marcacoes`))[0].n > nMarc + 1, 5000);
  ok(dialogos.length === 0, '8: marcar numa sugestão não abre aviso nenhum', dialogos);
  await bd.sql(`delete from public.marcacoes`);

  // ---------- 9. Cópia do aparelho: sem rede a ausência continua à vista ----------
  const copia = await E.page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-cache-agenda:/.test(x)); const c = k ? JSON.parse(localStorage.getItem(k)) : null; return c && c.d ? c.d.length : null; });
  ok(copia === 5, '9: a cópia da agenda neste aparelho tem cinco partes (a quinta são as ausências)', copia);
  // Primeiro corta-se a rede, depois muda-se a base de dados: assim nenhuma leitura entre os dois passos refresca a cópia.
  stub.cortado = true;
  await bd.sql(`delete from public.ausencias`);
  await E.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await ateQue(() => E.page.$eval('#offBar', (x) => !x.hidden), 15000);
  await espera(500);
  await semanaDe(E.page, DB1);
  ok(/Férias/.test(await textoGrelha(E.page)), '9: sem rede (rede cortada), a ausência aparece da cópia do aparelho');
  stub.cortado = false;
  await E.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await ateQue(async () => !/Férias/.test(await textoGrelha(E.page)), 8000);
  ok(!/Férias/.test(await textoGrelha(E.page)), '9: com a rede de volta, a ausência apagada desaparece');
  await bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'ferias', public.ag_hora('${DB1}', '00:00'), public.ag_hora('${soma(DB1, 1)}', '00:00'))`);

  // ---------- 10. Definições › Agenda: dias, almoço e feriados ----------
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await E.page.waitForSelector('#agCfgSec:not([hidden]) .agt', { timeout: 5000 });
  const idT = `agt-${TEC}`;
  ok(await E.page.$eval(`#${idT}-d-1`, (x) => x.checked) && await E.page.$eval(`#${idT}-d-5`, (x) => x.checked) && !(await E.page.$eval(`#${idT}-d-6`, (x) => x.checked)), '10: os dias do técnico aparecem (seg a sex ligados, sáb desligado)');
  ok(await E.page.$eval(`#${idT}-alm1`, (x) => x.value) === '12:00' && await E.page.$eval(`#${idT}-alm2`, (x) => x.value) === '13:00', '10: o almoço aparece (12:00 às 13:00)');
  const horarioAntes = (await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario;
  await E.page.uncheck(`#${idT}-d-5`);
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  const h1 = await ateQue(async () => { const x = (await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario; return JSON.stringify(x.dias) === '[1,2,3,4]' ? x : null; });
  ok(h1 && h1.inicio === horarioAntes.inicio && h1.fim === horarioAntes.fim && h1.cliente === horarioAntes.cliente && JSON.stringify(h1.almoco) === '["12:00","13:00"]', '10: sem sexta; a entrada, a saída e as outras chaves ficam', h1);
  const semSexta = (await bd.json(`select count(*) filter (where extract(isodow from inicio at time zone 'Europe/Lisbon') = 5)::int as sex, count(*)::int as n from public.agenda_sugerir('${P1}', 60, 'visita')`))[0];
  ok(semSexta.n > 0 && semSexta.sex === 0, '10: a sugestão já não propõe sextas-feiras para o técnico', semSexta);
  // Nenhum dia e um almoço fora do horário são recusados.
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await E.page.waitForSelector(`#${idT}-d-1`);
  for (const n of [1, 2, 3, 4, 5, 6]) await E.page.uncheck(`#${idT}-d-${n}`);
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  ok(/pelo menos um dia/.test(await E.page.$eval('#agc-err', (x) => x.hidden ? '' : x.textContent)), '10: sem nenhum dia dá erro');
  for (const n of [1, 2, 3, 4]) await E.page.check(`#${idT}-d-${n}`);
  await E.page.fill(`#${idT}-alm2`, '18:00');
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  ok(/almoço/.test(await E.page.$eval('#agc-err', (x) => x.hidden ? '' : x.textContent)), '10: o almoço fora do horário dá erro');
  ok(JSON.stringify((await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario.dias) === '[1,2,3,4]', '10: os erros não gravam nada');
  await E.page.fill(`#${idT}-alm2`, '13:30');
  await E.page.check(`#${idT}-d-5`);
  await caixa(E.page, 'agc-fer-sa', false);
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  const cfg1 = await ateQue(async () => { const x = (await bd.json(`select valor from public.config where chave = 'agenda'`))[0].valor; return x.feriados && x.feriados.santoAntonio === false ? x : null; });
  ok(cfg1 && cfg1.feriados.carnaval === false && cfg1.sabado === false, '10: «13 de junho» desligado fica em config (santoAntonio falso, carnaval falso)', cfg1 && cfg1.feriados);
  const h2 = (await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario;
  ok(JSON.stringify(h2.dias) === '[1,2,3,4,5]' && JSON.stringify(h2.almoco) === '["12:00","13:30"]', '10: os dias e o almoço novos ficam gravados', h2);
  ok((await bd.sql(`select coalesce(public.ag_feriado('2028-06-13', public.ag_cfg()), 'nenhum')`)).trim() === 'nenhum', '10: a base de dados deixa de contar o 13 de junho');
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await E.page.waitForSelector('#agc-fer-sa', { state: 'attached' });
  await espera(600);
  await caixa(E.page, 'agc-fer-sa', true); await caixa(E.page, 'agc-fer-car', true);
  await E.page.fill(`#${idT}-alm2`, '13:00');
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  const cfg2 = await ateQue(async () => { const x = (await bd.json(`select valor from public.config where chave = 'agenda'`))[0].valor; return x.feriados && x.feriados.carnaval === true ? x : null; });
  ok(cfg2 && cfg2.feriados.santoAntonio === true, '10: voltar a ligar funciona (santoAntonio e carnaval ligados)', cfg2 && cfg2.feriados);
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await E.page.waitForSelector('#agc-fer-car', { state: 'attached' });
  await espera(600);
  await caixa(E.page, 'agc-fer-car', false);
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  await ateQue(async () => (await bd.json(`select valor from public.config where chave = 'agenda'`))[0].valor.feriados.carnaval === false);
  // «Sem pausa de almoço»: um técnico só da manhã não fica preso a um almoço inventado.
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await E.page.waitForSelector(`#${idT}-semalm`, { state: 'attached' });
  await espera(600);
  ok(await E.page.$eval(`#${idT}-semalm`, (x) => x.checked === false), '10: o almoço normal não tem «sem pausa» marcado');
  await E.page.fill(`#${idT}-alm1`, '18:00'); await E.page.fill(`#${idT}-alm2`, '19:00');
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  ok(/almoço/.test(await E.page.$eval('#agc-err', (x) => x.hidden ? '' : x.textContent)), '10: um almoço fora do horário continua a dar erro');
  await caixa(E.page, `${idT}-semalm`, true);
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  const semAlm = await ateQue(async () => { const x = (await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario; return JSON.stringify(x.almoco) === '["00:00","00:00"]' ? x : null; });
  ok(!!semAlm, '10: com «sem pausa de almoço» o horário grava-se (sem erro de almoço)', semAlm);
  const sem12 = (await bd.sql(`${AGORA_MAR.replace('set local', 'set')}; select count(*) from public.agenda_sugerir('${P2}', 200, null) where (inicio at time zone 'Europe/Lisbon')::time < '13:00' and (fim at time zone 'Europe/Lisbon')::time > '12:00'`)).trim().split('\n').pop();
  ok(Number(sem12) > 0, '10: sem almoço a sugestão já propõe horas por cima das 12:00 às 13:00', sem12);
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await E.page.waitForSelector(`#${idT}-semalm`, { state: 'attached' });
  await espera(600);
  // (a página reler os técnicos depois de guardar: espera-se por essa leitura em vez de um tempo fixo)
  ok(await ateQue(() => E.page.$eval(`#${idT}-semalm`, (x) => x.checked), 5000), '10: ao reabrir, «sem pausa de almoço» continua marcado');
  await caixa(E.page, `${idT}-semalm`, false);
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  ok(!!(await ateQue(async () => JSON.stringify((await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario.almoco) === '["12:00","13:00"]')), '10: desmarcar volta ao almoço de 12:00 às 13:00');
  // Um horário antigo só da manhã, sem almoço guardado e com o domingo: guardar Definições sem lhe mexer não dá erro de
  // almoço (o almoço de origem cai fora do horário, por isso conta como sem pausa) e o domingo não se perde.
  const horarioOrig = (await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario;
  await bd.sql(`update public.tecnicos set horario = '{"inicio":"08:00","fim":"12:00","cliente":"09:00","dias":[1,2,3,4,5,7]}' where id = '${TEC}'`);
  await E.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await espera(800);
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await espera(300);
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await ateQue(() => E.page.$eval(`#${idT}-fim`, (x) => x.value === '12:00'), 5000);
  ok(await E.page.$eval(`#${idT}-semalm`, (x) => x.checked), '10: um horário só da manhã sem almoço guardado aparece com «sem pausa de almoço»');
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  const hManha = await ateQue(async () => { const x = (await bd.json(`select horario from public.tecnicos where id = '${TEC}'`))[0].horario; return x.almoco ? x : null; }, 5000);
  ok(hManha && JSON.stringify(hManha.dias) === '[1,2,3,4,5,7]' && hManha.fim === '12:00' && JSON.stringify(hManha.almoco) === '["00:00","00:00"]', '10: guardar sem mexer não dá erro e o domingo fica', { h: hManha, err: await E.page.$eval('#agc-err', (x) => x.hidden ? '' : x.textContent) });
  await bd.sql(`update public.tecnicos set horario = '${JSON.stringify(horarioOrig)}' where id = '${TEC}'`);
  await E.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await espera(500);
  await T.page.evaluate(() => { location.hash = '#prazos'; });
  await espera(300);
  ok(await T.page.evaluate(() => { const s = document.getElementById('agCfgSec'); return !s || s.hidden || getComputedStyle(s).display === 'none' || s.offsetParent === null; }), '10: o técnico não chega a Definições › Agenda');

  // ---------- 11. O feriado na grelha ----------
  let fer = null;
  for (let i = 1; i < 400 && !fer; i++) { const d = soma(hojeLx(), i), wd = diaSemana(d); if (wd >= 1 && wd <= 5 && nomeFeriado(d)) fer = d; }
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await E.page.waitForSelector('#agSemana .ag-grid');
  await semanaDe(E.page, fer);
  const cab = await E.page.$$eval('#agSemana .ag-th.fer', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ')));
  ok(cab.some((t) => t.includes(dm(fer)) && t.includes('Feriado') && t.includes(nomeFeriado(fer))), `11: o feriado de ${fer} (${nomeFeriado(fer)}) vem marcado no cabeçalho da semana, com o nome`, cab);
  ok((await E.page.$$eval('#agSemana .ag-td.fer', (xs) => xs.length)) >= 1, '11: e a coluna fica com a marca de dia sem trabalho');
  await agenda(T.page); await semanaDe(T.page, fer);
  ok((await T.page.$$eval('#agSemana .ag-th.fer', (xs) => xs.map((x) => x.innerText))).some((t) => t.includes('Feriado')), '11: o técnico vê o mesmo feriado');

  // ---------- 12. Sem a tabela (SQL ainda por aplicar) a agenda abre na mesma ----------
  const F2 = await entrar(CONTAS.escritorio, { rotas: async (page) => {
    await page.route('**/rest/v1/ausencias*', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'public.ausencias' in the schema cache", details: null, hint: null }) }));
  } });
  await agenda(F2.page);
  ok(await F2.page.$eval('#agAusSec', (x) => x.hidden) && (await F2.page.$$('#agSemana .ag-tn')).length >= 1, '12: sem a tabela de ausências a agenda abre e a secção das ausências fica escondida');
  ok(await F2.page.$eval('#agSemana', (x) => /Técnico Teste/.test(x.innerText)), '12: e a grelha continua com o técnico');
  ok(F2.ctx.erros.length === 0, '12: sem erros de JavaScript quando a tabela falta', F2.ctx.erros);

  // ---------- 13. O feriado de Lisboa, no relógio de 2028 ----------
  // A página marca os feriados com o mesmo critério da base de dados: terça 13 de junho (Santo António, ligado) e quinta 15
  // (Corpo de Deus); desligado o primeiro, só fica o segundo.
  async function semana2028() {
    const c = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
    await c.clock.setFixedTime(new Date('2028-06-12T10:00:00Z'));
    const pg = await abre(c);
    await entra(pg, CONTAS.escritorio);
    await pg.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
    await pg.waitForLoadState('networkidle');
    await agenda(pg);
    return { c, pg, cab: await pg.$$eval('#agSemana .ag-th', (xs) => xs.map((x) => ({ fer: x.classList.contains('fer'), t: x.innerText.replace(/\s+/g, ' ') }))) };
  }
  let w = await semana2028();
  ok(w.cab.length === 6 && w.cab[2].fer && /Santo António/.test(w.cab[2].t) && w.cab[4].fer && /Corpo de Deus/.test(w.cab[4].t) && !w.cab[1].fer && !w.cab[3].fer, '13: 12 a 16 de junho de 2028: terça «Santo António» e quinta «Corpo de Deus» marcadas', w.cab);
  await w.c.close();
  await bd.sql(`update public.config set valor = jsonb_set(valor, '{feriados}', '{"santoAntonio": false, "carnaval": false}') where chave = 'agenda'`);
  w = await semana2028();
  ok(!w.cab[2].fer && /Corpo de Deus/.test(w.cab[4].t), '13: com «13 de junho» desligado em Definições, só o Corpo de Deus fica marcado', w.cab);
  await w.c.close();
  await bd.sql(`update public.config set valor = jsonb_set(valor, '{feriados}', '{"santoAntonio": true, "carnaval": false}') where chave = 'agenda'`);

  // ---------- 14. Disposição: iPad deitado e ao alto, telemóvel ----------
  const medidas = [[1024, 768, true], [768, 1024, true], [390, 844, false]];
  for (const [largura, altura, tatil] of medidas) {
    const ctx = await aparelho({ largura, altura, tatil, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
    const page = await abre(ctx);
    await entra(page, CONTAS.escritorio);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => { location.hash = '#agenda'; });
    await page.waitForSelector('#agAusSec:not([hidden]) #ag-a-nova', { timeout: 5000 });
    await page.click('#ag-a-nova');
    await formularioPronto(page, '#ag-a-de');
    const m = await page.evaluate(() => ({ larg: document.documentElement.scrollWidth, janela: window.innerWidth,
      fonte: ['ag-a-tec', 'ag-a-de', 'ag-a-ate', 'ag-a-nota'].map((i) => parseFloat(getComputedStyle(document.getElementById(i)).fontSize)),
      alto: ['ag-a-ok', 'ag-a-nova'].map((i) => { const b = document.getElementById(i); return b ? b.getBoundingClientRect().height : 99; }) }));
    ok(m.larg <= m.janela, `14: ${largura}x${altura}: a página não tem barra horizontal com a secção das ausências`, m);
    ok(m.fonte.every((f) => f >= 16), `14: ${largura}x${altura}: os campos do formulário têm 16 px ou mais`, m.fonte);
    ok(m.alto[0] >= 30, `14: ${largura}x${altura}: o botão Guardar tem altura de botão`, m.alto);
    ok(ctx.erros.length === 0, `14: ${largura}x${altura}: sem erros de JavaScript`, ctx.erros);
    await ctx.close();
  }

  // ---------- 15. Agenda e pedido a dizer o mesmo, na página (entrega 6) ----------
  await bd.sql(`delete from public.ausencias; delete from public.marcacoes; delete from public.agenda_links`);
  const estadoDe = async (pedido) => (await bd.json(`select dados ->> 'estado' as e from public.pedidos where id = '${pedido}'`))[0].e;
  const marcEstado = async (id) => (await bd.sql(`select estado from public.marcacoes where id = ${id}`)).trim();
  const reler = async (page) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await espera(900); };
  const alertasHoje = (page) => page.$eval('#hjAl', (x) => x.textContent.replace(/\s+/g, ' '));
  const abriuFecho = (page) => page.waitForSelector('#fcForm', { timeout: 5000 }).then(() => true, () => false);
  // O último dia de semana antes de hoje: as marcações desse dia já começaram, seja qual for a hora a que o teste corre.
  let ONTEM = soma(hojeLx(), -1);
  while (diaSemana(ONTEM) === 0 || diaSemana(ONTEM) === 6) ONTEM = soma(ONTEM, -1);
  const HA = (dia, hh) => `public.ag_hora('${dia}', '${hh}')`;
  const P5 = PED(5);
  await poeEstado(P2, 'visita_marcada', { dataVisita: ONTEM, horaVisita: '10:00' });
  await poeEstado(P3, 'espera_cliente');
  const m15b = await marca(P2, 'reparacao', [TEC], HA(ONTEM, '10:00'), HA(ONTEM, '11:00'));
  const m15g = await marca(P3, 'visita', [TEC], HA(ONTEM, '14:00'), HA(ONTEM, '15:00'));
  await agenda(E.page);
  await reler(E.page);
  await ateQue(async () => { await semanaDe(E.page, ONTEM); return /Cliente Fictício Beta/.test(await textoGrelha(E.page)); }, 8000);
  const tocaFeita = async (page, cliente) => {
    await page.click(`#agSemana .ag-c:has-text("${cliente}")`);
    await page.click('#agDet .mais-b');
    await page.click('.pop button:has-text("Feita")');
  };
  // Um pedido que já não se pode fechar (à espera do cliente): «Feita» continua só a marcar a visita.
  await tocaFeita(E.page, 'Cliente Fictício Gama');
  ok(await ateQue(async () => (await marcEstado(m15g)) === 'feita', 5000), '15: num pedido que não está em «Visita marcada» nem em execução, «Feita» marca só a visita, como antes');
  ok(await E.page.$('#fcForm') === null, '15: e não abre o formulário de fecho');
  // Um pedido em «Visita marcada»: «Feita» abre «Fechar o trabalho» e não grava nada até se guardar.
  await espera(500);
  stub.limpa();
  await tocaFeita(E.page, 'Cliente Fictício Beta');
  const abriu = await abriuFecho(E.page);
  ok(abriu, '15: tocar em «Feita» numa visita de um pedido em «Visita marcada» abre «Fechar o trabalho»');
  ok(/Fechar o trabalho/.test(await E.page.$eval('#sheetWrap', (x) => x.innerText)), '15: o formulário diz «Fechar o trabalho»');
  ok((await marcEstado(m15b)) === 'marcada' && !stub.registo.some((x) => /rpc\/agenda_estado/.test(x.caminho)), '15: enquanto não se guarda, a marcação fica como estava (nenhuma chamada a agenda_estado)');
  ok((await estadoDe(P2)) === 'visita_marcada', '15: e o pedido também');
  if (abriu) {
    await formularioPronto(E.page, '#fc-feito');
    await E.page.fill('#fc-feito', 'Reparação de teste feita');
    await E.page.fill('#fc-ini', ''); await E.page.fill('#fc-fim', '');
    await E.page.check('input[name="fc-estado"][value="concluido"]');
    await E.page.click('#t-ok');
  }
  ok(await ateQue(async () => (await estadoDe(P2)) === 'por_faturar', 6000), '15: guardar o fecho passa o pedido a «Por faturar» (o passo seguinte fica escolhido no mesmo gesto)', await estadoDe(P2));
  ok(await ateQue(async () => (await marcEstado(m15b)) === 'feita', 6000), '15: e a marcação fica «feita»', await marcEstado(m15b));
  // O técnico fecha o trabalho a partir do pedido, sem tocar em «Feita»: a visita que já começou fica feita na mesma.
  await poeEstado(P1, 'visita_marcada', { dataVisita: ONTEM, horaVisita: '16:00' });
  const m15a = await marca(P1, 'visita', [TEC], HA(ONTEM, '16:00'), HA(ONTEM, '17:00'));
  const m15fut = await marca(P1, 'visita', [TEC], `now() + interval '20 days'`, `now() + interval '20 days' + interval '1 hour'`);
  await reler(T.page);
  await T.page.evaluate((id) => { location.hash = '#p/' + id; }, P1);
  const temBotao = await T.page.waitForSelector('#btnFecharT', { timeout: 6000 }).then(() => true, () => false);
  ok(temBotao, '15: o técnico tem «Fechar o trabalho» no pedido com a visita marcada');
  if (temBotao) {
    await T.page.click('#btnFecharT');
    await formularioPronto(T.page, '#fc-feito');
    await T.page.fill('#fc-feito', 'Visita de teste feita');
    await T.page.fill('#fc-ini', ''); await T.page.fill('#fc-fim', '');
    await T.page.check('input[name="fc-estado"][value="voltar"]');
    await T.page.fill('#fc-porque', 'Falta medir a sala');
    await T.page.click('#t-ok');
  }
  ok(await ateQue(async () => (await estadoDe(P1)) === 'visita_por_marcar', 6000), '15: «É preciso voltar» passa o pedido a «Visita por marcar»', await estadoDe(P1));
  ok(await ateQue(async () => (await marcEstado(m15a)) === 'feita', 6000), '15: fechar o trabalho no pedido marca como feita a visita que já tinha começado', await marcEstado(m15a));
  ok((await marcEstado(m15fut)) === 'marcada', '15: uma visita futura do mesmo pedido não é tocada', await marcEstado(m15fut));
  await bd.sql(`delete from public.marcacoes where id = ${m15fut}`);
  await T.page.evaluate(() => { location.hash = '#agenda'; });
  // Sem rede: o fecho fica na fila do aparelho e a visita acerta-se quando a rede volta.
  await poeEstado(P4, 'em_execucao');
  const m15o = await marca(P4, 'instalacao', [TEC], HA(ONTEM, '08:00'), HA(ONTEM, '17:00'));
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await reler(E.page);
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P4);
  const temBotao4 = await E.page.waitForSelector('#btnFecharT', { timeout: 6000 }).then(() => true, () => false);
  ok(temBotao4, '15: o pedido em execução tem «Fechar o trabalho»');
  await E.ctx.setOffline(true);
  if (temBotao4) {
    await E.page.click('#btnFecharT');
    await formularioPronto(E.page, '#fc-feito');
    await E.page.fill('#fc-feito', 'Obra de teste, primeiro dia');
    await E.page.fill('#fc-ini', ''); await E.page.fill('#fc-fim', '');
    await E.page.check('input[name="fc-estado"][value="falta"]');
    await E.page.fill('#fc-falta', 'Suporte inventado');
    await E.page.click('#t-ok');
  }
  await espera(800);
  ok((await marcEstado(m15o)) === 'marcada' && (await estadoDe(P4)) === 'em_execucao', '15: sem rede, nada chega ainda à base de dados');
  await E.ctx.setOffline(false);
  await reler(E.page);
  ok(await ateQue(async () => (await estadoDe(P4)) === 'espera_fornecedor', 15000), '15: com a rede de volta, o fecho feito sem rede grava-se', await estadoDe(P4));
  ok(await ateQue(async () => { if ((await marcEstado(m15o)) === 'feita') return true; await reler(E.page); return false; }, 15000), '15: e a marcação dessa obra fica «feita»', await marcEstado(m15o));
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await espera(300);

  // Alertas em «Hoje»: visita sem técnico, e visita futura de um pedido que já não está em «Visita marcada».
  await bd.sql(`delete from public.marcacoes`);
  const DF = (await bd.json(`select to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD') as dia from public.agenda_sugerir('${P3}', 60, 'visita') order by inicio limit 1`))[0].dia;
  await poeEstado(P1, 'visita_marcada', { dataVisita: DF, horaVisita: '10:00' });
  const m15s = await marca(P1, 'visita', [], HA(DF, '10:00'), HA(DF, '11:00'));
  const m15e = await marca(P3, 'visita', [TEC], HA(DF, '15:00'), HA(DF, '16:00'));
  await reler(E.page);
  const al1 = await ateQue(async () => { const t = await alertasHoje(E.page); return /Sem técnico/.test(t) && /já não está em Visita marcada/.test(t) ? t : null; }, 8000);
  ok(al1 && /Cliente Fictício Alfa/.test(al1), '15: «Hoje» alerta a visita sem técnico (com o cliente)', al1 || await alertasHoje(E.page));
  ok(al1 && /Cliente Fictício Gama/.test(al1) && /já não está em Visita marcada: cancelar ou repor/.test(al1), '15: «Hoje» alerta a visita futura de um pedido que já não está em «Visita marcada»', al1 || await alertasHoje(E.page));
  ok((await marcEstado(m15e)) === 'marcada' && (await marcEstado(m15s)) === 'marcada', '15: os alertas só avisam: as marcações continuam marcadas');
  ok(!/[\u2014\u2013]/.test(al1 || ''), '15: os alertas não levam travessões');

  // Marcar à mão por cima de outra visita do mesmo técnico pede confirmação.
  await poeEstado(P2, 'visita_por_marcar');
  await reler(E.page);
  await agenda(E.page);
  await E.page.waitForSelector('#agPor .sg:has-text("Cliente Fictício Beta") .mais-b', { timeout: 6000 });
  await E.page.click('#agPor .sg:has-text("Cliente Fictício Beta") .mais-b');
  await E.page.click('.pop button:has-text("Escolher à mão")');
  await formularioPronto(E.page, '#ag-f-tec');
  await E.page.selectOption('#ag-f-tec', TEC);
  await E.page.fill('#ag-f-dia', DF);
  await E.page.fill('#ag-f-hora', '15:30');
  dialogos.length = 0; aceita = false;
  const nMarc15 = (await bd.json(`select count(*)::int as n from public.marcacoes`))[0].n;
  await E.page.click('.ag-acao button:has-text("Marcar")');
  await ateQue(() => dialogos.length > 0, 5000);
  ok(dialogos.length === 1 && /Técnico Teste tem outra marcação à mesma hora/.test(dialogos[0]) && /Marcar mesmo assim/.test(dialogos[0]), '15: marcar à mão por cima de outra visita abre o aviso, com o técnico', dialogos);
  await espera(400);
  ok((await bd.json(`select count(*)::int as n from public.marcacoes`))[0].n === nMarc15 && (await estadoDe(P2)) === 'visita_por_marcar', '15: recusar o aviso não grava nada');
  aceita = true;
  await E.page.click('.ag-acao button:has-text("Marcar")');
  ok(await ateQue(async () => (await bd.json(`select count(*)::int as n from public.marcacoes`))[0].n === nMarc15 + 1, 5000), '15: aceitar o aviso grava a marcação');

  // Desativar um técnico com visitas por fazer: a página diz quantas são antes de gravar, e depois ficam em alerta.
  const SAI = (await bd.sql(`insert into public.tecnicos (nome) values ('Técnico Saído') returning id`)).trim().split('\n')[0];
  const m15i = await marca(P5, 'manutencao', [SAI], HA(DF, '10:00'), HA(DF, '11:00'));
  await marca(P5, 'manutencao', [SAI], `now() + interval '200 days'`, `now() + interval '200 days' + interval '1 hour'`);   // para lá do que a grelha leu
  await marca(P5, 'manutencao', [SAI], HA(ONTEM, '10:00'), HA(ONTEM, '11:00'));   // já passou: não conta
  await reler(E.page);
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await E.page.waitForSelector(`#agt-${SAI}-ativo`, { state: 'attached', timeout: 6000 });
  await espera(600);
  await E.page.uncheck(`#agt-${SAI}-ativo`);
  dialogos.length = 0; aceita = false;
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  await ateQue(() => dialogos.length > 0, 5000);
  ok(dialogos.length === 1 && /Técnico Saído tem 2 marcações futuras/.test(dialogos[0]) && /Desativar mesmo assim/.test(dialogos[0]), '15: ao desativar um técnico, a página diz quantas marcações futuras ele tem', dialogos);
  ok(!/[\u2014\u2013]/.test(dialogos[0] || ''), '15: o aviso não leva travessões');
  await espera(500);
  ok((await bd.json(`select ativo from public.tecnicos where id = '${SAI}'`))[0].ativo === true, '15: recusar o aviso não desativa o técnico');
  aceita = true;
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  ok(await ateQue(async () => (await bd.json(`select ativo from public.tecnicos where id = '${SAI}'`))[0].ativo === false, 6000), '15: aceitar desativa o técnico');
  ok((await conflitos(m15i)).some((c) => c.tipo === 'inativo'), '15: e a visita futura dele fica nos conflitos (inativo)', await conflitos(m15i));
  const al2 = await ateQue(async () => { const t = await alertasHoje(E.page); return /Técnico Saído está desativado/.test(t) ? t : null; }, 8000);
  ok(!!al2, '15: e aparece em «Hoje» («Técnico Saído está desativado»)', al2 || await alertasHoje(E.page));
  // Um técnico sem marcações futuras desativa-se sem pergunta nenhuma.
  await bd.sql(`delete from public.marcacoes where '${SAI}' = any(tecnicos); update public.tecnicos set ativo = true where id = '${SAI}'`);
  await reler(E.page);
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await espera(300);
  await E.page.evaluate(() => { location.hash = '#prazos'; });
  await ateQue(() => E.page.$eval(`#agt-${SAI}-ativo`, (x) => x.checked).catch(() => false), 6000);
  await E.page.uncheck(`#agt-${SAI}-ativo`);
  dialogos.length = 0;
  await E.page.click('#agCfg button:has-text("Guardar agenda")');
  ok(await ateQue(async () => (await bd.json(`select ativo from public.tecnicos where id = '${SAI}'`))[0].ativo === false, 6000) && dialogos.length === 0, '15: sem marcações futuras, desativar não pergunta nada', dialogos);

  // ---------- 16. Visita sem becos, na página (entrega 4) ----------
  // Cancelar a instalação na folha do pedido: o pedido volta a ter «Marcar a instalação» e aparece em «Por marcar».
  await bd.sql(`delete from public.marcacoes; delete from public.agenda_links; update public.pedidos set dados = dados - 'obra' - 'esperaDe' where id = '${P4}'`);
  await poeEstado(P4, 'em_execucao');
  let DI = soma(hojeLx(), 9);
  while (diaSemana(DI) === 0 || diaSemana(DI) === 6) DI = soma(DI, 1);
  const idI16 = Number(await um(equipa('escritorio'), `select public.agenda_marcar('${P4}', 'instalacao', array['${TEC}']::uuid[], public.ag_hora('${DI}', '08:00'), public.ag_hora('${DI}', '17:00'), null, null, true)`));
  ok(idI16 > 0 && (await dadosDe(P4)).obra.dataInstalacao === DI, '16: a instalação está marcada e a obra tem a data', idI16);
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await reler(E.page);
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P4);
  const blocoAg = '#sheetWrap .block:has(h3:text-is("Agenda"))';
  const temMarc = await E.page.waitForSelector(`${blocoAg} .mais-b`, { timeout: 6000 }).then(() => true, () => false);
  ok(temMarc, '16: a folha da obra mostra a instalação marcada, com o menu ⋯');
  // «Marcar a instalação» é agora o botão principal da ficha (no cabeçalho) quando a obra está por marcar e não há
  // relatório: procura-se na ficha toda, e não só no bloco da agenda (revisão do Bloco 3, 11/12/2026).
  ok(await E.page.$('#sheetWrap button:has-text("Marcar a instalação")') === null, '16: enquanto está marcada, não há «Marcar a instalação»');
  if (temMarc) {
    await E.page.click(`${blocoAg} .mais-b`);
    await E.page.click('.pop button:has-text("Cancelar a marcação")');
  }
  ok(await ateQue(async () => (await marcEstado(idI16)) === 'cancelada', 6000), '16: «Cancelar a marcação» cancela a instalação');
  const d16 = await dadosDe(P4);
  ok(!(d16.obra || {}).dataInstalacao && d16.proximaAcao === 'Remarcar a obra' && d16.dataProximaAcao === hojeLx(), '16: a obra fica sem data e com «Remarcar a obra» para hoje', [d16.obra, d16.proximaAcao, d16.dataProximaAcao]);
  ok(await E.page.waitForSelector('#sheetWrap button:has-text("Marcar a instalação")', { timeout: 6000 }).then(() => true, () => false), '16: a folha do pedido volta a ter o botão «Marcar a instalação»');
  ok((await E.page.$$('#sheetWrap button:has-text("Marcar a instalação")')).length === 1, '16: uma vez só (o botão principal da ficha)');
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  ok(await ateQue(() => E.page.$eval('#agPor', (x) => /Condomínio Fictício Delta/.test(x.innerText)), 6000), '16: e a obra aparece em «Por marcar»', await E.page.$eval('#agPor', (x) => x.innerText));

  // Um pedido já aceite: o botão «Enviar ligação» explica porque não há ligação, e nenhuma se cria.
  await bd.sql(`delete from public.marcacoes where pedido_id = '${P2}'`);
  await poeEstado(P2, 'visita_por_marcar', { dataAceite: hojeLx() });
  await reler(E.page);
  await E.page.evaluate((id) => { location.hash = '#p/' + id; }, P2);
  const botLig = await E.page.waitForSelector(`${blocoAg} button:has-text("Enviar ligação")`, { timeout: 6000 }).then(() => true, () => false);
  ok(botLig, '16: num pedido já aceite, a folha mostra «Enviar ligação»');
  if (botLig) await E.page.click(`${blocoAg} button:has-text("Enviar ligação")`);
  ok(await ateQue(() => E.page.$eval('#toast', (x) => !x.hidden && /já foi aceite/.test(x.innerText)), 4000), '16: e tocar nele explica que o pedido já foi aceite', await E.page.$eval('#toast', (x) => x.innerText));
  ok((await bd.json(`select token from public.agenda_links where pedido_id = '${P2}'`)).length === 0, '16: nenhuma ligação foi criada para o pedido aceite');
  ok((await dadosDe(P2)).historico.every((x) => !/Ligação para o cliente escolher o dia enviada/.test(x.texto || '')), '16: e nada fica no histórico como enviado');

  // ---------- 17. Calendário interativo (tarefa 4.1) ----------
  // Arrastar um pedido de «Por marcar» (no painel ao lado da semana) para uma vaga de um técnico marca-o depois de uma
  // confirmação curta; arrastar uma marcação remarca; o rato e o toque (eventos de toque do Chromium, que dão pointer
  // events de toque como no iPad); a alternativa por toques (tocar no pedido e depois na vaga); as vagas sugeridas
  // acesas; as de ausência em cinzento e sem largar; a sobreposição pergunta como hoje; sem rede nada se grava nem se
  // perde; o técnico não arrasta; cores com legenda, ícone e texto.
  await bd.sql(`delete from public.marcacoes; delete from public.ausencias; delete from public.agenda_links`);
  await poeEstado(P1, 'visita_por_marcar'); await poeEstado(P2, 'visita_por_marcar');
  const vagaSel = (ini, extra = '') => `#agSemana .ag-vaga[data-tec="${TEC}"][data-ini="${ini}"]${extra}`;
  // A grelha redesenha-se quando chegam as sugestões: lê-se a posição outra vez se o elemento mudou entretanto.
  const centro = async (page, sel) => {
    for (let i = 0; i < 20; i++) {
      const b = await page.$eval(sel, (x) => { x.scrollIntoView({ block: 'center', inline: 'center' }); const r = x.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }).catch(() => null);
      if (b && b.width) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      await espera(150);
    }
    throw new Error('sem posição para ' + sel);
  };
  // Rato: carregar, andar um pouco (começa o arrastar e as vagas aparecem), escolher o alvo, largar lá.
  async function arrastaRato(page, de, alvoFn) {
    const a = await centro(page, de);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(a.x + 14, a.y + 10, { steps: 4 });
    const vagas = await page.waitForSelector('#agSemana .ag-vaga', { timeout: 5000 }).then(() => true, () => false);
    const alvo = vagas ? await alvoFn() : null;
    if (alvo) { const b = await centro(page, alvo); await page.mouse.move(b.x, b.y, { steps: 10 }); }
    await page.mouse.up();
    return vagas && !!alvo;
  }
  // Toque: os eventos de toque do Chromium (dão pointer events do tipo «touch», como o Safari do iPad).
  async function arrastaToque(page, de, alvoFn) {
    const cdp = await page.context().newCDPSession(page);
    const a = await centro(page, de);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
    for (let i = 1; i <= 4; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + i * 4, y: a.y + i * 3 }] });
    const vagas = await page.waitForSelector('#agSemana .ag-vaga', { timeout: 5000 }).then(() => true, () => false);
    const alvo = vagas ? await alvoFn() : null;
    let b = { x: a.x + 16, y: a.y + 12 };
    if (alvo) {
      b = await centro(page, alvo);
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }] });
    }
    // O dedo pára em cima da vaga antes de levantar, como uma pessoa: levantado ainda em movimento, o Chromium conta um
    // «fling» e engole o toque seguinte (o «Marcar» da confirmação).
    for (let i = 0; i < 2; i++) { await espera(150); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x, y: b.y }] }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    return vagas && !!alvo;
  }
  // A primeira vaga livre (nem ocupada, nem indisponível), com a classe pedida, diferente das que se dão.
  // Só a partir de amanhã: com a visita na última hora de hoje antes do almoço ou do fecho, a reparação de 90 min já não
  // cabia por cima dela, e o teste da vaga «ocupada» falhava quando corria entre as 10h e as 11h ou entre as 15h e as 16h.
  const vagaLivre = (page, classe = '', menos = []) => page.evaluate(([c, fora, tec, hoje]) => {
    const v = [...document.querySelectorAll(`#agSemana .ag-vaga${c}[data-tec="${tec}"]:not(.indisp):not(.ocupada)`)].find((x) => fora.indexOf(x.getAttribute('data-ini')) < 0 && x.getAttribute('data-dia') > hoje);
    return v ? v.getAttribute('data-ini') : null;
  }, [classe, menos, TEC, hojeLx()]);
  const confirmaTxt = (page) => page.waitForSelector('#agConfirma', { state: 'visible', timeout: 4000 }).then(() => page.$eval('#agConfirma', (x) => x.innerText), () => null);
  const marcDe = async (pedido) => bd.json(`select id, tecnicos::text[] as tecs, extract(epoch from inicio)::bigint as i, extract(epoch from (fim - inicio))::int / 60 as dur
    from public.marcacoes where pedido_id = '${pedido}' and estado <> 'cancelada' order by id`);
  const hm = (iso) => new Date(iso).toLocaleTimeString('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' });
  const diaIso = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
  const nMarcTot = async () => (await bd.json(`select count(*)::int as n from public.marcacoes where estado <> 'cancelada'`))[0].n;
  // A semana do primeiro dia que a base de dados propõe para a visita do Alfa.
  const D17 = (await bd.json(`select to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD') as dia from public.agenda_sugerir('${P1}', 60, 'visita') order by inicio limit 1`))[0].dia;
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await reler(E.page);
  await agenda(E.page);
  await semanaDe(E.page, D17);
  await E.page.waitForSelector('#agPor .sg:has-text("Cliente Fictício Alfa")', { timeout: 6000 });

  // O painel ao lado e a legenda.
  // Mudou a 07/12/2026 (pedido do dono): «Por marcar» já não é um painel ao lado da semana, são bolhas numa faixa por baixo
  // da grelha (a grelha só tem marcações; ver registo-agenda-bolhas). O que se exige é o novo: faixa por baixo, bolhas
  // pequenas lado a lado, sem barra horizontal.
  const lay = await E.page.evaluate(() => { const g = document.getElementById('agSemana').getBoundingClientRect(), p = document.getElementById('agPor').getBoundingClientRect();
    const bs = [...document.querySelectorAll('#agPor .ag-bolha')].map((x) => x.getBoundingClientRect());
    return { gFundo: g.bottom, pTopo: p.top, gEsq: g.left, pEsq: p.left, bolhas: bs.length, larg: bs.map((b) => Math.round(b.width)), lado: bs.length > 1 && Math.abs(bs[0].top - bs[1].top) < 4,
      larg2: document.documentElement.scrollWidth, janela: window.innerWidth }; });
  ok(lay.pTopo >= lay.gFundo - 1 && lay.bolhas >= 2 && lay.larg.every((w) => w <= 300) && lay.lado && lay.larg2 <= lay.janela, '17: no computador, «Por marcar» é uma faixa de bolhas por baixo da grelha, lado a lado e sem barra horizontal', lay);
  const leg = await E.page.evaluate(() => { const l = document.getElementById('agLegenda'); return l && l.offsetParent !== null ? { t: l.innerText, ic: [...l.querySelectorAll('.ag-leg-i')].map((x) => !!x.querySelector('svg') && x.innerText.trim().length > 0) } : null; });
  ok(leg && ['Marcada', 'Confirmada', 'Feita', 'Cancelada', 'Novo', 'Visita por marcar'].every((s) => leg.t.includes(s)), '17: a legenda está à vista, com os estados da marcação e do pedido', leg);
  ok(leg && leg.ic.length >= 4 && leg.ic.every(Boolean), '17: cada estado da legenda tem ícone e texto (não depende só da cor)', leg);
  ok(!/[\u2014\u2013]/.test((leg && leg.t) || ''), '17: a legenda não leva travessões');
  const pegas = await E.page.$$eval('#agPor .ag-pega', (xs) => xs.map((x) => { const b = x.getBoundingClientRect(); return [b.width, b.height]; }));
  ok(pegas.length >= 2 && pegas.every(([w, hh]) => w >= 44 && hh >= 44), '17: cada pedido por marcar tem a pega de arrastar com 44 px ou mais', pegas);
  const pillAlfa = await E.page.$eval('#agPor .sg:has-text("Cliente Fictício Alfa")', (x) => x.innerText);
  ok(/Visita por marcar/.test(pillAlfa), '17: o pedido por marcar mostra o estado do pedido em texto', pillAlfa);

  // Arrastar com o rato: as vagas sugeridas acendem; cancelar a confirmação não grava nada.
  const n17 = await nMarcTot();
  let ini17 = null, sugAcesas = 0;
  const pegaAlfa = '#agPor .sg:has-text("Cliente Fictício Alfa") .ag-pega';
  await arrastaRato(E.page, pegaAlfa, async () => {
    await E.page.waitForSelector('#agSemana .ag-vaga.sug', { timeout: 5000 }).catch(() => null);
    sugAcesas = await E.page.$$eval('#agSemana .ag-vaga.sug', (xs) => xs.length);
    ini17 = await vagaLivre(E.page, '.sug') || await vagaLivre(E.page);
    return ini17 ? vagaSel(ini17) : null;
  });
  ok(sugAcesas > 0, '17: ao arrastar, as vagas sugeridas pela agenda ficam destacadas', sugAcesas);
  let txt17 = await confirmaTxt(E.page);
  ok(txt17 && /Cliente Fictício Alfa/.test(txt17) && /Técnico Teste/.test(txt17) && txt17.includes(dm(diaIso(ini17 || 0))) && txt17.includes(hm(ini17 || 0)) && /60 min/.test(txt17),
    '17: largar numa vaga abre a confirmação curta (pedido, técnico, dia e hora, duração)', txt17);
  ok(!/[\u2014\u2013]/.test(txt17 || ''), '17: a confirmação não leva travessões');
  if (txt17) await E.page.click('#agc-nao');
  await espera(500);
  ok((await nMarcTot()) === n17 && (await estadoDe(P1)) === 'visita_por_marcar', '17: cancelar a confirmação não grava nada');
  ok(await E.page.$('#agConfirma') === null || await E.page.$eval('#agConfirma', (x) => x.hidden || x.offsetParent === null), '17: e a confirmação fecha');
  // Outra vez, agora a confirmar.
  stub.limpa();
  await arrastaRato(E.page, pegaAlfa, async () => vagaSel(ini17));
  txt17 = await confirmaTxt(E.page);
  if (txt17) await E.page.click('#agc-ok');
  const m17 = await ateQue(async () => { const r = await marcDe(P1); return r.length ? r : null; }, 6000);
  ok(m17 && m17.length === 1 && m17[0].tecs.join() === TEC && m17[0].i === Date.parse(ini17) / 1000 && m17[0].dur === 60, '17: confirmar marca a visita no técnico e na hora da vaga, com a duração calculada (60 min)', m17);
  ok(await ateQue(async () => (await estadoDe(P1)) === 'visita_marcada', 5000), '17: o pedido passa a «Visita marcada»', await estadoDe(P1));
  ok(stub.registo.some((x) => /rpc\/agenda_marcar/.test(x.caminho) && x.status === 200), '17: pelo mesmo caminho de sempre (agenda_marcar)');
  ok(await ateQue(() => E.page.$eval('#agPor', (x) => !/Cliente Fictício Alfa/.test(x.innerText)), 6000), '17: e sai de «Por marcar»');
  const id17 = m17 ? m17[0].id : 0;
  const cartao = `#agSemana .ag-c[data-id="${id17}"]`;
  ok(await ateQue(() => E.page.$(cartao).then((x) => !!x), 6000), '17: a marcação aparece na grelha');
  const est17 = await E.page.$eval(cartao, (x) => { const e = x.querySelector('.ag-ce'); const cor = getComputedStyle(e).color, fundo = getComputedStyle(x).backgroundColor; return { t: e.innerText, svg: !!e.querySelector('svg'), cor, fundo }; }).catch(() => null);
  ok(est17 && /Marcada/.test(est17.t) && est17.svg, '17: o cartão diz o estado da marcação em texto, com ícone', est17);
  const lum = (c) => { const v = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map((x) => x / 255).map((x) => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  ok(est17 && contraste(est17.cor, est17.fundo) >= 4.5, '17: o texto do estado tem contraste de 4,5 ou mais', est17 && [est17.cor, est17.fundo, contraste(est17.cor, est17.fundo)]);

  // Arrastar a marcação (o cartão inteiro, com o rato) para outra hora remarca, também com confirmação.
  let ini17b = null;
  await arrastaRato(E.page, cartao, async () => { ini17b = await vagaLivre(E.page, '', [ini17]); return ini17b ? vagaSel(ini17b) : null; });
  const txt17b = await confirmaTxt(E.page);
  ok(txt17b && /Mudar/.test(txt17b) && txt17b.includes(hm(ini17b || 0)) && /60 min/.test(txt17b), '17: arrastar a marcação abre a confirmação da mudança, com a hora nova', txt17b);
  if (txt17b) await E.page.click('#agc-ok');
  const m17b = await ateQue(async () => { const r = await marcDe(P1); return r.length && r[0].i === Date.parse(ini17b) / 1000 ? r : null; }, 6000);
  ok(m17b && m17b.length === 1 && m17b[0].id === id17 && m17b[0].dur === 60, '17: confirmar remarca a mesma marcação, com a mesma duração', m17b || await marcDe(P1));
  ok(Number((await dadosDe(P1)).remarcacoes) === 1, '17: o pedido conta a remarcação', (await dadosDe(P1)).remarcacoes);

  // Sobreposição: largar o Beta por cima da visita do Alfa pergunta como hoje; recusar não grava.
  await reler(E.page);
  const pegaBeta = '#agPor .sg:has-text("Cliente Fictício Beta") .ag-pega';
  let iniOc = null;
  dialogos.length = 0; aceita = false;
  await arrastaRato(E.page, pegaBeta, async () => {
    iniOc = await E.page.evaluate((tec) => { const v = document.querySelector(`#agSemana .ag-vaga.ocupada[data-tec="${tec}"]:not(.indisp)`); return v ? v.getAttribute('data-ini') : null; }, TEC);
    return iniOc ? vagaSel(iniOc) : null;
  });
  ok(!!iniOc, '17: as vagas por cima de outra visita do técnico aparecem como «ocupada»');
  if (await confirmaTxt(E.page)) await E.page.click('#agc-ok');
  await ateQue(() => dialogos.length > 0, 5000);
  ok(dialogos.length === 1 && /outra marcação à mesma hora/.test(dialogos[0]) && /Marcar mesmo assim/.test(dialogos[0]), '17: largar por cima de outra visita pergunta, como hoje', dialogos);
  await espera(400);
  ok((await marcDe(P2)).length === 0 && (await estadoDe(P2)) === 'visita_por_marcar', '17: recusar não grava nada');

  // Ausência: a vaga desse dia fica em cinzento e não aceita o largar.
  await bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'ferias', public.ag_hora('${diaIso(ini17b)}', '00:00'), public.ag_hora('${soma(diaIso(ini17b), 1)}', '00:00'))`);
  await reler(E.page);
  let indisp = null;
  await arrastaRato(E.page, pegaBeta, async () => {
    const s = `#agSemana .ag-vaga.indisp[data-tec="${TEC}"][data-dia="${diaIso(ini17b)}"]`;
    indisp = await E.page.$eval(s, (x) => ({ t: x.innerText, fundo: getComputedStyle(x).backgroundColor, botao: x.tagName })).catch(() => null);
    return indisp ? s : null;
  });
  ok(indisp && /Férias/.test(indisp.t) && indisp.botao !== 'BUTTON', '17: no dia da ausência, a vaga diz «Férias» e não é um alvo', indisp);
  await espera(500);
  ok(await E.page.$('#agConfirma') === null || await E.page.$eval('#agConfirma', (x) => x.offsetParent === null), '17: largar na vaga da ausência não abre a confirmação');
  ok((await marcDe(P2)).length === 0, '17: nem grava nada');
  await bd.sql(`delete from public.ausencias`);
  await reler(E.page);

  // Sem rede: escolher o pedido e tocar na vaga diz que a agenda precisa de rede; nada se grava nem se perde.
  await E.ctx.setOffline(true);
  await E.page.click(pegaBeta);
  await E.page.waitForSelector('#agEscolha:not([hidden])', { timeout: 4000 }).catch(() => null);
  const iniOff = await vagaLivre(E.page);
  if (iniOff) await E.page.click(vagaSel(iniOff));
  ok(await ateQue(() => E.page.$eval('#toast', (x) => !x.hidden && /Sem rede: a agenda só se muda com rede/.test(x.innerText)), 4000), '17: sem rede, tocar na vaga diz que as marcações precisam de rede', await E.page.$eval('#toast', (x) => x.innerText));
  ok(await E.page.$('#agConfirma') === null || await E.page.$eval('#agConfirma', (x) => x.offsetParent === null), '17: sem rede não abre a confirmação');
  ok(await E.page.$eval('#agEscolha', (x) => !x.hidden && /Cliente Fictício Beta/.test(x.innerText)), '17: e o pedido continua escolhido, à espera da rede');
  await E.ctx.setOffline(false);
  await espera(300);
  ok((await marcDe(P2)).length === 0 && /Cliente Fictício Beta/.test(await E.page.$eval('#agPor', (x) => x.innerText)), '17: sem rede nada se gravou e o pedido continua em «Por marcar»');
  await E.page.click('#agEscolha button:has-text("Cancelar")');
  ok(await E.page.$eval('#agEscolha', (x) => x.hidden) && (await E.page.$$('#agSemana .ag-vaga')).length === 0, '17: «Cancelar» tira a escolha e as vagas');

  // O técnico vê a agenda, mas não arrasta.
  await reler(T.page);
  await T.page.evaluate(() => { location.hash = '#agenda'; });
  await agenda(T.page);
  await semanaDe(T.page, D17);
  const cartaoT = await ateQue(() => T.page.$(cartao).then((x) => !!x), 6000);
  ok(cartaoT && (await T.page.$$('#agPor .ag-pega, #agSemana .ag-pega')).length === 0, '17: o técnico vê a marcação, sem pegas de arrastar');
  if (cartaoT) {
    const a = await centro(T.page, cartao);
    await T.page.mouse.move(a.x, a.y); await T.page.mouse.down(); await T.page.mouse.move(a.x + 40, a.y + 30, { steps: 6 });
    await espera(500);
    ok((await T.page.$$('#agSemana .ag-vaga')).length === 0, '17: arrastar a marcação como técnico não mostra vagas');
    await T.page.mouse.up();
    await espera(400);
    ok(await T.page.$('#agConfirma') === null && (await marcDe(P1))[0].i === Date.parse(ini17b) / 1000, '17: nem muda nada');
  }
  ok(await T.page.$eval('#agLegenda', (x) => x.offsetParent !== null), '17: o técnico também vê a legenda');

  // iPad (toque): a alternativa por toques e o arrastar com o dedo.
  const I = await aparelho({ largura: 1024, altura: 768, tatil: true, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const IP = await abre(I);
  await entra(IP, CONTAS.escritorio);
  await IP.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await IP.waitForLoadState('networkidle');
  await agenda(IP);
  // Um dia depois de hoje, como vagaLivre pede: num pedido urgente a primeira sugestão pode ser para hoje, e na véspera de um feriado
  // ou à sexta-feira a semana de hoje já não tem mais nenhum dia (31/12/2026).
  const DB17 = (await bd.json(`select to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD') as dia from public.agenda_sugerir('${P2}', 60, null)
    where (inicio at time zone 'Europe/Lisbon')::date > '${hojeLx()}'::date order by inicio limit 1`))[0].dia;
  await semanaDe(IP, DB17);
  await IP.waitForSelector(pegaBeta, { timeout: 6000 });
  await IP.tap(pegaBeta);
  const esc = await IP.waitForSelector('#agEscolha:not([hidden])', { timeout: 4000 }).then(() => IP.$eval('#agEscolha', (x) => x.innerText), () => null);
  ok(esc && /Cliente Fictício Beta/.test(esc) && /90 min/.test(esc), '17: no iPad, tocar na pega escolhe o pedido e diz a duração (reparação, 90 min)', esc);
  await IP.waitForSelector('#agSemana .ag-vaga.sug', { timeout: 5000 }).catch(() => null);
  const alvos = await IP.$$eval('#agSemana .ag-vaga:not(.indisp), #agPor .ag-pega', (xs) => xs.map((x) => { const b = x.getBoundingClientRect(); return Math.min(b.width, b.height); }));
  ok(alvos.length > 2 && alvos.every((m) => m >= 44), '17: no iPad, as vagas e as pegas têm 44 px ou mais', alvos);
  const iniT = await vagaLivre(IP, '.sug');
  ok(!!iniT, '17: escolhido o pedido, as vagas sugeridas ficam destacadas');
  if (iniT) await IP.tap(vagaSel(iniT));
  const txtT = await confirmaTxt(IP);
  ok(txtT && /Cliente Fictício Beta/.test(txtT) && /90 min/.test(txtT) && txtT.includes(hm(iniT || 0)), '17: tocar na vaga abre a mesma confirmação', txtT);
  const okBox = await IP.$eval('#agc-ok', (x) => { const b = x.getBoundingClientRect(); return [b.width, b.height]; }).catch(() => [0, 0]);
  ok(okBox[0] >= 44 && okBox[1] >= 44, '17: os botões da confirmação têm 44 px ou mais', okBox);
  if (txtT) await IP.tap('#agc-ok');
  const mT = await ateQue(async () => { const r = await marcDe(P2); return r.length ? r : null; }, 6000);
  ok(mT && mT[0].i === Date.parse(iniT) / 1000 && mT[0].dur === 90 && mT[0].tecs.join() === TEC, '17: a alternativa por toques marca a reparação na vaga escolhida (90 min)', mT);
  ok(await ateQue(async () => (await estadoDe(P2)) === 'visita_marcada', 5000), '17: e o pedido passa a «Visita marcada»');
  // Arrastar com o dedo: a marcação para outra hora.
  const cartaoB = `#agSemana .ag-c[data-id="${mT ? mT[0].id : 0}"] .ag-pega`;
  await ateQue(() => IP.$(`#agSemana .ag-c[data-id="${mT ? mT[0].id : 0}"] .ag-cb`).then((x) => !!x), 6000);
  ok(await IP.$(cartaoB) === null, '17: no iPad, o cartão por escolher não mostra a pega (fica compacto)');
  await IP.tap(`#agSemana .ag-c[data-id="${mT ? mT[0].id : 0}"] .ag-cb`);
  ok(await ateQue(() => IP.$(cartaoB).then((x) => !!x), 6000), '17: no iPad, tocar no cartão mostra a pega de arrastar');
  const pegaB = await IP.$eval(cartaoB, (x) => { const b = x.getBoundingClientRect(); return [b.width, b.height]; }).catch(() => [0, 0]);
  ok(pegaB[0] >= 44 && pegaB[1] >= 44, '17: a pega do cartão tem 44 px ou mais', pegaB);
  let iniT2 = null;
  await arrastaToque(IP, cartaoB, async () => { iniT2 = await vagaLivre(IP, '', [iniT]); return iniT2 ? vagaSel(iniT2) : null; });
  const txtT2 = await confirmaTxt(IP);
  ok(txtT2 && /Mudar/.test(txtT2) && txtT2.includes(hm(iniT2 || 0)), '17: arrastar com o dedo abre a confirmação da mudança', txtT2);
  if (txtT2) await IP.tap('#agc-ok');
  ok(await ateQue(async () => { const r = await marcDe(P2); return r.length === 1 && r[0].i === Date.parse(iniT2) / 1000 && r[0].dur === 90; }, 6000), '17: e remarca a reparação, com a mesma duração', await marcDe(P2));
  // Arrastar com o dedo: um pedido de «Por marcar» para uma vaga.
  await bd.sql(`delete from public.marcacoes where pedido_id = '${P1}'`);
  await poeEstado(P1, 'visita_por_marcar');
  await IP.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await espera(900);
  await IP.waitForSelector(pegaAlfa, { timeout: 6000 });
  let iniT3 = null;
  await arrastaToque(IP, pegaAlfa, async () => { iniT3 = await vagaLivre(IP); return iniT3 ? vagaSel(iniT3) : null; });
  const txtT3 = await confirmaTxt(IP);
  ok(txtT3 && /Cliente Fictício Alfa/.test(txtT3) && /Marcar/.test(txtT3), '17: arrastar com o dedo um pedido por marcar abre a confirmação', txtT3);
  if (txtT3) await IP.tap('#agc-ok');
  ok(await ateQue(async () => { const r = await marcDe(P1); return r.length === 1 && r[0].i === Date.parse(iniT3) / 1000 && r[0].dur === 60; }, 6000), '17: e marca a visita', await marcDe(P1));
  ok(I.erros.length === 0, '17: iPad sem erros de JavaScript', I.erros);
  await I.close();

  // ---------- 18. A agenda diz em que dia se está (pedido do dono, 07/12/2026) ----------
  // Com o relógio parado numa segunda-feira (6 de março de 2028, sem feriados nas semanas à volta): o cabeçalho diz a
  // semana com datas por extenso, cada coluna tem o dia da semana e a data com «hoje» destacado, as setas e «Hoje»
  // mudam a semana, o campo de data salta para a semana certa (também por cima do fim do ano) e, no telemóvel, a vista
  // de um dia diz o dia por extenso. Em 1366x768 e no iPad (1024x768) nada fica cortado nem tem barra horizontal.
  const validadeAntes = stub.validade;
  stub.validade = 800 * 86400; // o relógio do browser fica em 2028: a sessão não pode expirar por isso
  async function agendaComRelogio(largura, altura, tatil, conta = CONTAS.escritorio) {
    const c = await aparelho({ largura, altura, tatil, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
    await c.clock.setFixedTime(new Date('2028-03-06T10:00:00Z'));
    const pg = await abre(c);
    await entra(pg, conta);
    await pg.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
    await pg.waitForLoadState('networkidle');
    await pg.evaluate(() => { location.hash = '#agenda'; });
    await pg.waitForSelector(largura > 640 ? '#agSemana .ag-grid' : '#agDia .ag-dnav', { state: 'visible', timeout: 5000 });
    await espera(300);
    return { c, pg };
  }
  const semTxt = (pg) => pg.$eval('#agSemTxt', (x) => x.textContent.trim());
  const colsAg = (pg) => pg.$$eval('#agSemana .ag-th[data-dia]', (xs) => xs.map((x) => ({ dia: x.getAttribute('data-dia'), t: x.textContent.replace(/\s+/g, ' ').trim(), hoje: x.classList.contains('hoje'), atual: x.getAttribute('aria-current') })));
  for (const [largura, altura, tatil, nome] of [[1366, 768, false, '1366x768'], [1024, 768, true, 'iPad 1024x768']]) {
    const A = await agendaComRelogio(largura, altura, tatil);
    ok(await semTxt(A.pg) === 'Semana de 6 a 10 de março de 2028', `18: ${nome}: o cabeçalho diz «Semana de 6 a 10 de março de 2028»`, await semTxt(A.pg));
    const col = await colsAg(A.pg);
    ok(col.map((x) => x.t.replace(/ ?hoje$/, '')).join('|') === 'seg 06/03|ter 07/03|qua 08/03|qui 09/03|sex 10/03', `18: ${nome}: cada coluna tem o dia da semana e a data`, col);
    ok(col.filter((x) => x.hoje).length === 1 && col[0].hoje && col[0].atual === 'date' && /hoje/.test(col[0].t), `18: ${nome}: só o dia de hoje está destacado (com «hoje» em texto)`, col);
    ok(await A.pg.$eval('#agHoje', (x) => x.textContent.trim()) === 'Hoje', `18: ${nome}: o botão diz «Hoje»`);
    const m = await A.pg.evaluate(() => ({ larg: document.documentElement.scrollWidth, janela: window.innerWidth,
      cab: (() => { const x = document.getElementById('agSemTxt'); return x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().right <= window.innerWidth; })(),
      alvos: ['agPrev', 'agHoje', 'agNext', 'agData'].map((i) => { const b = document.getElementById(i).getBoundingClientRect(); return Math.min(b.width, b.height); }),
      fonte: parseFloat(getComputedStyle(document.getElementById('agData')).fontSize) }));
    ok(m.larg <= m.janela && m.cab, `18: ${nome}: o cabeçalho da semana não fica cortado e a página não tem barra horizontal`, m);
    ok(m.alvos.every((v) => v >= 44) && m.fonte >= 16, `18: ${nome}: as setas, «Hoje» e o campo de data têm 44 px e 16 px`, m);
    await A.pg.click('#agPrev');
    ok(await semTxt(A.pg) === 'Semana de 28 de fevereiro a 3 de março de 2028', `18: ${nome}: a seta «semana anterior» passa para 28 de fevereiro a 3 de março`, await semTxt(A.pg));
    ok(!(await colsAg(A.pg)).some((x) => x.hoje), `18: ${nome}: noutra semana nenhum dia está destacado`);
    await A.pg.click('#agNext'); await A.pg.click('#agNext');
    ok(await semTxt(A.pg) === 'Semana de 13 a 17 de março de 2028', `18: ${nome}: duas vezes «semana seguinte» chega a 13 a 17 de março`, await semTxt(A.pg));
    await A.pg.click('#agHoje');
    ok(await semTxt(A.pg) === 'Semana de 6 a 10 de março de 2028' && (await colsAg(A.pg))[0].hoje, `18: ${nome}: «Hoje» volta à semana de hoje`, await semTxt(A.pg));
    await A.pg.fill('#agData', '2028-04-19');
    ok(await semTxt(A.pg) === 'Semana de 17 a 21 de abril de 2028' && (await colsAg(A.pg))[2].dia === '2028-04-19', `18: ${nome}: o campo de data salta para a semana do dia 19 de abril`, await semTxt(A.pg));
    await A.pg.fill('#agData', '2030-01-02');
    ok(await semTxt(A.pg) === 'Semana de 31 de dezembro de 2029 a 4 de janeiro de 2030', `18: ${nome}: por cima do fim do ano o cabeçalho leva os dois anos`, await semTxt(A.pg));
    ok(await A.pg.$eval('#agData', (x) => x.value) === '2030-01-02', `18: ${nome}: e o campo continua com o dia escolhido`);
    ok(!/[\u2013\u2014]/.test(await semTxt(A.pg)), `18: ${nome}: o cabeçalho não leva travessões`);
    ok(A.c.erros.length === 0, `18: ${nome}: sem erros de JavaScript`, A.c.erros);
    await A.c.close();
  }
  {
    // Telemóvel: a vista de um dia, com a data por extenso no cimo, «Hoje» e o campo de data.
    const M = await agendaComRelogio(390, 844, true);
    ok(await M.pg.$eval('#agDia', (x) => x.offsetParent !== null) && await M.pg.$eval('#agSemana', (x) => x.offsetParent === null), '18: telemóvel: vê-se o dia, não a grelha da semana');
    ok(await M.pg.$eval('#agDiaTxt', (x) => x.textContent.trim()) === 'Hoje, segunda-feira, 6 de março de 2028', '18: telemóvel: o cimo diz «Hoje, segunda-feira, 6 de março de 2028»', await M.pg.$eval('#agDiaTxt', (x) => x.textContent));
    await M.pg.click('#agDia [aria-label="Dia seguinte"]');
    ok(await M.pg.$eval('#agDiaTxt', (x) => x.textContent.trim()) === 'terça-feira, 7 de março de 2028', '18: telemóvel: o dia seguinte diz «terça-feira, 7 de março de 2028»');
    await M.pg.fill('#agDiaData', '2028-03-15');
    ok(await M.pg.$eval('#agDiaTxt', (x) => x.textContent.trim()) === 'quarta-feira, 15 de março de 2028', '18: telemóvel: o campo de data salta para o dia 15 de março');
    await M.pg.click('#agDiaHoje');
    ok(await M.pg.$eval('#agDiaTxt', (x) => x.textContent.trim()) === 'Hoje, segunda-feira, 6 de março de 2028', '18: telemóvel: «Hoje» volta ao dia de hoje');
    const mm = await M.pg.evaluate(() => ({ larg: document.documentElement.scrollWidth, janela: window.innerWidth,
      alvos: ['agDiaHoje', 'agDiaData'].map((i) => { const b = document.getElementById(i).getBoundingClientRect(); return Math.min(b.width, b.height); }) }));
    ok(mm.larg <= mm.janela && mm.alvos.every((v) => v >= 44), '18: telemóvel: sem barra horizontal e com alvos de 44 px', mm);
    ok(M.c.erros.length === 0, '18: telemóvel: sem erros de JavaScript', M.c.erros);
    await M.c.close();
  }
  stub.validade = validadeAntes;

  const erros = E.ctx.erros.concat(T.ctx.erros), consola = E.ctx.consola.concat(T.ctx.consola);
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  // Os pedidos que caíram de propósito (rede cortada, a tabela em falta) aparecem na consola como falhas de recurso.
  const consola2 = consola.filter((m) => !/net::ERR_(INTERNET_DISCONNECTED|BLOCKED_BY_CLIENT|FAILED)|Failed to load resource/.test(m));
  ok(consola2.length === 0, 'sem erros na consola além dos que se provocaram', consola2);
  await fim();
} catch (e) { await rebentou(e); }
