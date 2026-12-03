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
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.avif': 'image/avif', '.xml': 'application/xml' };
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
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });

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
  const plano1 = await page.evaluate(() => ({ wa: document.querySelector('#delivery-plan .plan-wa')?.href || '', mail: document.querySelector('#delivery-plan .plan-mail')?.href || '' }));
  ok(plano1.wa.startsWith('https://wa.me/351910307579?text=') && decodeURIComponent(plano1.wa).includes(ref) && plano1.mail.startsWith('mailto:mdmassist@mdmassist.com?') && decodeURIComponent(plano1.mail).includes(ref),
    '1: depois de enviar, a planta segue pelo WhatsApp ou email com a referência', plano1);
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
  ok(/Send the floor plan or photos on WhatsApp/.test(await page.textContent('#delivery-plan')) && decodeURIComponent(await page.getAttribute('#delivery-plan .plan-wa', 'href')).includes('Hello MDM'), '4: em inglês, o botão da planta e a mensagem em inglês');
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
  await page.evaluate(() => document.querySelector('.header [data-quote]').click());
  await page.waitForSelector('#short-dialog[open]');
  ok(!(await page.locator('#quote-dialog').evaluate((d) => d.open)) && /Ligamos-lhe nós/.test(await page.textContent('#short-title')) && await page.locator('#short-call').isHidden()
    && await page.locator('#short-form input[type=checkbox]').count() === 0, '8: «Pedir orçamento» abre a folha «Ligamos-lhe nós.» (não os 4 passos), sem caixa de autorização');
  await page.waitForTimeout(400);
  const folha = await page.locator('#short-dialog').boundingBox();
  ok(folha && folha.x === 0 && folha.width === 412 && Math.round(folha.y + folha.height) === 860, '8: no telemóvel a folha ocupa a largura toda e encosta ao fundo', folha);
  const prova = await page.$$eval('#short-fields .short-trust li', (l) => l.map((x) => x.textContent.trim()));
  ok(JSON.stringify(prova) === JSON.stringify(['4,3 no Google', 'Desde 1991', 'Alvará IMPIC 49930-PUB', 'Certificado CERTIF para gases fluorados']), '8: junto ao botão, as quatro provas de confiança', prova);
  const passos8 = await page.$$eval('#short-fields .next-steps li', (l) => l.map((x) => x.textContent.trim()));
  ok(JSON.stringify(passos8) === JSON.stringify(['Ligamos no dia útil seguinte.', 'Avaliamos o pedido.', 'Visita, se necessária. Sem compromisso.']), '8: o que acontece a seguir, em três passos', passos8);
  const cabe = await page.evaluate(() => { const d = document.getElementById('short-dialog'); return { sh: d.scrollHeight, ch: d.clientHeight, h: d.getBoundingClientRect().height, send: document.getElementById('short-send').getBoundingClientRect().bottom }; });
  ok(cabe.sh <= cabe.ch + 1 && cabe.h <= 832 && cabe.send <= 860, '8: a 412×860 a folha cabe sem deslizar e o botão fica à vista', cabe);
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
  const fim8 = await page.evaluate(() => ({ wa: document.getElementById('short-plan-wa').href, mail: document.getElementById('short-plan-mail').href, txt: document.getElementById('short-plan-wa').textContent.trim(),
    passos: document.querySelectorAll('#short-done .next-steps li').length, alvo: document.getElementById('short-plan-wa').target, visivel: !!document.getElementById('short-plan-wa').getClientRects().length }));
  ok(fim8.wa.startsWith('https://wa.me/351910307579?text=') && decodeURIComponent(fim8.wa).includes(ref8) && fim8.mail.startsWith('mailto:mdmassist@mdmassist.com?') && decodeURIComponent(fim8.mail).includes(ref8)
    && fim8.txt === 'Enviar a planta ou fotografias pelo WhatsApp' && fim8.passos === 3 && fim8.alvo === '_blank' && fim8.visivel, '8: confirmação com os três passos e a planta pelo WhatsApp ou email, com a referência', fim8);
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
  await page.evaluate(() => document.querySelector('.header [data-quote]').click());
  await page.waitForSelector('#short-dialog[open]');
  await page.click('[data-need="Manutenção"]');
  await page.fill('input[name="short-name"]', 'John Smith');
  await page.fill('input[name="short-phone"]', '+44 7911 123456');
  e = await curto(page);
  ok(e && e.campos.triagem === '[P2 · Manutenção preventiva]' && e.campos.mensagem.includes('Língua do site: inglês') && /Request received/.test(await page.textContent('#short-done')), '8: em inglês envia o mesmo, em português para a equipa', e && e.campos);
  ok(/Send the floor plan or photos on WhatsApp/.test(await page.textContent('#short-done')) && decodeURIComponent(await page.getAttribute('#short-plan-wa', 'href')).includes('Hello MDM')
    && JSON.stringify(await page.$$eval('#short-fields .short-trust li', (l) => l.map((x) => x.textContent.trim()))) === JSON.stringify(['4.3 on Google', 'Since 1991', 'IMPIC licence 49930-PUB', 'CERTIF fluorinated gas certificate']), '8: em inglês, confiança e planta em inglês');
  await page.context().close();
  // 9. pedido rápido na página inicial: só o telefone, no topo e na barra fixa; avaliações Google
  const rapido = async (pg, sel) => {
    const antes = envios.length;
    await pg.click(sel + ' button[type=submit]');
    await pg.waitForFunction((s) => document.querySelector(s + ' .quick-status').textContent.trim() !== '' && !document.querySelector(s + ' button[type=submit]').disabled, sel, { timeout: 8000 });
    return envios.length > antes ? envios.at(-1) : null;
  };
  page = await nova('/index.html', 412);
  const topo = await page.locator('.hero .quick-call').boundingBox();
  ok(topo && topo.y + topo.height <= 693, '9: o pedido rápido cabe no primeiro ecrã do telemóvel (693 px)', topo);
  ok(await page.locator('#quick-done').isHidden() && await page.locator('#quick-plan-wa-bar').isHidden(), '9: os passos e a planta só aparecem depois de enviar');
  ok(await page.locator('.hero .g-badge').isVisible() && /4,3/.test(await page.textContent('.hero .g-badge')) && await page.locator('.mobile-actions').isHidden(), '9: selo Google 4,3 no topo; a barra antiga não aparece na página inicial');
  const semJs = await page.$$eval('form[data-quick-call]', (fs) => fs.map((f) => ({ m: f.method, a: f.getAttribute('action'), n: f.querySelector('input[name="form-name"]')?.value, t: !!f.querySelector('input[type=tel][name="telefone"]'), h: !!f.querySelector('input[name="bot-field"]') })));
  ok(semJs.length === 2 && semJs.every((x) => x.m === 'post' && x.a === '/' && x.n === 'orcamento-comercial' && x.t && x.h), '9: sem JavaScript, os dois formulários rápidos enviam por POST para «orcamento-comercial» (campo telefone e isco)', semJs);
  const ordem = await page.$$eval('.hero-copy > *', (els) => els.map((e) => e.tagName + '.' + e.className.split(' ')[0]));
  ok(ordem.findIndex((x) => x.startsWith('H1.')) >= 0 && ordem.indexOf('FORM.quick-call') === ordem.findIndex((x) => x.startsWith('H1.')) + 1, '9: no HTML o pedido rápido vem logo a seguir ao título (a ordem de leitura é a do ecrã)', ordem);
  await page.fill('#quick-phone', '9123');
  e = await rapido(page, '.hero .quick-call');
  ok(!e && /9 dígitos/.test(await page.textContent('.hero .quick-status')), '9: telefone curto não envia e diz porquê', e);
  await page.fill('#quick-phone', '912 345 678');
  falhar = true;
  e = await rapido(page, '.hero .quick-call');
  ok(e && /Não foi possível enviar/.test(await page.textContent('.hero .quick-status')), '9: um envio que falha mostra o aviso', e);
  falhar = false;
  const e9 = await rapido(page, '.hero .quick-call');
  ok(e9 && e9.campos['form-name'] === 'orcamento-comercial' && CAMPOS.every((c) => c in e9.campos) && Object.keys(e9.campos).every((c) => CAMPOS.includes(c))
    && e9.campos.telefone === '912 345 678' && e9.campos.nome === '' && e9.campos.triagem === '[P5 · Avaliação técnica]' && e9.campos['bot-field'] === ''
    && e.campos.subject === e9.campos.subject && /ligar 912 345 678/.test(e9.campos.subject), '9: vai para «orcamento-comercial» com os campos de sempre e a mesma referência ao reenviar', e9 && e9.campos);
  ok(/Recebido\. Ligamos-lhe no dia útil seguinte\. Referência \d{6}-\d{4}-[0-9A-F]{4}\./.test(await page.textContent('.hero .quick-status')) && await page.locator('.hero .quick-row').isHidden(), '9: confirmação com a referência no lugar do campo');
  const refq = ((await page.textContent('.hero .quick-status')).match(/\d{6}-\d{4}-[0-9A-F]{4}/) || [''])[0];
  ok(refq && await page.locator('#quick-done').isVisible() && await page.locator('#quick-done .next-steps li').count() === 3
    && decodeURIComponent(await page.getAttribute('#quick-plan-wa', 'href')).includes(refq) && decodeURIComponent(await page.getAttribute('#quick-plan-mail', 'href')).includes(refq), '9: confirmação do pedido rápido com os três passos e a planta com a referência', refq);
  await page.context().close();
  page = await nova('/index.html', 412);
  ok(!(await page.evaluate(() => document.body.classList.contains('quick-bar-on'))), '9: a barra fixa fica escondida enquanto o pedido do topo se vê');
  await page.evaluate(() => document.getElementById('avaliacoes').scrollIntoView());
  await page.waitForFunction(() => document.body.classList.contains('quick-bar-on'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(400);
  ok(await page.locator('.quick-bar').isVisible() && await page.getAttribute('.quick-bar .quick-tel', 'href') === 'tel:+351218935050', '9: ao descer aparece a barra com o telefone e o botão de ligar');
  await page.fill('#quick-phone-bar', '218 935 050');
  e = await rapido(page, '.quick-bar .quick-call');
  ok(e && e.campos.telefone === '218 935 050' && e.campos['form-name'] === 'orcamento-comercial', '9: a barra fixa envia o mesmo pedido', e && e.campos);
  const refb = ((await page.textContent('.quick-bar .quick-status')).match(/\d{6}-\d{4}-[0-9A-F]{4}/) || [''])[0];
  ok(refb && await page.locator('#quick-plan-wa-bar').isVisible() && decodeURIComponent(await page.getAttribute('#quick-plan-wa-bar', 'href')).includes(refb), '9: na barra, depois de enviar, o botão da planta pelo WhatsApp com a referência', refb);
  await page.context().close();
  page = await nova('/en/index.html', 412);
  await page.fill('#quick-phone', '+44 7911 123456');
  e = await rapido(page, '.hero .quick-call');
  ok(e && e.campos.mensagem.includes('Língua do site: inglês') && /We will call you on the next working day/.test(await page.textContent('.hero .quick-status')) && /4\.3/.test(await page.textContent('.hero .g-badge')), '9: em inglês envia o mesmo, em português para a equipa', e && e.campos);
  ok(/Send the floor plan or photos on WhatsApp/.test(await page.textContent('#quick-done')) && await page.locator('#quick-done').isVisible(), '9: em inglês, a confirmação do pedido rápido com a planta');
  await page.context().close();
  // 9b. topo com um só fundo (PT e EN): o pedido rápido acaba aos 693 px, uma imagem com recorte de telemóvel, sem as fotos antigas
  const hero = {};
  for (const url of ['/index.html', '/en/index.html']) {
    page = await nova(url, 412);
    await page.waitForLoadState('load');
    const caixa = await page.locator('.hero .quick-call').boundingBox();
    ok(caixa && caixa.y + caixa.height <= 693, `9b: ${url} o pedido rápido acaba aos 693 px ou antes (412×860)`, caixa);
    const h = await page.evaluate(() => {
      const sec = document.querySelector('section.hero'), bg = sec.querySelector(':scope > .hero-bg'), img = document.getElementById('hero-bg'), pic = img?.closest('picture');
      return { cls: sec.className, first: sec.firstElementChild === bg, aria: bg?.getAttribute('aria-hidden'), inBg: !!(bg && img && bg.contains(img)),
        fp: img?.getAttribute('fetchpriority'), w: img?.getAttribute('width'), hgt: img?.getAttribute('height'), alt: img?.getAttribute('alt'), lazy: !!img?.hasAttribute('loading'),
        mobile: !!pic?.querySelector('source[media="(max-width:760px)"][type="image/avif"]') && !!pic?.querySelector('source[media="(max-width:760px)"][type="image/webp"]'),
        urls: [...(pic?.querySelectorAll('source,img') || [])].flatMap((el) => (el.getAttribute('srcset') || '').split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean)).concat(img ? [img.getAttribute('src')] : []),
        old: !!document.querySelector('#hero-image, .hero-visual, .hero-image-frame'), cur: img?.currentSrc || '', done: !!img?.complete && img?.naturalWidth > 0 };
    });
    ok(h.cls === 'hero hero-immersive hero-unificado' && h.first && h.aria === 'true' && h.inBg, `9b: ${url} um só fundo, primeiro filho da secção, escondido dos leitores de ecrã`, h);
    ok(h.fp === 'high' && h.w === '1600' && h.hgt === '1200' && h.alt === '' && !h.lazy && h.mobile, `9b: ${url} imagem com fetchpriority, tamanho, alt vazio, sem lazy e com fonte de telemóvel`, h);
    ok(!h.old && h.done && /\/assets\/img\/hero-fundo-obra28-v1-m-\d+\.(avif|webp)$/.test(h.cur), `9b: ${url} sem o código das fotos antigas; no telemóvel carrega o recorte de telemóvel`, h);
    const estados = [];
    for (const u of h.urls) estados.push([u, (await page.request.get(B + u)).status()]);
    ok(h.urls.length === 11 && estados.every(([, st]) => st === 200), `9b: ${url} as 11 fontes da imagem existem`, estados);
    hero[url] = h;
    const pos = () => page.evaluate(() => { const r = document.querySelector('.hero .quick-call').getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height), document.getElementById('hero-bg').currentSrc]; });
    const antes = await pos();
    await page.click('[data-audience="empresa"]');
    await page.waitForTimeout(200);
    const depois = await pos();
    ok(JSON.stringify(antes) === JSON.stringify(depois) && await page.getAttribute('[data-audience="empresa"]', 'aria-pressed') === 'true'
      && /Climatização de espaços comerciais|Climate control for commercial spaces/.test(await page.textContent('#audience-note')), `9b: ${url} «Comércio e serviços» muda só a frase`, [antes, depois]);
    await page.context().close();
  }
  ok(hero['/index.html'] && hero['/en/index.html'] && hero['/index.html'].cls === hero['/en/index.html'].cls && JSON.stringify(hero['/index.html'].urls) === JSON.stringify(hero['/en/index.html'].urls), '9b: PT e EN com as mesmas classes e as mesmas imagens');
  // 9c. topo azul-marinho com texto branco nos dois temas; rótulo em 36 px com o traço ao lado da primeira linha
  for (const scheme of ['light', 'dark']) for (const url of ['/index.html', '/en/index.html']) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true, colorScheme: scheme });
    const pg = await ctx.newPage();
    pg.on('pageerror', (er) => { falhas++; console.log('erro JS', url, er.message); });
    await pg.goto(B + url);
    const c = await pg.evaluate(() => {
      const s = document.querySelector('section.hero'), eb = s.querySelector('.hero-copy>.eyebrow'), dash = eb.querySelector('span').getBoundingClientRect();
      const tn = [...eb.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()), r = document.createRange(); r.selectNodeContents(tn);
      const l1 = [...r.getClientRects()].filter((x) => x.width > 2).sort((a, b) => a.top - b.top)[0];
      return { tema: document.documentElement.dataset.theme, h1: getComputedStyle(s.querySelector('h1')).color, slogan: !!s.querySelector('h1 em, h1 br'), h1eb: s.querySelector('h1') === eb,
        fundo: getComputedStyle(s).backgroundColor, eb: getComputedStyle(eb).color, ebH: eb.getBoundingClientRect().height, meio: dash.top + dash.height / 2, l1: [l1.top, l1.bottom] };
    });
    ok(c.tema === 'light' && c.h1 === 'rgb(255, 255, 255)' && c.h1eb && !c.slogan && c.fundo === 'rgb(11, 26, 51)', `9c: ${url} sistema em ${scheme}, site em claro: o título é a linha com o traço (sem slogan); topo azul-marinho com texto branco`, c);
    ok(c.ebH <= 70 && c.meio >= c.l1[0] && c.meio <= c.l1[1], `9c: ${url} tema ${scheme}: o título cabe em duas linhas e o traço fica ao lado da primeira linha`, c);
    await ctx.close();
  }
  // 9d. no computador, a fotografia inteira em AVIF
  page = await nova('/index.html', 1440);
  await page.waitForLoadState('load');
  const fundoPc = await page.evaluate(() => document.getElementById('hero-bg').currentSrc);
  ok(/\/assets\/img\/hero-fundo-obra28-v1-d-(1280|1600)\.avif$/.test(fundoPc), '9d: no computador carrega a fotografia inteira em AVIF', fundoPc);
  await page.context().close();
  // 10. menus do cabeçalho: abrem ao tocar, um de cada vez, fecham com Esc; no telemóvel dentro do menu
  page = await nova('/servicos/manutencao.html', 1280);
  await page.click('.nav-item:nth-of-type(1) .nav-drop');
  ok(await page.locator('#nav-p1').isVisible() && await page.locator('#nav-p1 a[href="/servicos/ar-condicionado.html"]').isVisible() && await page.getAttribute('#nav-p1 a[href="/servicos/manutencao.html"]', 'aria-current') === 'page', '10: «Soluções» abre os cinco serviços e marca a página atual');
  {
    // computador: sem o menu «Obras realizadas»; o painel da direita mostra as obras do serviço atual e muda ao passar o rato
    const itens = await page.$$eval('.header nav > .nav-item > .nav-drop, .header nav > .nav-plain', (xs) => xs.map((x) => x.textContent.trim()));
    ok(JSON.stringify(itens) === JSON.stringify(['Soluções', 'A MDM', 'Calculadora de potência', 'Contactos']) && await page.locator('#nav-p2').count() === 0, '10: o menu de cima tem Soluções, A MDM, Calculadora de potência e Contactos (sem «Obras realizadas»)', itens);
    const visivel = () => page.$$eval('#nav-p1 .mega-works', (ds) => ds.filter((d) => d.offsetParent !== null).map((d) => [d.dataset.megaPanel, d.querySelector('p').textContent, d.querySelectorAll('a').length]));
    const ini = await visivel();
    ok(ini.length === 1 && ini[0][0] === 'manutencao' && ini[0][1] === 'Obras realizadas de manutenção' && ini[0][2] === 3 && await page.locator('#nav-p1 a.nav-sub').first().isHidden(), '10: ao abrir «Soluções» na página da manutenção, o painel da direita mostra as 3 obras de manutenção', ini);
    await page.hover('#nav-p1 a[data-mega="ar-condicionado"]');
    const ac = await visivel();
    const caixas = await page.evaluate(() => { const l = document.querySelector('#nav-p1 a[data-mega="ar-condicionado"]').getBoundingClientRect(), d = document.querySelector('#nav-p1 .mega-works.is-on').getBoundingClientRect(), pn = document.getElementById('nav-p1').getBoundingClientRect(); return { aDireita: d.left >= l.right, dentro: d.right <= pn.right && d.bottom <= pn.bottom + 1 && pn.right <= innerWidth }; });
    ok(ac.length === 1 && ac[0][0] === 'ar-condicionado' && ac[0][2] === 7 && caixas.aDireita && caixas.dentro
      && await page.getAttribute('#nav-p1 .mega-works.is-on a.mega-all', 'href') === '/servicos/ar-condicionado.html#obras-servico' && /14 obras/.test(await page.textContent('#nav-p1 .mega-works.is-on a.mega-all'))
      && await page.locator('#nav-p1 > a[href="/obras.html"]').isVisible(), '10: passar o rato em «Ar condicionado» mostra ao lado 6 obras e «Ver as 14 obras de ar condicionado»; «Ver as 23 obras» fica na lista', [ac, caixas]);
    ok(await page.getAttribute('.header nav > a.nav-plain[href="/calculadora.html"]', 'aria-current') === null && !fs.existsSync(path.join(PUB, 'obras/tubagem-a-prumo-no-terraco.html')) && !fs.existsSync(path.join(PUB, 'en/obras/tubagem-a-prumo-no-terraco.html'))
      && !fs.readFileSync(path.join(PUB, 'obras.html'), 'utf8').includes('tubagem-a-prumo') && /23 obras/.test(fs.readFileSync(path.join(PUB, 'obras.html'), 'utf8')), '10: a calculadora está no menu de cima; a obra retirada não tem página nem aparece na lista (23 obras)');
    const alvos = await page.$$eval('#nav-p1 .mega-works a', (as) => as.map((x) => x.getAttribute('href')));
    ok(alvos.length === 18 && alvos.every((h) => fs.existsSync(path.join(PUB, h.split('#')[0]))), '10: todas as ligações de obras do menu existem', alvos.length);
  }
  await page.click('.nav-item:nth-of-type(2) .nav-drop');
  ok(await page.locator('#nav-p3').isVisible() && await page.locator('#nav-p1').isHidden() && await page.locator('#nav-p3 a[href="/#certificacoes"]').isVisible(), '10: abrir «A MDM» fecha «Soluções»');
  await page.keyboard.press('Escape');
  ok(await page.locator('#nav-p3').isHidden() && await page.evaluate(() => document.activeElement.classList.contains('nav-drop')), '10: Esc fecha o menu e devolve o foco ao botão');
  await page.context().close();
  {
    // telemóvel: sem painel ao lado; por baixo de cada serviço fica a ligação às obras desse serviço
    page = await nova('/index.html', 390);
    await page.click('.nav-item:nth-of-type(1) .nav-drop');
    const subs = await page.$$eval('#nav-p1 > a', (as) => as.map((a) => [a.className, a.getAttribute('href'), a.textContent.trim(), a.offsetParent !== null]));
    const pares = ['ar-condicionado', 'bombas-de-calor', 'ventilacao', 'eletricidade', 'manutencao'].map((sv) => { const k = subs.findIndex((x) => x[1] === `/servicos/${sv}.html`); return k >= 0 && subs[k + 1] && subs[k + 1][0] === 'nav-sub' && subs[k + 1][1] === `/servicos/${sv}.html#obras-servico` && /^Obras realizadas de /.test(subs[k + 1][2]) && subs[k + 1][3]; });
    const cx = await page.locator('#nav-p1').boundingBox();
    ok(pares.every(Boolean) && subs.length === 12 && await page.locator('#nav-p1 .mega-works').first().isHidden() && cx.x >= 0 && cx.x + cx.width <= 390, '10: no telemóvel, por baixo de cada serviço vêm as obras realizadas desse serviço, dentro do ecrã', [subs.length, cx]);
    await page.context().close();
  }
  page = await nova('/en/obras.html', 390);
  await page.click('.nav-item:nth-of-type(2) .nav-drop');
  const cartao = await page.locator('#nav-p3').boundingBox();
  ok(await page.locator('#nav-p3 a[href="/en/#avaliacoes"]').isVisible() && await page.locator('#nav-p3 a[href="/en/#certificacoes"]').isVisible() && cartao && cartao.x >= 0 && cartao.x + cartao.width <= 390, '10: no telemóvel, a faixa de baixo desliza e «About MDM» abre um cartão dentro do ecrã, em inglês', cartao);
  ok(await page.locator('.header .nav-phone').isVisible() && await page.evaluate(() => document.documentElement.scrollWidth) <= 390, '10: no telemóvel, o telefone fica à vista na faixa de baixo, sem a página fugir para o lado');
  await page.context().close();
  // 11. tema: o site abre sempre no tema claro, mesmo com o sistema em escuro; sem botão; ignora a escolha antiga guardada
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
    const pg = await ctx.newPage();
    await pg.goto(B + '/servicos/manutencao.html');
    const fundoClaro = await pg.evaluate(() => getComputedStyle(document.body).backgroundColor);
    ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'light' && await pg.locator('.theme-toggle').count() === 0 && fundoClaro === 'rgb(248, 249, 249)', '11: com o sistema em escuro, o site abre no tema claro e não há botão do tema', fundoClaro);
    await pg.emulateMedia({ colorScheme: 'light' });
    await pg.emulateMedia({ colorScheme: 'dark' });
    await pg.waitForTimeout(150);
    ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'light', '11: o tema fica claro quando o sistema muda');
    await pg.evaluate(() => localStorage.setItem('mdm-tema', 'dark'));
    await pg.goto(B + '/en/obras.html');
    ok(await pg.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem('mdm-tema')]).then((x) => x[0] === 'light' && x[1] === null) && await pg.locator('.theme-toggle').count() === 0, '11: a escolha antiga guardada no aparelho é ignorada e apagada (página em inglês)');
    const semHorario = await pg.$$eval('.header .nav-phone', (a) => a.length === 1 && !a[0].querySelector('small') && /218 935 050/.test(a[0].textContent));
    ok(semHorario, '11: no cabeçalho, o telefone aparece sem o horário ao lado');
    await ctx.close();
  }
  // 11b. pedido rápido reativo: o campo fica «pronto» com 9 dígitos, o número fica formatado ao sair; no computador aparece o cartão ao descer
  for (const url of ['/index.html', '/en/index.html']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await ctx.newPage();
    await pg.goto(B + url);
    ok(!(await pg.evaluate(() => document.body.classList.contains('quick-bar-on'))) && await pg.locator('.quick-bar').isHidden(), `11b: ${url} no computador o cartão fica escondido enquanto o pedido do topo se vê`);
    await pg.fill('#quick-phone', '91234');
    const meio = await pg.getAttribute('.hero .quick-row', 'class');
    await pg.fill('#quick-phone', '912345678');
    const cheio = await pg.getAttribute('.hero .quick-row', 'class');
    await pg.locator('#quick-phone').blur();
    ok(!/is-ready/.test(meio) && /is-ready/.test(cheio) && await pg.inputValue('#quick-phone') === '912 345 678', `11b: ${url} o campo reage ao escrever e o número fica 912 345 678 ao sair`, [meio, cheio]);
    await pg.evaluate(() => window.scrollTo(0, 1600));
    await pg.waitForFunction(() => document.body.classList.contains('quick-bar-on'), null, { timeout: 4000 }).catch(() => {});
    await pg.waitForTimeout(400);
    const card = await pg.locator('.quick-bar').boundingBox();
    ok(card && await pg.locator('.quick-bar .quick-bar-title').isVisible() && card.x + card.width <= 1440 - 16 && card.y + card.height <= 900 - 16 && card.width <= 400, `11b: ${url} ao descer, aparece no computador o cartão «Ligamos-lhe nós» em baixo à direita`, card);
    await ctx.close();
  }
  // 11c. imagens para o Google e para as partilhas: mapa do site com imagens, imagem de partilha JPG 1200×630, AVIF com reserva WebP, ImageObject nas obras
  {
    const mapa = fs.readFileSync(path.join(PUB, 'sitemap.xml'), 'utf8');
    const imgsMapa = [...mapa.matchAll(/<image:loc>https:\/\/www\.mdmassist\.pt(\/assets\/img\/[^<]+)<\/image:loc>/g)].map((m) => m[1]);
    ok(mapa.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"') && imgsMapa.length >= 200 && imgsMapa.every((u) => fs.existsSync(path.join(PUB, u))), '11c: o mapa do site lista as fotografias e todas existem', imgsMapa.length);
    const paginas = [];
    const anda = (d) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) { if (!['equipa', 'registo', 'marcar', 'assets'].includes(n)) anda(f); } else if (n.endsWith('.html') && !['formularios.html', '404.html'].includes(n)) paginas.push(f); } };
    anda(PUB);
    const mas = [];
    for (const f of paginas) {
      const h = fs.readFileSync(f, 'utf8');
      const og = (h.match(/<meta property="og:image" content="https:\/\/www\.mdmassist\.pt(\/assets\/img\/partilha-foto-\d+-1200x630\.jpg)">/) || [])[1];
      if (!og || !fs.existsSync(path.join(PUB, og)) || !h.includes('og:image:width" content="1200"') || !h.includes('og:image:height" content="630"') || !/og:image:alt" content="[^"]{10,}"/.test(h) || !h.includes('name="twitter:image"')) mas.push('og ' + f);
      for (const m of h.matchAll(/(<picture><source type="image\/avif" srcset="([^"]+)"[^>]*>)?<img\b[^>]*src="\/assets\/img\/foto-\d+-\d+\.webp"[^>]*>/g)) {
        if (!m[1] || !m[2].split(',').every((u) => fs.existsSync(path.join(PUB, u.trim().split(' ')[0])))) mas.push('avif ' + f);
      }
      if (/[\\/]obras[\\/]/.test(f) && !h.includes('"@type": "ImageObject"')) mas.push('ImageObject ' + f);
    }
    ok(paginas.length >= 66 && mas.length === 0, '11c: todas as páginas têm imagem de partilha JPG 1200×630 com descrição, fotografias em AVIF com reserva WebP e, nas obras, ImageObject', mas.slice(0, 5));
    const dim = fs.readFileSync(path.join(PUB, 'assets/img/partilha-foto-28-1200x630.jpg'));
    let k = 2, w = 0, hh = 0;
    while (k < dim.length) { if (dim[k] === 0xff && dim[k + 1] >= 0xc0 && dim[k + 1] <= 0xc2) { hh = dim.readUInt16BE(k + 5); w = dim.readUInt16BE(k + 7); break; } k += 2 + dim.readUInt16BE(k + 2); }
    ok(w === 1200 && hh === 630, '11c: a imagem de partilha mede mesmo 1200×630', [w, hh]);
  }
  // 12. as 65 páginas com a folha têm a confiança, os passos e a planta (PT e EN)
  {
    const paginas = [];
    const anda = (d) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) { if (!['equipa', 'registo', 'marcar'].includes(n)) anda(f); } else if (n.endsWith('.html')) paginas.push(f); } };
    anda(PUB);
    const folhas = paginas.map((f) => fs.readFileSync(f, 'utf8')).filter((x) => x.includes('id="short-dialog"')).map((x) => { const i = x.indexOf('<dialog id="short-dialog"'); return x.slice(i, x.indexOf('</dialog>', i)); });
    const ruins = folhas.filter((d) => (d.match(/<li>/g) || []).length !== 10 || !d.includes('class="short-next"') || !d.includes('id="short-plan-wa"') || !d.includes('id="short-plan-mail"')
      || !d.includes('href="https://wa.me/351910307579"') || !d.includes('href="mailto:mdmassist@mdmassist.com"'));
    ok(folhas.length === 65 && ruins.length === 0, '12: as 65 páginas com a folha têm a confiança, os passos e a planta', { folhas: folhas.length, ruins: ruins.length });
  }
} finally {
  await browser.close();
  servidor.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`${oks} ok, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
