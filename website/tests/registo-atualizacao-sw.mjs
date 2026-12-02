/* Registo: o aviso de versão nova (registo-atualizacao.mjs) com o service worker LIGADO. As outras suites bloqueiam-no.
   O sw.js guarda a página e os scripts juntos («uma página nova nunca corre com os scripts velhos»). O pedido de
   verificação ao index.html passava por ele e punha a página nova na cópia sem os scripts da mesma altura: uma abertura
   sem rede (ou com a rede fraca) corria a página nova com o motor de orçamentos velho.
   Aqui o servidor é próprio (em «localhost», onde o service worker se regista), sem Supabase nem base de dados: a página
   fica no ecrã de entrada, que chega para o aviso. A página e o motor levam um marcador de versão (S1/M1, depois S2/M2).
   1. Com o service worker a controlar a página, a cópia guardada tem a página e o motor da mesma versão (S1 e M1).
   2. Publica-se S2/M2 e a página volta ao primeiro plano: aparece o aviso, e a cópia continua com S1 e M1 (a verificação
      não toca na cópia).
   3. Fechada a página e sem rede, a abertura corre S1 e M1 (a mesma versão), não a página nova com o motor velho.
   4. Com rede, uma abertura nova traz S2 e M2 e a cópia fica com os dois.
   Uso: node website/tests/registo-atualizacao-sw.mjs (ou website/tests/registo/correr.sh). */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ok, fim, rebentou, nomeia, espera, ateQue, REGISTO } from './registo/comum.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
let S = 'S1', M = 'M1';
let browser = null, servidor = null;

try {
  nomeia('registo-atualizacao-sw');
  servidor = http.createServer((req, res) => {
    let p = new URL(req.url, 'http://x').pathname;
    if (p === '/registo/') p = '/registo/index.html';
    const f = path.join(REGISTO, p.replace(/^\/registo\//, ''));
    if (!p.startsWith('/registo/') || !f.startsWith(REGISTO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    let corpo = fs.readFileSync(f);
    if (p === '/registo/index.html') corpo = Buffer.concat([corpo, Buffer.from(`<script>window.__paginaV='${S}'</script>`)]);
    if (p === '/registo/orcamento-motor.js') corpo = Buffer.concat([corpo, Buffer.from(`\n;window.__motorV='${M}';\n`)]);
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(corpo);
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const BASE = `http://localhost:${servidor.address().port}`;
  browser = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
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

  S = 'S2'; M = 'M2';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => { const x = document.getElementById('versaoNova'); return x && !x.hidden; }, null, { timeout: 8000 }).catch(() => {});
  ok(await page.evaluate(() => !document.getElementById('versaoNova').hidden), '2: com a página nova no servidor, o aviso aparece');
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
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  await browser.close(); browser = null; servidor.close();
  await fim();
} catch (e) { try { if (browser) await browser.close(); if (servidor) servidor.close(); } catch (x) { /* já fechado */ } await rebentou(e); }
