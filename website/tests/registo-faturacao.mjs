/* Registo: as tabelas da ligação ao programa de faturação (supabase/faturacao.sql, tarefa 2.1), no Postgres local com
   os SQL de produção. Sem browser: só a base de dados.
   - faturacao_ligacao (tokens do TOConline) e faturacao_pedidos (chave de idempotência → documento) têm RLS ligada;
   - ninguém da API lhes chega: anon, chefe, escritório e técnico (papel authenticated) são recusados a ler e a escrever;
   - a chave de serviço (service_role, só a função do servidor a tem) lê e escreve;
   - a mesma chave duas vezes fica numa só linha (insert ... on conflict do nothing, como a função faz pelo PostgREST);
   - o ficheiro pode correr outra vez sem estragar nada nem apagar linhas.
   Uso: node website/tests/registo-faturacao.mjs (ou website/tests/registo/correr.sh). */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as bd from './registo/bd.mjs';

const W = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let falhas = 0, oks = 0;
const ok = (c, msg, extra) => { if (c) oks++; else { falhas++; console.log('FALHA ' + msg + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

const EMAILS = { chefe: 'chefe@registo-teste.invalid', escritorio: 'escritorio@registo-teste.invalid', tecnico: 'tecnico@registo-teste.invalid' };
const como = (papel, claims, q) => bd.sql(`begin; set local role ${papel}; set local request.jwt.claims to '${JSON.stringify(claims)}'; ${q}; commit;`);
async function recusado(papel, claims, q) {
  try { await como(papel, claims, q); return null; } catch (e) { return e.code; }
}

try {
  bd.repoe();
  const cols = await bd.json(`select column_name from information_schema.columns where table_name = 'faturacao_ligacao' and column_name = 'semente'`);
  ok(cols.length === 1, 'faturacao_ligacao tem a coluna semente (nova autorização)');
  const rls = await bd.json(`select relname, relrowsecurity from pg_class where relname in ('faturacao_ligacao', 'faturacao_pedidos') order by relname`);
  ok(rls.length === 2 && rls.every((r) => r.relrowsecurity), 'as duas tabelas existem com RLS ligada', rls);

  const quem = [['anon', { role: 'anon' }], ...Object.entries(EMAILS).map(([, email]) => ['authenticated', { role: 'authenticated', email }])];
  for (const [papel, claims] of quem) {
    for (const t of ['faturacao_ligacao', 'faturacao_pedidos']) {
      const nome = `${claims.email || papel} em ${t}`;
      ok(await recusado(papel, claims, `select * from public.${t}`) === '42501', `${nome}: ler é recusado`);
      const ins = t === 'faturacao_ligacao'
        ? `insert into public.faturacao_ligacao (id, access_token, refresh_token, expira_em) values (1, 'a', 'r', now())`
        : `insert into public.faturacao_pedidos (chave, acao, estado) values ('chave-de-teste-1', 'criar_fatura', 'em_curso')`;
      ok(await recusado(papel, claims, ins) === '42501', `${nome}: escrever é recusado`);
    }
  }

  const servico = { role: 'service_role' };
  await como('service_role', servico, `insert into public.faturacao_ligacao (id, access_token, refresh_token, expira_em) values (1, 'at-teste', 'rt-teste', now())
    on conflict (id) do update set access_token = excluded.access_token`);
  const ins = `insert into public.faturacao_pedidos (chave, acao, estado) values ('fat-PED0001-teste', 'criar_fatura', 'em_curso') on conflict (chave) do nothing returning chave`;
  const a = (await como('service_role', servico, ins)).trim();
  const b = (await como('service_role', servico, ins)).trim();
  ok(a === 'fat-PED0001-teste' && b === '', 'a chave de serviço reserva a chave uma vez; a segunda fica sem efeito', { a, b });
  await como('service_role', servico, `update public.faturacao_pedidos set estado = 'feito', resultado = '{"numero":"FT 2026/1"}' where chave = 'fat-PED0001-teste'`);
  const linhas = await bd.json(`select chave, estado, resultado from public.faturacao_pedidos`);
  ok(linhas.length === 1 && linhas[0].resultado.numero === 'FT 2026/1', 'fica uma linha com o número do documento', linhas);
  ok(await recusado('service_role', servico, `insert into public.faturacao_pedidos (chave, acao, estado) values ('x', 'criar_fatura', 'inventado')`) === '23514',
    'estado fora da lista é recusado');
  ok(await recusado('service_role', servico, `insert into public.faturacao_ligacao (id, access_token, refresh_token, expira_em) values (2, 'a', 'r', now())`) === '23514',
    'só há uma linha de ligação (id = 1)');

  bd.sqlFicheiro(path.join(W, 'registo/supabase/faturacao.sql'), 'registo');
  const depois = await bd.json(`select (select count(*) from public.faturacao_pedidos) as pedidos, (select count(*) from public.faturacao_ligacao) as ligacao`);
  ok(depois[0].pedidos === 1 && depois[0].ligacao === 1, 'correr faturacao.sql outra vez não estraga nem apaga', depois);
  ok(await recusado('authenticated', { role: 'authenticated', email: EMAILS.chefe }, `select * from public.faturacao_pedidos`) === '42501',
    'depois de correr outra vez, continua fechado');
} catch (e) {
  falhas++;
  console.log('FALHA inesperada: ' + (e.stack || e.message));
}

console.log(`registo-faturacao: ${oks} verificações certas, ${falhas} falhadas`);
process.exit(falhas ? 1 : 0);
