/* Registo: o aviso de versão nova (registo-atualizacao.mjs) com o service worker LIGADO. As outras suites bloqueiam-no.
   O sw.js guarda a página e os scripts juntos («uma página nova nunca corre com os scripts velhos»). A verificação não
   pode pôr nada na cópia, e a versão que a página compara é a que ela própria traz carimbada (a meta «versao-registo»,
   que o publica.py escreve), não a do primeiro pedido ao servidor: uma página aberta da cópia (sem rede, ou com a rede
   fraca) é velha e tem de avisar.
   Aqui o servidor é próprio (em «localhost», onde o service worker se regista), sem Supabase nem base de dados: a página
   fica no ecrã de entrada, que chega para o aviso. Faz de publica.py: carimba a página com a versão e serve o
   registo/versao.txt. A página e o motor levam um marcador de versão (S1/M1, depois S2/M2, ...).
   1. Com o service worker a controlar a página, a cópia guardada tem a página e o motor da mesma versão (S1 e M1).
   2. Publica-se S2/M2 e a página volta ao primeiro plano: aparece o aviso, e a cópia continua com S1 e M1 (a verificação
      não toca na cópia).
   3. Fechada a página e sem rede, a abertura corre S1 e M1 (a mesma versão), não a página nova com o motor velho.
   4. Com rede, uma abertura nova traz S2 e M2, a cópia fica com os dois, e não há aviso (já corre a versão nova).
   5. Publica-se S3 e abre-se sem rede: corre S2, da cópia, sem aviso nem pedido. Quando a rede volta (sem mais nada),
      avisa: a página sabe que é a S2.
   6. Publica-se S4 com a rede fraca na abertura (mais de 4 s): a página sai da cópia (S2) e avisa logo no arranque.
   7. Nenhuma verificação ficou na cópia do service worker (nenhuma chave com «versao»).
   Uso: node website/tests/registo-atualizacao-sw.mjs (ou website/tests/registo/correr.sh). */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ok, fim, rebentou, nomeia, espera, ateQue, REGISTO } from './registo/comum.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
// A versão de cada publicação, como o publica.py a escreve (12 algarismos hexadecimais).
const V = { S1: '0000000000a1', S2: '0000000000a2', S3: '0000000000a3', S4: '0000000000a4' };
let S = 'S1', M = 'M1', lento = 0;
const verificacoes = [];  // os pedidos ao registo/versao.txt que chegaram ao servidor
let browser = null, servidor = null;

