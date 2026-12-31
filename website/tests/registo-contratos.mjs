/* Registo: contratos de manutenção e as visitas do ano (tarefa 3.2). Dados INVENTADOS, criados pela própria suite (a
   semente fica igual: registo-papeis conta 6 pedidos). Anos fixos (2027, 2028) nas contas de datas, para nada depender do
   relógio; onde a regra depende do dia de hoje, o relógio do motor fixa-se com «mdm.agora» (seguimentos.sql).

   A) Base de dados (contratos.sql), sem browser:
   - ct_datas: o ritmo ancorado no mês de início, os meses preferidos, a semana preferida, o primeiro dia útil, o início e
     o fim do contrato;
   - contrato_gerar: correr duas vezes não duplica; mudar de 2 para 4 visitas por ano junta as que faltam; de 4 para 2 as
     que sobram ficam «retirada» (nada se apaga); uma visita já com pedido nunca muda; os meses que já acabaram saltam-se;
   - contrato_visita_pedido: um só pedido por visita, com o número seguinte do ano, origem «contrato», sem valor e sem
     seguimentos (nem depois da tarefa diária: não fica «perdido por silêncio»);
   - o estado de cada visita (por marcar, marcada, feita) e a cobertura do mês (contratos_cobertura);
   - quem chega a quê: escritório e chefe leem e escrevem; o técnico não vê contratos nem visitas e não corre as funções;
     anon é recusado pelo privilégio (42501), não só pela RLS; um contrato com preço é recusado pela base de dados;
   - contratos.sql e seguimentos.sql podem correr outra vez sem perder linhas.
   B) Página (Chromium, stub do Supabase), mais abaixo.
   Uso: node website/tests/registo-contratos.mjs (ou website/tests/registo/correr.sh). */
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, CONTAS, W, bd, listasDeHoje } from './registo/comum.mjs';

const EMAILS = { chefe: CONTAS.chefe.email, escritorio: CONTAS.escritorio.email, tecnico: CONTAS.tecnico.email };
const ANON = ['anon', { role: 'anon' }];
const equipa = (papel) => ['authenticated', { role: 'authenticated', email: EMAILS[papel] }];
const como = (papel, claims, q, agora) => bd.sql(`begin; set local role ${papel}; set local request.jwt.claims to '${JSON.stringify(claims)}';${agora ? ` set local mdm.agora to '${agora}';` : ''} ${q}; commit;`);
async function recusado(quem, q) { try { await como(...quem, q); return null; } catch (e) { return e.code; } }
const um = async (q) => (await bd.sql(q)).trim();
const datas = async (q) => (await bd.json(q)).map((x) => x.data_alvo).join(' ');

// Fichas de clientes inventadas (o contrato pede uma ficha: chave estrangeira para clientes).
const FICHAS = `insert into public.clientes (id, dados) values
  ('cliente ficticio omega', '{"nome":"Cliente Fictício Ómega","telefone":"900 000 007","email":"omega@registo-teste.invalid","contacto":"Contacto Ómega","morada":"Rua Inventada 7, 1000-007 Lisboa","dono":"Escritório Teste","equipamentos":[{"tipo":"Split","marca":"Marca Inventada","modelo":"Modelo A","local":"sala"},{"tipo":"Split","marca":"Marca Inventada","modelo":"Modelo B","local":"quarto"}]}'),
  ('cliente ficticio psi', '{"nome":"Cliente Fictício Psi","telefone":"900 000 008","morada":"Rua Inventada 8, 1000-008 Lisboa"}'),
  ('cliente ficticio chi', '{"nome":"Cliente Fictício Chi","telefone":"900 000 006","morada":"Rua Inventada 6, 1000-006 Lisboa"}')
  on conflict (id) do nothing`;
const contrato = (id, cliente, dados) => `insert into public.contratos (id, cliente_id, dados) values ('${id}', '${cliente}', '${JSON.stringify(dados)}'::jsonb)`;
const DESDE = `date '2027-01-01'`;

