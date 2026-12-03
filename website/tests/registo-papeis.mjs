/* Registo: papéis (supabase/papeis.sql). O técnico não vê na página nem recebe da base de dados o que lhe é negado.
   Página (Chromium, Postgres local com os SQL de produção e dados inventados):
   - o escritório (com o modo simples desligado, para ver a barra toda) tem Números em Hoje, «A contactar» e
     Faturação em Clientes, e Definições na barra;
   - o técnico entra com a classe «tecnico» no documento; Hoje sem Números, Clientes sem «A contactar» nem Faturação,
     Definições e «A contactar» fora da barra; os endereços #faturacao e #painel não abrem essas vistas;
   - a leitura da faturação que a página do técnico faz ao entrar volta vazia da base de dados (RLS), não por a página a
     esconder.
   Base de dados (pedidos feitos de dentro da página, com a sessão de cada um, pelo stub do Supabase):
   - faturação: o escritório lê o mês da semente, o técnico recebe uma lista vazia;
   - config: o técnico não lê «objetivos»; não cria nem muda chaves (insert recusado com 403 e a mensagem da RLS, update
     sem efeito), mas pode avançar «orcamento_numero», a exceção de papeis.sql;
   - orcamento_calculo (orcamento-calculo.sql): o técnico não lê nem escreve;
   - a mesma recusa diretamente no Postgres, com as claims do técnico e o papel authenticated (sem BYPASSRLS).
   Uso: node website/tests/registo-papeis.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, esperaPronto, ok, fim, rebentou, espera, stub, bd, CONTAS, ANO, PED } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

// Um pedido REST feito de dentro da página, com a sessão que o supabase-js guardou (passa pelo stub, como a app).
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
async function entrar(conta, simples = true) {
  const ctx = await aparelho({ antes: simples ? undefined : () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) {} } });
  const page = await abre(ctx);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await esperaPronto(page);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
const visivel = (page, sel) => page.$eval(sel, (b) => !b.hidden && getComputedStyle(b).display !== 'none').catch(() => false);
async function subnav(page, rail) {
  await page.click(rail); await espera(200);
  return page.$$eval('#subnav button', (xs) => xs.filter((x) => !x.hidden && getComputedStyle(x).display !== 'none').map((x) => x.textContent.trim()));
}

try {
  await prepara('registo-papeis');

  // 1. O escritório vê tudo.
  const E = await entrar(CONTAS.escritorio, false);
  ok(!(await E.page.evaluate(() => document.documentElement.classList.contains('tecnico'))), '1: o escritório não tem a classe «tecnico»');
  ok((await subnav(E.page, '#rail-hoje')).includes('Números'), '1: o escritório tem Números em Hoje');
  const cliE = await subnav(E.page, '#rail-clientes');
  ok(cliE.includes('Faturação') && cliE.includes('A contactar'), '1: o escritório tem Faturação e «A contactar» em Clientes', cliE);
  ok(await visivel(E.page, '#rail-prazos'), '1: o escritório tem Definições na barra');
  let r = await api(E.page, 'GET', '/rest/v1/faturacao?select=mes');
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 1, '1: o escritório lê a faturação da semente', r);
  r = await api(E.page, 'GET', '/rest/v1/config?select=chave&chave=eq.objetivos');
  ok(r.status === 200 && r.corpo.length === 1, '1: o escritório lê os objetivos', r);

  // 2. O técnico, na página.
  stub.limpa();
  const T = await entrar(CONTAS.tecnico, false);
  const leituraFat = stub.registo.filter((x) => x.email === CONTAS.tecnico.email && x.caminho.startsWith('/rest/v1/faturacao'));
  ok(leituraFat.length > 0 && leituraFat.every((x) => x.status === 200 && x.linhas === 0), '2: a leitura da faturação da página do técnico volta vazia da base de dados', leituraFat);
  ok(await T.page.evaluate(() => document.documentElement.classList.contains('tecnico')), '2: o técnico tem a classe «tecnico»');
  const hojeT = await subnav(T.page, '#rail-hoje');
  ok(!hojeT.includes('Números'), '2: Hoje sem Números para o técnico', hojeT);
  const cliT = await subnav(T.page, '#rail-clientes');
  ok(!cliT.includes('Faturação') && !cliT.includes('A contactar'), '2: Clientes sem Faturação nem «A contactar» para o técnico', cliT);
  ok(!(await visivel(T.page, '#rail-prazos')) && !(await visivel(T.page, '#rail-contactar')), '2: Definições e «A contactar» fora da barra do técnico');
  for (const v of ['faturacao', 'painel', 'prazos']) {
    await T.page.evaluate((h) => { location.hash = '#' + h; }, v);
    await espera(300);
    ok(await T.page.$eval('#v-' + v, (x) => x.hidden), `2: o endereço #${v} não abre essa vista ao técnico`);
  }

  // 3. O técnico, na base de dados (pela página e pelo stub).
  r = await api(T.page, 'GET', '/rest/v1/faturacao?select=mes,dados');
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, '3: a base de dados não dá a faturação ao técnico (lista vazia)', r);
  r = await api(T.page, 'GET', '/rest/v1/config?select=chave');
  const chaves = (r.corpo || []).map((x) => x.chave);
  ok(r.status === 200 && chaves.includes('probabilidades') && !chaves.includes('objetivos'), '3: o técnico lê a config sem os objetivos', chaves);
  r = await api(T.page, 'POST', '/rest/v1/config', { chave: 'prazos', valor: { teste: 1 } });
  ok(r.status === 403 && /row-level security/.test((r.corpo && r.corpo.message) || ''), '3: o técnico não cria chaves em config (403, RLS)', r);
  r = await api(T.page, 'PATCH', '/rest/v1/config?chave=eq.probabilidades', { valor: { novo: 99 } });
  ok(r.status === 200 && Array.isArray(r.corpo) && r.corpo.length === 0, '3: o técnico não muda chaves de config (nenhuma linha mudada)', r);
  const prob = await bd.json(`select valor from config where chave = 'probabilidades'`);
  ok(JSON.stringify(prob[0].valor) === '{}', '3: a chave ficou como estava', prob);
  r = await api(T.page, 'POST', '/rest/v1/config', { chave: 'orcamento_numero', valor: { ano: ANO, n: 1 } });
  ok(r.status === 201, '3: o técnico pode avançar o contador orcamento_numero (exceção de papeis.sql)', r);
  r = await api(T.page, 'GET', '/rest/v1/orcamento_calculo?select=pedido_id');
  ok(r.status === 200 && r.corpo.length === 0, '3: orcamento_calculo vazio para o técnico', r);
  r = await api(T.page, 'POST', '/rest/v1/orcamento_calculo', { pedido_id: PED(3), dados: { teste: 1 } });
  ok(r.status === 403, '3: o técnico não escreve em orcamento_calculo', r);
  r = await api(E.page, 'POST', '/rest/v1/orcamento_calculo', { pedido_id: PED(3), dados: { teste: 1 } });
  ok(r.status === 201, '3: o escritório escreve em orcamento_calculo', r);
  r = await api(T.page, 'GET', '/rest/v1/pedidos?select=id');
  ok(r.status === 200 && r.corpo.length === 6, '3: o técnico lê os pedidos (precisa deles na rua)', r.corpo && r.corpo.length);

  // 4. Diretamente no Postgres, com as claims do técnico.
  const comoTecnico = (q) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${CONTAS.tecnico.email}"}'; ${q}; commit;`);
  ok((await comoTecnico('select count(*) from faturacao')).trim() === '0', '4: no Postgres, o técnico conta 0 linhas de faturação');
  ok((await bd.sql('select count(*) from faturacao')).trim() === '1', '4: a linha existe (vista sem RLS)');
  let codigo = null;
  try { await comoTecnico(`insert into faturacao (mes, dados) values ('2000-01', '{}')`); } catch (e) { codigo = e.code; }
  ok(codigo === '42501', '4: no Postgres, o técnico não escreve na faturação (42501)', codigo);
  const rls = await bd.json(`select relname, relrowsecurity from pg_class where relname in ('faturacao', 'config', 'pedidos', 'orcamento_calculo') order by relname`);
  ok(rls.length === 4 && rls.every((x) => x.relrowsecurity), '4: a RLS está ligada nas tabelas', rls);
  const papel = await bd.json(`select rolbypassrls from pg_roles where rolname = 'authenticated'`);
  ok(papel[0] && papel[0].rolbypassrls === false, '4: o papel authenticated não passa por cima da RLS', papel);

  ok(E.ctx.erros.length === 0 && T.ctx.erros.length === 0, 'sem erros de JavaScript', E.ctx.erros.concat(T.ctx.erros));
  // Os 403 de cima foram pedidos de propósito: a consola só pode ter esses.
  const consola = E.ctx.consola.concat(T.ctx.consola).filter((m) => !/status of 403/.test(m));
  ok(consola.length === 0, 'sem erros na consola (além das recusas pedidas)', consola);
  await fim();
} catch (e) { await rebentou(e); }