try {
  nomeia('registo-atualizacao-sw');
  servidor = http.createServer(async (req, res) => {
    let p = new URL(req.url, 'http://x').pathname;
    if (p === '/registo/versao.txt') {
      verificacoes.push(S);
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' });
      return res.end(V[S] + '\n');
    }
    if (p === '/registo/') p = '/registo/index.html';
    const f = path.join(REGISTO, p.replace(/^\/registo\//, ''));
    if (!p.startsWith('/registo/') || !f.startsWith(REGISTO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    let corpo = fs.readFileSync(f);
    if (p === '/registo/index.html') {
      if (lento) await espera(lento);
      corpo = Buffer.from(corpo.toString('utf8').replace('<meta name="versao-registo" content="">', `<meta name="versao-registo" content="${V[S]}">`) + `<script>window.__paginaV='${S}'</script>`);
    }
    if (p === '/registo/orcamento-motor.js') corpo = Buffer.concat([corpo, Buffer.from(`\n;window.__motorV='${M}';\n`)]);
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(corpo);
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const BASE = `http://localhost:${servidor.address().port}`;
  browser = await chromium.launch({ args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
  const ctx = await browser.newContext({ serviceWorkers: 'allow', locale: 'pt-PT' });
  await ctx.route((u) => !u.href.startsWith(BASE), (r) => r.abort());
  const erros = [];
  const vigia = (p) => p.on('pageerror', (e) => erros.push(e.message));

  const versoes = (page) => page.evaluate(() => ({ pagina: window.__paginaV, motor: window.__motorV }));
  const copia = (page) => page.evaluate(async () => {
    const c = await caches.open((await caches.keys()).find((k) => k.startsWith('registo-mdm-')));
    const i = await c.match('index.html'), m = await c.match('orcamento-motor.js');
    const ti = i ? await i.text() : '', tm = m ? await m.text() : '';
    return { pagina: (ti.match(/__paginaV='(\w+)'/) || [])[1], motor: (tm.match(/__motorV='(\w+)'/) || [])[1] };
  });
  const aviso = (page) => page.evaluate(() => { const x = document.getElementById('versaoNova'); return !!x && !x.hidden; }).catch(() => null);
  const esperaAviso = (page, ms = 8000) => page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: ms }).catch(() => {});

  const page = await ctx.newPage();
  vigia(page);
  await page.goto(BASE + '/registo/index.html');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(() => {});
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), '1: o service worker controla a página');
  await espera(1500);
  const v1 = await versoes(page);
  ok(v1.pagina === 'S1' && v1.motor === 'M1', '1: a correr S1 e M1', v1);
  const c1 = await copia(page);
  ok(c1.pagina === 'S1' && c1.motor === 'M1', '1: a cópia guardada tem a página e o motor da mesma versão', c1);
  ok(!(await aviso(page)), '1: sem aviso (a página e o servidor têm a mesma versão)');

  S = 'S2'; M = 'M2';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await esperaAviso(page);
  ok(await aviso(page), '2: com a página nova no servidor, o aviso aparece');
  await espera(800);
  const c2 = await copia(page);
  ok(c2.pagina === 'S1' && c2.motor === 'M1', '2: a verificação não mexe na cópia guardada (continua S1 e M1, não a página nova com o motor velho)', c2);

  await page.close();
  await ctx.setOffline(true);
  const p2 = await ctx.newPage();
  vigia(p2);
  await p2.goto(BASE + '/registo/index.html').catch(() => {});
  await ateQue(async () => (await versoes(p2).catch(() => ({}))).pagina, 8000);
  await espera(800);
  const v3 = await versoes(p2).catch(() => ({}));
  ok(v3.pagina === 'S1' && v3.motor === 'M1', '3: sem rede, a abertura corre a página e o motor da mesma versão (S1 e M1)', v3);

  await ctx.setOffline(false);
  await p2.close();
  const p3 = await ctx.newPage();
  vigia(p3);
  await p3.goto(BASE + '/registo/index.html');
  await ateQue(async () => (await versoes(p3)).pagina === 'S2', 8000);
  await espera(1500);
  const v4 = await versoes(p3);
  ok(v4.pagina === 'S2' && v4.motor === 'M2', '4: com rede, uma abertura nova traz a página e o motor novos', v4);
  const c4 = await copia(p3);
  ok(c4.pagina === 'S2' && c4.motor === 'M2', '4: e a cópia fica com os dois', c4);
  ok(!(await aviso(p3)), '4: e não avisa (já corre a versão nova)');
  await p3.close();

  // 5. Aberta sem rede (da cópia, S2) depois de publicada a S3; a rede volta com a app no ecrã.
  S = 'S3'; M = 'M3';
  await ctx.setOffline(true);
  const p5 = await ctx.newPage();
  vigia(p5);
  await p5.goto(BASE + '/registo/index.html').catch(() => {});
  await ateQue(async () => (await versoes(p5).catch(() => ({}))).pagina, 8000);
  const n5 = verificacoes.length;
  await p5.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))).catch(() => {});
  await espera(800);
  const v5 = await versoes(p5).catch(() => ({}));
  ok(v5.pagina === 'S2', '5: sem rede, a abertura corre a página da cópia (S2)', v5);
  ok(!(await aviso(p5)) && verificacoes.length === n5, '5: sem rede, nem pedido nem aviso', verificacoes.length - n5);
  await ctx.setOffline(false);
  await esperaAviso(p5);
  ok(await aviso(p5), '5: quando a rede volta, avisa (a página da cópia é a S2 e o servidor já tem a S3)', { verificacoes: verificacoes.slice(n5) });
  const c6 = await copia(p5);
  await p5.close();

  // 6. A rede fraca na abertura: a página sai da cópia ao fim de 4 s.
  S = 'S4'; M = 'M4'; lento = 6000;
  const p6 = await ctx.newPage();
  vigia(p6);
  await p6.goto(BASE + '/registo/index.html', { timeout: 20000 }).catch(() => {});
  await ateQue(async () => (await versoes(p6).catch(() => ({}))).pagina, 10000);
  lento = 0;
  const v6 = await versoes(p6).catch(() => ({}));
  ok(v6.pagina && v6.pagina === c6.pagina && v6.pagina !== 'S4', '6: com a rede fraca, a página sai da cópia (a versão velha)', { v6, c6 });
  await esperaAviso(p6);
  ok(await aviso(p6), '6: e avisa logo, porque o servidor já tem a versão nova', v6);

  // 7. A cópia do service worker não guarda as verificações.
  const chaves = await p6.evaluate(async () => {
    const out = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url);
    return out;
  });
  ok(chaves.length > 0 && !chaves.some((u) => /versao/.test(u)), '7: nenhuma verificação de versão ficou na cópia do service worker', chaves.map((u) => u.replace(BASE, '')));
  await p6.close();

  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  await browser.close(); browser = null; servidor.close();
  await fim();
} catch (e) { try { if (browser) await browser.close(); if (servidor) servidor.close(); } catch (x) { /* já fechado */ } await rebentou(e); }