async function parteBd() {
  // ---------- ct_datas ----------
  ok(await datas(`select data_alvo from public.ct_datas(date '2027-01-01', null, true, 4, null, null, 2027) order by n`) === '2027-01-04 2027-04-01 2027-07-01 2027-10-01',
    'ct_datas: 4 por ano desde 1 de janeiro dá janeiro, abril, julho e outubro, no primeiro dia útil (1/1 é feriado, 2 e 3 fim de semana)',
    await bd.json(`select * from public.ct_datas(date '2027-01-01', null, true, 4, null, null, 2027)`));
  ok(await datas(`select data_alvo from public.ct_datas(date '2027-01-01', null, true, 2, '{5,11}', null, 2027) order by n`) === '2027-05-03 2027-11-02',
    'ct_datas: 2 por ano com os meses preferidos maio e novembro (1/11 é feriado)', await bd.json(`select * from public.ct_datas(date '2027-01-01', null, true, 2, '{5,11}', null, 2027)`));
  const doze = await bd.json(`select n, data_alvo, janela_fim from public.ct_datas(date '2027-01-01', null, true, 12, null, null, 2027) order by n`);
  ok(doze.length === 12 && new Set(doze.map((x) => x.data_alvo.slice(5, 7))).size === 12 && doze.every((x, i) => x.n === i + 1), 'ct_datas: 12 por ano dá uma data por mês, n de 1 a 12', doze);
  const jun27 = await bd.json(`select n, data_alvo from public.ct_datas(date '2027-06-10', null, true, 4, null, null, 2027) order by n`);
  ok(jun27.map((x) => x.data_alvo.slice(5, 7)).join(' ') === '06 09 12' && jun27[0].data_alvo === '2027-06-11' && jun27.map((x) => x.n).join(',') === '2,3,4',
    'ct_datas: começo a 10/06/2027 (feriado) com 4 por ano dá junho (a partir de 11/06), setembro e dezembro, numerados 2, 3 e 4 no ano', jun27);
  const jun28 = await bd.json(`select n, data_alvo from public.ct_datas(date '2027-06-10', null, true, 4, null, null, 2028) order by n`);
  ok(jun28.map((x) => x.data_alvo.slice(5, 7)).join(' ') === '03 06 09 12', 'ct_datas: em 2028 o mesmo contrato dá março, junho, setembro e dezembro (o ritmo continua)', jun28);
  ok((await bd.json(`select * from public.ct_datas(date '2027-06-10', date '2027-08-31', false, 4, null, null, 2027)`)).length === 1,
    'ct_datas: um contrato que acaba a 31/08/2027, sem renovação, só dá junho');
  ok((await bd.json(`select * from public.ct_datas(date '2027-06-10', date '2027-08-31', true, 4, null, null, 2028)`)).length === 4,
    'ct_datas: com renovação todos os anos o fim não corta');
  const sem = await bd.json(`select data_alvo, janela_fim from public.ct_datas(date '2027-01-01', null, true, 1, '{3}', 3, 2027)`);
  ok(sem.length === 1 && sem[0].data_alvo >= '2027-03-15' && sem[0].janela_fim === '2027-03-21', 'ct_datas: a semana preferida (3.ª de março) dá uma data dentro dessa semana', sem);
  ok((await bd.json(`select * from public.ct_datas(date '2027-01-01', null, true, 5, null, null, 2027)`)).length === 0, 'ct_datas: 5 visitas por ano não é um ritmo aceite (1, 2, 3, 4, 6 ou 12)');
  // Menos meses preferidos do que visitas: nenhuma visita se perde (cada mês preferido toma o lugar do mês do ritmo mais perto).
  ok(await datas(`select data_alvo from public.ct_datas(date '2027-01-01', null, true, 2, '{7}', null, 2027) order by data_alvo`) === '2027-01-04 2027-07-01',
    'ct_datas: 2 por ano com só julho preferido dá 2 visitas (janeiro e julho)', await bd.json(`select * from public.ct_datas(date '2027-01-01', null, true, 2, '{7}', null, 2027)`));
  const q410 = await bd.json(`select data_alvo from public.ct_datas(date '2027-01-01', null, true, 4, '{4,10}', null, 2027) order by data_alvo`);
  ok(q410.length === 4 && q410.some((x) => x.data_alvo.slice(5, 7) === '04') && q410.some((x) => x.data_alvo.slice(5, 7) === '10'),
    'ct_datas: 4 por ano com abril e outubro preferidos dá 4 visitas, com abril e outubro', q410);
  // Todos os ritmos, com vários padrões de meses preferidos e um início em cada mês do ano anterior: tantas datas como
  // visitas, uma por mês, e a data alvo dentro da janela.
  const perdas = await bd.json(`select v, s, m::text as meses, k.n, k.meses_distintos, k.fora
    from unnest('{1,2,3,4,6,12}'::int[]) v cross join generate_series(1, 12) s
    cross join (values ('{}'::int[]), ('{7}'), ('{4}'), ('{1}'), ('{12}'), ('{4,10}'), ('{6,7}'), ('{1,2,3}'), ('{5,11}'), ('{2,4,6,8,10}'), ('{1,2,3,4,5,6,7,8,9,10,11,12}')) p(m)
    cross join lateral (select count(*) as n, count(distinct extract(month from x.data_alvo)) as meses_distintos,
                               count(*) filter (where x.data_alvo > x.janela_fim or date_trunc('month', x.data_alvo) <> date_trunc('month', x.janela_fim)) as fora
                          from public.ct_datas(make_date(2026, s, 15), null, true, v, m, null, 2027) x) k
    where k.n <> v or k.meses_distintos <> v or k.fora > 0`);
  ok(perdas.length === 0, 'ct_datas: em todos os ritmos e meses preferidos, tantas visitas como visitasAno, uma por mês', perdas.slice(0, 10));
  // A data alvo nunca passa para fora da janela: começar num sábado 31 não dá duas visitas em agosto.
  const sab = await bd.json(`select n, data_alvo, janela_fim from public.ct_datas(date '2027-07-31', null, true, 12, null, null, 2027) order by data_alvo`);
  ok(sab.length === 5 && sab[0].data_alvo === '2027-08-02' && new Set(sab.map((x) => x.data_alvo.slice(0, 7))).size === 5 && sab.every((x) => x.data_alvo <= x.janela_fim),
    'ct_datas: a começar num sábado 31/07/2027 (sem dia útil em julho), a primeira visita é a de agosto e há só uma por mês', sab);
  ok((await bd.json(`select * from public.ct_datas(date '2028-12-30', null, true, 1, null, null, 2028)`)).length === 0
    && (await datas(`select data_alvo from public.ct_datas(date '2028-12-30', null, true, 1, null, null, 2029)`)) === '2029-12-03',
    'ct_datas: a começar no sábado 30/12/2028, 2028 não tem visita (nem passa para janeiro) e 2029 tem a de dezembro');

  // ---------- contratos e contrato_gerar ----------
  await bd.sql(FICHAS);
  ok(await recusado(equipa('escritorio'), contrato('CTOMEGA', 'cliente ficticio omega', { inicio: '2027-01-01', renovaAnual: true, visitasAno: 2, tipo: 'manutencao',
    equipamentos: [{ tipo: 'Split', marca: 'Marca Inventada', modelo: 'Modelo A', local: 'sala' }, { tipo: 'Split', marca: 'Marca Inventada', modelo: 'Modelo B', local: 'quarto' }],
    locais: 'sala e quarto', nota: 'Contrato inventado de teste', ativo: true })) === null, 'o escritório cria um contrato');
  ok(await recusado(equipa('chefe'), `update public.contratos set dados = dados || '{"nota":"Nota do chefe"}', versao = versao + 1 where id = 'CTOMEGA'`) === null, 'o chefe muda um contrato');
  ok(await recusado(['postgres', {}], `select public.contrato_gerar('CTOMEGA', 2027, ${DESDE})`) === '42501', 'contrato_gerar: sem sessão do escritório é recusado');
  const g1 = JSON.parse((await como(...equipa('escritorio'), `select public.contrato_gerar('CTOMEGA', 2027, ${DESDE})`)).trim());
  const g1e = JSON.parse((await como(...equipa('escritorio'), `select public.contrato_gerar('CTOMEGA', 2027, ${DESDE})`)).trim());
  ok(g1 && g1.criadas === 2, 'contrato_gerar: 2 por ano cria 2 visitas', g1);
  ok(g1e.criadas === 0, 'contrato_gerar: a segunda vez não cria nada (criadas 0)', g1e);
  const ids1 = (await bd.json(`select id from public.contrato_visitas where contrato_id = 'CTOMEGA' order by id`)).map((x) => x.id).join(',');
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTOMEGA', 2027, ${DESDE})`);
  ok((await bd.json(`select id from public.contrato_visitas where contrato_id = 'CTOMEGA' order by id`)).map((x) => x.id).join(',') === ids1, 'contrato_gerar: correr outra vez deixa as mesmas linhas, com os mesmos ids');

  // Uma visita com pedido (a de julho) e depois 4 por ano: junta as que faltam e não mexe na que tem pedido.
  const vJul = await um(`select id from public.contrato_visitas where contrato_id = 'CTOMEGA' and ano = 2027 and n = 2`);
  const antesPed = Number(await um(`select coalesce(max((regexp_match(id, '^PED(\\d{4})_(\\d{4})$'))[1]::int), 0) from public.pedidos where id ~ ('^PED\\d{4}_' || extract(year from (now() at time zone 'Europe/Lisbon'))::int || '$')`));
  const ped1 = (await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${vJul})`)).trim();
  const ped1b = (await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${vJul})`)).trim();
  ok(/^PED\d{4}_\d{4}$/.test(ped1) && Number(ped1.slice(3, 7)) === antesPed + 1, 'contrato_visita_pedido: cria o pedido com o número seguinte do ano', { ped1, antesPed });
  ok(ped1b === ped1, 'contrato_visita_pedido: a segunda vez devolve o mesmo pedido', { ped1, ped1b });
  const pd = (await bd.json(`select dados from public.pedidos where id = '${ped1}'`))[0].dados;
  ok(pd.origem === 'contrato' && pd.tipo === 'manutencao' && pd.estado === 'visita_por_marcar' && pd.valor == null && pd.unidades === 2 && pd.cliente === 'Cliente Fictício Ómega'
    && pd.contrato && pd.contrato.id === 'CTOMEGA' && pd.contrato.n === 2 && pd.contrato.de === 2 && /visita 2 de 2/.test(pd.descricao) && pd.dono && pd.proximaAcao,
    'o pedido do contrato: manutenção, origem «contrato», visita por marcar, sem valor, com dono, ação e a visita n de k', pd);
  ok(!/valor|pre[çc]o|€/i.test(JSON.stringify(pd.contrato)) && !/€/.test(pd.descricao || ''), 'o pedido do contrato não leva preços', pd.contrato);
  ok(Number(await um(`select count(*) from public.seguimentos where pedido_id = '${ped1}'`)) === 0, 'o pedido do contrato não tem seguimentos (sem primeiro contacto automático)');
  ok(Number(await um(`select count(*) from public.eventos where pedido_id = '${ped1}'`)) >= 1, 'o pedido do contrato fica nos eventos');

  await bd.sql(`update public.contratos set dados = jsonb_set(dados, '{visitasAno}', '4'), versao = versao + 1 where id = 'CTOMEGA'`);
  const g2 = JSON.parse((await como(...equipa('escritorio'), `select public.contrato_gerar('CTOMEGA', 2027, ${DESDE})`)).trim());
  const l2 = await bd.json(`select n, data_alvo, estado, pedido_id from public.contrato_visitas where contrato_id = 'CTOMEGA' and ano = 2027 order by n`);
  ok(l2.length === 4 && l2.every((x) => x.estado === 'prevista'), 'de 2 para 4 por ano: ficam 4 visitas', { g2, l2 });
  ok(l2[1].pedido_id === ped1 && l2[1].data_alvo === '2027-07-01', 'de 2 para 4 por ano: a visita com pedido não muda', l2[1]);
  ok(l2.map((x) => x.data_alvo.slice(5, 7)).sort().join(' ') === '01 04 07 10' && l2.filter((x) => x.data_alvo.slice(5, 7) === '07').length === 1,
    'de 2 para 4 por ano: os meses são os do plano (janeiro, abril, julho, outubro), sem julho duas vezes', l2);
  const cobJul = (await bd.json(`select * from public.contratos_cobertura(date '2027-07-01')`))[0];
  ok(cobJul.devidas === 1, 'de 2 para 4 por ano: julho conta uma só visita devida', cobJul);
  const cobAbr = (await bd.json(`select * from public.contratos_cobertura(date '2027-04-01')`))[0];
  ok(cobAbr.devidas === 1, 'de 2 para 4 por ano: abril passa a ter a sua visita devida', cobAbr);
  await bd.sql(`update public.contratos set dados = jsonb_set(dados, '{visitasAno}', '1'), versao = versao + 1 where id = 'CTOMEGA'`);
  const totAntes = Number(await um(`select count(*) from public.contrato_visitas`));
  const g3 = JSON.parse((await como(...equipa('escritorio'), `select public.contrato_gerar('CTOMEGA', 2027, ${DESDE})`)).trim());
  const l3 = await bd.json(`select n, estado, pedido_id from public.contrato_visitas where contrato_id = 'CTOMEGA' and ano = 2027 order by n`);
  ok(Number(await um(`select count(*) from public.contrato_visitas`)) === totAntes && g3.retiradas === 2, 'de 4 para 1 por ano: nada se apaga e as que sobram sem pedido ficam «retirada»', { g3, l3 });
  ok(l3[0].estado === 'prevista' && l3[1].estado === 'prevista' && l3[1].pedido_id === ped1 && l3[2].estado === 'retirada' && l3[3].estado === 'retirada',
    'de 4 para 1 por ano: a visita com pedido continua prevista', l3);
  await bd.sql(`update public.contratos set dados = jsonb_set(dados, '{visitasAno}', '4'), versao = versao + 1 where id = 'CTOMEGA'`);
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTOMEGA', 2027, ${DESDE})`);
  ok((await bd.json(`select estado from public.contrato_visitas where contrato_id = 'CTOMEGA' and ano = 2027 and estado = 'prevista'`)).length === 4, 'de volta a 4 por ano: as retiradas voltam a previstas');

  // Os meses que já acabaram saltam-se no ano corrente (relógio do motor a 15/03/2027), e n continua o do ano inteiro.
  await bd.sql(contrato('CTPSI', 'cliente ficticio psi', { inicio: '2027-01-01', renovaAnual: true, visitasAno: 12, tipo: 'manutencao', ativo: true }));
  const g4 = JSON.parse((await como(...equipa('escritorio'), `select public.contrato_gerar('CTPSI', 2027)`, '2027-03-15T10:00:00Z')).trim());
  const n4 = (await bd.json(`select n from public.contrato_visitas where contrato_id = 'CTPSI' order by n`)).map((x) => x.n);
  ok(g4.criadas === 10 && n4[0] === 3 && n4[n4.length - 1] === 12, 'no ano corrente, «Gerar» salta os meses que já acabaram (de março a dezembro, n de 3 a 12)', { g4, n4 });
  const g5 = JSON.parse((await como(...equipa('escritorio'), `select public.contrato_gerar('CTPSI', 2027, ${DESDE})`, '2027-03-15T10:00:00Z')).trim());
  ok(g5.criadas === 2 && Number(await um(`select count(*) from public.contrato_visitas where contrato_id = 'CTPSI'`)) === 12, 'com «incluir os meses que já passaram» juntam-se janeiro e fevereiro', g5);

  // ---------- estados das visitas ----------
  const tec = await um(`select id from public.tecnicos limit 1`);
  const vOut = await um(`select id from public.contrato_visitas where contrato_id = 'CTOMEGA' and ano = 2027 and n = 4`);
  const estadoDe = async (v) => (await bd.json(`select estado_visita from public.v_contrato_visitas where id = ${v}`))[0].estado_visita;
  ok(await estadoDe(vOut) === 'por_marcar', 'uma visita sem pedido está «por_marcar»');
  const ped2 = (await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${vOut})`)).trim();
  ok(await estadoDe(vOut) === 'por_marcar', 'com pedido e sem marcação continua «por_marcar»');
  const marc = (await como(...equipa('escritorio'), `select public.agenda_marcar('${ped2}', 'manutencao', array['${tec}']::uuid[], timestamptz '2027-10-04 09:00+01', timestamptz '2027-10-04 10:30+01')`)).trim();
  ok(await estadoDe(vOut) === 'marcada', 'depois de agenda_marcar fica «marcada»');
  const vv = (await bd.json(`select tecnicos, marcacao_inicio from public.v_contrato_visitas where id = ${vOut}`))[0];
  ok(vv.tecnicos && vv.tecnicos.includes('Técnico Teste') && vv.marcacao_inicio, 'a vista dá a marcação e o técnico', vv);
  await como(...equipa('escritorio'), `select public.agenda_estado(${marc}, 'feita')`);
  ok(await estadoDe(vOut) === 'feita', 'depois de agenda_estado(feita) fica «feita»');
  const vAbr = await um(`select id from public.contrato_visitas where contrato_id = 'CTOMEGA' and ano = 2027 and n = 2`);
  await bd.sql(`update public.pedidos set dados = dados || '{"estado":"perdido","motivo":"Sem fatura (garantia ou contrato)"}' where id = '${ped1}'`);
  ok(await estadoDe(vAbr) === 'feita', 'pedido fechado «sem fatura (garantia ou contrato)» conta como «feita»');
  ok((await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${vAbr})`)).trim() === ped1, 'e «Marcar» outra vez devolve esse mesmo pedido');
  await bd.sql(`update public.pedidos set dados = dados || '{"estado":"perdido","motivo":"Desistiu ou adiou"}' where id = '${ped1}'`);
  ok(await estadoDe(vAbr) === 'por_marcar', 'pedido perdido por outra razão: a visita volta a «por_marcar»');
  const ped3 = (await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${vAbr})`)).trim();
  ok(ped3 !== ped1 && /^PED\d{4}_\d{4}$/.test(ped3), 'e o «Marcar» seguinte cria um pedido novo', { ped1, ped3 });

  // A tarefa diária, 30 dias depois, não dá o pedido do contrato por perdido nem lhe prepara mensagens.
  await bd.sql(`select public.seg_diario(public.seg_hoje() + 30)`);
  ok(Number(await um(`select count(*) from public.seguimentos where pedido_id in ('${ped2}', '${ped3}')`)) === 0, 'depois da tarefa diária (+30 dias), os pedidos do contrato continuam sem seguimentos');
  ok((await bd.json(`select dados ->> 'estado' as e from public.pedidos where id = '${ped3}'`))[0].e === 'visita_por_marcar', 'e continuam «visita por marcar», não «perdido por silêncio»');
  ok((await bd.json(`select public.seg_sequencia_de('{"estado":"novo"}'::jsonb) as s`))[0].s === 'A', 'um pedido normal em «novo» continua com a sequência A');
  ok(await um(`select public.origem_canal('contrato')`) === 'contrato', 'origem_canal separa os pedidos de contrato');

  // ---------- cobertura de um mês fixo: 3 devidas, 1 marcada, 1 feita ----------
  await bd.sql(contrato('CTCHI', 'cliente ficticio chi', { inicio: '2027-01-01', renovaAnual: true, visitasAno: 12, tipo: 'manutencao', ativo: true }));
  await bd.sql(contrato('CTOMEGA2', 'cliente ficticio omega', { inicio: '2027-01-01', renovaAnual: true, visitasAno: 12, tipo: 'manutencao', ativo: true }));
  for (const c of ['CTCHI', 'CTOMEGA2']) await como(...equipa('escritorio'), `select public.contrato_gerar('${c}', 2027, ${DESDE})`);
  const maio = async (c) => um(`select id from public.contrato_visitas where contrato_id = '${c}' and ano = 2027 and n = 5`);
  const pChi = (await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${await maio('CTCHI')})`)).trim();
  await como(...equipa('escritorio'), `select public.agenda_marcar('${pChi}', 'manutencao', array['${tec}']::uuid[], timestamptz '2027-05-04 09:00+01', timestamptz '2027-05-04 10:00+01')`);
  const pOm = (await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${await maio('CTOMEGA2')})`)).trim();
  const mOm = (await como(...equipa('escritorio'), `select public.agenda_marcar('${pOm}', 'manutencao', array['${tec}']::uuid[], timestamptz '2027-05-05 09:00+01', timestamptz '2027-05-05 10:00+01')`)).trim();
  await como(...equipa('escritorio'), `select public.agenda_estado(${mOm}, 'feita')`);
  const cob = (await bd.json(`select * from public.contratos_cobertura(date '2027-05-01')`))[0];
  ok(cob && cob.devidas === 3 && cob.marcadas === 1 && cob.feitas === 1 && cob.por_marcar === 1, 'contratos_cobertura(maio 2027): 3 devidas, 1 marcada, 1 feita, 1 por marcar (2 de 3)', cob);
  // Atrasadas: janeiro a abril de Psi, Chi e Ómega 2 (12) e as de janeiro e abril do primeiro contrato do Ómega (2).
  ok(cob && cob.atrasadas === 14, 'contratos_cobertura: as visitas por marcar dos meses anteriores contam como atrasadas', cob);
  const cobE = (await como(...equipa('escritorio'), `select devidas from public.contratos_cobertura(date '2027-05-01')`)).trim();
  ok(cobE === '3', 'o escritório lê a cobertura', cobE);
  // Um contrato ativo sem as visitas geradas (um ano novo, antes de «Gerar») conta as visitas devidas, por gerar.
  await bd.sql(contrato('CTSIGMA', 'cliente ficticio chi', { inicio: '2027-01-01', renovaAnual: true, visitasAno: 12, tipo: 'manutencao', ativo: true }));
  const cobS = (await bd.json(`select * from public.contratos_cobertura(date '2027-05-01')`))[0];
  ok(cobS.devidas === 4 && cobS.por_marcar === 2 && cobS.sem_gerar === 1, 'contratos_cobertura: um contrato ainda sem visitas geradas conta como devida por marcar (sem_gerar)', cobS);
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTSIGMA', 2027, ${DESDE})`);
  ok((await bd.json(`select * from public.contratos_cobertura(date '2027-05-01')`))[0].sem_gerar === 0, 'depois de «Gerar», sem_gerar volta a 0');

  // Uma visita com pedido e o contrato muda (visitas por ano, início): a visita com pedido fica com o mês dela, as outras
  // acertam-se pelo mês, e nenhum mês do plano fica sem visita ou com duas.
  await bd.sql(contrato('CTRHO', 'cliente ficticio psi', { inicio: '2027-01-01', renovaAnual: true, visitasAno: 4, tipo: 'manutencao', ativo: true }));
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTRHO', 2027, ${DESDE})`);
  const vRhoJul = await um(`select id from public.contrato_visitas where contrato_id = 'CTRHO' and ano = 2027 and extract(month from data_alvo) = 7`);
  const pRho = (await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${vRhoJul})`)).trim();
  await bd.sql(`update public.contratos set dados = jsonb_set(dados, '{visitasAno}', '2'), versao = versao + 1 where id = 'CTRHO'`);
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTRHO', 2027, ${DESDE})`);
  const rho = async () => bd.json(`select id, data_alvo, pedido_id from public.contrato_visitas where contrato_id = 'CTRHO' and ano = 2027 and estado = 'prevista' order by data_alvo`);
  let lr = await rho();
  ok(lr.map((x) => x.data_alvo.slice(5, 7)).join(' ') === '01 07' && lr[1].pedido_id === pRho && String(lr[1].id) === vRhoJul,
    'de 4 para 2 por ano com a de julho marcada: ficam janeiro e julho (a com pedido), uma por mês', lr);
  await bd.sql(`update public.contratos set dados = dados || '{"inicio":"2026-12-01"}', versao = versao + 1 where id = 'CTRHO'`);
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTRHO', 2027, ${DESDE})`);
  lr = await rho();
  ok(lr.map((x) => x.data_alvo.slice(5, 7)).join(' ') === '06 07 12' && lr.find((x) => x.pedido_id === pRho).data_alvo === '2027-07-01',
    'o início passa a dezembro: o plano é junho e dezembro, e a visita de julho com pedido fica (junho não se perde)', lr);
  const fora = (await bd.json(`select ordem, de from public.v_contrato_visitas where id = ${vRhoJul}`))[0];
  ok(fora.ordem === null && fora.de === 2, 'a visita com pedido fora do plano não se numera como uma do plano («fora do plano»)', fora);
  // Um contrato que deixa de estar ativo: «Marcar» já não cria pedidos, e «Gerar» retira as visitas sem pedido.
  await bd.sql(`update public.contratos set dados = dados || '{"ativo":false}', versao = versao + 1 where id = 'CTRHO'`);
  const vRhoLivre = await um(`select id from public.contrato_visitas where contrato_id = 'CTRHO' and ano = 2027 and estado = 'prevista' and pedido_id is null order by data_alvo limit 1`);
  ok(await recusado(equipa('escritorio'), `select public.contrato_visita_pedido(${vRhoLivre})`) === 'P0001', 'contrato inativo: «Marcar» numa visita sem pedido é recusado');
  ok((await como(...equipa('escritorio'), `select public.contrato_visita_pedido(${vRhoJul})`)).trim() === pRho, 'contrato inativo: a visita que já tem pedido devolve-o');
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTRHO', 2027)`);
  ok((await rho()).length === 1 && (await rho())[0].pedido_id === pRho, 'contrato inativo: «Gerar» retira as visitas sem pedido e deixa a que tem pedido', await rho());

  // Critério de aceitação: cada contrato ativo tem, em cada mês do plano do ano (ct_plano), exatamente uma visita (prevista ou
  // saltada), e nenhum contrato tem duas visitas previstas no mesmo mês.
  const falta = await bd.json(`select c.id, q.data_alvo from public.contratos c cross join lateral public.ct_plano(c.dados, 2027) q
    where coalesce((c.dados ->> 'ativo')::boolean, true)
      and (select count(*) from public.contrato_visitas v where v.contrato_id = c.id and v.ano = 2027 and v.estado in ('prevista', 'saltada')
             and date_trunc('month', v.data_alvo) = date_trunc('month', q.data_alvo)) <> 1`);
  ok(falta.length === 0, 'critério: nenhum contrato ativo sem as visitas do ano', falta);
  const dobro = await bd.json(`select contrato_id, ano, date_trunc('month', data_alvo)::date as mes from public.contrato_visitas where estado = 'prevista' group by 1, 2, 3 having count(*) > 1`);
  ok(dobro.length === 0, 'critério: nenhum contrato com duas visitas previstas no mesmo mês', dobro);

  // A sequência A só se desliga para os pedidos criados por contrato_visita_pedido (com dados.contrato), não pela origem.
  ok((await bd.json(`select public.seg_sequencia_de('{"estado":"novo","origem":"contrato"}'::jsonb) as s`))[0].s === 'A', 'um pedido normal com a origem «Contrato» escolhida à mão continua com a sequência A');
  ok((await bd.json(`select public.seg_sequencia_de('{"estado":"visita_por_marcar","origem":"contrato","contrato":{"id":"CTX"}}'::jsonb) as s`))[0].s === null, 'um pedido de uma visita de contrato não tem a sequência A');

  // ---------- quem chega a quê ----------
  for (const t of ['contratos', 'contrato_visitas', 'v_contrato_visitas']) {
    ok(await recusado(ANON, `select * from public.${t}`) === '42501', `anon: ler ${t} é recusado pelo privilégio`);
    const p = await bd.json(`select has_table_privilege('anon', 'public.${t}', 'select') as s`);
    ok(!p[0].s, `anon não tem privilégio em ${t}`);
    ok((await como(...equipa('tecnico'), `select count(*) from public.${t}`)).trim() === '0', `o técnico não vê ${t}`);
  }
  for (const f of [`contrato_gerar('CTOMEGA', 2027)`, `contrato_gerar_todos(2027)`, `contrato_visita_pedido(${vOut})`, `contrato_visita_saltar(${vOut}, 'x')`, `contratos_cobertura(date '2027-05-01')`, `ct_datas(date '2027-01-01', null, true, 4, null, null, 2027)`]) {
    ok(await recusado(ANON, `select * from public.${f}`) === '42501', `anon: ${f.split('(')[0]} é recusado`);
  }
  for (const f of [`contrato_gerar('CTOMEGA', 2027)`, `contrato_gerar_todos(2027)`, `contrato_visita_pedido(${vOut})`, `contrato_visita_saltar(${vOut}, 'x')`]) {
    ok(await recusado(equipa('tecnico'), `select public.${f}`) === '42501', `o técnico não corre ${f.split('(')[0]}`);
  }
  ok(await recusado(equipa('tecnico'), contrato('CTTEC', 'cliente ficticio psi', { inicio: '2027-01-01', visitasAno: 1, tipo: 'manutencao' })) === '42501', 'o técnico não cria contratos');
  ok(await recusado(equipa('escritorio'), `insert into public.contrato_visitas (contrato_id, ano, n, data_alvo, janela_fim) values ('CTPSI', 2030, 1, '2030-01-02', '2030-01-31')`) === '42501',
    'as visitas só se escrevem pelas funções (nem o escritório as insere à mão)');
  ok(await recusado(equipa('escritorio'), `delete from public.contratos where id = 'CTPSI'`) === '42501', 'um contrato não se apaga (acaba-se com a data de fim)');
  let erroPreco = null;
  try { await bd.sql(contrato('CTPRECO', 'cliente ficticio psi', { inicio: '2027-01-01', visitasAno: 1, tipo: 'manutencao', valor: 100 })); } catch (e) { erroPreco = e.code; }
  ok(erroPreco === '23514', 'um contrato com «valor» é recusado pela base de dados (sem preços)', erroPreco);
  for (const [i, extra] of [{ Valor: 100 }, { precoMensal: 10 }, { equipamentos: [{ tipo: 'Split', valor: 300 }] }, { faturacao: { mensal: true } }, { 'preço': 5 }].entries()) {
    let e2 = null;
    try { await bd.sql(contrato('CTPRECO' + i, 'cliente ficticio psi', Object.assign({ inicio: '2027-01-01', visitasAno: 1, tipo: 'manutencao' }, extra))); } catch (e) { e2 = e.code; }
    ok(e2 === '23514', `um contrato com ${JSON.stringify(extra)} também é recusado (qualquer chave de preço, valor ou faturação, a qualquer nível)`, e2);
  }
  ok(await recusado(['postgres', {}], contrato('CTNOTA', 'cliente ficticio psi', { inicio: '2027-01-01', visitasAno: 1, tipo: 'manutencao', ativo: false, nota: 'Sem valor combinado aqui' })) === null,
    'a palavra «valor» numa nota (não numa chave) não é recusada');
  ok(await recusado(equipa('chefe'), `select public.contrato_visita_saltar(${await maio('CTCHI')}, '')`) === 'P0001', 'saltar uma visita pede o motivo');

  // ---------- correr outra vez ----------
  const contas = async () => um(`select (select count(*) from public.contratos) || '|' || (select count(*) from public.contrato_visitas) || '|' || (select count(*) from public.contrato_visitas where pedido_id is not null) || '|' || (select count(*) from public.seguimentos)`);
  const antes = await contas();
  for (const f of ['contratos.sql', 'seguimentos.sql', 'site.sql']) bd.sqlFicheiro(path.join(W, 'registo/supabase', f), 'registo');
  ok(await contas() === antes, 'correr contratos.sql, seguimentos.sql e site.sql outra vez não muda nenhuma linha', { antes, depois: await contas() });
  ok(await recusado(ANON, `select * from public.contratos`) === '42501' && (await como(...equipa('tecnico'), `select count(*) from public.contratos`)).trim() === '0',
    'depois de correr outra vez, anon e o técnico continuam fora');
}

