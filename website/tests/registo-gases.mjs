/* Registo: nota «Carga adicional ou deteção de fuga» por equipamento do relatório de intervenção (RI), tarefa 2.4 do plano,
   simplificada por decisão do dono (05/12/2026): sem cálculo de t CO2e, sem verificações de fugas e sem bloqueios.
   Chromium com o Supabase simulado por um Postgres local (website/tests/registo/), dados inventados.
   1. O relatório assina e o PDF sobe sem gás nem carga; não há pergunta do circuito, nem t CO2e, nem bloco «Gases fluorados».
   2. O campo existe (rótulo e ajuda), grava em pedidos.dados.ris[].equip[].notaCircuito e nunca bloqueia nada.
   3. O PDF do cliente leva «Nota: ...» só no equipamento com a nota preenchida.
   4. «Criar ficha» leva a nota para equipamentos[].intervencoes[] (e sem nota não escreve a chave); tocar outra vez não duplica.
   5. Sem rede a nota fica na fila do aparelho e grava-se depois.
   6. «Fechar o trabalho» não pergunta pelo circuito e fecha sem gás nem carga.
   7. Um RI antigo com os campos fg* gravados abre sem erros nem avisos, desbloqueia, assina e fecha; esses campos não se mostram.
   8. No iPad o campo tem 16 px e 44 px de altura, sem deslocação horizontal, e não aparece no papel.
   Sem erros de JavaScript.
   Uso: node website/tests/registo-gases.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED } from './registo/comum.mjs';

const CLI = 'cliente ficticio beta';
const pedido = async (n) => (await bd.json(`select versao, atualizado_por, dados from pedidos where id = '${PED(n)}'`))[0];
const ficha = async () => (await bd.json(`select versao, dados from clientes where id = '${CLI}'`))[0] || null;
const equips = async () => ((await ficha()) || { dados: {} }).dados.equipamentos || [];
const toastTxt = (page) => page.$eval('#toast', (t) => (t.hidden ? '' : t.innerText)).catch(() => '');
async function esperaToast(page, re, ms = 8000) {
  await page.waitForFunction((s) => { const t = document.getElementById('toast'); return t && !t.hidden && new RegExp(s).test(t.innerText); }, re.source, { timeout: ms }).catch(() => {});
  return toastTxt(page);
}
const EQ = (n) => `#riEquip .ri-eq:nth-of-type(${n + 1})`;
const campo = (n, c) => `${EQ(n)} [data-eq="${c}"]`;
const ficheiro = (c) => path.join(stub.pasta || '', 'relatorios', c);

async function entrar(conta, opcoes) {
  const ctx = await aparelho(opcoes);
  const page = await abre(ctx);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
// Recarrega a página e espera que a leitura inicial acabe (sem isso, o endereço do pedido abre antes de haver dados).
async function recarrega(page, nome) {
  await page.reload();
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, nome);
  await page.waitForLoadState('networkidle');
  await espera(500);
}
async function abrePedido(page, n) {
  await page.goto(page.url().replace(/#.*$/, '') + '#p/' + PED(n));
  await page.waitForSelector('#sheetWrap .acao');
  await page.waitForLoadState('networkidle');
}
// Abre o RI do pedido (o primeiro, ou um novo) e espera pelo painel dos equipamentos.
async function abreRI(page, n, novo) {
  await abrePedido(page, n);
  await page.click(novo ? '#sheetWrap button:text-is("Novo relatório")' : '#sheetWrap .acao:has-text("Relatório de intervenção") button:text-is("Relatório"), #sheetWrap .acao:has-text("Relatório de intervenção") button:text-is("Abrir")');
  await page.waitForSelector('#riEquip:not([hidden])');
}
async function linha(page, n, v) {
  while ((await page.$$('#riEquip .ri-eq')).length <= n) await page.click('#riEqMais');
  for (const [c, valor] of Object.entries(v)) await page.fill(campo(n, c), valor);
}
async function guardaRI(page) {
  await page.click('#riGuardar');
  await page.waitForFunction(() => /Guardado a/.test(document.getElementById('riBarEstado').textContent), null, { timeout: 8000 });
}
async function fechaRI(page) {
  await page.click('#riFechar');
  await page.waitForSelector('#riWrap', { state: 'hidden' });
}
async function traco(page, rotulo) {
  const cv = page.locator(`canvas[aria-label="${rotulo}"]`);
  await cv.scrollIntoViewIfNeeded();
  const c = await cv.boundingBox();
  await page.mouse.move(c.x + 20, c.y + 20); await page.mouse.down(); await page.mouse.move(c.x + 90, c.y + 40, { steps: 6 }); await page.mouse.up();
}
const uploads = () => stub.registo.filter((r) => /^\/storage\/v1\/object\/relatorios\//.test(r.caminho) && r.metodo === 'POST' && r.status === 200);

try {
  await prepara('registo-gases');
  const E = await entrar(CONTAS.escritorio);
  const page = E.page;
  page.on('dialog', (d) => d.accept());
  const NOTA = '+0,3 kg R32; fuga na válvula, reparada';
  const pdfTexto = (rel) => execFileSync('pdftotext', ['-layout', ficheiro(rel && rel.pdf ? rel.pdf.caminho : ''), '-'], { encoding: 'utf8' });
  const semPoppler = (e, m) => {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext/pdfinfo) não está instalado; as verificações do PDF não correram (instalar: poppler-utils)');
    else ok(false, m, String(e.message).slice(0, 300));
  };

  // 1. Sem gás nem carga: o relatório assina e o PDF sobe. Não há pergunta do circuito nem conta de t CO2e.
  await abreRI(page, 2, false);
  await linha(page, 0, { marca: 'Daikin', modelo: 'FTXM25R', serie: 'SN-GAS-1' });
  ok(await page.$('#riEquip button[data-fg]') === null && await page.$(`${EQ(0)} .ri-eq-fg`) === null && await page.$(`${EQ(0)} .ri-eq-co2`) === null, '1: já não há a pergunta do circuito nem o bloco dos gases');
  ok(!/Intervenção no circuito|t CO2e|Falta/.test(await page.textContent('#riEquip')), '1: o painel não fala de circuito, de t CO2e nem do que falta', (await page.textContent('#riEquip')).slice(0, 200));
  for (const c of ['fgAdic', 'fgRecup', 'fgOrigem', 'fgFugas', 'fgFugasRes', 'fgTec']) ok(await page.$(campo(0, c)) === null, `1: o campo ${c} já não existe`);
  // 2. O campo da nota.
  const rot = await page.$eval(`${EQ(0)} label:has([data-eq="notaCircuito"])`, (x) => x.innerText.trim());
  const ph = await page.getAttribute(campo(0, 'notaCircuito'), 'placeholder');
  ok(rot === 'Carga adicional ou deteção de fuga' && /^ex\.: /.test(ph || ''), '2: o campo «Carga adicional ou deteção de fuga» existe, com a ajuda', [rot, ph]);
  ok((await page.$$(`${EQ(0)} input[data-eq="notaCircuito"]`)).length === 1 && (await page.$$(`${EQ(0)} select`)).length === 0, '2: é um só campo de texto, sem listas');
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.fill('input[aria-label="Folha de obra"]', '12');
  const v0 = (await pedido(2)).versao;
  await page.click('#riGuardar');
  const t1 = await esperaToast(page, /Relatório guardado/);
  ok(!/Em falta|gás|carga/i.test(t1), '2: «Guardar» sem gás nem carga não pede nada', t1);
  const p1 = await pedido(2);
  ok(p1.versao > v0 && p1.dados.ris[0].equip[0].notaCircuito === undefined, '2: grava sem a chave da nota quando está vazia ou nunca foi preenchida', p1.dados.ris[0].equip);
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  ok(uploads().length === 1, '1: sem gás nem carga o PDF sobe', stub.registo.map((r) => r.caminho));
  const ri1 = (await ateQue(async () => { const x = (await pedido(2)).dados.ris[0]; return x.pdf ? x : null; })) || (await pedido(2)).dados.ris[0];
  try {
    const out = pdfTexto(ri1);
    ok(!/Nota:/.test(out), '3: sem nota preenchida o PDF não tem linha «Nota:»', out);
    ok(!/CO2e/i.test(out) && !/Gases fluorados/i.test(out) && !/Carga \(kg\)/.test(out), '3: o PDF não tem t CO2e nem o bloco de gases fluorados', out);
  } catch (e) { semPoppler(e, '3: o pdftotext abriu o ficheiro'); }
  await traco(page, 'Assinatura do cliente');
  await page.fill('input[aria-label="Nome do cliente"]', 'Cliente Beta');
  await page.click('#riGuardar');
  await ateQue(async () => !!(await pedido(2)).dados.ris[0].assCli);
  ok(!!(await pedido(2)).dados.ris[0].assCli, '1: o cliente assina e o relatório grava assinado sem gás nem carga');
  ok(await page.$eval(campo(0, 'notaCircuito'), (x) => x.readOnly || x.disabled), '2: assinado, o campo da nota fica só de leitura');
  await fechaRI(page);

  // 2 e 3. Um RI novo com duas linhas: a primeira com nota, a segunda sem.
  await abreRI(page, 2, true);
  await linha(page, 0, { marca: 'Midea', modelo: 'Xtreme', serie: 'SN-GAS-2002', gas: 'R32', carga: '7,5', notaCircuito: NOTA });
  await linha(page, 1, { marca: 'LG', modelo: 'Dual', serie: 'SN-GAS-3003' });
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.fill('input[aria-label="Folha de obra"]', '13');
  await page.click('#riGuardar');
  await esperaToast(page, /Relatório guardado/);
  const riN = (await pedido(2)).dados.ris.find((x) => (x.equip || []).some((e) => e.serie === 'SN-GAS-2002'));
  ok(!!riN && riN.equip[0].notaCircuito === NOTA && riN.equip[1].notaCircuito === undefined, '2: a nota grava-se em equip[].notaCircuito (e só na linha preenchida)', riN && riN.equip);
  ok(!(await page.$$eval('#toast', (t) => t.map((x) => x.hidden ? '' : x.innerText).join(''))).match(/Em falta/), '2: a nota nunca bloqueia nem pede nada');
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  const riP = await ateQue(async () => (await pedido(2)).dados.ris.find((x) => x.pdf && (x.equip || []).some((e) => e.serie === 'SN-GAS-2002')) || null);
  ok(!!riP, '3: o PDF do RI com a nota sobe', stub.registo.map((r) => r.caminho));
  try {
    const out = pdfTexto(riP), plano = out.replace(/\s+/g, ' ');
    ok(plano.includes('Nota: ' + NOTA), '3: o PDF leva «Nota: ...» na linha do equipamento com a nota', out);
    ok(/Midea Xtreme/.test(out) && (out.match(/Nota:/g) || []).length === 1 && !/LG Dual/.test(out), '3: só o equipamento com nota tem linha no PDF (o outro não)', out);
    ok(!/CO2e/i.test(out) && !/Gases fluorados/i.test(out) && !/Carga \(kg\)|Adicionado|Recuperado/.test(out), '3: continua sem t CO2e nem bloco de gases fluorados', out);
    const info = execFileSync('pdfinfo', [ficheiro(riP.pdf.caminho)], { encoding: 'utf8' });
    ok(/Pages:\s+1\b/.test(info), '3: continua numa página A4', info);
    ok(!/custo|margem/i.test(out), '3: sem custos nem margens', null);
  } catch (e) { semPoppler(e, '3: o pdftotext abriu o ficheiro'); }

  // 4. «Criar ficha» leva a nota para o histórico do equipamento.
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  let eqs = (await ateQue(async () => { const x = await equips(); return x.length ? x : null; })) || [];
  const f4 = eqs[0] || {};
  const iv = (f4.intervencoes || [])[0] || {};
  ok(eqs.length === 1 && f4.gas === 'R32' && f4.carga === '7,5' && iv.notaCircuito === NOTA && iv.pedido === PED(2) && iv.riId === riN.id, '4: «Criar ficha» põe a nota na intervenção do histórico da ficha', f4);
  ok(!['circuito', 'gas', 'carga', 'adicionado', 'recuperado', 'origem', 'fugas', 'fugasRes', 'tecnico', 'tco2e'].some((k) => k in iv), '4: e nenhum dos campos dos gases fluorados', iv);
  await page.fill(campo(0, 'notaCircuito'), 'fuga na ligação, reparada');
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  eqs = (await ateQue(async () => { const x = await equips(); return x[0] && x[0].intervencoes[0].notaCircuito === 'fuga na ligação, reparada' ? x : null; })) || await equips();
  ok(eqs.length === 1 && eqs[0].intervencoes.length === 1 && eqs[0].intervencoes[0].notaCircuito === 'fuga na ligação, reparada', '4: tocar outra vez substitui a intervenção deste RI (não duplica)', eqs[0] && eqs[0].intervencoes);
  await page.click(`${EQ(1)} .ri-eq-ficha`);
  eqs = (await ateQue(async () => { const x = await equips(); return x.length === 2 ? x : null; })) || await equips();
  const lg = eqs.find((x) => x.serie === 'SN-GAS-3003') || {};
  ok(!!lg.serie && (lg.intervencoes || []).length === 1 && !('notaCircuito' in lg.intervencoes[0]), '4: sem nota a intervenção não leva a chave (e «Criar ficha» não pede gás nem carga)', lg);
  // Texto com marcas HTML fica como texto (o ecrã usa value e o PDF só texto).
  await page.fill(campo(0, 'notaCircuito'), '<b>fuga</b> & <img src=x onerror=window.__xss=1>');
  await guardaRI(page);
  ok(!(await page.evaluate(() => window.__xss)) && (await page.$$('#riEquip .ri-eq b, #riEquip .ri-eq img')).length === 0, '2: marcas HTML na nota ficam como texto');
  await page.fill(campo(0, 'notaCircuito'), NOTA);
  await guardaRI(page);

  // 5. Sem rede: a nota fica na fila do aparelho e grava-se depois.
  await page.fill(campo(0, 'notaCircuito'), 'nota sem rede, +0,5 kg R32');
  const vOff = (await pedido(2)).versao;
  await E.ctx.setOffline(true);
  await espera(200);
  await page.click('#riGuardar');
  await esperaToast(page, /Sem rede/);
  const fila = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)); return k ? JSON.parse(localStorage.getItem(k)) : []; });
  ok(fila.length >= 1 && /nota sem rede, \+0,5 kg R32/.test(JSON.stringify(fila)), '5: sem rede o RI fica na fila do aparelho com a nota', JSON.stringify(fila).slice(0, 300));
  ok((await pedido(2)).versao === vOff, '5: nada chegou à base de dados sem rede');
  await E.ctx.setOffline(false);
  const dep = await ateQue(async () => { const x = (await pedido(2)).dados.ris; return x.some((r) => (r.equip || []).some((e) => e.notaCircuito === 'nota sem rede, +0,5 kg R32')) ? x : null; }, 15000);
  ok(!!dep, '5: com a rede de volta o RI grava a nota', dep && dep.length);
  await guardaRI(page).catch(() => {});
  await fechaRI(page);

  // 6. «Fechar o trabalho» (PED0004 em execução): sem pergunta do circuito, fecha sem gás nem carga.
  await abreRI(page, 4, false);
  await linha(page, 0, { marca: 'Carrier', modelo: 'Opti', serie: 'SN-FECHA-1' });
  await guardaRI(page); await fechaRI(page);
  await page.waitForSelector('#btnFecharT');
  await page.click('#btnFecharT');
  await formularioPronto(page, '#fc-feito');
  ok(await page.$('input[name="fc-circuito"]') === null && await page.$('#fc-fg') === null && !/circuito frigorífico/i.test(await page.textContent('#sheetWrap')), '6: o formulário «Fechar o trabalho» já não pergunta pelo circuito');
  await page.fill('#fc-feito', 'Troca de componente e carga de gás.');
  await page.check('input[name="fc-estado"][value="concluido"]');
  await page.click('#t-ok');
  const p4 = await ateQue(async () => { const x = await pedido(4); return x.dados.estado !== 'em_execucao' ? x : null; });
  ok(!!p4 && p4.dados.estado !== 'em_execucao', '6: sem gás nem carga o trabalho fecha e o estado muda', p4 && p4.dados.estado);

  // 7. Um RI antigo assinado, com os campos fg* gravados: abre sem erros nem avisos e não os mostra; desbloqueia, assina, PDF e
  // «Fechar o trabalho» sem nada a pedir.
  await bd.sql(`update pedidos p set dados = jsonb_set(jsonb_set(p.dados, '{estado}', '"em_execucao"'), '{ris}', jsonb_build_array(
    ((select q.dados->'ris'->0 from pedidos q where q.id = '${PED(2)}') - 'pdf' - 'assinados' - 'cliNome')
    || '{"id":"riAntigoJ","grupo":"riAntigoJ","equip":[{"marca":"Antigo","modelo":"A1","serie":"SN-ANT-J","gas":"R410A","carga":"abc","local":"","instaladoEm":"","circuito":true,"fgAdic":"0,2","fgRecup":"x","fgOrigem":"virgem","fgFugas":"sim","fgFugasRes":"sem","fgTec":"Técnico Teste"}]}'::jsonb))
    where p.id = '${PED(5)}'`);
  ok(!!(await pedido(5)).dados.ris[0].assCli, '7: o RI antigo injetado está assinado');
  await recarrega(page, CONTAS.escritorio.nome);
  await abreRI(page, 5, false);
  ok(!/Falta|não é um número|maior que zero|CO2e/.test(await page.textContent(EQ(0))), '7: o RI antigo abre sem avisos');
  ok(await page.$(`${EQ(0)} .ri-eq-fg`) === null && await page.$(campo(0, 'fgAdic')) === null && (await page.inputValue(campo(0, 'notaCircuito'))) === '', '7: os campos fg* já não se mostram e a nota está vazia');
  await page.click('button:text-is("Desbloquear")');
  await page.waitForSelector(campo(0, 'notaCircuito'));
  await traco(page, 'Assinatura do cliente');
  await page.fill('input[aria-label="Nome do cliente"]', 'Cliente Antigo');
  ok(!/não pode|Completa antes/.test(await toastTxt(page)), '7: a nova assinatura não é recusada', await toastTxt(page));
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  const rJ = await ateQue(async () => { const x = (await pedido(5)).dados.ris[0]; return x.pdf && x.assCli && (x.assinados || []).length ? x : null; });
  ok(!!rJ, '7: grava assinado outra vez, com o PDF', rJ && { assinados: (rJ.assinados || []).length });
  try {
    const out = pdfTexto(rJ);
    ok(!/Gases fluorados/i.test(out) && !/CO2e/i.test(out) && !/Nota:/.test(out), '7: o PDF do RI antigo não leva gases fluorados nem nota', out);
  } catch (e) { semPoppler(e, '7: o pdftotext abriu o ficheiro'); }
  await fechaRI(page);
  await page.click('#btnFecharT');
  await formularioPronto(page, '#fc-feito');
  await page.fill('#fc-feito', 'Revisão do equipamento antigo.');
  await page.check('input[name="fc-estado"][value="concluido"]');
  await page.click('#t-ok');
  const p5J = await ateQue(async () => { const x = await pedido(5); return x.dados.estado !== 'em_execucao' ? x : null; });
  ok(!!p5J, '7: «Fechar o trabalho» com o RI antigo não fica preso', p5J && p5J.dados.estado);

  // 8. Ecrã: papel e iPad.
  const I = await entrar(CONTAS.escritorio, { largura: 820, altura: 1180, tatil: true });
  await abreRI(I.page, 2, true);
  await linha(I.page, 0, { marca: 'LG', modelo: 'Dual', serie: 'SN-IPAD', gas: 'R32', carga: '1', notaCircuito: NOTA });
  const med = await I.page.evaluate((s) => {
    const x = document.querySelector(`${s} input[data-eq="notaCircuito"]`), eq = document.querySelector('#riEquip');
    return { alto: x.getBoundingClientRect().height, letra: parseFloat(getComputedStyle(x).fontSize), sobra: eq.scrollWidth - eq.clientWidth };
  }, EQ(0));
  ok(med.alto >= 44, '8: no iPad o campo da nota tem pelo menos 44 px de altura', med);
  ok(med.letra >= 16, '8: no iPad o campo da nota tem 16 px', med);
  ok(med.sobra <= 1, '8: sem deslocação horizontal no painel', med);
  await I.page.emulateMedia({ media: 'print' });
  await I.page.evaluate(() => document.body.classList.add('a-imprimir-ri'));
  ok(await I.page.isHidden('#riEquip'), '8: ao imprimir o painel dos equipamentos (e a nota) não aparece');
  await I.page.evaluate(() => document.body.classList.remove('a-imprimir-ri'));
  await I.page.emulateMedia({ media: 'screen' });

  await espera(200);
  ok(E.ctx.erros.length === 0 && I.ctx.erros.length === 0, 'sem erros de JavaScript', [...E.ctx.erros, ...I.ctx.erros]);
  const consola = [...E.ctx.consola, ...I.ctx.consola].filter((m) => !/net::ERR_(INTERNET_DISCONNECTED|BLOCKED_BY_CLIENT|FAILED)/.test(m));
  ok(consola.length === 0, 'sem erros na consola além das falhas de rede provocadas', consola);
  await fim();
} catch (e) { await rebentou(e); }
