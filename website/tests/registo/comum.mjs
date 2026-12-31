/* Peças comuns às suites de browser do registo (website/tests/registo-*.mjs).

   Como funciona, de ponta a ponta:
   1. bd.mjs liga um Postgres local (fora do repositório, em /var/tmp) com os SQL de produção do registo, o
      supabase-shim.sql (o mínimo do Supabase: papéis anon e authenticated, auth.jwt(), a publicação do tempo real) e a
      semente.sql (dados inventados). Cada suite começa com uma cópia limpa.
   2. Um servidor HTTP local serve website/registo/ tal como está (index.html, supabase.min.js, motor), em 127.0.0.1:
      o service worker só se regista em https ou em «localhost», por isso não entra nos testes (e o contexto bloqueia-o).
   3. O Chromium do Playwright abre a página. Cada pedido ao SUPABASE_URL vai para o stub (stub-supabase.mjs), que
      responde a partir do Postgres com o papel e as claims da sessão; qualquer outro endereço fora de 127.0.0.1 (as
      letras do Google) recebe uma resposta vazia, sem rede. O Chromium arranca também com a resolução de nomes desligada
      (só 127.0.0.1 resolve): mesmo que algo fugisse às rotas, não chegava a lado nenhum, e a suite falha se acontecer.
      O proxy do ambiente (HTTPS_PROXY) troca-se por uma armadilha local que só anota: se o Chromium voltar a usá-lo, a
      tentativa fica em «tentativas», não sai da máquina, e a suite falha em fim(), já com o browser fechado.
   4. As suites usam ok() para cada verificação e acabam com fim(), que fecha tudo e sai com 1 se alguma falhou.

   Uma suite corre sozinha (node website/tests/registo-entrada.mjs): se o Postgres de teste não estiver ligado, liga-o e
   desliga-o no fim. O correr.sh liga-o uma vez para todas. */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as bd from './bd.mjs';
import { criaStub, SUPABASE_HOST } from './stub-supabase.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const W = path.resolve(AQUI, '../..');
// MDM_REGISTO_DIR serve outra cópia da app (só para provar que as suites apanham um erro posto de propósito numa cópia,
// erro-de-proposito.sh); por omissão, website/registo/ tal como está no repositório.
export const REGISTO = path.resolve(process.env.MDM_REGISTO_DIR || path.join(W, 'registo'));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const CONTAS = {
  chefe: { email: 'chefe@registo-teste.invalid', senha: 'teste-chefe', nome: 'Chefe Teste' },
  escritorio: { email: 'escritorio@registo-teste.invalid', senha: 'teste-escritorio', nome: 'Escritório Teste' },
  tecnico: { email: 'tecnico@registo-teste.invalid', senha: 'teste-tecnico', nome: 'Técnico Teste' },
  intruso: { email: 'intruso@registo-teste.invalid', senha: 'teste-intruso', nome: null },
};
export const ANO = new Date().getFullYear();
export const PED = (n) => `PED${String(n).padStart(4, '0')}_${ANO}`;

let falhas = 0, oks = 0;
const t0 = Date.now();
let nomeSuite = 'registo';
// Para as suites que não chamam prepara() (sem base de dados): o nome que aparece no resumo.
export function nomeia(nome) { nomeSuite = nome; }
export function ok(cond, msg, extra) {
  if (cond) { oks++; return true; }
  falhas++;
  console.log('FALHA ' + msg + (extra === undefined ? '' : ' ' + JSON.stringify(extra).slice(0, 800)));
  return false;
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
// Serve website/registo/ e, para os logótipos da folha do orçamento, website/assets/.
function estatico() {
  return http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // Como no site: o registo só existe em /registo/ (e a página também em /registo, sem a barra); na raiz não há nada dele.
    if (!/^\/(registo|assets)(\/|$)/.test(p)) { res.writeHead(404); return res.end(); }
    let f = p.startsWith('/assets/') ? path.join(W, p) : path.join(REGISTO, p.replace(/^\/registo/, ''));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!(f.startsWith(REGISTO) || f.startsWith(path.join(W, 'assets'))) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
}

let servidor = null, browser = null, liguei = false;
export let BASE = '';
export const stub = criaStub();
export const escapes = [];
export const tentativas = [];
let armadilha = null;
async function armaArmadilha() {
  armadilha = http.createServer((req, res) => { tentativas.push(req.url); res.writeHead(403); res.end(); });
  armadilha.on('connect', (req, sock) => { tentativas.push(req.url); sock.on('error', () => {}); sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); });
  await new Promise((r) => armadilha.listen(0, '127.0.0.1', r));
  armadilha.unref();
  for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy']) process.env[k] = `http://127.0.0.1:${armadilha.address().port}`;
}
// Um contexto sem o stub nem as rotas: só para provar que, mesmo assim, o browser não chega ao Supabase verdadeiro.
export const contextoSemRotas = () => browser.newContext();