/* B) Página, com a base de dados limpa outra vez (as contas e os pedidos da semente) e as fichas inventadas:
   - Agenda › Contratos: o escritório cria um contrato de 12 visitas por ano a começar no dia 1 deste mês, com os dois
     equipamentos da ficha; o formulário não tem preço, valor nem faturação, e o que fica gravado também não;
   - «Gerar visitas do ano» duas vezes: as visitas do resto do ano (13 menos o mês corrente; a de este mês é uma), e a
     segunda vez diz que não havia nada de novo; pedidos, eventos, seguimentos e v_por_marcar ficam iguais;
   - o cabeçalho e o Hoje (modo simples) dizem «0 de 1»; a visita aparece em Agenda › Por marcar na semana dela;
     «A contactar» deixa de mostrar o cliente por manutenção;
   - sem rede, «Marcar» e «Gerar» dizem que precisam de rede e não escrevem nada; a lista continua à vista;
   - «Marcar» cria um só pedido, mostra as sugestões da agenda, e um toque marca: «1 de 1 (100 %)»; marcada como feita,
     a visita fica «feita»;
   - o técnico não tem «Contratos», #contratos não abre, a API devolve listas vazias, e vê a marcação (v_agenda) e o pedido;
   - nenhum erro de JavaScript nem na consola.
   MDM_CAPTURAS=<pasta> guarda capturas de ecrã (computador e iPad) para o pedido de alteração. */
