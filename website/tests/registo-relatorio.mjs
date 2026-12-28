/* Registo: o PDF do relatório de intervenção e o envio ao cliente em rascunho (tarefa 2.5; supabase/relatorios.sql).
   Chromium com o Supabase simulado por um Postgres local e um Storage de teste (website/tests/registo/), dados inventados.
   1. Guardar o PDF (escritório, PED0004): o RI abre, preenche-se (n.º da obra, uma observação, a assinatura do técnico) e
      «Guardar PDF» grava o relatório e envia o PDF para o Storage em <pedido>/<nome do ficheiro>.pdf (a regra do dono para o
      nome). O ficheiro começa por %PDF, acaba em %%EOF, leva o texto do relatório e a assinatura (JPEG). O RI do pedido fica
      com pdf {caminho, em, por, de}, o histórico di-lo, e o pedido mostra «Abrir o PDF».
   2. «Abrir o PDF» pede um link assinado e abre-o (nada de public: o link tem um token); o que esse link devolve é o PDF,
      e um link sem token ou com outro token recusa-se.
   3. «Preparar envio» (email e WhatsApp): um link assinado de 7 dias, e o rascunho abre com o contacto do pedido, o texto
      de duas frases e o link; o histórico diz «Relatório preparado para envio (rascunho)». O sistema não envia nada: a
      única coisa que a página abre é o rascunho (mailto: ou wa.me), o pedido não passa a «contactado» e o estado não muda.
   4. O técnico (papel mais baixo) consegue guardar o PDF e preparar o envio; quem não está em colaboradores não consegue
      enviar nem ler ficheiros (RLS de storage.objects), e só se aceita PDF e o caminho certo.
   5. Sem rede (PED0002): «Guardar PDF» guarda o relatório na fila de pedidos do aparelho e diz que o PDF só se guarda com
      rede (não há fila de PDF; nada chega ao Storage); com a rede de volta, o relatório grava-se e o PDF guarda-se com
      «Guardar PDF». «Preparar envio» e «Abrir o PDF» sem rede dizem que é preciso rede e não escrevem no histórico.
   6 a 12. Defeitos das revisões: o PDF de antes da última alteração não se envia (também no toque do aviso «Abrir o
      email», que é o único sítio desse botão); o pdf ao guardar vem do pedido gravado, sem comparar relógios; registar o
      PDF compara a versão (uma alteração de outro aparelho não se perde; lê outra vez e tenta uma vez mais); um PDF num
      caminho antigo abre-se; sair e abrir apagam uma fila de PDF antiga e o email preparado não passa para outra conta.
   13. O PDF escreve …, œ, ™ e os outros caracteres comuns da WinAnsi (não «?»).
   14. Antes de imprimir o RI, o texto que não cabe na linha do papel é dito (e «Fechar o trabalho» avisa ao fechar).
   15. O PDF leva o nome e as observações do cliente inteiros (a caixa cresce em vez de cortar; o que não cabe numa página
      continua por baixo dela).
   16. Um endereço #p/... recebido enquanto os dados carregam abre o pedido quando eles chegam.
   Uso: node website/tests/registo-relatorio.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

const pedido = async (id) => (await bd.json(`select versao, atualizado_por, dados from pedidos where id = '${id}'`))[0];
// Nada sai de verdade: window.open devolve uma janela de mentira que só regista o endereço, e o clique num mailto: fica
// por registar (preventDefault). Tudo o que a página «abriria» fica em window.__abertos.
const ANTES = () => {
  window.__abertos = [];
  window.open = (u) => { const o = { url: u || '', location: { set href(v) { o.url = v; }, get href() { return o.url; } }, close() {}, opener: null }; window.__abertos.push(o); return o; };
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="mailto:"]');
    if (a) { e.preventDefault(); window.__abertos.push({ url: a.getAttribute('href') }); }
  }, true);
};
const abertos = (page) => page.evaluate(() => window.__abertos.map((x) => x.url));
// Espera por n janelas «abertas» já com endereço (a janela abre em branco no toque e o link assinado chega depois).
const esperaAbertos = async (page, n) => { await ateQue(async () => { const a = await abertos(page); return a.length >= n && a.every((u) => u); }); return abertos(page); };
async function entrar(conta) {
  const ctx = await aparelho({ antes: ANTES });
  const page = await abre(ctx);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
async function abrePedido(page, n) {
  await page.goto(page.url().replace(/#.*$/, '') + '#p/' + PED(n));
  await page.waitForSelector('#sheetWrap .acao');
  await page.waitForLoadState('networkidle');
}
const cartaoRI = (page) => page.locator('#sheetWrap .acao', { hasText: 'Relatório de intervenção' });
const toastTxt = (page) => page.$eval('#toast', (t) => (t.hidden ? '' : t.innerText)).catch(() => '');
async function esperaToast(page, re, ms = 8000) {
  await page.waitForFunction((s) => { const t = document.getElementById('toast'); return t && !t.hidden && new RegExp(s).test(t.innerText); }, re.source, { timeout: ms }).catch(() => {});
  return toastTxt(page);
}
const ficheiro = (c) => path.join(stub.pasta || '', 'relatorios', c);

// «Abrir o PDF» está no «⋯» do relatório (um só botão à vista por linha, AGENTES secção 8).
async function abrePdfMenu(pg) {
  await pg.click('#sheetWrap .ri-lst .mais-b');
  await pg.click('[role=menuitem]:has-text("Abrir o PDF")');
}

try {
  await prepara('registo-relatorio');
  // O contacto do PED0004 passa a ter também um email, para o rascunho por email (dados inventados).
  await bd.sql(`update pedidos set dados = dados || '{"contacto": "900 000 004 / delta@exemplo.invalid"}'::jsonb where id = '${PED(4)}'`);
  await bd.sql(`update pedidos set dados = dados || '{"contacto": "900 000 003 / gama@exemplo.invalid"}'::jsonb where id = '${PED(3)}'`);

  const E = await entrar(CONTAS.escritorio);
  const page = E.page;
  await abrePedido(page, 4);

  // 1. Guardar o PDF.
  await cartaoRI(page).locator('button:has-text("Relatório")').click();
  await page.waitForSelector('#riWrap:not([hidden]) #riPg');
  ok(await page.isVisible('#riPdf'), '1: o RI tem o botão «Guardar PDF»');
  ok((await page.textContent('#riPdf')).trim() === 'Guardar PDF', '1: o botão chama-se «Guardar PDF»');
  await page.fill('input[aria-label="Folha de obra"]', '12');
  await page.fill('input[aria-label="Observações 1"]', 'Limpeza dos filtros e teste de funcionamento feitos');
  const lin0 = page.locator('.ri-wrap-int tbody tr').first(), mat0 = page.locator('.ri-wrap-mat tbody tr').first();
  await lin0.locator('input[aria-label="Descrição"]').fill('Limpeza das unidades interiores');
  await lin0.locator('input[aria-label="Técnico"]').fill('Escritório Teste');
  await lin0.locator('input[aria-label="Início"]').fill('09:00');
  await lin0.locator('input[aria-label="Fim"]').fill('11:30');
  await mat0.locator('input[aria-label="Material"]').fill('Filtro novo');
  await mat0.locator('input[aria-label="Quantidade"]').fill('2');
  // As colunas de valores sem nenhum valor não aparecem (Bloco 4): o escritório chega a elas com «Mostrar valores».
  ok(!(await mat0.locator('input[aria-label="Valor unitário"]').isVisible()), '1: sem valores, a coluna «Val. Unit.» não aparece');
  await page.click('#riValBt');
  await mat0.locator('input[aria-label="Valor unitário"]').fill('10,50');
  await page.locator('canvas[aria-label="Assinatura do técnico"]').scrollIntoViewIfNeeded();
  const c = await page.locator('canvas[aria-label="Assinatura do técnico"]').boundingBox();
  await page.mouse.move(c.x + 20, c.y + 20); await page.mouse.down(); await page.mouse.move(c.x + 90, c.y + 40, { steps: 6 }); await page.mouse.move(c.x + 140, c.y + 15, { steps: 6 }); await page.mouse.up();
  stub.limpa();
  await page.click('#riPdf');
  const t1 = await esperaToast(page, /PDF do relatório guardado/);
  ok(/PDF do relatório guardado/.test(t1), '1: a página diz que o PDF ficou guardado', t1);
  let p = await pedido(PED(4));
  const ri = (p.dados.ris || [])[0] || {};
  // Cada envio tem um caminho só seu (<pedido>/<nome do ficheiro>-<marca>.pdf): nenhum PDF guardado é substituído.
  const caminho = (ri.pdf && ri.pdf.caminho) || '';
  const nome = caminho.split('/')[1] || '';
  ok(new RegExp(`^${PED(4)}/relatorio-intervencao-OB12-CondominioFicticioDelta-${ri.dataInicio}-[a-z0-9]{6,}\\.pdf$`).test(caminho) && /^[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+[.]pdf$/.test(caminho),
    '1: o RI do pedido fica com pdf.caminho = <pedido>/<nome do ficheiro>-<marca única>.pdf (dentro da regra do bucket)', ri.pdf);
  ok(ri.pdf && ri.pdf.por === CONTAS.escritorio.nome && !isNaN(Date.parse(ri.pdf.em)) && ri.pdf.de === ri.guardadoEm, '1: pdf leva quem, quando e de que versão do relatório', ri.pdf);
  ok(ri.obs && ri.obs[0] === 'Limpeza dos filtros e teste de funcionamento feitos' && /^12\//.test(ri.num), '1: o relatório ficou gravado antes do PDF', [ri.num, ri.obs]);
  const hist = p.dados.historico.map((x) => x.texto);
  ok(hist.some((x) => /^PDF do relatório de intervenção de \d\d\/\d\d\/\d{4} guardado/.test(x)), '1: o histórico diz que o PDF foi guardado', hist.slice(-3));
  const uploads = stub.registo.filter((r) => /^\/storage\/v1\/object\/relatorios\//.test(r.caminho) && r.metodo === 'POST');
  ok(uploads.length === 1 && uploads[0].status === 200 && uploads[0].email === CONTAS.escritorio.email, '1: um envio ao Storage, com a sessão do escritório', uploads);
  ok(fs.existsSync(ficheiro(caminho)), '1: o ficheiro está no Storage de teste, no caminho certo', ficheiro(caminho));
  const bytes = fs.existsSync(ficheiro(caminho)) ? fs.readFileSync(ficheiro(caminho)) : Buffer.alloc(0);
  const txt = bytes.toString('latin1');
  ok(txt.startsWith('%PDF-1.') && txt.trimEnd().endsWith('%%EOF'), '1: o ficheiro é um PDF (começa por %PDF-1. e acaba em %%EOF)', txt.slice(0, 12));
  ok(/\/Type \/Page\b/.test(txt) && /\/MediaBox \[0 0 595\.28 841\.89\]/.test(txt), '1: tem uma página A4');
  ok(/^data:image\/jpeg;base64,/.test(ri.assTec || ''), '1: a assinatura do técnico ficou no relatório (JPEG)', (ri.assTec || '').slice(0, 30));
  ok((txt.match(/\/Subtype \/Image/g) || []).length === 2 && (txt.match(/\/DCTDecode/g) || []).length === 2, '1: o PDF leva duas imagens JPEG: o logótipo e a assinatura do técnico');
  ok(txt.includes('Limpeza dos filtros e teste de funcionamento feitos') && txt.includes('Cond') && /Relat\\?\xf3rio de Interven/.test(txt), '1: leva o texto do relatório', null);
  ok(!/custo|margem|d[ée]bito/i.test(txt.replace(/\/[A-Za-z]+/g, '')), '1: sem custos, margens nem débito', null);
  // Um leitor de PDF a sério (poppler, se existir neste computador) tem de ler o texto e contar uma página.
  try {
    const out = execFileSync('pdftotext', ['-layout', ficheiro(caminho), '-'], { encoding: 'utf8' });
    ok(/Limpeza das unidades interiores/.test(out) && /09:00\s+11:30\s+2:30/.test(out), '1: o pdftotext lê a linha de intervenção (09:00 às 11:30, 2:30)', out);
    ok(/Filtro novo/.test(out) && /10,50/.test(out) && /21,00/.test(out), '1: o pdftotext lê o material (2 x 10,50 = 21,00)', out);
    ok(/Condomínio Fictício Delta/.test(out) && /Limpeza dos filtros e teste de funcionamento feitos/.test(out) && /Relatório de Intervenção/.test(out), '1: o pdftotext lê o texto do relatório', out.slice(0, 300));
    const info = execFileSync('pdfinfo', [ficheiro(caminho)], { encoding: 'utf8' });
    ok(/Pages:\s+1\b/.test(info) && /Page size:\s+595\.\d+ x 841\.\d+ pts \(A4\)/.test(info), '1: o pdfinfo conta uma página A4', info);
  } catch (e) {
    // Sem poppler instalado: aviso bem visível aqui; no CI (variável CI) é falha, porque o CI instala o poppler-utils.
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext/pdfinfo) não está instalado; 4 verificações do PDF não correram (instalar: poppler-utils)');
    else ok(false, '1: o pdftotext/pdfinfo abriram o ficheiro', String(e.message).slice(0, 300));
  }
  await page.click('#riFechar');
  await page.waitForSelector('#riWrap', { state: 'hidden' });
  await page.waitForSelector('#sheetWrap .ri-lst .mais-b');
  ok(!(await page.$('#sheetWrap .ri-lst button:has-text("Abrir o PDF")')), '1: «Abrir o PDF» não é um segundo botão à vista na linha');
  await page.click('#sheetWrap .ri-lst .mais-b');
  ok(!!(await page.$('[role=menuitem]:has-text("Abrir o PDF")')), '1: o «⋯» do relatório tem «Abrir o PDF»');
  await page.keyboard.press('Escape');

  // 2. Abrir o PDF.
  await abrePdfMenu(page);
  const ab = await esperaAbertos(page, 1);
  ok(ab.length === 1 && new RegExp(`^https://${SUPABASE_HOST}/storage/v1/object/sign/relatorios/${PED(4)}/${nome}\\?token=`).test(ab[0]), '2: abre um link assinado do Supabase para o PDF', ab);
  const assin = stub.assinados.filter((x) => x.nome === caminho);
  ok(assin.length === 1 && assin[0].expiresIn >= 60 && assin[0].expiresIn <= 24 * 3600, '2: o link para ver dura pouco (até um dia)', assin);
  const lido = await page.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return { status: r.status, tipo: r.headers.get('content-type'), ini: String.fromCharCode(...b.slice(0, 5)), n: b.length }; }, ab[0]);
  ok(lido.status === 200 && lido.tipo === 'application/pdf' && lido.ini === '%PDF-' && lido.n === bytes.length, '2: o link devolve o mesmo PDF (application/pdf, %PDF-)', lido);
  const semToken = await page.evaluate(async (u) => (await fetch(u.split('?')[0])).status, ab[0]);
  const outroToken = await page.evaluate(async (u) => (await fetch(u.split('?')[0] + '?token=outro')).status, ab[0]);
  ok(semToken === 400 && outroToken === 400, '2: sem token ou com outro token o link recusa-se', [semToken, outroToken]);

  // 3. Preparar envio: email e WhatsApp.
  const antesP = await pedido(PED(4));
  stub.limpa(); stub.assinados.length = 0;
  await page.click('#sheetWrap .ri-lst .mais-b');
  await page.click('[role=menuitem]:has-text("Preparar envio por email")');
  // O email abre num toque novo (o do botão «Abrir o email» do aviso), não depois de esperar pela rede.
  await page.waitForSelector('#toast:not([hidden]) button:has-text("Abrir o email")');
  ok((await abertos(page)).length === 1, '3: o email só abre quando se carrega em «Abrir o email»', await abertos(page));
  ok(!(await pedido(PED(4))).dados.historico.some((x) => /preparado para envio/.test(x.texto)), '3: e o histórico só diz que se preparou depois desse toque');
  await page.click('#toast button:has-text("Abrir o email")');
  const ab3 = (await esperaAbertos(page, 2)).slice(1);
  ok(ab3.length === 1 && ab3[0].startsWith('mailto:delta@exemplo.invalid?subject='), '3: o email abre para o contacto do pedido', ab3);
  const q = new URL(ab3[0].replace(/^mailto:/, 'mailto://x/')).searchParams;
  const corpo = q.get('body') || '';
  const link = (corpo.match(/https:\/\/\S+/) || [''])[0];
  ok(new RegExp(`^https://${SUPABASE_HOST}/storage/v1/object/sign/relatorios/${PED(4)}/${nome}\\?token=\\S+$`).test(link), '3: o texto leva o link assinado', corpo);
  ok(stub.assinados.length === 1 && stub.assinados[0].expiresIn === 7 * 24 * 3600, '3: o link vale 7 dias (604800 s)', stub.assinados);
  ok(/7 dias/.test(corpo) && (corpo.match(/[.!?](\s|$)/g) || []).length <= 3 && !/\u2014|\u2013/.test(corpo) && !/€|\d+,\d\d/.test(corpo), '3: o texto é curto, diz os 7 dias e não leva preços', corpo);
  ok((q.get('subject') || '').length > 0, '3: o email tem assunto', q.get('subject'));
  let p3 = await ateQue(async () => { const x = await pedido(PED(4)); return x.versao > antesP.versao ? x : null; });
  ok(p3 && /^Relatório preparado para envio \(rascunho\)/.test(p3.dados.historico.slice(-1)[0].texto), '3: o histórico diz «Relatório preparado para envio (rascunho)»', p3 && p3.dados.historico.slice(-1));
  ok(p3 && p3.dados.estado === antesP.dados.estado && p3.dados.ultimoContacto === antesP.dados.ultimoContacto, '3: o estado e o último contacto não mudam (nada foi enviado)', p3 && [p3.dados.estado, p3.dados.ultimoContacto]);
  await page.click('#sheetWrap .ri-lst .mais-b');
  await page.click('[role=menuitem]:has-text("Preparar envio por WhatsApp")');
  const wa = (await esperaAbertos(page, 3))[2] || '';
  const waTxt = decodeURIComponent((wa.split('?text=')[1] || ''));
  ok(wa.startsWith('https://wa.me/351900000004?text='), '3: o WhatsApp abre para o telemóvel do pedido', wa);
  ok(new RegExp(`https://${SUPABASE_HOST}/storage/v1/object/sign/relatorios/${PED(4)}/${nome}\\?token=`).test(waTxt) && /7 dias/.test(waTxt), '3: o texto do WhatsApp leva o link e os 7 dias', waTxt);
  const todos = await abertos(page);
  ok(todos.length === 3 && todos.slice(1).every((u) => /^(mailto:|https:\/\/wa\.me\/)/.test(u)), '3: a página só abriu rascunhos (mailto: e wa.me) e o PDF', todos.map((u) => u.slice(0, 30)));
  const envios = stub.registo.filter((r) => r.metodo !== 'GET' && !/guardar_pedido|storage\/v1\/object\/sign/.test(r.caminho) && r.status < 400);
  ok(envios.length === 0 || envios.every((r) => /^\/rest\/v1\/rpc\/|^\/rest\/v1\/eventos/.test(r.caminho)), '3: não foi enviado nada a ninguém (só a gravação do histórico)', envios.map((r) => r.metodo + ' ' + r.caminho));
  p3 = await ateQue(async () => { const x = await pedido(PED(4)); return x.dados.historico.filter((h) => /preparado para envio/.test(h.texto)).length >= 2 ? x : null; });
  ok(p3 && /WhatsApp/.test(p3.dados.historico.slice(-1)[0].texto), '3: o rascunho por WhatsApp também fica no histórico', p3 && p3.dados.historico.slice(-1));

  // 4. O técnico e quem não é da equipa.
  const T = await entrar(CONTAS.tecnico);
  await abrePedido(T.page, 4);
  await T.page.waitForSelector('#sheetWrap .ri-lst button:has-text("Abrir")');
  await T.page.locator('#sheetWrap .ri-lst button', { hasText: /^Abrir$/ }).click();
  await T.page.waitForSelector('#riWrap:not([hidden]) #riPdf');
  ok(await T.page.isVisible('#riPdf'), '4: o técnico vê «Guardar PDF»');
  await T.page.fill('input[aria-label="Observações 2"]', 'Segunda observação do técnico');
  stub.limpa();
  await T.page.click('#riPdf');
  const t4 = await esperaToast(T.page, /PDF do relatório guardado/);
  ok(/PDF do relatório guardado/.test(t4), '4: o técnico guarda o PDF (a regra deixa-o gravar)', t4);
  const up4 = stub.registo.filter((r) => /^\/storage\/v1\/object\/relatorios\//.test(r.caminho));
  ok(up4.length === 1 && up4[0].status === 200 && up4[0].email === CONTAS.tecnico.email, '4: o envio ao Storage foi com a sessão do técnico', up4);
  const p4 = await ateQue(async () => { const x = await pedido(PED(4)); return x.dados.ris[0].pdf.por === CONTAS.tecnico.nome ? x : null; });
  ok(!!p4, '4: o pedido fica com o PDF do técnico', p4 && p4.dados.ris[0].pdf);
  const cam4 = p4 ? p4.dados.ris[0].pdf.caminho : '';
  ok(cam4 && cam4 !== caminho && fs.existsSync(ficheiro(cam4)) && /Segunda observação do técnico/.test(fs.readFileSync(ficheiro(cam4)).toString('latin1')), '4: o PDF novo fica num caminho novo e é o que o pedido indica', cam4);
  ok(fs.readFileSync(ficheiro(caminho)).equals(bytes), '4: o PDF anterior não foi substituído (nada se grava por cima no Storage)');
  await T.page.click('#riFechar');
  await T.page.waitForSelector('#riWrap', { state: 'hidden' });
  await T.page.click('#sheetWrap .ri-lst .mais-b');
  await T.page.click('[role=menuitem]:has-text("Preparar envio por WhatsApp")');
  ok(((await esperaAbertos(T.page, 1))[0] || '').startsWith('https://wa.me/351900000004?text='), '4: o técnico prepara o envio');

  // Quem não está em colaboradores: entrar no stub à mão, tentar enviar e ler.
  const api = (metodo, caminho, corpo, token, cab) => page.evaluate(async ({ metodo, caminho, corpo, token, cab, host }) => {
    const r = await fetch(`https://${host}${caminho}`, { method: metodo, body: corpo, headers: { apikey: 'chave-publica', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(cab || {}) } });
    return { status: r.status, corpo: await r.text() };
  }, { metodo, caminho, corpo, token, cab, host: SUPABASE_HOST });
  const tokDe = async (c) => JSON.parse((await page.evaluate(async ({ e, s, host }) => (await fetch(`https://${host}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email: e, password: s }), headers: { 'content-type': 'application/json' } })).text(), { e: c.email, s: c.senha, host: SUPABASE_HOST }))).access_token;
  const intruso = await tokDe(CONTAS.intruso), tecnico = await tokDe(CONTAS.tecnico);
  const pdfH = { 'content-type': 'application/pdf', 'x-upsert': 'true' };
  const r1 = await api('POST', `/storage/v1/object/relatorios/${PED(1)}/intruso.pdf`, '%PDF-1.4 intruso', intruso, pdfH);
  ok(r1.status === 403 && !fs.existsSync(ficheiro(`${PED(1)}/intruso.pdf`)), '4: quem não é da equipa não envia ficheiros (403)', r1);
  const r2 = await api('POST', `/storage/v1/object/sign/relatorios/${caminho}`, JSON.stringify({ expiresIn: 60 }), intruso, { 'content-type': 'application/json' });
  ok(r2.status === 404 && !/token=/.test(r2.corpo), '4: quem não é da equipa não consegue um link assinado', r2);
  const r3 = await api('POST', `/storage/v1/object/sign/relatorios/${caminho}`, JSON.stringify({ expiresIn: 60 }), null, { 'content-type': 'application/json' });
  ok(r3.status === 404, '4: sem sessão também não', r3);
  const r4 = await api('POST', `/storage/v1/object/relatorios/${PED(1)}/nao-pdf.png`, 'PNG', tecnico, { 'content-type': 'image/png' });
  ok(r4.status >= 400 && !fs.existsSync(ficheiro(`${PED(1)}/nao-pdf.png`)), '4: só se aceita PDF', r4);
  const r5 = await api('POST', `/storage/v1/object/relatorios/fora/de/sitio/x.pdf`, '%PDF-1.4', tecnico, pdfH);
  const r6 = await api('POST', `/storage/v1/object/relatorios/solto.pdf`, '%PDF-1.4', tecnico, pdfH);
  ok(r5.status === 403 && r6.status === 403, '4: o caminho tem de ser <pedido>/<ficheiro>.pdf', [r5.status, r6.status]);
  const bk = await bd.json(`select id, public from storage.buckets where id = 'relatorios'`);
  ok(bk.length === 1 && bk[0].public === false, '4: o bucket «relatorios» é privado', bk);
  const pol = await bd.json(`select cmd from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'relatorios:%' order by cmd`);
  ok(JSON.stringify(pol.map((x) => x.cmd)) === JSON.stringify(['INSERT', 'SELECT']), '4: só há regras de ler e gravar (ninguém substitui nem apaga)', pol);

  // Ajudas para o que fica no aparelho (as filas são por conta: registo-<fila>:<email>).
  const chaveFila = (c, k) => `registo-${k}:${c.email}`;
  const kPdf = chaveFila(CONTAS.escritorio, 'fila-pdfs');
  const poeLocal = (pg, k, v) => pg.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [k, v]);
  const leLocal = (pg, k) => pg.evaluate((k) => { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; }, k);
  const temFilaPdf = (pg) => pg.evaluate(() => Object.keys(localStorage).filter((x) => /^registo-fila-pdfs:/.test(x)));
  const online = (pg) => pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const abreRI = async (pg, n, num, obs) => {
    await abrePedido(pg, n);
    await cartaoRI(pg).locator('button:has-text("Relatório")').click();
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg');
    await pg.fill('input[aria-label="Folha de obra"]', num);
    await pg.fill('input[aria-label="Observações 1"]', obs);
  };
  const releitura = async (pg) => { await online(pg); await espera(300); await pg.waitForLoadState('networkidle'); await espera(300); };

  // 5. Sem rede (PED0002, reparação: o RI está logo disponível): o PDF só se guarda com rede. O relatório vai para a fila
  // de pedidos do aparelho, como as outras gravações; não há fila de PDF.
  const O = await entrar(CONTAS.escritorio);
  await abreRI(O.page, 2, '13', 'Feito sem rede');
  await O.ctx.setOffline(true);
  await espera(200);
  stub.limpa();
  await O.page.click('#riPdf');
  const t5 = await esperaToast(O.page, /o PDF só se guarda com rede/);
  ok(/^Sem rede: o PDF só se guarda com rede\. O relatório ficou guardado\./.test(t5), '5: sem rede, a página diz que o PDF só se guarda com rede e que o relatório ficou guardado', t5);
  const f5 = await leLocal(O.page, chaveFila(CONTAS.escritorio, 'fila'));
  ok(f5 && f5.some((x) => x.id === PED(2) && x.doc.ris && x.doc.ris[0].obs[0] === 'Feito sem rede'), '5: o relatório ficou na fila de pedidos do aparelho', f5 && f5.map((x) => x.id));
  ok((await temFilaPdf(O.page)).length === 0, '5: não há fila de PDF no aparelho', await temFilaPdf(O.page));
  ok(!stub.registo.some((r) => /storage/.test(r.caminho)), '5: nada foi ao Storage', stub.registo.map((r) => r.caminho));
  await O.page.click('#riFechar');
  await O.page.waitForSelector('#riWrap', { state: 'hidden' });
  await O.page.waitForSelector('#sheetWrap .ri-lst');
  ok(!(await O.page.$('#sheetWrap .ri-lst button:has-text("Abrir o PDF")')) && !(await O.page.$('#sheetWrap .ri-lst .mais-b')), '5: sem PDF guardado, o pedido não mostra «Abrir o PDF» nem «Preparar envio»');
  // A rede volta: o relatório grava-se, e o PDF não sobe sozinho.
  await O.ctx.setOffline(false);
  const p5 = await ateQue(async () => { const x = await pedido(PED(2)); return x.dados.ris && x.dados.ris[0] && x.dados.ris[0].obs[0] === 'Feito sem rede' ? x : null; }, 15000);
  await espera(2000);
  ok(p5 && !(await pedido(PED(2))).dados.ris[0].pdf && !stub.registo.some((r) => /storage/.test(r.caminho)), '5: com a rede de volta, o relatório grava-se e nenhum PDF sobe sozinho', p5 && p5.dados.ris[0].pdf);
  // Com rede, «Guardar PDF» outra vez guarda-o.
  await O.page.locator('#sheetWrap .ri-lst button', { hasText: /^Abrir$/ }).click();
  await O.page.waitForSelector('#riWrap:not([hidden]) #riPdf');
  await O.page.click('#riPdf');
  const t5b = await esperaToast(O.page, /PDF do relatório guardado/);
  const p5b = await ateQue(async () => { const x = await pedido(PED(2)); return x.dados.ris[0].pdf ? x : null; }, 8000);
  ok(/PDF do relatório guardado/.test(t5b) && p5b && fs.existsSync(ficheiro(p5b.dados.ris[0].pdf.caminho)), '5: com rede, «Guardar PDF» guarda o PDF', [t5b, p5b && p5b.dados.ris[0].pdf]);
  await O.page.click('#riFechar');
  await O.page.waitForSelector('#riWrap', { state: 'hidden' });

  // Sem rede num relatório que já tem PDF no Storage: o link assinado não se cria, e o histórico não muda.
  await abrePedido(O.page, 4);
  const antesH = (await pedido(PED(4))).dados.historico.length;
  await O.ctx.setOffline(true);
  await espera(200);
  await O.page.click('#sheetWrap .ri-lst .mais-b');
  await O.page.click('[role=menuitem]:has-text("Preparar envio por email")');
  const t5c = await esperaToast(O.page, /Sem rede: o link do relatório só se cria com rede/);
  ok(/Sem rede: o link do relatório só se cria com rede/.test(t5c), '5: com o PDF já no Storage, sem rede também não se cria o link', t5c);
  const n5 = await O.page.evaluate(() => window.__abertos.length);
  await abrePdfMenu(O.page);
  const t5d = await esperaToast(O.page, /Sem rede: o PDF abre-se com rede/);
  ok(/Sem rede: o PDF abre-se com rede/.test(t5d), '5: o PDF guardado no Storage só abre com rede', t5d);
  ok(await O.page.evaluate(() => window.__abertos.length) === n5, '5: sem rede, «Abrir o PDF» não abre nenhuma janela em branco');
  ok((await pedido(PED(4))).dados.historico.length === antesH, '5: o histórico não mudou');
  await O.ctx.setOffline(false);

  // ---- Defeitos das revisões ----

  // 6. «Preparar envio» depois de o cliente assinar: o PDF é de antes da assinatura, por isso recusa-se (PED0003).
  const Q = await entrar(CONTAS.escritorio);
  await abreRI(Q.page, 3, '14', 'Primeira versão');
  await Q.page.click('#riPdf');
  await esperaToast(Q.page, /PDF do relatório guardado/);
  await Q.page.locator('canvas[aria-label="Assinatura do cliente"]').scrollIntoViewIfNeeded();
  const cc = await Q.page.locator('canvas[aria-label="Assinatura do cliente"]').boundingBox();
  await Q.page.mouse.move(cc.x + 10, cc.y + 10); await Q.page.mouse.down(); await Q.page.mouse.move(cc.x + 60, cc.y + 20, { steps: 5 }); await Q.page.mouse.up();
  await Q.page.click('#riGuardar');
  await esperaToast(Q.page, /Relatório assinado e guardado/);
  await Q.page.click('#riFechar');
  await Q.page.waitForSelector('#riWrap', { state: 'hidden' });
  await Q.page.waitForSelector('#sheetWrap .ri-lst:has-text("antes da última alteração")');
  const hist6 = (await pedido(PED(3))).dados.historico.length;
  await Q.page.click('#sheetWrap .ri-lst .mais-b');
  await Q.page.click('[role=menuitem]:has-text("Preparar envio por WhatsApp")');
  const t6 = await esperaToast(Q.page, /Guardar PDF/);
  ok(/Guardar PDF/.test(t6), '6: com o PDF de antes da assinatura, pede «Guardar PDF» primeiro', t6);
  ok((await abertos(Q.page)).length === 0 && (await pedido(PED(3))).dados.historico.length === hist6, '6: não abre nada e o histórico não muda', await abertos(Q.page));
  await Q.page.locator('#sheetWrap .ri-lst button', { hasText: /^Abrir$/ }).click();
  await Q.page.waitForSelector('#riWrap:not([hidden]) #riPdf');
  await Q.page.click('#riPdf');
  await esperaToast(Q.page, /PDF do relatório guardado/);
  await Q.page.click('#riFechar');
  await Q.page.waitForSelector('#riWrap', { state: 'hidden' });
  await Q.page.waitForSelector('#sheetWrap .ri-lst:not(:has-text("antes da última alteração"))');
  ok(true, '6: depois de «Guardar PDF» outra vez, a linha já não diz «antes da última alteração»');

  // 6b. «Abrir o email» fica só no aviso (uma ação à vista por linha: o cartão não ganha botão). O toque volta a confirmar
  // que o PDF ainda é o da última versão do relatório: se o relatório mudou entretanto, não abre nada.
  await Q.page.click('#sheetWrap .ri-lst .mais-b');
  await Q.page.click('[role=menuitem]:has-text("Preparar envio por email")');
  await Q.page.waitForSelector('#toast:not([hidden]) button:has-text("Abrir o email")');
  await Q.page.evaluate(() => { window.__btEmail = document.querySelector('#toast button'); });
  ok(!(await Q.page.$('#sheetWrap .ri-lst button:has-text("Abrir o email")')), '6b: o cartão do relatório não ganha um botão «Abrir o email»');
  await bd.sql(`update pedidos set versao = versao + 1, dados = jsonb_set(dados, '{ris,0,guardadoEm}', '"mudou-noutro-aparelho"') where id = '${PED(3)}'`);
  await releitura(Q.page);
  const hist6b = (await pedido(PED(3))).dados.historico.length;
  await Q.page.evaluate(() => window.__btEmail.click());
  const t6b = await esperaToast(Q.page, /Guardar PDF/, 3000);
  await espera(500);
  ok((await abertos(Q.page)).length === 0 && (await pedido(PED(3))).dados.historico.length === hist6b, '6b: com o relatório mudado depois do link, o toque não abre o email nem escreve no histórico', await abertos(Q.page));
  ok(/Guardar PDF/.test(t6b), '6b: e diz para carregar em «Guardar PDF»', t6b);
  // Com o PDF em dia, o toque no aviso abre o rascunho.
  await Q.page.locator('#sheetWrap .ri-lst button', { hasText: /^Abrir$/ }).click();
  await Q.page.waitForSelector('#riWrap:not([hidden]) #riPdf');
  await Q.page.click('#riPdf');
  await esperaToast(Q.page, /PDF do relatório guardado/);
  await Q.page.click('#riFechar');
  await Q.page.waitForSelector('#riWrap', { state: 'hidden' });
  const hist6c = (await ateQue(async () => { const x = await pedido(PED(3)); return x.dados.ris[0].pdf.de === 'mudou-noutro-aparelho' ? x : null; }, 8000) || await pedido(PED(3))).dados.historico.length;
  await Q.page.click('#sheetWrap .ri-lst .mais-b');
  await Q.page.click('[role=menuitem]:has-text("Preparar envio por email")');
  await Q.page.click('#toast:not([hidden]) button:has-text("Abrir o email")');
  const ab6b = await esperaAbertos(Q.page, 1);
  ok(ab6b.length === 1 && ab6b[0].startsWith('mailto:gama@exemplo.invalid?subject='), '6b: com o PDF em dia, o toque no aviso abre o rascunho do email', ab6b);
  const p6b = await ateQue(async () => { const x = await pedido(PED(3)); return x.dados.historico.length > hist6c ? x : null; }, 8000);
  ok(p6b && /^Relatório preparado para envio \(rascunho\) por email/.test(p6b.dados.historico.slice(-1)[0].texto), '6b: e o histórico diz que se preparou', p6b && p6b.dados.historico.slice(-1));

  // 7. O pdf ao guardar o relatório vem do que está gravado no pedido, nunca da comparação dos relógios: um pdf posto
  // noutro aparelho com o relógio atrasado não é trocado pelo da página (PED0005).
  const R = await entrar(CONTAS.escritorio);
  await abreRI(R.page, 5, '15', 'A');
  await R.page.click('#riPdf');
  await esperaToast(R.page, /PDF do relatório guardado/);
  const r7 = (await ateQue(async () => { const x = await pedido(PED(5)); return x.dados.ris && x.dados.ris[0].pdf ? x : null; }, 8000)).dados.ris[0];
  const pdfAtrasado = { caminho: `${PED(5)}/relogio-atrasado.pdf`, de: r7.guardadoEm, em: '2000-01-01T00:00:00.000Z', por: 'Relógio atrasado' };
  await bd.sql(`update pedidos set versao = versao + 1, dados = jsonb_set(dados, '{ris,0,pdf}', '${JSON.stringify(pdfAtrasado)}'::jsonb) where id = '${PED(5)}'`);
  await releitura(R.page);
  await R.page.fill('input[aria-label="Observações 2"]', 'B');
  await R.page.click('#riGuardar');
  const p7 = await ateQue(async () => { const x = await pedido(PED(5)); return x.dados.ris[0].obs[1] === 'B' ? x : null; }, 10000);
  const igualPdf = (a, b) => !!a && !!b && ['caminho', 'de', 'em', 'por'].every((k) => a[k] === b[k]);
  ok(p7 && igualPdf(p7.dados.ris[0].pdf, pdfAtrasado), '7: guardar o relatório mantém o pdf gravado no pedido (não compara relógios)', p7 && p7.dados.ris[0].pdf);

  // 8. Registar o PDF parte da linha do pedido na página e compara a versão: uma alteração gravada noutro aparelho entre
  // o envio do PDF e o registo não se perde; a página lê outra vez e tenta uma vez mais.
  let outro = null;
  const noEnvio = async (route) => { if (outro && route.request().method() === 'POST') { const q8 = outro; outro = null; await bd.sql(q8); } await route.fallback(); };
  const doEnvio = (u) => u.hostname === SUPABASE_HOST && /^\/storage\/v1\/object\/relatorios\//.test(u.pathname);
  await R.page.route(doEnvio, noEnvio);
  outro = `update pedidos set versao = versao + 1, dados = dados || '{"proximaAcao": "Ação do outro aparelho"}'::jsonb where id = '${PED(5)}'`;
  stub.limpa();
  await R.page.click('#riPdf');
  const t8 = await esperaToast(R.page, /PDF do relatório guardado|não ficou|alterou/);
  const p8 = await ateQue(async () => { const x = await pedido(PED(5)); return x.dados.ris[0].pdf && x.dados.ris[0].pdf.caminho !== pdfAtrasado.caminho ? x : null; }, 8000) || await pedido(PED(5));
  const up8 = stub.registo.filter((r) => /^\/storage\/v1\/object\/relatorios\//.test(r.caminho) && r.metodo === 'POST' && r.status === 200);
  ok(p8.dados.proximaAcao === 'Ação do outro aparelho', '8: a alteração do outro aparelho não se perdeu', p8.dados.proximaAcao);
  ok(up8.length === 1 && p8.dados.ris[0].pdf && ('/storage/v1/object/relatorios/' + p8.dados.ris[0].pdf.caminho) === up8[0].caminho && /PDF do relatório guardado/.test(t8), '8: depois de ler outra vez, o pedido fica com o PDF enviado', [t8, p8.dados.ris[0].pdf, up8.map((r) => r.caminho)]);
  ok(p8.dados.ris[0].obs[1] === 'B' && p8.dados.historico.slice(-1)[0].texto.startsWith('PDF do relatório de intervenção'), '8: com o relatório e a nota no histórico', p8.dados.historico.slice(-1));
  // O relatório mudou noutro aparelho entre o envio e o registo: o PDF (de antes) fica no Storage sem ficar no relatório,
  // e a página diz para carregar outra vez em «Guardar PDF»; a alteração do outro aparelho fica.
  const pdf8 = p8.dados.ris[0].pdf;
  outro = `update pedidos set versao = versao + 1, dados = jsonb_set(jsonb_set(dados, '{ris,0,guardadoEm}', '"outro-aparelho"'), '{ris,0,obs,0}', '"Do outro aparelho"') where id = '${PED(5)}'`;
  stub.limpa();
  await R.page.waitForSelector('#toast', { state: 'hidden', timeout: 10000 }).catch(() => {});
  await R.page.click('#riPdf');
  const t8b = await esperaToast(R.page, /não ficou no relatório|alterou/);
  await espera(500);
  const p8b = await pedido(PED(5));
  ok(/O PDF ficou guardado, mas não ficou no relatório/.test(t8b) && /Guardar PDF/.test(t8b), '8: com o relatório mudado noutro aparelho, diz que o PDF ficou guardado sem ficar no relatório e para carregar outra vez em «Guardar PDF»', t8b);
  ok(p8b.dados.ris[0].obs[0] === 'Do outro aparelho' && p8b.dados.ris[0].guardadoEm === 'outro-aparelho' && igualPdf(p8b.dados.ris[0].pdf, pdf8), '8: o relatório do outro aparelho fica, com o pdf que já tinha', p8b.dados.ris[0]);
  await R.page.unroute(doEnvio, noEnvio);
  await R.page.click('#riFechar');
  await R.page.waitForSelector('#riWrap', { state: 'hidden' });

  // 9. Um PDF guardado antes num caminho sem marca (o caminho antigo) abre-se pelo ri.pdf.caminho.
  const velho = `${PED(5)}/relatorio-intervencao-OB15-Antigo-2026-01-01.pdf`;
  fs.mkdirSync(path.dirname(ficheiro(velho)), { recursive: true });
  fs.writeFileSync(ficheiro(velho), '%PDF-1.4 ANTIGO\n%%EOF\n');
  await bd.sql(`insert into storage.objects (bucket_id, name, metadata) values ('relatorios', '${velho}', '{"mimetype": "application/pdf"}') on conflict do nothing`);
  await bd.sql(`update pedidos set versao = versao + 1, dados = jsonb_set(dados, '{ris,0,pdf}', '${JSON.stringify({ caminho: velho, de: 'outro-aparelho', em: '2026-01-01T10:00:00.000Z', por: 'Antes' })}'::jsonb) where id = '${PED(5)}'`);
  await R.page.reload(); await R.page.waitForLoadState('networkidle');
  await abrePedido(R.page, 5);
  await abrePdfMenu(R.page);
  const ab9 = (await esperaAbertos(R.page, 1))[0] || '';
  const lido9 = ab9 ? await R.page.evaluate(async (u) => (await fetch(u)).text(), ab9) : '';
  ok(ab9.includes(`/storage/v1/object/sign/relatorios/${velho}?token=`) && /ANTIGO/.test(lido9), '9: o PDF do caminho antigo abre-se com um link assinado', [ab9, lido9.slice(0, 20)]);

  // 10. Sair: não fala de PDF (já não há fila de PDF), apaga uma fila de PDF antiga que tenha ficado no aparelho e o
  // email preparado; o toque no aviso depois de sair (e de entrar o técnico) não abre nada.
  const S = await entrar(CONTAS.escritorio);
  await abrePedido(S.page, 4);
  await poeLocal(S.page, kPdf, [{ pedido: 'PED9999', ri: 'riVELHO', caminho: 'PED9999/velho.pdf', de: 'x', em: new Date().toISOString(), por: 'Antes', pdf: 'QQ==' }]);
  const hist10 = (await pedido(PED(4))).dados.historico.length;
  await S.page.click('#sheetWrap .ri-lst .mais-b');
  await S.page.click('[role=menuitem]:has-text("Preparar envio por email")');
  await S.page.waitForSelector('#toast:not([hidden]) button:has-text("Abrir o email")');
  await S.page.evaluate(() => { window.__btEmail = document.querySelector('#toast button'); });
  const bar10 = await S.page.$eval('#offBar', (b) => b.innerText).catch(() => '');
  ok(!/PDF/.test(bar10), '10: a barra de cima não conta PDF', bar10);
  let aviso = '';
  S.page.on('dialog', async (d) => { aviso = d.message(); await d.accept(); });
  await S.page.evaluate(() => document.getElementById('btnSair').click());
  await ateQue(async () => aviso !== '');
  ok(aviso && !/PDF/.test(aviso), '10: sair não fala de PDF', aviso);
  await espera(500);
  ok((await temFilaPdf(S.page)).length === 0, '10: depois de sair, a fila de PDF antiga fica apagada', await temFilaPdf(S.page));
  await entra(S.page, CONTAS.tecnico);
  await S.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
  await S.page.waitForLoadState('networkidle');
  await S.page.evaluate(() => window.__btEmail.click());
  await espera(800);
  ok((await abertos(S.page)).length === 0 && (await pedido(PED(4))).dados.historico.length === hist10, '10: o email preparado antes de sair não abre na conta seguinte nem escreve no histórico', await abertos(S.page));

  // 11. Ao abrir, uma fila de PDF antiga (de qualquer conta) apaga-se: limpa os aparelhos que a tinham.
  const V = await entrar(CONTAS.escritorio);
  await poeLocal(V.page, kPdf, [{ pedido: 'PED9999', ri: 'riVELHO', caminho: 'PED9999/velho.pdf', de: 'x', em: new Date().toISOString(), por: 'Antes', pdf: 'QQ==' }]);
  await poeLocal(V.page, 'registo-fila-pdfs:outra@exemplo.invalid', [{ pedido: 'PED9998', ri: 'riX', caminho: 'PED9998/x.pdf', de: 'x', em: new Date().toISOString(), por: 'Antes', pdf: 'QQ==' }]);
  await V.page.reload(); await V.page.waitForLoadState('networkidle');
  await V.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome).catch(() => {});
  await espera(500);
  ok((await temFilaPdf(V.page)).length === 0, '11: ao abrir, as filas de PDF antigas saem do aparelho', await temFilaPdf(V.page));

  // 12. O código da fila de PDF saiu todo (só fica a limpeza da chave antiga).
  const src = fs.readFileSync(new URL('../registo/index.html', import.meta.url), 'utf8');
  const restos = ['pdfEnfileira', 'pdfFilaEnvia', 'pdfFilaLe', 'pdfObsoleto', 'pdfPedidoDoServidor', 'pdfNaFila', 'FILAS_TRABALHO', 'podeTirarPdf', 'PDF_APAGADOS', 'emailProntoDe'].filter((x) => src.includes(x));
  ok(restos.length === 0, '12: sem restos da fila de PDF nem do botão do email no cartão', restos);

  // 13. Os caracteres comuns que a Helvetica base também tem (…, œ, ™, ‰, Š) saem no PDF, não «?» (WinAnsi).
  const X = await entrar(CONTAS.escritorio);
  await abrePedido(X.page, 4);
  await cartaoRI(X.page).locator('button:has-text("Relatório")').click();
  await X.page.waitForSelector('#riWrap:not([hidden]) #riPg');
  const especial = 'Aguarda peça… œuvre ™ 5‰ Šumice teste';
  await X.page.fill('input[aria-label="Observações 3"]', especial);
  // Um acento decomposto (e + acento à parte, como vem de texto colado do macOS ou de um PDF) também sai como a letra.
  await X.page.fill('input[aria-label="Observações 2"]', 'Pec\u0327a substitui\u0301da NFD');
  await X.page.click('#riPdf');
  await esperaToast(X.page, /PDF do relatório guardado/);
  const r13 = async () => ((await pedido(PED(4))).dados.ris || []).find((x) => x.obs && x.obs[2] === especial);
  const p13 = await ateQue(async () => { const x = await r13(); return x && x.pdf && x.pdf.de === x.guardadoEm ? x : null; }, 8000);
  const f13 = p13 ? ficheiro(p13.pdf.caminho) : '';
  const b13 = f13 && fs.existsSync(f13) ? fs.readFileSync(f13).toString('latin1') : '';
  ok(b13.includes('(Aguarda pe\xe7a\x85 \x9cuvre \x99 5\x89 \x8aumice teste)'), '13: o PDF leva …, œ, ™, ‰ e Š nos códigos WinAnsi (133, 156, 153, 137, 138), sem «?»', b13.match(/\(Aguarda[^)]*\)/));
  ok(b13.includes('(Pe\xe7a substitu\xedda NFD)'), '13: um acento decomposto sai como a letra acentuada (ç e í), sem «?»', b13.match(/\(Pe[^)]*NFD\)/));
  // As larguras dos códigos 128 a 159 (para alinhar e partir as linhas) são as dos ficheiros AFM da Helvetica e da
  // Helvetica-Bold (0 onde a WinAnsi não tem carácter), e o texto a negrito usa as da Helvetica-Bold.
  const src13 = fs.readFileSync(new URL('../registo/index.html', import.meta.url), 'utf8');
  const larg13 = (nome) => { const m = new RegExp(`const ${nome} = \\[([0-9,]+)\\]`).exec(src13); return m ? m[1].split(',').map(Number) : []; };
  const AFM_REG = [556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 667];
  const AFM_NEG = [556, 0, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 0, 500, 667];
  ok(JSON.stringify(larg13('PDF_W128')) === JSON.stringify(AFM_REG), '13: as larguras 128 a 159 da Helvetica são as do AFM', larg13('PDF_W128'));
  ok(JSON.stringify(larg13('PDF_W128B')) === JSON.stringify(AFM_NEG), '13: as larguras 128 a 159 da Helvetica-Bold são as do AFM', larg13('PDF_W128B'));
  ok(/\(b \? PDF_W128B : PDF_W128\)/.test(src13), '13: o texto a negrito mede-se com as larguras da Helvetica-Bold');
  try {
    const out13 = execFileSync('pdftotext', ['-layout', f13, '-'], { encoding: 'utf8' });
    ok(out13.includes('Aguarda peça… œuvre ™ 5‰ Šumice teste'), '13: o pdftotext lê o texto como foi escrito', out13);
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext) não está instalado; 1 verificação do PDF não correu (instalar: poppler-utils)');
    else ok(false, '13: o pdftotext abriu o ficheiro', String(e.message).slice(0, 300));
  }

  // 15. O PDF leva tudo o que o cliente escreveu: o nome e as três linhas de observações do cliente continuam na caixa
  // (que cresce), não ficam cortados.
  const nome15 = 'Maria dos Santos Fictícia de Almeida e Sousa Pereira Barbosa NOMEFIM';
  const obsC = ['L1 o cliente diz que ouviu um barulho na unidade exterior e que o equipamento ficou a fazer ruído OBS1FIM', 'L2 depois da limpeza o aparelho continua a pingar água na parede da sala OBS2FIM', 'L3 pediu para ligar antes de voltar para confirmar a hora da visita OBS3FIM'];
  await X.page.fill('input[aria-label="Nome do cliente"]', nome15);
  for (const [i, t] of obsC.entries()) await X.page.fill(`input[aria-label="Observações do cliente${i ? ' ' + (i + 1) : ''}"]`, t);
  await X.page.click('#riPdf');
  await esperaToast(X.page, /PDF do relatório guardado/);
  const r15 = async () => ((await pedido(PED(4))).dados.ris || []).find((x) => x.cliNome === nome15);
  const p15 = await ateQue(async () => { const x = await r15(); return x && x.pdf && x.pdf.de === x.guardadoEm ? x : null; }, 8000);
  try {
    const out15 = execFileSync('pdftotext', [ficheiro(p15.pdf.caminho), '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    ok(['NOMEFIM', 'OBS1FIM', 'OBS2FIM', 'OBS3FIM'].every((m) => out15.includes(m)), '15: o PDF leva o nome do cliente e as três linhas de observações do cliente até ao fim', out15.slice(-900));
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext) não está instalado; 1 verificação do PDF não correu (instalar: poppler-utils)');
    else ok(false, '15: o pdftotext abriu o ficheiro', String(e.message).slice(0, 300));
  }
  // 15b. Mesmo com texto que não cabe numa página (cerca de 4000 caracteres no nome e em cada observação do cliente),
  // nada se perde: o que não cabe na caixa continua por baixo dela.
  const muito = (p, fim) => Array.from({ length: 560 }, (_, i) => `${p}${i}`).join(' ') + ' ' + fim;
  const nome15b = muito('nome', 'NOMEFIM');
  await X.page.fill('input[aria-label="Nome do cliente"]', nome15b);
  for (const [i, m] of ['O1FIM', 'O2FIM', 'O3FIM'].entries()) await X.page.fill(`input[aria-label="Observações do cliente${i ? ' ' + (i + 1) : ''}"]`, muito('obs' + (i + 1) + 'x', m));
  await X.page.click('#riPdf');
  await esperaToast(X.page, /PDF do relatório guardado/);
  const p15b = await ateQue(async () => { const x = ((await pedido(PED(4))).dados.ris || []).find((y) => y.cliNome === nome15b); return x && x.pdf && x.pdf.de === x.guardadoEm ? x : null; }, 8000);
  try {
    const out15b = execFileSync('pdftotext', [ficheiro(p15b.pdf.caminho), '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    ok(['NOMEFIM', 'O1FIM', 'O2FIM', 'O3FIM'].every((m) => out15b.includes(m)) && out15b.includes('nome559') && out15b.includes('obs3x559'), '15b: com 4000 caracteres no nome e em cada observação do cliente, o PDF leva tudo até ao fim', out15b.slice(-600));
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext) não está instalado; 1 verificação do PDF não correu (instalar: poppler-utils)');
    else ok(false, '15b: o pdftotext abriu o ficheiro', String(e.message).slice(0, 300));
  }
  await X.page.fill('input[aria-label="Nome do cliente"]', '');
  for (let i = 0; i < 3; i++) await X.page.fill(`input[aria-label="Observações do cliente${i ? ' ' + (i + 1) : ''}"]`, '');

  // 14. O papel não corta texto em silêncio: antes de imprimir, o que não cabe na linha é dito. O aviso não promete que o
  // PDF leva tudo (as horas a facturar, por exemplo, são uma só linha no PDF).
  const longo = (n) => Array.from({ length: 30 }, (_, i) => `palavra${n}x${i}`).join(' '); // cerca de 300 caracteres
  const dialogos = [];
  let aceita = false;
  X.page.on('dialog', async (d) => { dialogos.push(d.message()); if (aceita) await d.accept(); else await d.dismiss(); });
  await X.page.evaluate(() => { window.__imp = 0; window.print = () => { window.__imp++; }; });
  await X.page.fill('input[aria-label="Folha de obra"]', '12');
  for (let i = 1; i <= 6; i++) await X.page.fill(`input[aria-label="Observações ${i}"]`, longo(i));
  await X.page.locator('.ri-wrap-mat tbody tr').first().locator('input[aria-label="Material"]').fill('Material com um nome muito comprido '.repeat(4));
  await X.page.click('#riImprimir');
  await ateQue(async () => (dialogos.length ? true : null), 8000);
  ok(dialogos.length === 1 && /Observações 1\b/.test(dialogos[0]) && /Observações 6\b/.test(dialogos[0]) && /Material/.test(dialogos[0]), '14: antes de imprimir, o aviso diz que campos não cabem na linha do papel', dialogos);
  ok(dialogos.length === 1 && !/leva-o todo/.test(dialogos[0]) && /maior parte dos campos/.test(dialogos[0]), '14: o aviso não promete que o PDF leva tudo', dialogos);
  ok(await X.page.evaluate(() => window.__imp) === 0, '14: e se a pessoa cancela, não imprime');
  aceita = true;
  await X.page.click('#riImprimir');
  await ateQue(async () => ((await X.page.evaluate(() => window.__imp)) > 0 ? true : null), 8000);
  ok(await X.page.evaluate(() => window.__imp) === 1 && dialogos.length === 2, '14: se aceita, imprime', [await X.page.evaluate(() => window.__imp), dialogos.length]);
  const guardado14 = ((await pedido(PED(4))).dados.ris || []).find((x) => x.obs && x.obs[5] === longo(6));
  ok(!!guardado14 && guardado14.obs.every((o, i) => i > 5 || o.length > 250), '14: o texto todo ficou guardado no relatório', guardado14 && guardado14.obs.map((o) => o.length));
  for (let i = 1; i <= 6; i++) await X.page.fill(`input[aria-label="Observações ${i}"]`, i === 1 ? 'Tudo cabe' : '');
  await X.page.locator('.ri-wrap-mat tbody tr').first().locator('input[aria-label="Material"]').fill('Filtro');
  await X.page.click('#riImprimir');
  await ateQue(async () => ((await X.page.evaluate(() => window.__imp)) > 1 ? true : null), 8000);
  ok(await X.page.evaluate(() => window.__imp) === 2 && dialogos.length === 2, '14: com o texto curto imprime sem aviso', [await X.page.evaluate(() => window.__imp), dialogos.length]);
  await X.page.click('#riFechar');
  await X.page.waitForSelector('#riWrap', { state: 'hidden' });

  // 14b. «Fechar o trabalho» com um texto comprido: o que passa das linhas livres das observações também avisa, ao fechar
  // e antes de imprimir (o técnico).
  // Os relatórios de hoje já escritos nas secções anteriores passam para outro dia: com um relatório de hoje já preenchido,
  // «Fechar o trabalho» não pede o texto outra vez (usa esse relatório), e este caso é o do texto escrito ao fechar.
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{ris}', (select jsonb_agg(x || '{"dataInicio":"2026-01-02"}'::jsonb) from jsonb_array_elements(dados->'ris') x)) where id = '${PED(4)}'`);
  const W = await entrar(CONTAS.tecnico);
  const dlgW = [];
  W.page.on('dialog', async (d) => { dlgW.push(d.message()); await d.accept(); });
  await abrePedido(W.page, 4);
  await W.page.click('#btnFecharT');
  await W.page.fill('#fc-feito', Array.from({ length: 80 }, (_, i) => `trabalho${i}`).join(' ') + ' FIM-DO-TEXTO');
  // Com horas: sem elas, desde 28/12/2026, entregar pergunta primeiro (registo-visita-semana, 3).
  await W.page.fill('#fc-ini', '09:00'); await W.page.fill('#fc-fim', '10:00');
  await W.page.check('input[name="fc-estado"][value="concluido"]');
    {
      const p = W.page;
      await p.click('#t-ok');
      ok(await p.isVisible('#fc-ass') && /assinatura do técnico/.test(await p.innerText('#t-err')), 'Fecho concluído exige assinatura do técnico');
      await p.locator('#fc-ass').scrollIntoViewIfNeeded(); await espera(200);
      const b=await p.locator('#fc-ass').boundingBox();
      await p.mouse.move(b.x+10,b.y+12); await p.mouse.down();
      await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:5}); await p.mouse.up();
    }
  await W.page.click('#t-ok');
  const t14 = await esperaToast(W.page, /Trabalho fechado/);
  ok(/Trabalho fechado/.test(t14) && /mais comprido do que cabe no papel/.test(t14), '14: ao fechar, o aviso diz que o texto é mais comprido do que cabe no papel', t14);
  await W.page.click('#btnPedirAss');
  await W.page.waitForSelector('#riWrap:not([hidden]) #riPg');
  await W.page.evaluate(() => { window.__imp = 0; window.print = () => { window.__imp++; }; });
  await W.page.click('#riImprimir');
  await ateQue(async () => (dlgW.length ? true : null), 8000);
  ok(dlgW.length === 1 && /Observações/.test(dlgW[0]), '14: o técnico também é avisado antes de imprimir', dlgW);
  ok(((await pedido(PED(4))).dados.ris || []).some((x) => x.obs && x.obs.some((o) => /FIM-DO-TEXTO/.test(o))), '14: e o texto fica todo no relatório');

  // 16. Um endereço de pedido (#p/...) que chega enquanto os dados ainda estão a carregar fica à espera deles: o pedido
  // abre quando chegam, em vez de o endereço passar à vista (era o que fazia o teste do relatório falhar de vez em quando).
  const Y = { ctx: await aparelho({ antes: ANTES }) };
  Y.page = await abre(Y.ctx);
  let solta16; const travado16 = new Promise((r) => { solta16 = r; });
  await Y.page.route('**/rest/v1/pedidos?*', async (route) => { await travado16; await route.fallback(); });
  await entra(Y.page, CONTAS.escritorio);
  await Y.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await espera(500);
  await Y.page.evaluate((h) => { location.hash = h; }, '#p/' + PED(3));
  await espera(500);
  solta16();
  const abriu16 = await Y.page.waitForSelector('#sheetWrap .acao', { timeout: 8000 }).then(() => true).catch(() => false);
  const end16 = await Y.page.evaluate(() => location.hash);
  ok(abriu16 && end16 === '#p/' + PED(3), '16: o endereço do pedido recebido durante o carregamento abre o pedido quando os dados chegam', [abriu16, end16]);

  await espera(200);
  for (const [nomeC, cx] of [['escritório', E.ctx], ['técnico', T.ctx], ['sem rede', O.ctx], ['assinado', Q.ctx], ['registo do PDF', R.ctx], ['sair', S.ctx], ['abrir', V.ctx], ['caracteres', X.ctx], ['fechar', W.ctx], ['endereço', Y.ctx]]) ok(cx.erros.length === 0, `sem erros de JavaScript (${nomeC})`, cx.erros);
  ok(E.ctx.consola.every((m) => /status of (400|403|404|413|415)/.test(m)), 'na consola só as recusas esperadas', E.ctx.consola);
  await fim();
} catch (e) { await rebentou(e); }