// Liga o Postgres (se preciso), repõe a cópia limpa, o servidor local e o Chromium.
export async function prepara(nome) {
  nomeSuite = nome;
  if (!bd.ligado()) { bd.arranca(); liguei = true; }
  bd.repoe();
  await armaArmadilha();
  servidor = estatico();
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  BASE = `http://127.0.0.1:${servidor.address().port}`;
  // Sem proxy («--no-proxy-server» não chega: a variável de ambiente ganha-lhe): com HTTPS_PROXY no ambiente era o proxy que resolvia os nomes, e um pedido que fugisse às rotas (por exemplo um que
  // estivesse a meio quando o contexto fecha) saía da máquina em direção à base de dados verdadeira.
  browser = await chromium.launch({ args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  for (const [sinal, rc] of [['SIGINT', 130], ['SIGTERM', 143]]) process.on(sinal, async () => { await arruma(); process.exit(rc); });
}

async function arruma() {
  try { stub.limpaArmazem(); } catch (e) { /* sem ficheiros */ }
  try { if (browser) await browser.close(); } catch (e) { /* já fechado */ }
  try { if (servidor) servidor.close(); } catch (e) { /* já fechado */ }
  try { if (armadilha) armadilha.close(); } catch (e) { /* já fechada */ }
  if (liguei) { try { bd.para(); } catch (e) { /* já parado */ } liguei = false; }
}

// Um contexto do browser (um aparelho): stub do Supabase, nada para fora, erros da página contados.
export async function aparelho({ largura = 1280, altura = 900, tatil = false, antes } = {}) {
  const ctx = await browser.newContext({ viewport: { width: largura, height: altura }, hasTouch: tatil, isMobile: false, serviceWorkers: 'block', locale: 'pt-PT', timezoneId: 'Europe/Lisbon' });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') return route.continue();
    if (u.hostname === SUPABASE_HOST || /supabase/.test(u.hostname)) {
      // Só chega aqui o que o stub não apanhou: é uma fuga.
      escapes.push(route.request().url());
      return route.abort('blockedbyclient');
    }
    // As letras do Google e outros recursos de fora: resposta vazia, sem rede.
    return route.fulfill({ status: 200, contentType: /css/.test(u.pathname) || /fonts\.googleapis/.test(u.hostname) ? 'text/css' : 'text/plain', body: '' });
  });
  await stub.liga(ctx);
  if (antes) await ctx.addInitScript(antes);
  ctx.erros = [];
  ctx.consola = [];
  ctx.on('page', (p) => vigia(ctx, p));
  return ctx;
}
function vigia(ctx, page) {
  page.on('pageerror', (e) => { ctx.erros.push(e.message); });
  page.on('console', (m) => { if (m.type() === 'error') ctx.consola.push(m.text()); });
}

export async function abre(ctx, hash = '') {
  const page = await ctx.newPage();
  await page.goto(`${BASE}/registo/index.html${hash}`);
  return page;
}