const CAPTURAS = process.env.MDM_CAPTURAS || '';
async function captura(page, nome) { if (CAPTURAS) await page.screenshot({ path: path.join(CAPTURAS, nome + '.png'), fullPage: false }); }
async function entrar(conta, simples = false, largura = 1280) {
  const ctx = await aparelho({ largura, antes: simples ? undefined : () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) {} } });
  const page = await abre(ctx);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
async function vista(page, v) {
  await page.evaluate((x) => { location.hash = '#' + x; }, v);
  await page.waitForSelector('#v-' + v, { state: 'visible', timeout: 5000 }).catch(() => {});
  await espera(300);
  return page.$eval('#v-' + v, (x) => (x.hidden ? null : x.innerText));
}
async function api(page, caminho) {
  return page.evaluate(async ({ caminho }) => {
    const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x));
    const s = JSON.parse(localStorage.getItem(k));
    const r = await fetch(`https://kfhxlrikqjynvjdtywuc.supabase.co${caminho}`, { headers: { apikey: 'chave-publica', authorization: 'Bearer ' + s.access_token } });
    let j = null; try { j = await r.json(); } catch (e) { j = null; }
    return { status: r.status, corpo: j };
  }, { caminho });
}
const textoToast = (page) => page.$eval('#toast', (t) => (t.hidden ? '' : t.textContent));
async function esperaToast(page, re) {
  await page.waitForFunction((src) => { const t = document.getElementById('toast'); return t && !t.hidden && new RegExp(src).test(t.textContent); }, re.source, { timeout: 8000 }).catch(() => {});
  return textoToast(page);
}
const NOME = 'Cliente Fictício Ómega';

