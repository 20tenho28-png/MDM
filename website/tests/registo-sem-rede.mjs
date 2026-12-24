/* Registo sem rede: a mudança fica na fila do aparelho e grava-se quando a rede volta (LEIA-ME, «Sem rede»).
   Chromium com o Supabase simulado por um Postgres local (website/tests/registo/), dados inventados.
   1. Sem rede nenhuma (context.setOffline do Playwright: navigator.onLine passa a falso e todos os pedidos falham):
      no PED0001, «Precisa de visita» e depois «Mudar a próxima ação» (as duas no menu «Mais»). A página diz «Sem rede: fica guardado neste aparelho»,
      mostra o pedido já mudado, a barra de cima conta a alteração guardada, a fila do aparelho tem o pedido (uma entrada,
      duas mudanças) e nada chega à base de dados (versão 1, nenhum pedido ao stub).
      Com a rede de volta (evento «online»), a fila envia-se sozinha: versão 2, estado «Visita por marcar», a próxima ação
      da segunda mudança, as duas mudanças (pela ordem) no evento da gravação, com o email do escritório, a fila vazia e a barra sem alterações.
   2. Rede fraca (navigator.onLine continua verdadeiro, mas o pedido ao Supabase cai: stub.cortado): no PED0002, «Mudar
      ação». O guardar_pedido falha por rede, a mudança vai para a fila e a base de dados não muda. Quando a rede volta e
      a página volta ao primeiro plano (visibilitychange: relê), a primeira resposta boa envia a fila: a mudança fica
      gravada e a fila vazia.
   Uso: node website/tests/registo-sem-rede.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED, maisDaFicha } from './registo/comum.mjs';

const pedido = async (id) => (await bd.json(`select versao, atualizado_por, dados from pedidos where id = '${id}'`))[0];
const eventos = async (id) => bd.json(`select texto, por from eventos where pedido_id = '${id}' order by id`);
const fila = (page) => page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x));
  return k ? JSON.parse(localStorage.getItem(k)) : [];
});
const barra = (page) => page.$eval('#offBar', (x) => (x.hidden ? '' : x.innerText));

async function mudarAcao(page, texto) {
  await maisDaFicha(page, 'Mudar a próxima ação');
  await formularioPronto(page, '#t-acao');
  await page.fill('#t-acao', texto);
  await page.click('#t-ok');
  await page.waitForSelector('#t-acao', { state: 'detached', timeout: 5000 }).catch(() => {});
}

try {
  await prepara('registo-sem-rede');
  // O PED0001 da semente entrou em «Novo» há 24 horas certas e o prazo de um Novo P2 são 9 horas úteis: num dia útil, das 9h
  // às 18h, a seguir a outro dia útil, essas 24 horas valem 9 horas úteis e mais os segundos da suite, o pedido passa o
  // prazo e a mudança traz, e bem, «Escalado de P2 para P1» à frente (a suite falhava de terça a sexta à tarde e passava
  // à noite, à segunda e ao fim de semana). A escalada não é o que aqui se verifica: o pedido entra em «Novo» agora mesmo,
  // e o evento da gravação é igual a qualquer dia e hora.
  await bd.sql(`update public.pedidos set dados = dados || jsonb_build_object('entrouNoEstado', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) where id = '${PED(1)}'`);
  const ctx = await aparelho();
  const page = await abre(ctx, '#p/' + PED(1));
  await entra(page, CONTAS.escritorio);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await page.waitForSelector('#sheetWrap #fichaFalta');
  await page.waitForLoadState('networkidle');

  // 1. Sem rede nenhuma.
  await ctx.setOffline(true);
  await espera(200);
  ok(await page.evaluate(() => navigator.onLine === false), '1: o browser está sem rede');
  stub.limpa();
  await maisDaFicha(page, 'Precisa de visita');
  await formularioPronto(page, '#t-acao');
  await page.click('#t-ok');
  await page.waitForFunction(() => /Sem rede: fica guardado neste aparelho/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => {});
  ok(/Sem rede: fica guardado neste aparelho/.test(await page.evaluate(() => document.body.innerText)), '1: a página diz que fica guardado neste aparelho');
  await page.waitForFunction(() => /Visita por marcar/.test(document.querySelector('#sheetWrap .est-barra [aria-current="step"]').textContent), null, { timeout: 5000 }).catch(() => {});
  ok(/Visita por marcar/.test(await page.$eval('#sheetWrap .est-barra [aria-current="step"]', (x) => x.textContent)), '1: o pedido mostra-se já mudado');
  await mudarAcao(page, 'Ação feita sem rede');
  let f = await fila(page);
  ok(f.length === 1 && f[0].id === PED(1) && f[0].n === 2 && f[0].versao === 1 && f[0].doc.estado === 'visita_por_marcar' && f[0].doc.proximaAcao === 'Ação feita sem rede',
    '1: a fila do aparelho tem o pedido, com as duas mudanças, a partir da versão 1', f.map((x) => ({ id: x.id, n: x.n, versao: x.versao })));
  const b = await barra(page);
  ok(/1 alteração guardada neste aparelho/.test(b) || /guardad[ao]s? neste aparelho/.test(b), '1: a barra de cima conta a alteração guardada', b);
  let p = await pedido(PED(1));
  ok(p.versao === 1 && p.dados.estado === 'novo', '1: nada chegou à base de dados', [p.versao, p.dados.estado]);
  ok(!stub.registo.some((r) => /guardar_pedido/.test(r.caminho) && r.status === 200), '1: nenhuma gravação chegou ao stub', stub.registo.filter((r) => /guardar_pedido/.test(r.caminho)));

  // A rede volta.
  await ctx.setOffline(false);
  p = await ateQue(async () => { const x = await pedido(PED(1)); return x.versao >= 2 ? x : null; }, 10000) || await pedido(PED(1));
  ok(p.versao === 2 && p.dados.estado === 'visita_por_marcar' && p.dados.proximaAcao === 'Ação feita sem rede' && p.atualizado_por === CONTAS.escritorio.email,
    '1: com a rede de volta, a fila grava-se sozinha (versão 2, as duas mudanças)', [p.versao, p.dados.estado, p.dados.proximaAcao]);
  const ev = (await eventos(PED(1))).slice(1);
  // Hoje as mudanças que esperaram na fila entram num só evento, pela ordem, separadas por « · » (eventoDe, na página).
  ok(ev.length === 1 && /^Novo → Visita por marcar.* · Próxima ação: Ação feita sem rede/.test(ev[0].texto) && ev[0].por === CONTAS.escritorio.email,
    '1: as duas mudanças ficam no evento da gravação, pela ordem', ev);
  ok(p.dados.prioridade === 'P2' && !p.dados.escalado, '1: um pedido dentro do prazo não sobe de prioridade ao mudar de estado', [p.dados.prioridade, p.dados.escalado]);
  f = await ateQue(async () => ((await fila(page)).length === 0 ? [] : null), 5000) || await fila(page);
  ok(f.length === 0, '1: a fila fica vazia', f.length);
  await page.waitForFunction(() => !/guardad[ao]s? neste aparelho/.test(document.getElementById('offBar').hidden ? '' : document.getElementById('offBar').innerText), null, { timeout: 5000 }).catch(() => {});
  ok(!/guardad[ao]s? neste aparelho/.test(await barra(page)), '1: a barra deixa de contar alterações por enviar', await barra(page));

  // 2. Rede fraca: navigator.onLine verdadeiro, mas os pedidos ao Supabase caem.
  await page.goto(page.url().replace(/#.*$/, '') + '#p/' + PED(2));
  await page.waitForSelector('#sheetWrap #fichaFalta');
  await page.waitForLoadState('networkidle');
  stub.cortado = true;
  stub.limpa();
  await mudarAcao(page, 'Ação com a rede fraca');
  // Duas ordens possíveis, as duas certas: ou o guardar_pedido sai e cai, ou uma leitura de fundo (a agenda, o recarregar)
  // cai primeiro, a página passa a contar-se sem rede e põe a mudança na fila sem tentar. Em nenhuma chega ao stub.
  ok(stub.registo.some((r) => r.cortado), '2: pelo menos um pedido ao Supabase caiu por rede', stub.registo.map((r) => r.caminho));
  ok(!stub.registo.some((r) => /guardar_pedido/.test(r.caminho) && r.status === 200), '2: nenhuma gravação chegou ao stub', stub.registo.filter((r) => /guardar_pedido/.test(r.caminho)).map((r) => r.status));
  f = await fila(page);
  ok(f.length === 1 && f[0].id === PED(2) && f[0].doc.proximaAcao === 'Ação com a rede fraca', '2: a mudança ficou na fila do aparelho', f.map((x) => x.id));
  p = await pedido(PED(2));
  ok(p.versao === 1 && p.dados.proximaAcao !== 'Ação com a rede fraca', '2: a base de dados não mudou', [p.versao, p.dados.proximaAcao]);
  stub.cortado = false;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  p = await ateQue(async () => { const x = await pedido(PED(2)); return x.versao >= 2 ? x : null; }, 15000) || await pedido(PED(2));
  ok(p.versao === 2 && p.dados.proximaAcao === 'Ação com a rede fraca', '2: com a rede de volta, a mudança grava-se', [p.versao, p.dados.proximaAcao]);
  f = await ateQue(async () => ((await fila(page)).length === 0 ? [] : null), 5000) || await fila(page);
  ok(f.length === 0, '2: a fila fica vazia', f.length);

  await espera(200);
  ok(ctx.erros.length === 0, 'sem erros de JavaScript', ctx.erros);
  // Os pedidos que caíram de propósito aparecem na consola como falhas de rede; nada mais pode lá estar.
  const consola = ctx.consola.filter((m) => !/net::ERR_(INTERNET_DISCONNECTED|BLOCKED_BY_CLIENT|FAILED)/.test(m));
  ok(consola.length === 0, 'sem erros na consola além das falhas de rede provocadas', consola);
  await fim();
} catch (e) { await rebentou(e); }