// Entrar pela página de entrada, como uma pessoa.
export async function entra(page, conta) {
  await page.waitForSelector('#l-email', { state: 'visible' });
  await page.fill('#l-email', conta.email);
  await page.fill('#l-pass', conta.senha);
  await page.click('#l-ok');
}
// Espera que a leitura inicial acabe (a lista de pedidos desenhada).
export async function esperaPronto(page, ms = 15000) {
  await page.waitForFunction(() => {
    const app = document.getElementById('app') || document.querySelector('.app');
    return document.documentElement.dataset && window.__registoPronto !== false && !!document.querySelector('#userTxt') && document.querySelector('#userTxt').textContent.trim() !== '';
  }, null, { timeout: ms });
  await page.waitForLoadState('networkidle').catch(() => {});
}

export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// Espera (do lado do Node) até a condição dar verdade, por exemplo uma linha na base de dados; devolve o último valor.
export async function ateQue(fn, ms = 8000) {
  const ate = Date.now() + ms;
  let v;
  for (;;) {
    v = await fn();
    if (v || Date.now() > ate) return v;
    await espera(100);
  }
}
// O formulário que acabou de abrir põe o foco no primeiro campo 40 ms depois (foca(), na página): sem esperar, o
// Playwright escreve mais depressa do que uma pessoa e o texto do campo seguinte ia parar ao primeiro.
export async function formularioPronto(page, seletor) {
  await page.waitForSelector(seletor, { state: 'visible' });
  await espera(150);
}
export { bd };

// Ficha do pedido: as ações que não são o passo seguinte (outras mudanças de estado, «Mudar a próxima ação», «Ficha do
// cliente», «Desfazer»...) estão no menu «Mais» do cabeçalho. Abre o menu e escolhe a entrada com esse texto.
export async function maisDaFicha(page, texto) {
  await page.click('#sheetAcoes .mais-b');
  await page.locator('.pop [role="menuitem"]', { hasText: texto }).first().click();
}

// Hoje no modo simples só mostra o que há para tratar (31/12/2026). As leads, as listas e os números de sempre abrem com um toque em «Ver
// todas as listas e números»: as suites que os verificam abrem-nos assim, como uma pessoa. No ecrã completo não há nada para abrir.
export async function listasDeHoje(page) {
  const b = page.locator('#hjTudoBt');
  if (await b.isVisible() && await b.getAttribute('aria-expanded') === 'false') { await b.click(); await espera(150); }
}

/* Contar os passos como uma pessoa (o teste da secretária cansada, 06/12/2026): cada toque e cada tecla contam, e cada
   diálogo do browser (confirm, alert) fica registado. contaPassos(page) liga a contagem; toca e escreve somam. */
export function contaPassos(page) {
  page.__toques = 0; page.__teclas = 0; page.__dialogos = [];
  page.on('dialog', (d) => { page.__dialogos.push(d.message()); d.accept().catch(() => {}); });
  return page;
}
export function zeraPassos(page) { page.__toques = 0; page.__teclas = 0; page.__dialogos.length = 0; }
// Um toque: no primeiro elemento visível que o seletor encontra.
export async function toca(page, sel) {
  await page.locator(sel).locator('visible=true').first().click();
  page.__toques = (page.__toques || 0) + 1;
}
// Escrever num campo: uma tecla por letra.
export async function escreve(page, sel, txt) {
  await page.locator(sel).locator('visible=true').first().fill(txt);
  page.__teclas = (page.__teclas || 0) + String(txt).length;
}
export const semDialogos = (page) => (page.__dialogos || []).length === 0;

// Fecha tudo, escreve o resumo e sai (1 se alguma verificação falhou).
export async function fim() {
  ok(escapes.length === 0, 'nenhum pedido ao Supabase fugiu ao stub', escapes);
  try { if (browser) await browser.close(); } catch (e) { /* já fechado */ } // antes de contar: era ao fechar que se escapava
  ok(!tentativas.some((x) => /supabase/i.test(x)), 'nenhuma tentativa de ligação ao Supabase verdadeiro, nem ao fechar o browser', tentativas);
  await arruma();
  const s = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`${nomeSuite}: ${oks} verificações certas, ${falhas} falhadas (${s} s)`);
  process.exit(falhas ? 1 : 0);
}
// Uma falha inesperada (exceção) conta como falha da suite, com a mensagem.
export async function rebentou(e) {
  falhas++;
  console.log('FALHA exceção: ' + (e && e.stack ? e.stack : e));
  await fim();
}