async function partePagina() {
  bd.repoe();
  await bd.sql(FICHAS);
  // O cliente aparece hoje em «A contactar» por manutenção: contrato antigo na ficha (de 6 em 6 meses) e uma fatura de
  // manutenção há 7 meses, paga (inventadas).
  await bd.sql(`update public.clientes set dados = dados || '{"contrato":{"tipo":"preventiva","periodicidade":6}}' where id = 'cliente ficticio omega';
    insert into public.faturacao (mes, dados, atualizado_por) select m, jsonb_build_object('mes', m,
      'periodo', jsonb_build_object('de', m || '-01', 'ate', m || '-28'), 'ficheiro', 'teste-contratos.xml', 'gerado', to_char(now(), 'YYYY-MM-DD'), 'empresa', 'Empresa de Teste',
      'docs', jsonb_build_array(jsonb_build_object('n', 'FT 77/1', 'tipo', 'FT', 'estado', 'N', 'data', m || '-10', 'cliente', '${NOME}', 'liquido', 100, 'iva', 23,
        'bruto', 123, 'desc', 'Manutenção preventiva semestral (inventada)', 'ivaBase', jsonb_build_object('23', 100), 'refs', '[]'::jsonb, 'orc', null, 'por', 'teste')),
      'recibos', jsonb_build_array(jsonb_build_object('n', 'RG 77/1', 'data', m || '-12', 'estado', 'N', 'docs', jsonb_build_array('FT 77/1'), 'cliente', '${NOME}', 'valor', 123))), 'chefe@registo-teste.invalid'
    from (select to_char(now() - interval '7 months', 'YYYY-MM') as m) x on conflict (mes) do nothing`);

  const E = await entrar(CONTAS.escritorio);
  let txt = await vista(E.page, 'clientes');
  ok(txt !== null && txt.includes(NOME), 'antes: «A contactar» mostra o cliente (manutenção a vencer pela regra antiga)', (txt || '').slice(0, 300));
  await captura(E.page, 'agenda-antes');

  // ---------- Agenda › Contratos: criar ----------
  txt = await vista(E.page, 'contratos');
  ok(txt !== null && /Contratos de manutenção/.test(txt), 'Agenda › Contratos abre para o escritório', (txt || '').slice(0, 200));
  ok(await E.page.$('#sub-contratos') !== null, 'a Agenda tem a vista «Contratos»');
  await E.page.click('#ctNovo');
  await E.page.waitForSelector('#cf-cli', { state: 'visible' });
  await espera(150);
  const rotulos = await E.page.$$eval('#sheetBody label, #sheetBody h3, #sheetBody th', (xs) => xs.map((x) => x.textContent).join(' | '));
  ok(!/valor|pre[çc]o|€|fatur/i.test(rotulos), 'o formulário do contrato não tem preço, valor nem faturação', rotulos);
  await E.page.fill('#cf-cli', NOME);
  await E.page.dispatchEvent('#cf-cli', 'change');
  await E.page.waitForSelector('#cf-eq-1', { state: 'attached', timeout: 3000 }).catch(() => {});
  ok((await E.page.$$('#cf-eqs input[type=checkbox]')).length === 2, 'o formulário mostra os dois equipamentos da ficha para escolher');
  const inicio = await E.page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; });
  const mesAtual = Number(inicio.slice(5, 7)), anoAtual = Number(inicio.slice(0, 4));
  await E.page.fill('#cf-ini', inicio);
  await E.page.selectOption('#cf-vis', '12');
  await E.page.fill('#cf-locais', 'sala e quarto');
  await captura(E.page, 'contrato-form');
  await E.page.click('#cf-ok');
  const ct = await ateQue(async () => (await bd.json(`select id, cliente_id, dados from public.contratos`))[0], 8000);
  ok(ct && ct.cliente_id === 'cliente ficticio omega' && ct.dados.visitasAno === 12 && ct.dados.inicio === inicio && ct.dados.renovaAnual === true
    && Array.isArray(ct.dados.equipamentos) && ct.dados.equipamentos.length === 2, 'o contrato fica gravado com o cliente, 12 visitas, o início e os dois equipamentos', ct);
  ok(ct && !Object.keys(ct.dados).some((k) => /valor|pre[çc]o|fatur/i.test(k)), 'o contrato gravado não tem chaves de preço nem de faturação', ct && Object.keys(ct.dados));
  await E.page.waitForSelector('#ctLista tr[data-ct]', { timeout: 8000 }).catch(() => {});
  txt = await E.page.$eval('#ctLista', (x) => x.innerText);
  ok(txt.includes(NOME) && /12/.test(txt) && /renova todos os anos/.test(txt), 'a lista mostra o contrato', txt.slice(0, 300));
  const cabAntes = await E.page.$eval('#ctCob', (x) => x.textContent);
  ok(/Este mês: 0 de 1 visitas marcadas ou feitas \(0 %\), 1 ainda por gerar/.test(cabAntes), 'antes de «Gerar», o cabeçalho já conta a visita deste mês, «ainda por gerar»', cabAntes);

  // ---------- Gerar visitas do ano, duas vezes ----------
  const contas = async () => um(`select (select count(*) from public.pedidos) || '|' || (select count(*) from public.eventos) || '|' || (select count(*) from public.seguimentos) || '|' || (select count(*) from public.v_por_marcar)`);
  const antes = await contas();
  await E.page.click('#ctLista tr[data-ct] button:has-text("Gerar visitas do ano")');
  let t1 = await esperaToast(E.page, /visitas? criadas?/);
  const esperadas = 13 - mesAtual;
  const n1 = Number(await um(`select count(*) from public.contrato_visitas where ano = ${anoAtual}`));
  ok(n1 === esperadas && /criad/.test(t1), `«Gerar visitas do ano» cria as ${esperadas} visitas do resto do ano`, { n1, t1 });
  await E.page.waitForFunction(() => /^Este mês: 0 de 1 visitas marcadas ou feitas \(0 %\)$/.test((document.getElementById('ctCob') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  await E.page.click('#ctLista tr[data-ct] .mais-b');
  await E.page.getByRole('menuitem', { name: 'Gerar visitas do ano', exact: true }).click();
  const t2 = await esperaToast(E.page, /Nada de novo/);
  ok(/Nada de novo: as visitas já existiam/.test(t2), 'a segunda vez diz que não havia nada de novo', t2);
  ok(Number(await um(`select count(*) from public.contrato_visitas`)) === esperadas, 'a segunda vez não duplica nenhuma visita');
  ok(await contas() === antes, 'gerar não mexe em pedidos, eventos, seguimentos nem v_por_marcar', { antes, depois: await contas() });
  const cab = await E.page.$eval('#ctCob', (x) => x.textContent);
  ok(/Este mês: 0 de 1 visitas marcadas ou feitas \(0 %\)/.test(cab) && !/por gerar/.test(cab), 'o cabeçalho diz «0 de 1»', cab);
  const cob0 = (await bd.json(`select * from public.contratos_cobertura(date '${inicio}')`))[0];
  ok(cob0.devidas === 1 && cob0.marcadas + cob0.feitas === 0, 'contratos_cobertura deste mês dá o mesmo que o cabeçalho', cob0);
  const grupo = await E.page.$$eval('#ctLista tr.ct-g, #ctLista tr[data-ct]', (xs) => xs.map((x) => (x.matches('.ct-g') ? 'g:' : 'c:') + x.textContent.trim()));
  ok(grupo.length >= 2 && grupo[0] === 'g:Por marcar' && grupo[1].startsWith('c:' + NOME) && /por marcar/.test(grupo[1]), 'a linha está no grupo «Por marcar» com a visita deste mês «por marcar»', grupo);
  // No primeiro ano as janelas antes do início não contam: a visita deste mês é a 1.ª das que o contrato tem este ano.
  const pos = (await bd.json(`select n, ordem, de from public.v_contrato_visitas where ano = ${anoAtual} order by n limit 1`))[0];
  ok(pos && pos.n === mesAtual && pos.ordem === 1 && pos.de === esperadas, `a visita deste mês é a «1 de ${esperadas}» (n ${mesAtual} no ritmo do ano)`, pos);
  ok(/1 de \d+/.test(grupo[1]) && !new RegExp(`${mesAtual} de 1\\b`).test(grupo[1]), 'a lista diz «1 de N», não o lugar no ritmo do ano', grupo[1]);
  await captura(E.page, 'contratos-depois');

  // Agenda › Por marcar: a visita aparece na semana em que a janela dela cai (os dois lados do relógio).
  const vis = (await bd.json(`select data_alvo, janela_fim from public.contrato_visitas where ano = ${anoAtual} and n = ${mesAtual}`))[0];
  txt = await vista(E.page, 'agenda');
  const domingo = await E.page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + (7 - d.getDay()) % 7); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const linhaCt = `Contrato · ${NOME} · visita 1 de ${esperadas}`;
  if (vis.data_alvo <= domingo) {
    ok(await E.page.$eval('#agPor', (x, l) => x.innerText.includes(l), linhaCt), 'Agenda › Por marcar mostra a visita do contrato nesta semana', vis);
    const nums = await E.page.evaluate(() => ({ badge: document.getElementById('agBadge').textContent, painel: document.getElementById('agPorCount').textContent }));
    ok(nums.badge !== '' && nums.badge === nums.painel, 'o número no separador Agenda conta também a visita do contrato (igual ao do painel)', nums);
  } else {
    ok(!(await E.page.$eval('#agPor', (x, l) => x.innerText.includes(l), linhaCt)), 'a visita ainda não está na semana desta agenda', vis);
    await E.page.click('#agNext'); await espera(200);
    ok(await E.page.$eval('#agPor', (x, l) => x.innerText.includes(l), linhaCt), 'Agenda › Por marcar mostra a visita do contrato na semana dela', vis);
    await E.page.click('#agHoje');
  }
  await captura(E.page, 'agenda-depois');

  // «A contactar»: com o contrato novo, o cliente deixa de aparecer pela manutenção.
  txt = await vista(E.page, 'clientes');
  ok(txt !== null && !txt.includes(NOME), 'depois: «A contactar» já não mostra o cliente com contrato', (txt || '').slice(0, 300));

  // Hoje, no modo simples (outro aparelho do escritório).
  const S = await entrar(CONTAS.escritorio, true);
  await S.page.waitForFunction(() => /0 de 1/.test((document.getElementById('hsCtCount') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  await S.page.evaluate(() => { location.hash = '#hoje'; }); await espera(300); await listasDeHoje(S.page);
  const hs = await S.page.$eval('#hjSimples', (x) => ({ vis: !x.hidden && x.getClientRects().length > 0, ct: document.getElementById('hsCt').innerText, n: document.getElementById('hsCtCount').textContent }));
  ok(hs.vis && hs.ct.includes(NOME) && hs.ct.includes(`Visita 1 de ${esperadas}`) && hs.n === '0 de 1 marcadas ou feitas', 'Hoje (modo simples): «Contratos este mês» mostra a visita, «0 de 1»', hs);
  await captura(S.page, 'hoje-simples');

  // ---------- Sem rede: Marcar e Gerar não escrevem nada ----------
  await vista(E.page, 'contratos');
  const pedAntes = Number(await um(`select count(*) from public.pedidos`));
  await E.ctx.setOffline(true);
  await E.page.click('#ctLista tr[data-ct] button:has-text("Marcar")');
  const t3 = await esperaToast(E.page, /Sem rede/);
  ok(/Sem rede: os contratos só se mudam com rede/.test(t3), 'sem rede, «Marcar» diz que precisa de rede', t3);
  await E.page.click('#ctLista tr[data-ct] .mais-b');
  await E.page.getByRole('menuitem', { name: 'Gerar visitas do ano', exact: true }).click();
  const t4 = await esperaToast(E.page, /Sem rede/);
  ok(/Sem rede/.test(t4), 'sem rede, «Gerar» diz que precisa de rede', t4);
  ok(Number(await um(`select count(*) from public.pedidos`)) === pedAntes && Number(await um(`select count(*) from public.contrato_visitas where pedido_id is not null`)) === 0,
    'sem rede não ficou nada a meio (nenhum pedido, nenhuma visita ligada)');
  ok((await E.page.$eval('#ctLista', (x) => x.innerText)).includes(NOME), 'sem rede, a lista continua a mostrar a última leitura');
  await E.ctx.setOffline(false);
  await espera(300);

  // ---------- Marcar: um pedido, as sugestões e um toque ----------
  await E.page.click('#ctLista tr[data-ct] button:has-text("Marcar")');
  const ped = await ateQue(async () => (await bd.json(`select pedido_id from public.contrato_visitas where pedido_id is not null`))[0], 8000);
  ok(ped && Number(await um(`select count(*) from public.pedidos`)) === pedAntes + 1, '«Marcar» cria exatamente um pedido para a visita', ped);
  await E.page.waitForSelector('#ctLista .ag-s', { timeout: 10000 }).catch(() => {});
  const sug = stub.registo.filter((x) => x.caminho === '/rest/v1/rpc/agenda_sugerir').pop();
  ok(sug && sug.status === 200 && sug.linhas > 0 && (await E.page.$$('#ctLista .ag-s')).length > 0, 'as sugestões da agenda aparecem por baixo da visita', sug);
  await captura(E.page, 'contratos-sugestoes');
  await E.page.click('#ctLista .ag-s >> nth=0');
  const marc = await ateQue(async () => (await bd.json(`select id, tecnicos from public.marcacoes where pedido_id = '${ped && ped.pedido_id}'`))[0], 8000);
  ok(!!marc, 'um toque numa sugestão marca na agenda', marc);
  await E.page.waitForFunction(() => /1 de 1 visitas marcadas ou feitas \(100 %\)/.test((document.getElementById('ctCob') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/Este mês: 1 de 1 visitas marcadas ou feitas \(100 %\)/.test(await E.page.$eval('#ctCob', (x) => x.textContent)), 'o cabeçalho passa a «1 de 1 (100 %)»');
  ok(/marcada/.test(await E.page.$eval('#ctLista', (x) => x.innerText)), 'a visita fica «marcada»');
  const cob1 = (await bd.json(`select * from public.contratos_cobertura(date '${inicio}')`))[0];
  ok(cob1.devidas === 1 && cob1.marcadas === 1, 'contratos_cobertura acompanha o cabeçalho (1 de 1)', cob1);
  ok((await bd.json(`select dados ->> 'estado' as e from public.pedidos where id = '${ped.pedido_id}'`))[0].e === 'visita_marcada', 'o pedido do contrato passa a «visita marcada»');
  ok(Number(await um(`select count(*) from public.seguimentos where pedido_id = '${ped.pedido_id}'`)) === 0, 'o pedido do contrato não tem seguimentos');

  await como(...equipa('escritorio'), `select public.agenda_estado(${marc.id}, 'feita')`);
  await E.page.reload(); await E.page.waitForLoadState('networkidle');
  await vista(E.page, 'contratos');
  await E.page.waitForSelector('#ctLista tr[data-ct]', { timeout: 8000 }).catch(() => {});
  ok(/feita/.test(await E.page.$eval('#ctLista', (x) => x.innerText)), 'marcada como feita na agenda, a visita fica «feita»');

  // ---------- Editar um contrato acerta as visitas já geradas (sem «Gerar») ----------
  // Um contrato de 1 visita por ano que começa no dia 1 do primeiro mês a mais de 75 dias (a visita fica além das sugestões).
  const longe = await E.page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 75); d.setDate(1); d.setMonth(d.getMonth() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; });
  const anoLonge = Number(longe.slice(0, 4));
  await bd.sql(contrato('CTLONGE', 'cliente ficticio psi', { inicio: longe, renovaAnual: true, visitasAno: 1, tipo: 'manutencao', ativo: true }));
  await como(...equipa('escritorio'), `select public.contrato_gerar('CTLONGE', ${anoLonge}, null)`);
  await E.page.reload(); await E.page.waitForLoadState('networkidle');
  await vista(E.page, 'contratos');
  await E.page.waitForSelector('#ctLista tr[data-ct="CTLONGE"]', { timeout: 8000 }).catch(() => {});
  await E.page.click('#ctLista tr[data-ct="CTLONGE"] .mais-b');
  await E.page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
  await E.page.waitForSelector('#cf-sem', { state: 'visible' });
  await E.page.selectOption('#cf-sem', '3');
  await E.page.click('#cf-ok');
  const alvoLonge = await ateQue(async () => { const r = (await bd.json(`select data_alvo from public.contrato_visitas where contrato_id = 'CTLONGE' and estado = 'prevista'`))[0]; return r && r.data_alvo >= longe.slice(0, 8) + '15' ? r.data_alvo : null; }, 8000);
  const planoLonge = (await bd.json(`select data_alvo from public.contratos c cross join lateral public.ct_plano(c.dados, ${anoLonge}) q where c.id = 'CTLONGE'`))[0];
  ok(alvoLonge && planoLonge && alvoLonge === planoLonge.data_alvo, 'guardar o contrato (3.ª semana) acerta logo a data da visita gerada, sem «Gerar»', { alvoLonge, planoLonge });

  // ---------- «Marcar» uma visita além das sugestões avisa que o pedido nasce já ----------
  await E.page.waitForSelector('#ctLista tr[data-ct="CTLONGE"]', { timeout: 8000 }).catch(() => {});
  await E.page.click('#ctLista tr[data-ct="CTLONGE"] .ct-cli');
  await E.page.waitForSelector('#ctLista tr[data-ct="CTLONGE"] + tr.ct-aberto .ct-v button:has-text("Marcar")', { timeout: 5000 }).catch(() => {});
  let aviso = '';
  E.page.once('dialog', (d) => { aviso = d.message(); d.dismiss().catch(() => {}); });
  const pedAntesL = Number(await um(`select count(*) from public.pedidos`));
  await E.page.click('#ctLista tr[data-ct="CTLONGE"] + tr.ct-aberto .ct-v button:has-text("Marcar")');
  await espera(500);
  ok(/cria já o pedido/.test(aviso) && Number(await um(`select count(*) from public.pedidos`)) === pedAntesL,
    '«Marcar» numa visita a mais de 60 dias pergunta antes, e sem confirmar não cria o pedido', { aviso });
  E.page.once('dialog', (d) => { d.accept().catch(() => {}); });
  await E.page.click('#ctLista tr[data-ct="CTLONGE"] + tr.ct-aberto .ct-v button:has-text("Marcar")');
  ok(!!(await ateQue(async () => (await bd.json(`select pedido_id from public.contrato_visitas where contrato_id = 'CTLONGE' and pedido_id is not null`))[0], 8000)),
    'confirmado, «Marcar» cria o pedido dessa visita');

  // ---------- O técnico ----------
  const T = await entrar(CONTAS.tecnico);
  await vista(T.page, 'agenda');
  ok(await T.page.$('#sub-contratos') === null, 'o técnico não tem a vista «Contratos»');
  ok((await vista(T.page, 'contratos')) === null, 'o técnico não abre #contratos');
  for (const t of ['contratos', 'contrato_visitas', 'v_contrato_visitas']) {
    const r = await api(T.page, `/rest/v1/${t}?select=*`);
    ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, `o técnico recebe uma lista vazia de ${t}`, r);
  }
  ok((await como(...equipa('tecnico'), `select count(*) from public.v_agenda where pedido_id = '${ped.pedido_id}'`)).trim() === '1', 'o técnico vê a marcação da visita na agenda (v_agenda)');
  txt = await vista(T.page, 'gerir');
  ok(txt !== null && txt.includes(NOME), 'o técnico vê o pedido da visita na lista', (txt || '').slice(0, 200));

  const erros = E.ctx.erros.concat(S.ctx.erros, T.ctx.erros), consola = E.ctx.consola.concat(S.ctx.consola, T.ctx.consola);
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  ok(consola.length === 0, 'sem erros na consola', consola);

  // Capturas no iPad (só com MDM_CAPTURAS).
  if (CAPTURAS) {
    const I = await entrar(CONTAS.escritorio, false, 820);
    await vista(I.page, 'contratos'); await espera(500); await captura(I.page, 'ipad-contratos');
    await vista(I.page, 'agenda'); await espera(300); await captura(I.page, 'ipad-agenda');
  }
}

try {
  await prepara('registo-contratos');
  await parteBd();
  await partePagina();
  await fim();
} catch (e) { await rebentou(e); }
