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
   5. Sem rede (PED0002): «Guardar PDF» guarda o relatório na fila do aparelho e o PDF na fila de PDF (nada chega ao
      Storage); «Abrir o PDF» abre a cópia do aparelho; com a rede de volta, o PDF sobe, o pedido fica com pdf e a fila esvazia.
      «Preparar envio» sem rede diz que o link só se cria com rede e não escreve no histórico.
   6 a 15. Defeitos das revisões: cada PDF sobe para um caminho só seu e nada se grava por cima no Storage; a fila de PDF
      decide pelo que o servidor tem (não pela cópia atrasada do aparelho nem pelo relógio); o email fica pronto no cartão
      do relatório até ao toque; só as alterações à espera apagam os PDF da fila por falta de espaço, e sempre com aviso.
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
const filaPdf = (page) => page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => /^registo-fila-pdfs:/.test(x));
  return k ? JSON.parse(localStorage.getItem(k)) : [];
});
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
  await page.waitForSelector('#sheetWrap .ri-lst button:has-text("Abrir o PDF")');
  ok(true, '1: o pedido mostra «Abrir o PDF»');

  // 2. Abrir o PDF.
  await page.click('#sheetWrap .ri-lst button:has-text("Abrir o PDF")');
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
  ok(/PDF do relatório guardado/.test(t4), '4: o técnico guarda o PDF (a regra deixa-o gravar e substituir)', t4);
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
  ok(JSON.stringify(pol.map((x) => x.cmd)) === JSON.stringify(['INSERT', 'SELECT', 'UPDATE']), '4: só há regras de ler, gravar e substituir (ninguém apaga)', pol);

  // 5. Sem rede (PED0002, reparação: o RI está logo disponível).
  const O = await entrar(CONTAS.escritorio);
  await abrePedido(O.page, 2);
  await cartaoRI(O.page).locator('button:has-text("Relatório")').click();
  await O.page.waitForSelector('#riWrap:not([hidden]) #riPg');
  await O.page.fill('input[aria-label="Folha de obra"]', '13');
  await O.page.fill('input[aria-label="Observações 1"]', 'Feito sem rede');
  await O.ctx.setOffline(true);
  await espera(200);
  stub.limpa();
  await O.page.click('#riPdf');
  const t5 = await esperaToast(O.page, /Sem rede: o PDF fica guardado neste aparelho/);
  ok(/Sem rede: o PDF fica guardado neste aparelho e segue quando houver rede/.test(t5), '5: sem rede, a página diz que o PDF fica no aparelho', t5);
  let fp = await filaPdf(O.page);
  ok(fp.length === 1 && fp[0].pedido === PED(2) && /^PED\d+_\d+\/relatorio-intervencao-OB13-.*\.pdf$/.test(fp[0].caminho) && fp[0].pdf.length > 100, '5: a fila de PDF do aparelho tem o relatório', fp.map((x) => ({ pedido: x.pedido, caminho: x.caminho })));
  ok(!fs.existsSync(ficheiro(fp[0] ? fp[0].caminho : 'x')) && !stub.registo.some((r) => /storage/.test(r.caminho)), '5: nada chegou ao Storage', stub.registo.map((r) => r.caminho));
  await O.page.click('#riFechar');
  await O.page.waitForSelector('#riWrap', { state: 'hidden' });
  await O.page.waitForSelector('#sheetWrap .ri-lst:has-text("neste aparelho")');
  ok(true, '5: o pedido diz que o PDF está guardado neste aparelho');
  await O.page.click('#sheetWrap .ri-lst button:has-text("Abrir o PDF")');
  const lb = (await esperaAbertos(O.page, 1))[0] || '';
  ok(/^blob:/.test(lb), '5: «Abrir o PDF» abre a cópia do aparelho', lb);
  await O.page.click('#sheetWrap .ri-lst .mais-b');
  await O.page.click('[role=menuitem]:has-text("Preparar envio por WhatsApp")');
  const t5b = await esperaToast(O.page, /Sem rede|ainda não seguiu/);
  ok(/Sem rede|ainda não seguiu/.test(t5b) && (await abertos(O.page)).length === 1, '5: sem rede não se prepara o envio (o link só se cria com rede)', t5b);
  ok(!(await pedido(PED(2))).dados.historico.some((x) => /preparado para envio/.test(x.texto)), '5: e o histórico não diz que se preparou');
  // A rede volta.
  await O.ctx.setOffline(false);
  const base5 = fp[0].caminho.replace(/\.pdf$/, '-');
  const p5 = await ateQue(async () => { const x = await pedido(PED(2)); return x.dados.ris && x.dados.ris[0].pdf ? x : null; }, 15000);
  const cam = p5 ? p5.dados.ris[0].pdf.caminho : '';
  const subiu = cam && await ateQue(async () => fs.existsSync(ficheiro(cam)), 15000);
  ok(subiu && cam.startsWith(base5) && fs.readFileSync(ficheiro(cam)).toString('latin1').startsWith('%PDF-1.'), '5: com a rede de volta, o PDF sobe para o Storage (num caminho só seu)', cam);
  ok(p5 && p5.dados.ris[0].pdf.por === CONTAS.escritorio.nome && p5.dados.ris[0].obs[0] === 'Feito sem rede', '5: o pedido fica com o relatório e o pdf (a fila do pedido também seguiu)', p5 && p5.dados.ris[0].pdf);
  fp = await ateQue(async () => ((await filaPdf(O.page)).length === 0 ? [] : null), 8000) || await filaPdf(O.page);
  ok(fp.length === 0, '5: a fila de PDF fica vazia', fp.length);

  // Sem rede num relatório que já tem PDF no Storage: o link assinado não se cria, e o histórico não muda.
  await abrePedido(O.page, 4);
  const antesH = (await pedido(PED(4))).dados.historico.length;
  await O.ctx.setOffline(true);
  await espera(200);
  await O.page.click('#sheetWrap .ri-lst .mais-b');
  await O.page.click('[role=menuitem]:has-text("Preparar envio por email")');
  const t5c = await esperaToast(O.page, /Sem rede: o link do relatório só se cria com rede/);
  ok(/Sem rede: o link do relatório só se cria com rede/.test(t5c), '5: com o PDF já no Storage, sem rede também não se cria o link', t5c);
  await O.page.click('#sheetWrap .ri-lst button:has-text("Abrir o PDF")');
  const t5d = await esperaToast(O.page, /Sem rede: o PDF abre-se com rede/);
  ok(/Sem rede: o PDF abre-se com rede/.test(t5d), '5: o PDF guardado no Storage só abre com rede', t5d);
  ok((await pedido(PED(4))).dados.historico.length === antesH, '5: o histórico não mudou');
  await O.ctx.setOffline(false);

  // ---- Defeitos da revisão ----
  const chaveFila = (c, k) => `registo-${k}:${c.email}`;
  const kPdf = chaveFila(CONTAS.escritorio, 'fila-pdfs');
  const poeLocal = (pg, k, v) => pg.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [k, v]);
  const leLocal = (pg, k) => pg.evaluate((k) => { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; }, k);
  const online = (pg) => pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const abreRI = async (pg, n, num, obs) => {
    await abrePedido(pg, n);
    await cartaoRI(pg).locator('button:has-text("Relatório")').click();
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg');
    await pg.fill('input[aria-label="Folha de obra"]', num);
    await pg.fill('input[aria-label="Observações 1"]', obs);
  };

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

  // 6b. O email abre num toque: o link fica pronto no cartão do relatório mesmo depois de o aviso desaparecer ou ser
  // trocado por outro (antes dependia de um aviso de 9 segundos).
  const hist6b = (await pedido(PED(3))).dados.historico.length;
  await Q.page.click('#sheetWrap .ri-lst .mais-b');
  await Q.page.click('[role=menuitem]:has-text("Preparar envio por email")');
  await Q.page.waitForSelector('#toast:not([hidden]) button:has-text("Abrir o email")');
  await Q.page.waitForSelector('#toast', { state: 'hidden', timeout: 15000 }).catch(() => {});
  const noCartao = await Q.page.waitForSelector('#sheetWrap .ri-lst button:has-text("Abrir o email")', { timeout: 3000 }).then(() => true, () => false);
  ok(noCartao, '6b: depois de o aviso desaparecer, o cartão do relatório ainda tem «Abrir o email»');
  ok((await abertos(Q.page)).length === 0 && (await pedido(PED(3))).dados.historico.length === hist6b, '6b: nada abriu nem ficou no histórico antes do toque');
  if (noCartao) await Q.page.click('#sheetWrap .ri-lst button:has-text("Abrir o email")');
  const ab6b = noCartao ? await esperaAbertos(Q.page, 1) : [];
  ok(ab6b.length === 1 && ab6b[0].startsWith('mailto:gama@exemplo.invalid?subject='), '6b: o toque no cartão abre o rascunho do email', ab6b);
  const p6b = await ateQue(async () => { const x = await pedido(PED(3)); return x.dados.historico.length > hist6b ? x : null; }, 8000);
  ok(p6b && /^Relatório preparado para envio \(rascunho\) por email/.test(p6b.dados.historico.slice(-1)[0].texto), '6b: e o histórico diz que se preparou', p6b && p6b.dados.historico.slice(-1));
  await espera(300);
  ok(!(await Q.page.$('#sheetWrap .ri-lst button:has-text("Abrir o email")')), '6b: depois de usado, o botão sai do cartão');

  // 7. Um PDF antigo na fila (de antes do que já está no Storage) deita-se fora: não substitui o mais novo.
  const r7 = (await pedido(PED(3))).dados.ris[0];
  const antes7 = fs.readFileSync(ficheiro(r7.pdf.caminho));
  const b64 = (t) => Buffer.from(t, 'latin1').toString('base64');
  await poeLocal(Q.page, kPdf, [{ pedido: PED(3), ri: r7.id, caminho: r7.pdf.caminho, de: r7.guardadoEm, em: '2000-01-01T00:00:00.000Z', por: 'Outro', pdf: b64('%PDF-1.4 OBSOLETO') }]);
  await online(Q.page);
  const fv = await ateQue(async () => ((await filaPdf(Q.page)).length === 0 ? [] : null), 10000);
  ok(fv && fv.length === 0, '7: o PDF obsoleto sai da fila', await filaPdf(Q.page));
  const dep7 = fs.readFileSync(ficheiro(r7.pdf.caminho));
  ok(dep7.equals(antes7) && !dep7.toString('latin1').includes('OBSOLETO'), '7: o PDF no Storage não foi substituído pelo obsoleto');
  ok(JSON.stringify((await pedido(PED(3))).dados.ris[0].pdf) === JSON.stringify(r7.pdf), '7: o pedido continua com o pdf mais novo');

  // 8. Um relatório cujo pedido está em «não entrou» (conflito) não sobe nem sai da fila.
  const caminhoC = `${PED(3)}/conflito-teste.pdf`;
  await poeLocal(Q.page, chaveFila(CONTAS.escritorio, 'conflitos'), [{ id: PED(3), doc: {}, versao: 1, eventos: [], em: new Date().toISOString(), erro: 'conflito' }]);
  await poeLocal(Q.page, kPdf, [{ pedido: PED(3), ri: 'riFANTASMA', caminho: caminhoC, de: 'x', em: new Date().toISOString(), por: 'Teste', pdf: b64('%PDF-1.4 CONFLITO') }]);
  await online(Q.page);
  await espera(2500);
  ok((await filaPdf(Q.page)).length === 1 && !fs.existsSync(ficheiro(caminhoC)), '8: com o pedido em conflito, o PDF fica na fila e não sobe', await filaPdf(Q.page));
  await Q.page.evaluate(([a, b]) => { localStorage.removeItem(a); localStorage.removeItem(b); }, [chaveFila(CONTAS.escritorio, 'conflitos'), kPdf]);

  // 9. Um PDF registado a partir da fila não desaparece do relatório quando se guarda outra vez com o RI aberto (PED0005).
  const R = await entrar(CONTAS.escritorio);
  await abreRI(R.page, 5, '15', 'A');
  await R.ctx.setOffline(true); await espera(200);
  await R.page.click('#riPdf');
  await esperaToast(R.page, /Sem rede: o PDF fica guardado neste aparelho/);
  await R.ctx.setOffline(false);
  const p9 = await ateQue(async () => { const x = await pedido(PED(5)); return x.dados.ris && x.dados.ris[0].pdf ? x : null; }, 15000);
  ok(!!p9 && (await ateQue(async () => (await filaPdf(R.page)).length === 0, 8000)), '9: com a rede de volta o PDF sobe e a fila esvazia', p9 && p9.dados.ris[0].pdf);
  await R.page.fill('input[aria-label="Observações 2"]', 'B');
  await R.page.click('#riGuardar');
  const p9b = await ateQue(async () => { const x = await pedido(PED(5)); return x.dados.ris[0].obs[1] === 'B' ? x : null; }, 10000);
  ok(p9b && p9b.dados.ris[0].pdf && p9 && p9b.dados.ris[0].pdf.caminho === p9.dados.ris[0].pdf.caminho, '9: guardar outra vez o RI aberto mantém o pdf', p9b && p9b.dados.ris[0].pdf);

  // 10. Sair com um PDF por enviar: avisa e apaga a fila (PED0006).
  const S = await entrar(CONTAS.escritorio);
  await abreRI(S.page, 6, '16', 'S');
  await S.ctx.setOffline(true); await espera(200);
  await S.page.click('#riPdf');
  await esperaToast(S.page, /Sem rede: o PDF fica guardado neste aparelho/);
  await S.page.click('#riFechar');
  await S.page.waitForSelector('#riWrap', { state: 'hidden' });
  let aviso = '';
  S.page.on('dialog', async (d) => { aviso = d.message(); await d.accept(); });
  ok(!!(await leLocal(S.page, kPdf)), '10: o PDF está na fila antes de sair');
  await S.page.evaluate(() => document.getElementById('btnSair').click());
  await ateQue(async () => aviso !== '');
  ok(/PDF/.test(aviso), '10: sair avisa do PDF que só está neste aparelho', aviso);
  await espera(500);
  ok((await leLocal(S.page, kPdf).catch(() => null)) === null, '10: depois de sair a fila de PDF fica apagada');

  // 11. Pouco espaço no aparelho: o PDF nunca apaga a cópia para usar sem rede, e uma alteração do pedido apaga o PDF da fila.
  const U = await entrar(CONTAS.escritorio);
  await abrePedido(U.page, 3);
  await U.page.locator('#sheetWrap .ri-lst button', { hasText: /^Abrir$/ }).click();
  await U.page.waitForSelector('#riWrap:not([hidden]) #riPdf');
  const kCopia = chaveFila(CONTAS.escritorio, 'cache-base');
  await U.page.evaluate((k) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ t: new Date().toISOString(), d: ['x'.repeat(6000)] })); }, kCopia);
  const enche = (pg, livre) => pg.evaluate((livre) => {
    localStorage.removeItem('enchimento');
    let tam = 0, passo = 400000;
    while (passo >= 1) { try { localStorage.setItem('enchimento', 'x'.repeat(tam + passo)); tam += passo; } catch (e) { passo = Math.floor(passo / 2); } }
    localStorage.setItem('enchimento', 'x'.repeat(Math.max(0, tam - livre)));
  }, livre);
  await U.ctx.setOffline(true); await espera(200);
  await enche(U.page, 1000);
  await U.page.click('#riPdf');
  const t11 = await esperaToast(U.page, /Sem espaço/);
  ok(/Sem espaço neste aparelho: o PDF não ficou guardado/.test(t11) && (await filaPdf(U.page)).length === 0, '11: sem espaço, o PDF diz que não ficou guardado', t11);
  ok(!!(await leLocal(U.page, kCopia)), '11: e a cópia para usar sem rede não foi apagada por causa do PDF');
  await U.page.click('#riFechar');
  await U.page.waitForSelector('#riWrap', { state: 'hidden' });
  await U.page.evaluate(() => localStorage.removeItem('enchimento'));
  await poeLocal(U.page, kPdf, [{ pedido: PED(3), ri: 'riX', caminho: `${PED(3)}/x.pdf`, de: 'x', em: new Date().toISOString(), por: 'T', pdf: 'A'.repeat(20000) }]);
  await enche(U.page, 300);
  await U.page.click('#sheetWrap button:has-text("Mudar ação")');
  await formularioPronto(U.page, '#t-acao');
  await U.page.fill('#t-acao', 'Ação com pouco espaço');
  await U.page.click('#t-ok');
  await U.page.waitForSelector('#t-acao', { state: 'detached', timeout: 5000 }).catch(() => {});
  const fila11 = await leLocal(U.page, chaveFila(CONTAS.escritorio, 'fila'));
  ok(fila11 && fila11.some((x) => x.id === PED(3) && x.doc.proximaAcao === 'Ação com pouco espaço'), '11: a alteração do pedido ficou na fila', fila11 && fila11.map((x) => x.id));
  ok((await leLocal(U.page, kPdf)) === null, '11: o PDF da fila saiu para dar lugar à alteração do pedido');
  ok(!!(await leLocal(U.page, kCopia)), '11: a cópia para usar sem rede ficou');
  await U.page.evaluate(() => localStorage.removeItem('enchimento'));
  await U.ctx.setOffline(false);

  // 12. Um PDF da fila decide-se pelo que o servidor tem, não pela cópia do aparelho (que pode estar atrasada): o
  // relatório mudou noutro aparelho e esta página ainda não leu; o PDF velho não sobe nem fica por cima do que lá está.
  await abrePedido(Q.page, 3);
  const r12 = (await pedido(PED(3))).dados.ris[0];
  const antes12 = fs.readFileSync(ficheiro(r12.pdf.caminho));
  const pdfOutro = { caminho: `${PED(3)}/outro-aparelho.pdf`, de: 'outro-aparelho', em: new Date().toISOString(), por: 'Outro aparelho' };
  await bd.sql(`update pedidos set versao = versao + 1, dados = jsonb_set(jsonb_set(dados, '{ris,0,guardadoEm}', '"outro-aparelho"'), '{ris,0,pdf}', '${JSON.stringify(pdfOutro)}'::jsonb) where id = '${PED(3)}'`);
  // A leitura da lista de pedidos atrasa-se (a cópia da página fica atrasada enquanto a fila de PDF corre).
  let atrasar = true;
  const atrasaLista = async (route) => { if (atrasar && route.request().method() === 'GET' && /order=/.test(route.request().url())) await espera(6000); await route.fallback(); };
  const daLista = (u) => u.hostname === SUPABASE_HOST && u.pathname === '/rest/v1/pedidos';
  await Q.page.route(daLista, atrasaLista);
  stub.limpa();
  await poeLocal(Q.page, kPdf, [{ pedido: PED(3), ri: r12.id, caminho: r12.pdf.caminho, de: r12.guardadoEm, em: new Date().toISOString(), por: 'Escritório Teste', pdf: b64('%PDF-1.4 VELHO') }]);
  await online(Q.page);
  await ateQue(async () => ((await filaPdf(Q.page)).length === 0 ? true : null), 10000);
  await espera(1500);
  ok(fs.readFileSync(ficheiro(r12.pdf.caminho)).equals(antes12), '12: o PDF guardado no Storage não foi substituído pelo da fila');
  ok(!stub.registo.some((x) => /^\/storage\/v1\/object\/relatorios\//.test(x.caminho) && x.metodo === 'POST'), '12: o PDF velho nem sequer subiu', stub.registo.filter((x) => /storage/.test(x.caminho)));
  ok((await filaPdf(Q.page)).length === 0, '12: e saiu da fila (é de antes da alteração feita no outro aparelho)', await filaPdf(Q.page));
  const pdf12 = (await pedido(PED(3))).dados.ris[0].pdf;
  ok(pdf12.caminho === pdfOutro.caminho && pdf12.de === pdfOutro.de && pdf12.por === pdfOutro.por, '12: o pedido continua com o pdf do outro aparelho', pdf12);
  atrasar = false; await espera(6000);

  // 13. O mais novo decide-se pelo que o servidor tem (a versão do relatório), não pelo relógio de cada aparelho: um pdf
  // de uma versão antiga com a data no futuro (relógio adiantado) não impede o PDF da versão atual.
  await bd.sql(`update pedidos set versao = versao + 1, dados = jsonb_set(dados, '{ris,0,pdf}', '${JSON.stringify({ caminho: r12.pdf.caminho, de: 'versao-antiga', em: '2999-01-01T00:00:00.000Z', por: 'Relógio adiantado' })}'::jsonb) where id = '${PED(3)}'`);
  await Q.page.reload(); await Q.page.waitForLoadState('networkidle');
  await Q.page.waitForSelector('#sheetWrap .acao');
  await poeLocal(Q.page, kPdf, [{ pedido: PED(3), ri: r12.id, caminho: `${PED(3)}/relogio.pdf`, de: 'outro-aparelho', em: new Date().toISOString(), por: 'Escritório Teste', pdf: b64('%PDF-1.4 RELOGIO') }]);
  await online(Q.page);
  const p13 = await ateQue(async () => { const x = await pedido(PED(3)); return x.dados.ris[0].pdf.de === 'outro-aparelho' ? x : null; }, 12000);
  const cam13 = p13 ? p13.dados.ris[0].pdf.caminho : '';
  ok(p13 && cam13.startsWith(`${PED(3)}/relogio-`) && fs.existsSync(ficheiro(cam13)) && fs.readFileSync(ficheiro(cam13)).toString('latin1').includes('RELOGIO'), '13: o PDF da versão atual sobe e o pedido passa a indicá-lo', p13 && p13.dados.ris[0].pdf);
  ok(fs.readFileSync(ficheiro(r12.pdf.caminho)).equals(antes12), '13: o ficheiro antigo ficou como estava');

  // 14. Só as alterações à espera (pedidos, fichas, «não entrou», «Sim, enviei») podem apagar os PDF da fila; o que se
  // grava ao entrar (a cópia da conta, a passagem dos envios antigos) nunca os apaga.
  const V = await entrar(CONTAS.escritorio);
  await poeLocal(V.page, chaveFila(CONTAS.escritorio, 'conflitos'), [{ id: PED(3), doc: {}, versao: 1, eventos: [], em: new Date().toISOString(), erro: 'conflito' }]);
  await poeLocal(V.page, kPdf, [{ pedido: PED(3), ri: 'riESPACO', caminho: `${PED(3)}/espaco.pdf`, de: 'x', em: new Date().toISOString(), por: 'Teste', pdf: 'A'.repeat(4000) }]);
  // Sem a cópia da conta nem as cópias de leitura (que se apagariam primeiro e dariam lugar): só o PDF pode dar espaço.
  await V.page.evaluate((k) => { localStorage.removeItem(k); Object.keys(localStorage).filter((x) => /^registo-(cache-|links)/.test(x)).forEach((x) => localStorage.removeItem(x)); }, chaveFila(CONTAS.escritorio, 'eu'));
  await poeLocal(V.page, 'registo-envios', [{ id: 'envio-inventado', passo: '', pedido: null, em: new Date().toISOString() }]);
  await enche(V.page, 110); // cabe o teste de espaço do supabase-js (uns 80), não cabe a cópia da conta (uns 130)
  await V.page.reload(); await V.page.waitForLoadState('networkidle');
  await V.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome).catch(() => {});
  await espera(1000);
  const fp14 = await leLocal(V.page, kPdf);
  ok(fp14 && fp14.length === 1, '14: ao entrar com pouco espaço, o PDF da fila não foi apagado', fp14 && fp14.length);
  await V.page.evaluate(([a, b]) => { localStorage.removeItem('enchimento'); localStorage.removeItem(a); localStorage.removeItem(b); localStorage.removeItem('registo-envios'); }, [chaveFila(CONTAS.escritorio, 'conflitos'), kPdf]);

  // 15. Quando uma alteração apaga os PDF da fila, avisa sempre, mesmo que só caiba depois de apagar também a cópia.
  const W = await entrar(CONTAS.escritorio);
  await abrePedido(W.page, 3);
  await W.ctx.setOffline(true); await espera(200);
  await poeLocal(W.page, kPdf, [{ pedido: PED(3), ri: 'riY', caminho: `${PED(3)}/y.pdf`, de: 'x', em: new Date().toISOString(), por: 'T', pdf: 'A'.repeat(50) }]);
  await poeLocal(W.page, kCopia, { t: new Date().toISOString(), d: ['x'.repeat(60000)] });
  await enche(W.page, 300);
  await W.page.click('#sheetWrap button:has-text("Mudar ação")');
  await formularioPronto(W.page, '#t-acao');
  await W.page.fill('#t-acao', 'Ação sem espaço nenhum');
  await W.page.click('#t-ok');
  await W.page.waitForSelector('#t-acao', { state: 'detached', timeout: 5000 }).catch(() => {});
  const fila15 = await leLocal(W.page, chaveFila(CONTAS.escritorio, 'fila'));
  ok(fila15 && fila15.some((x) => x.id === PED(3) && x.doc.proximaAcao === 'Ação sem espaço nenhum'), '15: a alteração ficou na fila', fila15 && fila15.map((x) => x.id));
  ok((await leLocal(W.page, kPdf)) === null, '15: o PDF da fila saiu');
  const t15 = await esperaToast(W.page, /PDF/, 3000);
  const bar15 = await W.page.$eval('#offBar', (b) => b.innerText).catch(() => '');
  ok(/PDF/.test(t15) || /PDF/.test(bar15), '15: e a página avisa que os PDF foram apagados', [t15, bar15]);
  await W.page.evaluate(() => localStorage.removeItem('enchimento'));
  await W.ctx.setOffline(false);

  await espera(200);
  for (const [nomeC, cx] of [['escritório', E.ctx], ['técnico', T.ctx], ['sem rede', O.ctx], ['assinado', Q.ctx], ['fila', R.ctx], ['entrar sem espaço', V.ctx], ['aviso do espaço', W.ctx]]) ok(cx.erros.length === 0, `sem erros de JavaScript (${nomeC})`, cx.erros);
  ok(E.ctx.consola.every((m) => /status of (400|403|404|413|415)/.test(m)), 'na consola só as recusas esperadas', E.ctx.consola);
  await fim();
} catch (e) { await rebentou(e); }
