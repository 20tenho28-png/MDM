/* O visual novo (site/, publicado por publica.py): o pedido curto de um ecrã (todas as páginas menos a calculadora, que
   mantém os 4 passos para levar a estimativa) e o formulário de 4 passos enviam pelo Netlify Forms.
   - uma avaria vai para «orcamento» e uma instalação para «orcamento-comercial», com os campos dos formulários
     declarados em formularios.html, a referência no assunto e na mensagem, e o painel «Pedido recebido» com ela;
   - a página em inglês envia o mesmo, com o pedido em português para a equipa;
   - o mesmo pedido enviado outra vez leva a mesma referência; um envio que falhe mostra o aviso e deixa enviar de novo;
   - o isco para robôs segue vazio;
   - nenhuma página principal desliza para o lado a 390 e a 320 px, e não há erros de JavaScript (os 404 de /api/ são
     do servidor antigo e o site trata-os);
   - a página da equipa abre com as letras e o logótipo.
   Publica numa pasta temporária (MDM_OUT) e apaga-a no fim. Precisa do Playwright, fora das dependências. Uso, a
   partir de website/:  NODE_PATH=/caminho/para/node_modules node tests/site-novo.mjs */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const W = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-site-novo-'));
const PUB = path.join(tmp, 'public');
let falhas = 0, oks = 0;
const ok = (c, m, x) => { if (c) oks++; else { falhas++; console.log('FALHA ' + m, x === undefined ? '' : JSON.stringify(x).slice(0, 700)); } };

