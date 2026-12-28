/* Registo: as versões da página e da base de dados à volta de supabase/valores.sql (tarefa 1.5 do plano). Postgres local, stub do
   Supabase com o tempo real ligado, Chromium.
   1. A página nova com a base antiga (a página publica-se primeiro): o técnico trabalha pelas tabelas, como até aqui. Quando
      valores.sql corre, com a página aberta, ela passa sozinha para as vistas, a cópia do aparelho deixa de ter valores e o tempo
      real muda para o sinal. O bloco «VOLTAR» na base também não a pára.
   2. A página antiga (a do commit fe2bacd) com a base nova, com a sessão do escritório: lê, grava e recebe em tempo real.
   Uso: node website/tests/registo-valores-versoes.mjs (ou website/tests/registo/correr.sh). */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { prepara, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, W } from './registo/comum.mjs';
import { VALORES, lit, j, inteiro, igual, onde, leCampos, dinheiro, comValores, entrar, guardado, notas, volta, naLista, escritorio, P4 } from './registo/valores-comum.mjs';

try {
  await prepara('registo-valores-versoes');
  stub.validade = 3 * 366 * 86400;
  await leCampos();

  // ---------- 1. A página nova com a base antiga, e a passagem ----------
  {
    const VOLTAR = /-- VOLTAR \(início\)\n([\s\S]*?)-- VOLTAR \(fim\)/.exec(readFileSync(VALORES, 'utf8'))[1];
    // A base antiga a sério: os mesmos SQL sem valores.sql, noutra base de dados com o nome da de teste.
    stub.desligaTempoReal();
    const shim = path.join(W, 'tests/registo/supabase-shim.sql'), semente = path.join(W, 'tests/registo/semente.sql');
    await bd.sql('drop database if exists registo with (force);', { bd: 'postgres' }); await bd.sql('create database registo;', { bd: 'postgres' });
    for (const f of [shim, ...bd.SQL_PRODUCAO.filter((x) => !x.endsWith('valores.sql')), semente]) bd.sqlFicheiro(f, 'registo');
    stub.esquece(); await stub.ligaTempoReal();
    ok(!(await bd.json(`select to_regclass('public.v_pedidos') as v`))[0].v, '1: a base antiga não tem as vistas');
    await bd.sql(`update public.pedidos set dados = dados || ${j({ ...comValores(8), estado: 'em_execucao' })} where id = ${lit(P4)}; update public.clientes set dados = dados || '{"contrato": {"tipo": "preventiva", "valor": 7020.20}}'`);
    const { ctx, page: p } = await entrar(CONTAS.tecnico);
    await p.click('#rail-gerir'); await p.click('#subnav button:has-text("Tabela")'); await espera(300);
    ok((await p.$$(`#tabela tr[data-id]`)).length >= 4, '1: com a base antiga, o técnico vê os pedidos como até aqui');
    await notas(p, P4, 'Com a base antiga');
    ok(await ateQue(async () => (await inteiro(P4)).dados.notas === 'Com a base antiga') && igual(dinheiro((await inteiro(P4)).dados), dinheiro(comValores(8))), '1: e grava-os');
    await escritorio(P4, { cliente: 'Mudado com a base antiga' });
    ok(await naLista(p, P4, 'Mudado com a base antiga') && stub.enviados.at(-1).tabela !== 'pedidos_sinal', '1: o tempo real funciona pela tabela, como até aqui');
    ok(!!onde(await guardado(p)), '1: a cópia do aparelho ainda tem os valores (é o que a base antiga dá)');
    const cons = ctx.consola.filter((m) => !/status of 404/.test(m));
    ok(cons.length === 0 && ctx.erros.length === 0, '1: sem erros além da procura das vistas que ainda não existem', [cons, ctx.erros]);

    // valores.sql corre com a página aberta.
    bd.sqlFicheiro(VALORES, 'registo'); await stub.ligaTempoReal(); stub.esquece();
    await volta(p); await espera(300); await volta(p);
    ok(await ateQue(async () => !onde(await guardado(p)), 15000), '1: na primeira leitura depois de valores.sql, a cópia do aparelho deixa de ter valores', onde(await guardado(p)));
    ok((await p.$$(`#tabela tr[data-id]`)).length >= 4, '1: e os pedidos continuam no ecrã, sem recarregar a página');
    await ateQue(async () => { stub.enviados.length = 0; await escritorio(P4, { cliente: 'Mudado com a base nova ' + Date.now() }); await espera(700); return stub.enviados.some((x) => x.email === CONTAS.tecnico.email && x.tabela === 'pedidos_sinal'); });
    ok(await naLista(p, P4, 'Mudado com a base nova'), '1: o tempo real passou para o sinal', stub.enviados.map((x) => [x.email, x.tabela]));
    await notas(p, P4, 'Já com a base nova');
    ok(await ateQue(async () => (await inteiro(P4)).dados.notas === 'Já com a base nova') && igual(dinheiro((await inteiro(P4)).dados), dinheiro(comValores(8))), '1: e continua a gravar, com os valores intactos');

    // Voltar atrás na base de dados, também com a página aberta.
    await bd.sql(VOLTAR); stub.esquece();
    await volta(p); await espera(500);
    await notas(p, P4, 'Depois de voltar atrás');
    ok(await ateQue(async () => (await inteiro(P4)).dados.notas === 'Depois de voltar atrás') && (await p.$$(`#tabela tr[data-id]`)).length >= 4 && igual(dinheiro((await inteiro(P4)).dados), dinheiro(comValores(8))), '1: com a base de volta às regras antigas, o técnico continua a ler e a gravar');
    ok(ctx.erros.length === 0, '1: sem erros de JavaScript', ctx.erros);
    await ctx.close();
    bd.sqlFicheiro(VALORES, 'registo'); stub.esquece(); await stub.ligaTempoReal();
  }

  // ---------- 2. A página antiga com a base nova, com a sessão do escritório ----------
  {
    let antiga = null;
    try { antiga = execFileSync('git', ['-C', W, 'show', 'fe2bacd:website/registo/index.html'], { encoding: 'utf8', maxBuffer: 64e6 }); } catch (e) { /* o histórico não está cá */ }
    ok(antiga && !antiga.includes('v_pedidos'), '2: a página do commit fe2bacd (é preciso o histórico do git: fetch-depth 0)');
    const { ctx, page: p } = await entrar(CONTAS.escritorio, {}, null, (c) => c.route('**/registo/index.html*', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: antiga || '' })));
    await p.click('#rail-gerir'); await p.click('#subnav button:has-text("Tabela")'); await espera(400);
    ok(/7\s?001,01/.test(await p.$eval(`#tabela tr[data-id="${P4}"]`, (x) => x.textContent)), '2: a página antiga do escritório lê os pedidos com os valores', await p.$eval(`#tabela tr[data-id="${P4}"]`, (x) => x.textContent));
    await notas(p, P4, 'Da página antiga');
    ok(await ateQue(async () => (await inteiro(P4)).dados.notas === 'Da página antiga') && igual(dinheiro((await inteiro(P4)).dados), dinheiro(comValores(8))), '2: grava, com os valores');
    await escritorio(P4, { cliente: 'Visto na página antiga' });
    ok(await naLista(p, P4, 'Visto na página antiga'), '2: e recebe em tempo real', [stub.enviados.slice(-3).map((x) => x.tabela), stub.sockets.size, await p.evaluate(() => [(document.activeElement || {}).id, document.getElementById('sheetWrap').hidden])]);
    ok(ctx.erros.length === 0 && ctx.consola.length === 0, '2: sem erros', [ctx.erros, ctx.consola]);
    await ctx.close();
  }
  stub.desligaTempoReal();
  await fim();
} catch (e) { await rebentou(e); }
