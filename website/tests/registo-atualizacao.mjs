/* Registo: uma app deixada aberta num aparelho depois de uma publicação avisa que há uma versão nova (deploy-1).
   O service worker só troca a página numa abertura nova, e um iPad que guarda a app em memória podia correr o index.html
   velho durante dias, a ler e a gravar na base de dados nova. Por isso a página, no arranque, ao voltar ao primeiro plano
   e de 10 em 10 minutos com rede, vai buscar o registo/versao.txt com cache no-store e compara-o com a versão carimbada
   nela própria (a meta «versao-registo»; o publica.py escreve as duas).
   O que se confirma, com o teste a fazer de publica.py (carimba a página que serve com a versão do «servidor» e serve o
   versao.txt; mudar essa versão é publicar) e o relógio do Playwright para os 10 minutos:
   1. No arranque a página vê se há versão nova (um pedido ao versao.txt, sem cache) e, com a mesma, não mostra nada.
   2. Ao voltar ao primeiro plano com a página igual: um pedido, nenhum aviso.
   3. Com uma página nova no servidor: aparece, sem bloquear nada, «Há uma versão nova do registo» com o botão «Recarregar».
      A página não recarrega sozinha (a mesma janela, nenhuma navegação nova). «Recarregar» recarrega, e o aviso desaparece.
   4. De 10 em 10 minutos: antes dos 10 minutos nenhum pedido; aos 10, um pedido, e o aviso se a página mudou.
   5. Sem rede nenhuma: nenhum pedido (nem ao fim dos 10 minutos nem ao voltar ao primeiro plano) e nenhum aviso; com a rede de volta, avisa.
   6. Um erro (pedido cortado, resposta 500, ou uma página que não é o registo, como a de um Wi-Fi com entrada) fica sem aviso
      e sem erros na página; na vez seguinte, com a página nova, avisa.
   7. Com trabalho por gravar (um pedido novo a meio): «Recarregar» pergunta primeiro («Há alterações por guardar»); se se
      recusa, nada recarrega e o que se escreveu fica. «Mais tarde» esconde o aviso (sem recarregar) e, como a página
      continua velha, volta a avisar na vez seguinte. Se se aceita, recarrega.
   8. Com Definições mudadas e por guardar (Prazos), «Recarregar» também pergunta, e recusando o valor escrito fica.
   O service worker ligado (a página e os scripts na cópia guardada) está em registo-atualizacao-sw.mjs.
   Uso: node website/tests/registo-atualizacao.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, CONTAS } from './registo/comum.mjs';

const paginaIndex = (u) => u.pathname === '/registo/index.html';
const ficheiroVersao = (u) => u.pathname === '/registo/versao.txt';
let atual = '00000000000a'; // a versão publicada no «servidor» (como o publica.py a escreve): mudá-la é publicar uma versão nova
let modo = 'normal';      // 'normal', 'corta' (pedido cortado), '500', 'wifi' (página de outra coisa): só para o versao.txt, não a abertura
const pedidos = [];       // os pedidos ao versao.txt (os da verificação de versão)
let aberturas = 0;        // as aberturas da página (navegação)

try {
  await prepara('registo-atualizacao');
  const ctx = await aparelho();
  await ctx.clock.install();
  // O Chromium não manda cabeçalho nenhum para cache: 'no-store': vê-se no próprio fetch da página.
  await ctx.addInitScript(() => {
    const f = window.fetch; window.__cacheDoIndex = [];
    window.fetch = function (u, o) { if (/\/registo\/versao\.txt$/.test(String(u && u.url || u))) window.__cacheDoIndex.push(o && o.cache); return f.apply(this, arguments); };
  });
  await ctx.route(paginaIndex, async (route) => {
    if (route.request().resourceType() === 'document') aberturas++;
    const r = await route.fetch();
    const t = await r.text();
    ok(t.includes('<meta name="versao-registo" content="">'), 'a página do repositório tem o lugar da versão (a meta «versao-registo» vazia)');
    return route.fulfill({ response: r, body: t.replace('<meta name="versao-registo" content="">', `<meta name="versao-registo" content="${atual}">`) });
  });
  await ctx.route(ficheiroVersao, async (route) => {
    pedidos.push({ modo });
    if (modo === 'corta') return route.abort('failed');
    if (modo === '500') return route.fulfill({ status: 500, contentType: 'text/plain', body: 'erro' });
    if (modo === 'wifi') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><head><title>Entre no Wi-Fi</title></head><body>Entre</body></html>' });
    return route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: atual + '\n' });
  });
  const aviso = (page) => page.$eval('#versaoNova', (x) => ({ visivel: !x.hidden && x.getBoundingClientRect().height > 0, texto: x.innerText, botao: !!x.querySelector('button') })).catch(() => null);
  const voltaAoPrimeiroPlano = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const entrada = async () => {
    const page = await abre(ctx);
    await entra(page, CONTAS.escritorio);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
    await page.waitForLoadState('networkidle');
    return page;
  };

  // 1. Arranque.
  const page = await entrada();
  await page.evaluate(() => { window.__mesmaJanela = 1; });
  ok(await ateQue(() => pedidos.length >= 1), '1: no arranque a página pede o versao.txt para ver se há versão nova', pedidos.length);
  const caches = await page.evaluate(() => window.__cacheDoIndex);
  ok(caches.length >= 1 && caches.every((c) => c === 'no-store'), '1: o pedido é sem cache (cache: no-store)', caches);
  let a = await aviso(page);
  ok(a && !a.visivel, '1: sem aviso no arranque', a);
  const aberturas0 = aberturas;

  // 2. Ao voltar ao primeiro plano, com a página igual.
  let n = pedidos.length;
  await voltaAoPrimeiroPlano(page);
  ok(await ateQue(() => pedidos.length === n + 1), '2: ao voltar ao primeiro plano a página vê se há versão nova', pedidos.length - n);
  await espera(300);
  a = await aviso(page);
  ok(a && !a.visivel, '2: com a página igual, sem aviso', a);

  // 3. Publica-se uma versão nova.
  atual = '00000000000b';
  await voltaAoPrimeiroPlano(page);
  await page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: 8000 }).catch(() => {});
  a = await aviso(page);
  ok(a && a.visivel && /Há uma versão nova do registo/.test(a.texto) && a.botao && /Recarregar/.test(a.texto), '3: aparece «Há uma versão nova do registo» com o botão «Recarregar»', a);
  const caixa = await page.$eval('#versaoNova', (x) => { const r = x.getBoundingClientRect(); return { h: r.height, w: r.width, vw: window.innerWidth, vh: window.innerHeight }; }).catch(() => ({}));
  ok(caixa.h > 0 && caixa.h < 90 && caixa.w <= caixa.vw, '3: o aviso é uma faixa pequena, que não tapa o ecrã', caixa);
  await espera(800);
  ok(await page.evaluate(() => window.__mesmaJanela === 1) && aberturas === aberturas0, '3: a página não recarrega sozinha', [aberturas, aberturas0]);
  await page.click('#versaoRecarregar');
  await ateQue(() => aberturas === aberturas0 + 1);
  await page.waitForFunction(() => document.getElementById('userTxt') && document.getElementById('userTxt').textContent.trim() !== '', null, { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  ok(await page.evaluate(() => window.__mesmaJanela === undefined), '3: «Recarregar» recarrega a página', aberturas);
  await espera(300);
  a = await aviso(page);
  ok(a && !a.visivel, '3: depois de recarregar, sem aviso (já corre a versão nova)', a);

  // 4. De 10 em 10 minutos.
  atual = '00000000000c';
  n = pedidos.length;
  await ctx.clock.fastForward('09:00');
  await espera(300);
  ok(pedidos.length === n, '4: antes dos 10 minutos, nenhum pedido', pedidos.length - n);
  await ctx.clock.fastForward('01:10');
  ok(await ateQue(() => pedidos.length > n), '4: aos 10 minutos, a página vê outra vez', pedidos.length - n);
  await page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: 8000 }).catch(() => {});
  a = await aviso(page);
  ok(a && a.visivel && /Há uma versão nova do registo/.test(a.texto), '4: e avisa, porque a página mudou', a);

  // 5. Sem rede nenhuma.
  await page.click('#versaoRecarregar');
  await ateQue(() => aberturas === aberturas0 + 2);
  await page.waitForFunction(() => document.getElementById('userTxt') && document.getElementById('userTxt').textContent.trim() !== '', null, { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  atual = '00000000000d';
  await ctx.setOffline(true);
  await espera(200);
  n = pedidos.length;
  await voltaAoPrimeiroPlano(page);
  await ctx.clock.fastForward('11:00');
  await espera(500);
  ok(pedidos.length === n, '5: sem rede, nenhum pedido (nem ao voltar ao primeiro plano nem aos 10 minutos)', pedidos.length - n);
  a = await aviso(page);
  ok(a && !a.visivel, '5: sem rede, sem aviso', a);
  await ctx.setOffline(false);
  await voltaAoPrimeiroPlano(page);
  await page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: 8000 }).catch(() => {});
  a = await aviso(page);
  ok(a && a.visivel, '5: com a rede de volta, avisa', a);

  // 6. Erros: em silêncio.
  await page.click('#versaoRecarregar');
  await ateQue(() => aberturas === aberturas0 + 3);
  await page.waitForFunction(() => document.getElementById('userTxt') && document.getElementById('userTxt').textContent.trim() !== '', null, { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  atual = '00000000000e';
  for (const m of ['corta', '500', 'wifi']) {
    modo = m; n = pedidos.length;
    await voltaAoPrimeiroPlano(page);
    ok(await ateQue(() => pedidos.length === n + 1), `6: com o pedido «${m}», a página tentou`, pedidos.length - n);
    await espera(400);
    a = await aviso(page);
    ok(a && !a.visivel, `6: com o pedido «${m}», sem aviso`, a);
  }
  modo = 'normal';
  await voltaAoPrimeiroPlano(page);
  await page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: 8000 }).catch(() => {});
  a = await aviso(page);
  ok(a && a.visivel, '6: na vez seguinte, com a página nova, avisa', a);

  // 7. Trabalho por gravar.
  const dialogos = [];
  let responde = false;
  page.on('dialog', (d) => { dialogos.push(d.message()); return responde ? d.accept() : d.dismiss(); });
  await page.click('#railNovo');
  await formularioPronto(page, '#d-cliente');
  await page.fill('#d-cliente', 'Cliente a meio');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  a = await aviso(page);
  ok(a && a.visivel, '7: o aviso está à vista com o formulário aberto', a);
  await page.evaluate(() => { window.__mesmaJanela = 1; });
  const a7 = aberturas;
  await page.click('#versaoRecarregar');
  await espera(1200);
  ok(dialogos.length === 1 && /por guardar/.test(dialogos[0]), '7: «Recarregar» com um formulário a meio pergunta primeiro', dialogos);
  ok(aberturas === a7 && await page.evaluate(() => window.__mesmaJanela === 1), '7: recusando, a página não recarrega', [aberturas, a7]);
  ok(await page.inputValue('#d-cliente') === 'Cliente a meio', '7: e o que se escreveu fica');
  ok(/Mais tarde/.test((await aviso(page)).texto), '7: o aviso tem o botão «Mais tarde»');
  await page.click('#versaoDepois');
  a = await aviso(page);
  ok(a && !a.visivel && aberturas === a7, '7: «Mais tarde» esconde o aviso sem recarregar', a);
  await voltaAoPrimeiroPlano(page);
  await page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: 8000 }).catch(() => {});
  a = await aviso(page);
  ok(a && a.visivel, '7: como a página continua velha, volta a avisar na vez seguinte', a);
  responde = true;
  await page.click('#versaoRecarregar');
  await ateQue(() => aberturas === a7 + 1);
  ok(dialogos.length === 2 && aberturas === a7 + 1, '7: aceitando, recarrega', [dialogos.length, aberturas, a7]);

  // 8. Definições mudadas e por guardar (Prazos, do escritório): o campo já sem o cursor, como depois de carregar com o rato.
  await page.waitForFunction(() => document.getElementById('userTxt') && document.getElementById('userTxt').textContent.trim() !== '', null, { timeout: 15000 });
  await page.waitForLoadState('networkidle');
  responde = false;
  await page.evaluate(() => { location.hash = '#prazos'; });
  await page.waitForSelector('#pz-limite', { state: 'visible' });
  const limite0 = await page.inputValue('#pz-limite');
  await page.fill('#pz-limite', '99');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  atual = '00000000000f';
  await voltaAoPrimeiroPlano(page);
  await page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: 8000 }).catch(() => {});
  a = await aviso(page);
  ok(a && a.visivel, '8: o aviso está à vista com os Prazos mudados', a);
  await page.evaluate(() => { window.__mesmaJanela = 1; });
  const a8 = aberturas, d8 = dialogos.length;
  await page.click('#versaoRecarregar');
  await espera(1200);
  ok(dialogos.length === d8 + 1 && /por guardar/.test(dialogos[d8] || ''), '8: «Recarregar» com os Prazos por guardar pergunta primeiro', dialogos.slice(d8));
  ok(aberturas === a8 && await page.evaluate(() => window.__mesmaJanela === 1), '8: recusando, a página não recarrega', [aberturas, a8]);
  ok(await page.inputValue('#pz-limite') === '99' && limite0 !== '99', '8: e o valor escrito fica', [limite0, await page.inputValue('#pz-limite')]);

  await espera(200);
  ok(ctx.erros.length === 0, 'sem erros de JavaScript', ctx.erros);
  // O pedido cortado e a resposta 500 do teste aparecem na consola do browser: são os esperados.
  const resto = ctx.consola.filter((m) => !/ERR_FAILED|status of 500/.test(m));
  ok(resto.length === 0, 'sem erros na consola (além do pedido cortado e do 500 de propósito)', resto);
  await fim();
} catch (e) { await rebentou(e); }
