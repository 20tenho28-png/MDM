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
   Uso: node website/tests/registo-relatorio.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED } from './registo/comum.mjs';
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
  const nome = `relatorio-intervencao-OB12-CondominioFicticioDelta-${ri.dataInicio}.pdf`;
  const caminho = `${PED(4)}/${nome}`;
  ok(ri.pdf && ri.pdf.caminho === caminho, '1: o RI do pedido fica com pdf.caminho = <pedido>/<nome do ficheiro>.pdf', ri.pdf);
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
  } catch (e) { if (e.code !== 'ENOENT') ok(false, '1: o pdftotext/pdfinfo abriram o ficheiro', String(e.message).slice(0, 300)); }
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
  ok(/Segunda observação do técnico/.test(fs.readFileSync(ficheiro(caminho)).toString('latin1')), '4: o PDF novo substituiu o anterior no Storage');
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
  const cam = fp[0].caminho;
  const subiu = await ateQue(async () => fs.existsSync(ficheiro(cam)), 15000);
  ok(subiu && fs.readFileSync(ficheiro(cam)).toString('latin1').startsWith('%PDF-1.'), '5: com a rede de volta, o PDF sobe para o Storage', cam);
  const p5 = await ateQue(async () => { const x = await pedido(PED(2)); return x.dados.ris && x.dados.ris[0].pdf ? x : null; }, 15000);
  ok(p5 && p5.dados.ris[0].pdf.caminho === cam && p5.dados.ris[0].pdf.por === CONTAS.escritorio.nome && p5.dados.ris[0].obs[0] === 'Feito sem rede', '5: o pedido fica com o relatório e o pdf (a fila do pedido também seguiu)', p5 && p5.dados.ris[0].pdf);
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

  await espera(200);
  for (const [nomeC, cx] of [['escritório', E.ctx], ['técnico', T.ctx], ['sem rede', O.ctx]]) ok(cx.erros.length === 0, `sem erros de JavaScript (${nomeC})`, cx.erros);
  ok(E.ctx.consola.every((m) => /status of (400|403|404|413|415)/.test(m)), 'na consola só as recusas esperadas', E.ctx.consola);
  await fim();
} catch (e) { await rebentou(e); }