execFileSync('python3', ['publica.py'], { cwd: W, stdio: 'ignore', env: { ...process.env, MDM_OUT: PUB } });
const envios = [], pedidos404 = [];
let falhar = false;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.xml': 'application/xml' };
const servidor = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST') {
    const partes = []; req.on('data', (c) => partes.push(c));
    req.on('end', () => {
      envios.push({ caminho: u.pathname, tipo: req.headers['content-type'] || '', campos: Object.fromEntries(new URLSearchParams(Buffer.concat(partes).toString('utf8'))) });
      res.writeHead(falhar ? 500 : 200, { 'content-type': 'text/html' }); res.end('<p>ok</p>');
    });
    return;
  }
  let f = path.join(PUB, decodeURIComponent(u.pathname));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(PUB) || !fs.existsSync(f)) { pedidos404.push(u.pathname); res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
const B = `http://127.0.0.1:${servidor.address().port}`;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

try {
  async function nova(url, largura = 1280) {
    const ctx = await browser.newContext({ viewport: { width: largura, height: 860 }, isMobile: largura < 640, hasTouch: largura < 640 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { falhas++; console.log('erro JS', url, e.message); });
    await page.goto(B + url);
    return page;
  }
  async function preenche(page, { purpose, service, local = 'Lisboa', nome = 'Carlos Melancia', tel = '912 345 678', email = '', detalhes = '' }) {
    await page.evaluate(() => document.querySelector('[data-quote]').click());
    await page.waitForSelector('#quote-dialog[open]');
    await page.check(`input[name="purpose"][value="${purpose}"]`, { force: true });
    await page.click('#quote-next');
    await page.selectOption('select[name="service"]', service);
    await page.fill('input[name="location"]', local);
    if (detalhes) await page.fill('textarea[name="details"]', detalhes);
    await page.click('#quote-next');
    await page.fill('input[name="name"]', nome);
    await page.fill('input[name="phone"]', tel);
    if (email) await page.fill('input[name="email"]', email);
    await page.click('#quote-next');
    await page.check('#request-consent', { force: true });
  }
  async function envia(page) {
    const antes = envios.length;
    await page.click('#send-direct');
    await page.waitForFunction(() => !document.getElementById('delivery-result').hidden || document.getElementById('request-status').textContent.trim() !== '', null, { timeout: 8000 });
    return envios.length > antes ? envios.at(-1) : null;
  }
  const CAMPOS = ['form-name', 'subject', 'pagina', 'triagem', 'potencia', 'estimativa', 'nome', 'email', 'telefone', 'servico', 'mensagem', 'bot-field'];
  const decl = fs.readFileSync(path.join(PUB, 'formularios.html'), 'utf8');

  // 1. avaria → «orcamento»
  let page = await nova('/calculadora.html');
  await preenche(page, { purpose: 'Avaria', service: 'Ar condicionado', detalhes: 'O ar condicionado da sala não arranca.' });
  let e = await envia(page);
  const ref = await page.textContent('#request-reference');
  ok(e && e.caminho === '/' && /x-www-form-urlencoded/.test(e.tipo) && e.campos['form-name'] === 'orcamento', '1: uma avaria vai para «orcamento»', e);
  ok(e && CAMPOS.every((c) => c in e.campos) && Object.keys(e.campos).every((c) => CAMPOS.includes(c)), '1: os campos são os dos formulários Netlify', e && Object.keys(e.campos));
  ok(e && CAMPOS.every((c) => decl.includes(`name="${c}"`) || c === 'form-name'), '1: formularios.html declara todos os campos');
  ok(e && e.campos.triagem === '[P4 · Avaria AC]' && e.campos.subject.startsWith('[P4 · Avaria AC] Pedido ' + ref) && e.campos.nome === 'Carlos Melancia'
    && e.campos.telefone === '912 345 678' && e.campos.servico === 'Avaria: Ar condicionado' && e.campos['bot-field'] === '' && e.campos.pagina === '/calculadora.html',
    '1: assunto com a triagem e a referência, contactos, serviço, isco vazio', e && e.campos);
  ok(e && /^\d{6}-\d{4}-[0-9A-F]{4}$/.test(ref) && e.campos.mensagem.includes('Referência: ' + ref) && e.campos.mensagem.includes('Localidade: Lisboa')
    && e.campos.mensagem.includes('O ar condicionado da sala não arranca.'), '1: a mensagem leva a referência, a localidade e os detalhes', e && e.campos.mensagem);
  ok(!(await page.$eval('#delivery-result', (x) => x.hidden)) && /Pedido recebido/.test(await page.textContent('#send-direct'))
    && /A MDM irá contactá-lo/.test(await page.textContent('#booking-note')), '1: o painel «Pedido recebido» com a referência');
  await page.context().close();

  // 2. instalação → «orcamento-comercial»; o mesmo pedido outra vez leva a mesma referência; uma falha deixa tentar de novo
  page = await nova('/calculadora.html', 390);
  await preenche(page, { purpose: 'Instalação', service: 'Ar condicionado', email: 'carlos@exemplo.pt' });
  falhar = true;
  e = await envia(page);
  const erro = await page.textContent('#request-status');
  ok(e && /Não foi possível concluir/.test(erro) && !(await page.$eval('#send-direct', (b) => b.disabled)), '2: um envio que falha mostra o aviso e deixa tentar de novo', erro);
  falhar = false;
  const e2 = await envia(page);
  ok(e2 && e2.campos['form-name'] === 'orcamento-comercial' && e2.campos.triagem === '[P1 · Montagem AC]' && e2.campos.email === 'carlos@exemplo.pt',
    '2: uma instalação de ar condicionado vai para «orcamento-comercial»', e2 && e2.campos);
  ok(e && e2 && e.campos.subject === e2.campos.subject, '2: o mesmo pedido outra vez leva a mesma referência', [e && e.campos.subject, e2 && e2.campos.subject]);
  await page.context().close();

  // 3. as outras escolhas
  for (const [purpose, service, form, tag] of [['Manutenção', 'Manutenção e assistência', 'orcamento-comercial', '[P2 · Manutenção preventiva]'],
    ['Aconselhamento', 'Ainda não sei', 'orcamento-comercial', '[P5 · Avaliação técnica]'], ['Instalação', 'Bombas de calor', 'orcamento-comercial', '[P1 · Bomba de calor]'],
    ['Avaria', 'Eletricidade', 'orcamento', '[P4 · Avaria elétrica]']]) {
    page = await nova('/calculadora.html');
    await preenche(page, { purpose, service });
    e = await envia(page);
    ok(e && e.campos['form-name'] === form && e.campos.triagem === tag, `3: ${purpose}, ${service} → ${form} ${tag}`, e && [e.campos['form-name'], e.campos.triagem]);
    await page.context().close();
  }

  // 4. em inglês: o mesmo envio, o pedido em português para a equipa
  page = await nova('/en/calculadora.html');
  await preenche(page, { purpose: 'Avaria', service: 'Bombas de calor', nome: 'John Smith', tel: '+44 7911 123456' });
  e = await envia(page);
  ok(e && e.campos['form-name'] === 'orcamento' && e.campos.servico === 'Avaria: Bombas de calor' && e.campos.mensagem.includes('Língua do site: inglês')
    && /MDM has received your request|Pedido recebido|Request received/i.test(await page.textContent('#delivery-result')), '4: em inglês envia o mesmo, em português para a equipa', e && e.campos);
  await page.context().close();

  // 5. sem deslize lateral a 390 e 320 px
  for (const url of ['/index.html', '/obras.html', '/calculadora.html', '/servicos/ar-condicionado.html', '/privacidade.html', '/en/index.html']) {
    for (const largura of [390, 320]) {
      page = await nova(url, largura);
      await page.waitForTimeout(200);
      const d = await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth);
      ok(d <= 0, `5: ${url} a ${largura} px não desliza para o lado`, d);
      await page.context().close();
    }
  }

  // 6. a página da equipa: letras e logótipo
  pedidos404.length = 0;
  page = await nova('/equipa/proposta.html');
  await page.waitForTimeout(500);
  const letras = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === 'loaded').length; });
  ok(!pedidos404.some((p) => !p.startsWith('/api/')) && letras > 0, '6: a página da equipa abre com as letras e o logótipo', { pedidos404, letras });
  await page.context().close();

  // 7. nenhum pedido à Google antes de o visitante pedir o mapa; página de contactos; rodapé e menu
  for (const url of ['/index.html', '/contactos.html', '/en/contactos.html', '/obras.html']) {
    page = await nova(url);
    const google = [];
    page.on('request', (r) => { if (/google|gstatic/.test(new URL(r.url()).hostname)) google.push(r.url()); });
    await page.reload({ waitUntil: 'networkidle' });
    ok(google.length === 0, `7: ${url} abre sem pedidos à Google`, google);
    if (url === '/contactos.html') {
      ok(await page.locator('h1').textContent() === 'Contactos MDM.' && await page.locator('a[href="tel:+351218935050"]').count() > 0, '7: a página de contactos tem título e telefone');
      await page.route(/maps\.google\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>mapa</p>' }));
      await page.click('.mdm-mapa__btn');
      ok(await page.locator('.mdm-mapa iframe[src*="maps.google.com"]').count() === 1, '7: o mapa só carrega depois do clique');
    }
    if (url === '/obras.html') ok(await page.locator('.footer-bottom a[href="https://www.livroreclamacoes.pt/"]').count() === 1 && await page.locator('nav a[href="/contactos.html"]').count() === 1, '7: rodapé com Livro de Reclamações e menu com a página de contactos');
    if (url === '/index.html') {
      const rotulos = [...new Set(await page.locator('button[data-quote]').allTextContents())].map((x) => x.trim()).sort();
      ok(JSON.stringify(rotulos) === JSON.stringify(['Pedir manutenção', 'Pedir orçamento']), '7: a página inicial tem só dois rótulos de pedido', rotulos);
    }
    await page.context().close();
  }

  // 8. o pedido curto (folha «Ligamos-lhe nós.») toma o lugar dos 4 passos fora da calculadora
  const curto = async (pg) => {
    const antes = envios.length;
    await pg.click('#short-send');
    await pg.waitForFunction(() => !document.getElementById('short-done').hidden || document.getElementById('short-error').textContent.trim() !== '', null, { timeout: 8000 });
    return envios.length > antes ? envios.at(-1) : null;
  };
  page = await nova('/index.html', 412);
  await page.click('.mobile-actions > button');
  await page.waitForSelector('#short-dialog[open]');
  ok(!(await page.locator('#quote-dialog').evaluate((d) => d.open)) && /Ligamos-lhe nós/.test(await page.textContent('#short-title')) && await page.locator('#short-call').isHidden()
    && await page.locator('#short-form input[type=checkbox]').count() === 0, '8: «Pedir orçamento» abre a folha «Ligamos-lhe nós.» (não os 4 passos), sem caixa de autorização');
  await page.waitForTimeout(400);
  const folha = await page.locator('#short-dialog').boundingBox();
  ok(folha && folha.x === 0 && folha.width === 412 && Math.round(folha.y + folha.height) === 860, '8: no telemóvel a folha ocupa a largura toda e encosta ao fundo', folha);
  await page.click('[data-need="Avaria"]');
  ok(await page.locator('#short-call').isVisible() && await page.getAttribute('#short-call', 'href') === 'tel:+351218935050', '8: com «Avaria» aparece o botão de ligar');
  e = await curto(page);
  ok(!e && /Indique o seu nome/.test(await page.textContent('#short-error')), '8: sem nome não envia e diz porquê', e);
  await page.fill('input[name="short-name"]', 'Carlos Melancia');
  await page.fill('input[name="short-phone"]', '91234');
  e = await curto(page);
  ok(!e && /9 dígitos/.test(await page.textContent('#short-error')), '8: telefone curto não envia e diz porquê', e);
  await page.fill('input[name="short-phone"]', '912 345 678');
  falhar = true;
  e = await curto(page);
  ok(e && /Não foi possível enviar/.test(await page.textContent('#short-error')) && !(await page.$eval('#short-send', (b) => b.disabled)), '8: um envio que falha mostra o aviso e deixa tentar de novo');
  falhar = false;
  const e8 = await curto(page);
  const ref8 = await page.textContent('#short-reference');
  ok(e8 && e8.campos['form-name'] === 'orcamento' && CAMPOS.every((c) => c in e8.campos) && Object.keys(e8.campos).every((c) => CAMPOS.includes(c)), '8: a avaria vai para «orcamento» com os campos dos formulários', e8 && e8.campos);
  ok(e8 && /^\d{6}-\d{4}-[0-9A-F]{4}$/.test(ref8) && e8.campos.triagem === '[P4 · Avaria]' && e8.campos.subject.startsWith('[P4 · Avaria] Pedido ' + ref8) && e8.campos.nome === 'Carlos Melancia'
    && e8.campos.telefone === '912 345 678' && e8.campos.servico === 'Avaria: Ainda não sei' && e8.campos['bot-field'] === '' && e8.campos.pagina === '/index.html' && e8.campos.mensagem.includes('Referência: ' + ref8),
    '8: assunto com triagem e referência, contactos, isco vazio', e8 && e8.campos);
  ok(e && e8 && e.campos.subject === e8.campos.subject && await page.locator('#short-done').isVisible() && /Pedido recebido/.test(await page.textContent('#short-done')), '8: mesma referência ao reenviar; painel «Pedido recebido»');
  await page.context().close();
  // página de serviço: o botão traz o serviço escolhido; página de obra: leva a obra de referência
  page = await nova('/servicos/bombas-de-calor.html');
  await page.evaluate(() => document.querySelector('main [data-quote][data-service]').click());
  await page.waitForSelector('#short-dialog[open]');
  await page.fill('input[name="short-name"]', 'Ana Silva');
  await page.fill('input[name="short-phone"]', '218 935 050');
  e = await curto(page);
  ok(e && e.campos['form-name'] === 'orcamento-comercial' && e.campos.triagem === '[P1 · Bomba de calor]' && e.campos.servico === 'Instalação: Bombas de calor', '8: numa página de serviço o pedido leva o serviço', e && e.campos);
  await page.context().close();
  page = await nova('/en/index.html', 412);
  await page.click('.mobile-actions > button');
  await page.waitForSelector('#short-dialog[open]');
  await page.click('[data-need="Manutenção"]');
  await page.fill('input[name="short-name"]', 'John Smith');
  await page.fill('input[name="short-phone"]', '+44 7911 123456');
  e = await curto(page);
  ok(e && e.campos.triagem === '[P2 · Manutenção preventiva]' && e.campos.mensagem.includes('Língua do site: inglês') && /Request received/.test(await page.textContent('#short-done')), '8: em inglês envia o mesmo, em português para a equipa', e && e.campos);
  await page.context().close();
  // 9. nada vem escolhido no pedido curto; quem não escolhe segue como avaliação técnica, com uma nota; o botão de manutenção já traz a escolha
  page = await nova('/index.html', 390);
  await page.click('.mobile-actions > button');
  await page.waitForSelector('#short-dialog[open]');
  ok(await page.locator('#short-form [data-need][aria-pressed="true"]').count() === 0, '9: o pedido curto abre sem nada escolhido');
  await page.fill('input[name="short-name"]', 'Rita Costa');
  await page.fill('input[name="short-phone"]', '912 345 678');
  e = await curto(page);
  ok(e && e.campos['form-name'] === 'orcamento-comercial' && e.campos.servico === 'Aconselhamento: Ainda não sei' && /Nota: o cliente não escolheu o que precisa/.test(e.campos.mensagem) && Object.keys(e.campos).every((c) => CAMPOS.includes(c)),
    '9: sem escolha, segue como avaliação técnica e a mensagem diz que não escolheu', e && e.campos);
  await page.context().close();
  page = await nova('/index.html', 390);
  await page.evaluate(() => document.querySelector('main [data-quote="Manutenção"]').click());
  await page.waitForSelector('#short-dialog[open]');
  ok(await page.getAttribute('#short-form [data-need="Manutenção"]', 'aria-pressed') === 'true', '9: «Pedir manutenção» abre com Manutenção escolhida');
  await page.click('.short-close');
  await page.click('.mobile-actions > button');
  await page.waitForSelector('#short-dialog[open]');
  ok(await page.locator('#short-form [data-need][aria-pressed="true"]').count() === 0, '9: «Pedir orçamento» a seguir volta a abrir sem escolha');
  await page.context().close();
  // 10. menu do telemóvel com os cinco serviços e a calculadora; no computador fica como estava
  for (const [url, lingua] of [['/index.html', ''], ['/en/servicos/ventilacao.html', '/en']]) {
    page = await nova(url, 390);
    await page.click('.menu-toggle');
    const itens = await page.$$eval('.nav nav a', (as) => as.filter((a) => a.offsetParent).map((a) => ({ h: a.getAttribute('href'), alt: a.getBoundingClientRect().height })));
    const quer = ['ar-condicionado', 'bombas-de-calor', 'ventilacao', 'eletricidade', 'manutencao'].map((x) => `${lingua}/servicos/${x}.html`).concat(`${lingua}/calculadora.html`);
    ok(quer.every((h) => itens.some((x) => x.h === h)) && itens.every((x) => x.alt >= 44), `10: ${url}: o menu do telemóvel tem os serviços e a calculadora, com 44 px ou mais`, itens);
    await page.context().close();
  }
  page = await nova('/index.html', 1280);
  ok(await page.$$eval('.nav nav a', (as) => as.filter((a) => a.offsetParent).length) === 4, '10: no computador o menu continua com 4 entradas');
  await page.context().close();
  // 11. provas: no primeiro ecrã do telemóvel, e junto ao botão nas dez páginas de serviço
  for (const [width, height] of [[390, 844], [412, 860], [360, 740]]) {
    page = await nova('/index.html', width);
    await page.setViewportSize({ width, height });
    const v = await page.evaluate(() => ({ nota: document.querySelector('.hero-reviews b').getBoundingClientRect().bottom, barra: document.querySelector('.mobile-actions').getBoundingClientRect().top }));
    ok(v.nota > 0 && v.nota <= v.barra, `11: ${width}x${height}: a nota do Google vê-se no primeiro ecrã`, v);
    await page.context().close();
  }
  page = await nova('/index.html');
  for (const l of ['', '/en']) for (const x of ['ar-condicionado', 'bombas-de-calor', 'ventilacao', 'eletricidade', 'manutencao']) {
    await page.goto(new URL(`${l}/servicos/${x}.html`, page.url()).href);
    ok(/4[.,]3 ★/.test(await page.textContent('.detail-hero .service-trust')) && await page.locator('.detail-hero .service-trust a').count() === 2, `11: ${l}/servicos/${x}: provas por baixo do botão`);
  }
  await page.context().close();
  // 12. página de manutenção (destino de quem procura uma reparação): fala de ar condicionado e de avaria, e «Tenho uma avaria» abre o pedido certo, com o telefone à vista
  for (const [url, titulo, avaria] of [['/servicos/manutencao.html', /Reparação e manutenção de ar condicionado/, /Ar condicionado com avaria/], ['/en/servicos/manutencao.html', /Air conditioning repair and maintenance/, /Air conditioning fault/]]) {
    page = await nova(url, 390);
    ok(titulo.test(await page.textContent('h1')) && avaria.test(await page.textContent('.detail-hero')), `12: ${url}: o topo fala de ar condicionado e de avaria`);
    await page.click('.detail-hero [data-quote="Avaria"]');
    await page.waitForSelector('#short-dialog[open]');
    ok(await page.getAttribute('#short-form [data-need="Avaria"]', 'aria-pressed') === 'true' && await page.locator('#short-call').isVisible(), `12: ${url}: abre com Avaria escolhida e o botão de ligar`);
    await page.fill('input[name="short-name"]', 'Rita Costa');
    await page.fill('input[name="short-phone"]', '912 345 678');
    e = await curto(page);
    ok(e && e.campos['form-name'] === 'orcamento' && e.campos.triagem === '[P4 · Avaria]', `12: ${url}: segue como avaria`, e && e.campos);
    await page.context().close();
  }
  // telemóvel: a barra de cookies não tapa o título; provas de confiança a seguir ao topo; nota do Google igual em todo o lado
  for (const url of ['/index.html', '/en/index.html']) for (const [width, height] of [[390, 844], [412, 860], [360, 740], [375, 667]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage();
    await pg.goto(B + url);
    await pg.waitForSelector('.consent');
    await pg.evaluate(() => document.fonts.ready);
    const m = await pg.evaluate(() => {
      const r = (q) => document.querySelector(q).getBoundingClientRect(), bs = [...document.querySelectorAll('.consent button')].map((b) => { const c = getComputedStyle(b); return [c.backgroundColor, c.color, Math.round(b.getBoundingClientRect().width)].join(); });
      return { h1: r('h1').bottom, barra: r('.consent').top, fim: r('.consent').bottom, acoes: r('.mobile-actions').top, iguais: bs.length === 2 && bs[0] === bs[1], sw: document.documentElement.scrollWidth,
        ordem: document.querySelector('.hero').nextElementSibling.className + '>' + document.querySelector('.reviews').nextElementSibling.className, nota: document.querySelector('.hero-reviews').textContent };
    });
    ok(m.h1 <= m.barra && m.fim <= m.acoes && m.iguais && m.sw <= width, `cookies: ${url} ${width}×${height} o título vê-se por cima da barra; «Recusar» e «Aceitar» têm o mesmo destaque`, m);
    ok(m.ordem === 'reviews>certs' && /4[,.]3/.test(m.nota), `provas: ${url} ${width}×${height} avaliações e certificações a seguir ao topo; nota 4,3`, m);
    await ctx.close();
  }
} finally {
  await browser.close();
  servidor.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`${oks} ok, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
