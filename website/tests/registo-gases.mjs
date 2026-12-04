/* Registo: campos de gases fluorados no relatório de intervenção (RI) e no equipamento, tarefa 2.4 do plano.
   Chromium com o Supabase simulado por um Postgres local (website/tests/registo/), dados inventados. Os valores do PAG e as
   regras das verificações de fugas estão «por confirmar» (decisão do dono): este teste prova a lógica, não a lei.
   1. RI antigo: uma linha de equipamento sem as chaves novas abre sem erros, sem «Sim» nem «Não» carregados e sem o bloco
      dos gases; um RI sem a lista de equipamentos também abre.
   2. Conta no ecrã (kg x PAG / 1000): R32 0,75 dá 0,51 t CO2e; R32 7,5 dá 5,06 e «verificação de fugas de 12 em 12
      meses»; R32 7 dá 4,73 e nada; R410A 2,5 dá 5,22 e a verificação; R290 diz que não é gás fluorado; um gás que a tabela
      não conhece diz «PAG desconhecido».
   3. «Intervenção no circuito frigorífico» Sim mostra os seis campos (técnico certificado já com o do RI) e o que falta;
      «Guardar» grava o rascunho na mesma e diz o que falta; «Guardar PDF» não envia nada; a assinatura do cliente fica
      recusada; com gás e carga o PDF sobe e o cliente assina. Os valores gravam-se em pedidos.dados.ris[].equip[].
   4. «Fechar o trabalho»: não fecha com uma linha de circuito sem carga (diz qual) e fecha depois de completa; a pergunta
      do formulário (Não por omissão; Sim pede o gás e a carga e põe a linha no RI de hoje).
   4b. Duas páginas do mesmo dia: «Fechar o trabalho» e «Instalação feita» olham para todas as páginas por assinar; o
      formulário põe os dados na linha escolhida (de qualquer página) e não cria linhas sem nome. Perto das 5 t o número
      mostrado não chega a 5,00; «1.000,5» kg são mil quilos e meio; carga ou quantidade negativa não serve.
      O técnico preenche os campos e a porta aplica-se-lhe.
   4d. Dois aparelhos: com o formulário «Fechar o trabalho» aberto, outro aparelho tira uma linha, muda o gás e a carga ou
      o cliente assina. Os dados vão para o equipamento escolhido (não para o que ficou no lugar dele), o gás e a carga
      gravados não se escrevem por cima, um RI assinado não muda e o técnico certificado da linha fica.
   5. Ficha de equipamento (riEqFicha): o gás, a carga e os dados da intervenção (adicionado, recuperado, origem, fugas,
      técnico, t CO2e) entram em equipamentos[].intervencoes[]; tocar outra vez não duplica; «Desfazer» repõe; sem rede
      fica na fila do aparelho e grava-se depois. A ficha do cliente mostra a t CO2e e a verificação de fugas (com a data
      quando é mais antiga que a última intervenção).
   6. Sem rede o RI guarda os campos novos na fila do aparelho e grava-os depois.
   7. O PDF do cliente leva o bloco «Gases fluorados» só quando há intervenção no circuito (uma página A4, sem custos).
   8. Ecrã: o bloco novo não aparece no papel (#riEquip escondido ao imprimir) e, no iPad, os campos têm 16 px e os botões
      44 px, sem deslocação horizontal.
   J. RI antigo assinado sem a resposta do circuito: abre sem avisos, «Desbloquear», nova assinatura, PDF e «Fechar o
      trabalho» sem nada a pedir. «Criar ficha» com o circuito por completar recusa (nada vai para o histórico).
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
const CIRC = (n, v) => `${EQ(n)} button[data-fg="circuito"][data-v="${v}"]`;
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

  // 1. Um RI antigo (sem as chaves novas) abre como sempre.
  await abreRI(page, 2, false);
  await linha(page, 0, { marca: 'Daikin', modelo: 'FTXM25R', serie: 'SN-GAS-1' });
  ok(await page.$(CIRC(0, 'sim')) !== null && await page.$(CIRC(0, 'nao')) !== null, '1: a linha tem os botões «Não» e «Sim» da intervenção no circuito');
  ok((await page.getAttribute(CIRC(0, 'sim'), 'aria-pressed')) === 'false' && (await page.getAttribute(CIRC(0, 'nao'), 'aria-pressed')) === 'false', '1: sem resposta nenhum dos dois está carregado');
  ok(await page.$(`${EQ(0)} .ri-eq-fg`) === null, '1: sem resposta não há o bloco dos gases');
  ok(/Intervenção no circuito frigorífico/.test(await page.textContent(EQ(0))), '1: a pergunta diz «Intervenção no circuito frigorífico»');
  await guardaRI(page);
  const r1 = (await pedido(2)).dados.ris[0];
  ok(r1.equip.length === 1 && r1.equip[0].circuito === undefined, '1: guardar sem responder não escreve a resposta', r1.equip);
  await fechaRI(page);
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{ris,0}', (dados->'ris'->0) - 'equip') where id = '${PED(2)}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abreRI(page, 2, false);
  ok(await page.$('#riEqMais') !== null && (await page.$$('#riEquip .ri-eq')).length === 0, '1: um RI sem a lista de equipamentos abre');
  await page.click('#riEqMais');

  // 2. A conta, no ecrã.
  const co2 = async () => (await page.$eval(`${EQ(0)} .ri-eq-co2`, (x) => x.innerText).catch(() => '')).replace(/\s+/g, ' ').trim();
  async function gasCarga(g, c) { await page.fill(campo(0, 'gas'), g); await page.fill(campo(0, 'carga'), c); }
  await gasCarga('R32', '0,75');
  let t = await co2();
  ok(/0,51 t CO2e/.test(t) && !/verificação de fugas/.test(t), '2: R32 0,75 kg dá 0,51 t CO2e e nenhuma verificação', t);
  await gasCarga('R32', '7,5');
  t = await co2();
  ok(/5,06 t CO2e/.test(t) && /verificação de fugas de 12 em 12 meses/.test(t), '2: R32 7,5 kg dá 5,06 t CO2e e a verificação de 12 em 12 meses', t);
  await gasCarga('R32', '7');
  t = await co2();
  ok(/4,73 t CO2e/.test(t) && !/verificação de fugas/.test(t), '2: R32 7 kg dá 4,73 t CO2e e nenhuma verificação (abaixo de 5 t)', t);
  await gasCarga('R410A', '2,5');
  t = await co2();
  ok(/5,22 t CO2e/.test(t) && /12 em 12 meses/.test(t), '2: R410A 2,5 kg dá 5,22 t CO2e e a verificação', t);
  await gasCarga('R290', '0,4');
  t = await co2();
  ok(/R290 não é gás fluorado/.test(t) && !/t CO2e/.test(t) && !/verificação/.test(t), '2: R290 não é gás fluorado: sem t CO2e', t);
  await gasCarga('R999', '1');
  t = await co2();
  ok(/PAG desconhecido/.test(t) && !/\d t CO2e/.test(t), '2: um gás desconhecido diz «PAG desconhecido» e não calcula', t);
  await gasCarga('R32', '7,407');
  t = await co2();
  ok(/4,99 t CO2e/.test(t) && !/5,00/.test(t) && !/verificação de fugas/.test(t), '2: perto das 5 t o número mostrado não chega a 5,00 sem a verificação (R32 7,407 kg dá 4,99)', t);
  await gasCarga('R744', '1.000,5');
  t = await co2();
  ok(/1,00 t CO2e/.test(t), '2: «1.000,5» kg conta como mil quilos e meio, não como 1 kg', t);
  await gasCarga('', '');
  ok((await co2()) === '', '2: sem gás nem carga a linha não diz nada', await co2());

  // 3. O circuito: o que falta, o rascunho, o PDF, a assinatura.
  await page.fill(campo(0, 'marca'), 'Daikin'); await page.fill(campo(0, 'modelo'), 'FTXM25R'); await page.fill(campo(0, 'serie'), 'SN-GAS-1');
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.fill('input[aria-label="Folha de obra"]', '12');
  await page.click(CIRC(0, 'sim'));
  ok((await page.getAttribute(CIRC(0, 'sim'), 'aria-pressed')) === 'true' && (await page.getAttribute(CIRC(0, 'nao'), 'aria-pressed')) === 'false', '3: «Sim» fica carregado');
  ok(await page.$(`${EQ(0)} .ri-eq-fg`) !== null, '3: com «Sim» aparece o bloco dos gases');
  for (const c of ['fgAdic', 'fgRecup', 'fgOrigem', 'fgFugas', 'fgFugasRes', 'fgTec']) ok(await page.$(campo(0, c)) !== null, `3: o campo ${c} existe`);
  ok((await page.inputValue(campo(0, 'fgTec'))) === 'Técnico Teste', '3: o técnico certificado vem preenchido com o técnico do RI', await page.inputValue(campo(0, 'fgTec')));
  const falta0 = (await page.$eval(`${EQ(0)} .ri-eq-falta`, (x) => x.innerText).catch(() => ''));
  ok(/Falta: gás, carga/.test(falta0), '3: a linha diz «Falta: gás, carga»', falta0);
  const v0 = (await pedido(2)).versao;
  await page.click('#riGuardar');
  const t3 = await esperaToast(page, /Relatório guardado/);
  ok(/falta o gás e a carga do equipamento 1/.test(t3) && /Daikin FTXM25R/.test(t3), '3: «Guardar» guarda o rascunho e diz o que falta', t3);
  const p3 = await pedido(2);
  ok(p3.versao > v0 && p3.dados.ris[0].equip[0].circuito === true, '3: o rascunho gravou-se (a versão subiu) com circuito true', [v0, p3.versao]);
  stub.limpa();
  await page.click('#riPdf');
  const t3b = await esperaToast(page, /O PDF não sai/);
  ok(/O PDF não sai/.test(t3b) && /falta o gás e a carga do equipamento 1/.test(t3b), '3: «Guardar PDF» diz que o PDF não sai e o que falta', t3b);
  ok(!stub.registo.some((r) => /storage/.test(r.caminho)) && !(await pedido(2)).dados.ris[0].pdf, '3: nada foi ao Storage e o RI não tem pdf', stub.registo.map((r) => r.caminho));
  await traco(page, 'Assinatura do cliente');
  const t3c = await esperaToast(page, /antes da assinatura do cliente/);
  ok(/Completa antes da assinatura do cliente/.test(t3c) && /falta o gás e a carga/.test(t3c), '3: a assinatura do cliente é recusada e diz porquê', t3c);
  await page.click('#riGuardar');
  await page.waitForFunction(() => /Guardado a/.test(document.getElementById('riBarEstado').textContent));
  ok(!(await pedido(2)).dados.ris[0].assCli, '3: o RI continua sem assinatura do cliente');
  await page.fill(campo(0, 'gas'), 'R32');
  await page.click('#riGuardar');
  const t3d = await esperaToast(page, /Relatório guardado/);
  ok(/falta a carga do equipamento 1/.test(t3d) && !/falta o gás/.test(t3d), '3: só com o gás, a mensagem diz só a carga', t3d);
  // Valores sem sentido: a carga negativa não conta como «falta»; quantidades negativas avisam e não deixam fechar.
  await page.fill(campo(0, 'carga'), '-1');
  const fneg = await page.$eval(`${EQ(0)} .ri-eq-falta`, (x) => x.innerText).catch(() => '');
  ok(/carga tem de ser maior que zero/i.test(fneg) && !/Falta: carga/.test(fneg), '3: com carga negativa a linha diz que tem de ser maior que zero (e não «falta»)', fneg);
  await page.click('#riGuardar');
  const t3e = await esperaToast(page, /maior que zero/);
  ok(/a carga do equipamento 1 \(Daikin FTXM25R\) tem de ser maior que zero/.test(t3e) && !/falta a carga/.test(t3e), '3: «Guardar» diz que a carga tem de ser maior que zero', t3e);
  await page.fill(campo(0, 'carga'), '0,5'); await page.fill(campo(0, 'fgAdic'), '-3');
  const fneg2 = await page.$eval(`${EQ(0)} .ri-eq-falta`, (x) => x.innerText).catch(() => '');
  ok(/quantidade adicionada não pode ser negativa/i.test(fneg2), '3: uma quantidade adicionada negativa é recusada na linha', fneg2);
  // Texto que não é um número não se aceita (nem na quantidade, nem na carga), para não chegar ao PDF do cliente.
  await page.fill(campo(0, 'fgAdic'), 'abc');
  const fabc = await page.$eval(`${EQ(0)} .ri-eq-falta`, (x) => x.innerText).catch(() => '');
  ok(/quantidade adicionada não é um número/i.test(fabc), '3: «abc» na quantidade adicionada é recusado na linha', fabc);
  ok((await page.getAttribute(campo(0, 'fgAdic'), 'aria-invalid')) === 'true' && (await page.getAttribute(campo(0, 'carga'), 'aria-invalid')) === null, '3: o campo que não serve fica com aria-invalid (os outros não)');
  await page.click('#riGuardar');
  const t3f = await esperaToast(page, /não é um número/);
  ok(/a quantidade adicionada do equipamento 1 \(Daikin FTXM25R\) não é um número/.test(t3f), '3: e «Guardar» diz qual é o valor que não serve', t3f);
  await page.fill(campo(0, 'fgAdic'), '');
  await page.fill(campo(0, 'carga'), '2abc');
  const fcar = await page.$eval(`${EQ(0)} .ri-eq-falta`, (x) => x.innerText).catch(() => '');
  ok(/carga não é um número \(escreve só os quilos\)/i.test(fcar) && !/maior que zero/.test(fcar), '3: «2abc» na carga não conta como 2 kg (e diz que não é um número)', fcar);
  await page.fill(campo(0, 'carga'), '1,2 kg');
  const fkg = await page.$eval(`${EQ(0)} .ri-eq-falta`, (x) => x.innerText).catch(() => '');
  ok(/carga não é um número \(escreve só os quilos\)/i.test(fkg), '3: «1,2 kg» na carga pede só os quilos (e não «maior que zero»)', fkg);
  ok((await page.getAttribute(campo(0, 'carga'), 'aria-invalid')) === 'true', '3: a carga que não serve fica com aria-invalid');
  await page.fill(campo(0, 'carga'), '0,5');
  await page.fill(campo(0, 'fgRecup'), '9'); await page.fill(campo(0, 'fgAdic'), '');
  const co2r = await page.$eval(`${EQ(0)} .ri-eq-co2`, (x) => x.innerText).catch(() => '');
  ok(/recuperada é maior que a carga/i.test(co2r), '3: uma quantidade recuperada maior que a carga avisa (não bloqueia)', co2r);
  await page.fill(campo(0, 'fgRecup'), ''); await page.fill(campo(0, 'carga'), '');
  // «Guardar e imprimir» pergunta antes de imprimir.
  const perguntas = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { perguntas.push(d.message()); d.dismiss(); });
  await page.evaluate(() => { window.__imprimiu = 0; window.print = () => { window.__imprimiu++; }; });
  await page.click('#riImprimir');
  await espera(400);
  ok(perguntas.some((m) => /falta a carga do equipamento 1/.test(m) && /Imprimir assim mesmo\?/.test(m)), '3: «Guardar e imprimir» pergunta «Imprimir assim mesmo?» com o que falta', perguntas);
  ok((await page.evaluate(() => window.__imprimiu)) === 0, '3: dizendo que não, nada se imprime');
  page.removeAllListeners('dialog'); page.on('dialog', (d) => d.accept());
  // Completa: carga e os outros campos.
  await page.fill(campo(0, 'carga'), '0,75');
  await page.fill(campo(0, 'fgAdic'), '0,2'); await page.fill(campo(0, 'fgRecup'), '0');
  await page.selectOption(campo(0, 'fgOrigem'), 'virgem'); await page.selectOption(campo(0, 'fgFugas'), 'sim'); await page.selectOption(campo(0, 'fgFugasRes'), 'sem');
  ok(!/Falta/.test(await page.$eval(`${EQ(0)} .ri-eq-falta`, (x) => x.innerText).catch(() => '')), '3: completa, a linha já não diz o que falta');
  ok((await page.$$(`${EQ(0)} [aria-invalid="true"]`)).length === 0, '3: completa, nenhum campo fica com aria-invalid');
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  ok(uploads().length === 1, '3: com o gás e a carga o PDF sobe', stub.registo.map((r) => r.caminho));
  const ri3 = (await ateQue(async () => { const x = (await pedido(2)).dados.ris[0]; return x.pdf ? x : null; })) || (await pedido(2)).dados.ris[0];
  const e3 = ri3.equip[0];
  ok(e3.circuito === true && e3.gas === 'R32' && e3.carga === '0,75' && e3.fgAdic === '0,2' && e3.fgRecup === '0' && e3.fgOrigem === 'virgem' && e3.fgFugas === 'sim' && e3.fgFugasRes === 'sem' && e3.fgTec === 'Técnico Teste', '3: os valores gravaram-se na linha do RI', e3);
  // 7. O PDF leva o bloco.
  const caminho = ri3.pdf ? ri3.pdf.caminho : '';
  try {
    const out = execFileSync('pdftotext', ['-layout', ficheiro(caminho), '-'], { encoding: 'utf8' });
    ok(/Gases fluorados/.test(out) && /R32/.test(out) && /0,75/.test(out) && /0,51/.test(out), '7: o PDF leva «Gases fluorados» com o gás, a carga e a t CO2e', out);
    ok(/Origem do gás adicionado: virgem/.test(out) && /Técnico certificado: Técnico Teste/.test(out), '7: e a origem e o técnico certificado', out);
    ok(!/Equipamentos com intervenção no circuito/.test(out), '7: sem linha de totais (o bloco é só a tabela e as frases)', out);
    const info = execFileSync('pdfinfo', [ficheiro(caminho)], { encoding: 'utf8' });
    ok(/Pages:\s+1\b/.test(info), '7: continua numa página A4', info);
    ok(!/custo|margem/i.test(out), '7: sem custos nem margens', null);
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext/pdfinfo) não está instalado; as verificações do PDF não correram (instalar: poppler-utils)');
    else ok(false, '7: o pdftotext/pdfinfo abriram o ficheiro', String(e.message).slice(0, 300));
  }
  // O cliente assina e grava.
  await traco(page, 'Assinatura do cliente');
  await page.fill('input[aria-label="Nome do cliente"]', 'Cliente Beta');
  await page.click('#riGuardar');
  await ateQue(async () => !!(await pedido(2)).dados.ris[0].assCli);
  ok(!!(await pedido(2)).dados.ris[0].assCli, '3: com tudo preenchido o cliente assina e o relatório grava assinado');
  ok(await page.$eval(campo(0, 'fgTec'), (x) => x.readOnly || x.disabled), '3: assinado, os campos novos ficam só de leitura');
  await fechaRI(page);

  // 5. A ficha do equipamento (riEqFicha). Um RI novo com a linha completa. A série tem de ser uma série a sério (serieChave:
  // 5 caracteres e 3 algarismos), para o segundo RI do mesmo equipamento atualizar esta ficha em vez de criar outra.
  await abreRI(page, 2, true);
  await linha(page, 0, { marca: 'Midea', modelo: 'Xtreme', serie: 'SN-GAS-2002', gas: 'R32', carga: '7,5' });
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.click(CIRC(0, 'sim'));
  await page.fill(campo(0, 'fgAdic'), '0,3'); await page.fill(campo(0, 'fgRecup'), '0,1');
  await page.selectOption(campo(0, 'fgOrigem'), 'reciclado'); await page.selectOption(campo(0, 'fgFugas'), 'sim'); await page.selectOption(campo(0, 'fgFugasRes'), 'reparada');
  // Com o circuito por completar (sem carga, quantidade com letras) a ficha não recebe nada: o histórico é o registo dos gases.
  await page.fill(campo(0, 'carga'), ''); await page.fill(campo(0, 'fgRecup'), 'abc');
  stub.limpa();
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  const t5r = await esperaToast(page, /Completa antes de pôr na ficha/);
  ok(/falta a carga do equipamento 1 \(Midea Xtreme\)/.test(t5r) && /quantidade recuperada do equipamento 1 \(Midea Xtreme\) não é um número/.test(t5r), '5: «Criar ficha» com o circuito por completar recusa e diz o que falta e o que não serve', t5r);
  await espera(400);
  ok((await equips()).length === 0 && !stub.registo.some((r) => /\/clientes/.test(r.caminho) && r.metodo !== 'GET'), '5: e nada vai para a ficha do cliente', await equips());
  await page.fill(campo(0, 'carga'), '7,5'); await page.fill(campo(0, 'fgRecup'), '0,1');
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  let eqs = (await ateQue(async () => { const x = await equips(); return x.length ? x : null; })) || [];
  const f5 = eqs[0] || {};
  const iv = (f5.intervencoes || [])[0] || {};
  ok(eqs.length === 1 && f5.gas === 'R32' && f5.carga === '7,5', '5: a ficha tem o gás e a carga do equipamento', f5);
  ok(iv.circuito === true && iv.gas === 'R32' && iv.carga === '7,5' && iv.adicionado === '0,3' && iv.recuperado === '0,1' && iv.origem === 'reciclado' && iv.fugas === 'sim' && iv.fugasRes === 'reparada' && iv.tecnico === 'Técnico Teste' && iv.tco2e === 5.06 && iv.data && iv.riId, '5: e a intervenção tem circuito, gás, carga, adicionado, recuperado, origem, fugas, técnico e t CO2e', iv);
  await page.fill(campo(0, 'fgAdic'), '0,4');
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  eqs = (await ateQue(async () => { const x = await equips(); return x[0] && x[0].intervencoes[0].adicionado === '0,4' ? x : null; })) || await equips();
  ok(eqs.length === 1 && eqs[0].intervencoes.length === 1 && eqs[0].intervencoes[0].adicionado === '0,4', '5: tocar outra vez substitui a intervenção deste RI (não duplica)', eqs[0] && eqs[0].intervencoes);
  // A ficha do cliente mostra a t CO2e e a verificação.
  await guardaRI(page); await fechaRI(page);
  await page.click('#sheetWrap #sheetSub button.lk');
  await page.waitForSelector('#sheetWrap h3:has-text("Equipamentos instalados")');
  const tab = await page.$eval('#sheetWrap .block:has(h3:text-is("Equipamentos instalados")) table', (x) => x.innerText.replace(/\s+/g, ' '));
  ok(/5,06 t CO2e/.test(tab) && /verificação de fugas de 12 em 12 meses/.test(tab), '5: a ficha do cliente mostra a t CO2e e a verificação de fugas', tab);
  ok(/fugas: Fuga encontrada e reparada/i.test(tab), '5: e o resultado da última verificação de fugas', tab);
  ok(/adicionado 0,4 kg · recuperado 0,1 kg · fugas: Fuga encontrada e reparada/i.test(tab), '5: por baixo da última intervenção, o adicionado e o recuperado', tab);
  await page.click('#btnClose');
  // Uma verificação de fugas marcada como não feita não leva resultado (nem na ficha, nem na ficha do cliente, nem no PDF).
  // O gás e os quilos escritos de outra maneira («r-32», «7.5») saem no PDF como na lista e com vírgula.
  await abreRI(page, 2, true);
  await linha(page, 0, { marca: 'Midea', modelo: 'Xtreme', serie: 'SN-GAS-2002', gas: 'r-32', carga: '7.5' });
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.click(CIRC(0, 'sim'));
  ok(await page.isHidden(campo(0, 'fgFugasRes')), '5: o resultado da verificação só aparece com a verificação de fugas feita');
  await page.selectOption(campo(0, 'fgFugas'), 'sim');
  ok(await page.isVisible(campo(0, 'fgFugasRes')), '5: com a verificação feita aparece o resultado');
  await page.selectOption(campo(0, 'fgFugasRes'), 'sem');
  await page.selectOption(campo(0, 'fgFugas'), 'nao');
  ok(await page.isHidden(campo(0, 'fgFugasRes')) && (await page.inputValue(campo(0, 'fgFugasRes'))) === '', '5: passando a «Não», o resultado esconde-se e fica em branco');
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  const ivN = await ateQue(async () => { const x = (await equips()).find((q) => q.serie === 'SN-GAS-2002'); return (x && (x.intervencoes || []).find((i) => i.fugas === 'nao')) || null; });
  ok(ivN && ivN.fugas === 'nao' && ivN.fugasRes === undefined, '5: a intervenção com a verificação não feita não leva resultado', ivN);
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  const riN = await ateQue(async () => (await pedido(2)).dados.ris.find((x) => x.pdf && (x.equip || []).some((e) => e.gas === 'r-32')) || null);
  ok(!!riN, '7: o PDF do RI com a verificação não feita sobe', stub.registo.map((r) => r.caminho));
  try {
    const out = execFileSync('pdftotext', ['-layout', ficheiro(riN ? riN.pdf.caminho : ''), '-'], { encoding: 'utf8' });
    ok(/R32/.test(out) && /7,5/.test(out) && !/r-32/.test(out) && !/7\.5/.test(out), '7: o PDF mostra o gás como na lista e os quilos com vírgula', out);
    ok(/Não feita/.test(out) && !/Sem fugas/.test(out), '7: a verificação não feita sai «Não feita», sem resultado', out);
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext) não está instalado; as verificações do PDF não correram (instalar: poppler-utils)');
    else ok(false, '7: o pdftotext abriu o ficheiro', String(e.message).slice(0, 300));
  }
  await fechaRI(page);
  await page.click('#sheetWrap #sheetSub button.lk');
  await page.waitForSelector('#sheetWrap h3:has-text("Equipamentos instalados")');
  const tabN = await page.$eval('#sheetWrap .block:has(h3:text-is("Equipamentos instalados")) table', (x) => x.innerText.replace(/\s+/g, ' '));
  ok(!/fugas: sem fugas/i.test(tabN) && /fugas: Fuga encontrada e reparada/i.test(tabN), '5: a ficha do cliente não mostra resultado para a verificação não feita (fica a última feita)', tabN);
  await page.click('#btnClose');
  // O PDF de um relatório sem intervenção no circuito (linha com «Não») não leva o bloco dos gases (fica como sempre foi).
  await abreRI(page, 2, true);
  await linha(page, 0, { marca: 'Fujitsu', modelo: 'ASY-NEG', serie: 'SN-GAS-NEG', gas: 'R32', carga: '1' });
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.click(CIRC(0, 'nao'));
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  const riNeg = await ateQue(async () => (await pedido(2)).dados.ris.find((x) => x.pdf && (x.equip || []).some((e) => e.serie === 'SN-GAS-NEG')) || null);
  ok(!!riNeg, '7: o PDF do RI com «Não» sobe', stub.registo.map((r) => r.caminho));
  try {
    const out = execFileSync('pdftotext', ['-layout', ficheiro(riNeg ? riNeg.pdf.caminho : ''), '-'], { encoding: 'utf8' });
    ok(!/Gases fluorados/.test(out) && !/t CO2e/.test(out), '7: com «Não» no circuito o PDF não leva o bloco «Gases fluorados»', out);
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext) não está instalado; as verificações do PDF não correram (instalar: poppler-utils)');
    else ok(false, '7: o pdftotext abriu o ficheiro', String(e.message).slice(0, 300));
  }
  await fechaRI(page);
  // Uma linha com circuito sem marca, modelo nem série sai no PDF como «Equipamento 1» (sem célula vazia nem «:» sozinho).
  await abreRI(page, 2, true);
  await linha(page, 0, { gas: 'R32', carga: '1' });
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.click(CIRC(0, 'sim'));
  await linha(page, 1, { marca: 'LG', modelo: 'S12', serie: 'SN-GAS-S12', gas: 'R32', carga: '2' });
  await page.click(CIRC(1, 'sim'));
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  const riSem = await ateQue(async () => (await pedido(2)).dados.ris.find((x) => x.pdf && (x.equip || []).some((e) => e.serie === 'SN-GAS-S12')) || null);
  ok(!!riSem, '7: o PDF do RI com uma linha sem nome sobe', stub.registo.map((r) => r.caminho));
  try {
    const out = execFileSync('pdftotext', ['-layout', ficheiro(riSem ? riSem.pdf.caminho : ''), '-'], { encoding: 'utf8' });
    ok(/Equipamento 1\s+R32/.test(out) && /Equipamento 1:/.test(out) && /LG S12:/.test(out), '7: a linha sem nome sai «Equipamento 1» na tabela e nas frases', out);
    ok(!out.split('\n').some((l) => l.trim() === ':'), '7: sem uma linha só com «:»', out);
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext) não está instalado; as verificações do PDF não correram (instalar: poppler-utils)');
    else ok(false, '7: o pdftotext abriu o ficheiro', String(e.message).slice(0, 300));
  }
  await fechaRI(page);
  // «Desfazer».
  await abreRI(page, 2, true);
  await linha(page, 0, { marca: 'Gree', modelo: 'Pular', serie: 'SN-GAS-3', gas: 'R410A', carga: '1' });
  await page.click(CIRC(0, 'sim'));
  const antesN = (await equips()).length;
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  await ateQue(async () => (await equips()).length === antesN + 1);
  await page.click('#toast button:has-text("Desfazer")');
  eqs = (await ateQue(async () => { const x = await equips(); return x.length === antesN ? x : null; })) || await equips();
  ok(eqs.length === antesN && !eqs.some((x) => x.serie === 'SN-GAS-3'), '5: «Desfazer» repõe as fichas como estavam', eqs.map((x) => x.serie));
  // 6. Sem rede: o RI e a ficha vão para as filas do aparelho com os campos novos.
  await page.fill(campo(0, 'serie'), 'SN-GAS-OFF');
  await page.fill(campo(0, 'gas'), 'R32'); await page.fill(campo(0, 'carga'), '0,9');
  await page.fill(campo(0, 'fgAdic'), '0,5');
  await page.selectOption(campo(0, 'fgOrigem'), 'regenerado');
  const vOff = (await pedido(2)).versao, nOff = (await equips()).length;
  await E.ctx.setOffline(true);
  await espera(200);
  await page.click('#riGuardar');
  await esperaToast(page, /Sem rede/);
  const fila = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)); return k ? JSON.parse(localStorage.getItem(k)) : []; });
  const eqFila = fila.length ? JSON.stringify(fila) : '';
  ok(fila.length >= 1 && /"fgAdic":"0,5"/.test(eqFila) && /"fgOrigem":"regenerado"/.test(eqFila) && /"circuito":true/.test(eqFila), '6: sem rede o RI fica na fila do aparelho com os campos novos', eqFila.slice(0, 300));
  await page.click(`${EQ(0)} .ri-eq-ficha`);
  await esperaToast(page, /Sem rede/);
  const filaC = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila-clientes:/.test(x)); return k ? JSON.parse(localStorage.getItem(k)) : []; });
  ok(filaC.length === 1 && filaC[0].patch.equipamentos.some((x) => x.serie === 'SN-GAS-OFF' && x.gas === 'R32' && x.carga === '0,9' && x.intervencoes.some((i) => i.adicionado === '0,5' && i.origem === 'regenerado')), '5: sem rede a ficha vai para a fila com os campos novos', JSON.stringify(filaC).slice(0, 300));
  ok((await pedido(2)).versao === vOff && (await equips()).length === nOff, '6: nada chegou à base de dados sem rede');
  await E.ctx.setOffline(false);
  const dep = await ateQue(async () => { const x = (await pedido(2)).dados.ris; return x.some((r) => (r.equip || []).some((e) => e.fgAdic === '0,5') ) ? x : null; }, 15000);
  ok(!!dep, '6: com a rede de volta o RI grava os campos novos', dep && dep.length);
  ok(!!(await ateQue(async () => (await equips()).some((x) => x.serie === 'SN-GAS-OFF'), 15000)), '5: e a ficha grava-se', (await equips()).map((x) => x.serie));
  await guardaRI(page).catch(() => {});
  await fechaRI(page);

  // 4. «Fechar o trabalho» (PED0004 em execução; escritório).
  await abreRI(page, 4, false);
  await linha(page, 0, { marca: 'Carrier', modelo: 'Opti', serie: 'SN-FECHA-1', gas: 'R32' });
  await page.click(CIRC(0, 'sim'));
  await guardaRI(page); await fechaRI(page);
  const v4 = await pedido(4);
  await page.waitForSelector('#btnFecharT');
  await page.click('#btnFecharT');
  await formularioPronto(page, '#fc-feito');
  await page.fill('#fc-feito', 'Troca de componente e carga de gás.');
  await page.check('input[name="fc-estado"][value="concluido"]');
  await page.click('#t-ok');
  const e4 = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta a carga do equipamento 1/.test(e4) && /Carrier Opti/.test(e4), '4: «Fechar o trabalho» recusa a linha de circuito sem carga e diz qual', e4);
  const p4 = await pedido(4);
  ok(p4.versao === v4.versao && p4.dados.estado === 'em_execucao' && p4.dados.historico.length === v4.dados.historico.length, '4: nada mudou no pedido (versão, estado, histórico)', [v4.versao, p4.versao, p4.dados.estado]);
  // O mesmo com «É preciso voltar» e «Falta material»: a porta é antes do estado escolhido.
  await page.check('input[name="fc-estado"][value="voltar"]');
  await page.fill('#fc-porque', 'Falta a peça.');
  await page.evaluate(() => { document.getElementById('t-err').hidden = true; });
  await page.click('#t-ok');
  const e4v = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta a carga do equipamento 1/.test(e4v), '4: «É preciso voltar» também recusa a linha de circuito sem carga', e4v);
  await page.check('input[name="fc-estado"][value="falta"]');
  await page.fill('#fc-falta', 'Compressor.');
  await page.evaluate(() => { document.getElementById('t-err').hidden = true; });
  await page.click('#t-ok');
  const e4f = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta a carga do equipamento 1/.test(e4f), '4: «Falta material» também recusa a linha de circuito sem carga', e4f);
  const p4v = await pedido(4);
  ok(p4v.versao === v4.versao && p4v.dados.estado === 'em_execucao', '4: e o pedido continua como estava', [p4v.versao, p4v.dados.estado]);
  await page.click('#sheetWrap .tform .row-end button:has-text("Voltar")');
  await abreRI(page, 4, false);
  await page.fill(campo(0, 'carga'), '0,75');
  await guardaRI(page); await fechaRI(page);
  await page.click('#btnFecharT');
  await formularioPronto(page, '#fc-feito');
  await page.fill('#fc-feito', 'Troca de componente e carga de gás.');
  await page.check('input[name="fc-estado"][value="concluido"]');
  await page.click('#t-ok');
  const p4b = await ateQue(async () => { const x = await pedido(4); return x.dados.estado !== 'em_execucao' ? x : null; });
  ok(p4b && p4b.dados.estado !== 'em_execucao', '4: com a carga preenchida o trabalho fecha e o estado muda', p4b && p4b.dados.estado);

  // 4b. A pergunta no formulário (PED0003 passa a em execução para o teste).
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{estado}', '"em_execucao"') where id = '${PED(3)}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abrePedido(page, 3);
  await page.click('#btnFecharT');
  await formularioPronto(page, '#fc-feito');
  ok(await page.isChecked('input[name="fc-circuito"][value="nao"]'), '4: no formulário «Intervenção no circuito frigorífico» começa em «Não»');
  ok(await page.isHidden('#fc-fg'), '4: e o bloco dos gases está escondido');
  await page.fill('#fc-feito', 'Limpeza e carga de gás.');
  await page.check('input[name="fc-estado"][value="concluido"]');
  await page.check('input[name="fc-circuito"][value="sim"]');
  ok(await page.isVisible('#fc-fg'), '4: «Sim» mostra o bloco dos gases');
  await page.fill('#fc-fg [data-eq="marca"]', 'Fujitsu');
  await page.click('#t-ok');
  const e4b = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta o gás e a carga do equipamento 1/.test(e4b), '4: «Sim» sem gás nem carga não fecha e diz o que falta', e4b);
  const v3 = await pedido(3);
  ok(v3.dados.estado === 'em_execucao', '4: o pedido não mudou', v3.dados.estado);
  await page.fill('#fc-fg [data-eq="gas"]', 'R32'); await page.fill('#fc-fg [data-eq="carga"]', '0,75');
  await page.click('#t-ok');
  const p3b = await ateQue(async () => { const x = await pedido(3); return x.dados.estado !== 'em_execucao' ? x : null; });
  const ri43 = p3b && (p3b.dados.ris || [])[0];
  const l43 = ri43 && (ri43.equip || [])[0];
  ok(l43 && l43.circuito === true && l43.gas === 'R32' && l43.carga === '0,75' && l43.marca === 'Fujitsu', '4: com o gás e a carga fecha e a linha vai para o RI de hoje', l43);
  ok(l43 && l43.fgTec && l43.fgTec === ri43.tecResp && l43.fgTec !== CONTAS.escritorio.nome, '4: o técnico certificado por omissão é o responsável do RI, não quem fecha', { fgTec: l43 && l43.fgTec, tecResp: ri43 && ri43.tecResp });

  // 4c. Duas páginas do mesmo dia (PED0001 passa a em execução): a porta olha para todos os relatórios por assinar e o
  // formulário põe os dados na linha escolhida, não numa linha sem nome de outra página.
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{estado}', '"em_execucao"') where id = '${PED(1)}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abreRI(page, 1, false);
  await linha(page, 0, { marca: 'Carrier', modelo: 'P1', serie: 'SN-PAG-1', gas: 'R32' });
  await page.click(CIRC(0, 'sim'));
  await guardaRI(page); await fechaRI(page);
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{ris}', (dados->'ris') || jsonb_build_array(((dados->'ris'->0) - 'equip' - 'pdf') || jsonb_build_object('id', 'ri-pag2-teste', 'equip', '[]'::jsonb))) where id = '${PED(1)}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abrePedido(page, 1);
  const v1 = await pedido(1);
  ok((v1.dados.ris || []).length === 2 && v1.dados.ris[1].equip.length === 0, '4: o pedido tem duas páginas do mesmo dia, a segunda sem equipamentos', (v1.dados.ris || []).length);
  // «Instalação feita: RI assinado» também não passa com o circuito por completar numa das páginas.
  await page.click('#sheetWrap button:has-text("Instalação feita: RI assinado")');
  await page.waitForSelector('#t-ok');
  await page.click('#t-ok');
  const eT = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta a carga do equipamento 1/.test(eT) && /Carrier P1/.test(eT), '4: «Instalação feita: RI assinado» recusa um relatório com o circuito por completar', eT);
  ok((await pedido(1)).versao === v1.versao && (await pedido(1)).dados.estado === 'em_execucao', '4: e o pedido não mudou', (await pedido(1)).dados.estado);
  await page.click('#sheetWrap .tform .row-end button:has-text("Voltar")');
  // «Fechar sem fatura (garantia, contrato)» também não passa (o pedido sai como perdido, com o trabalho feito).
  await page.click('#sheetWrap .passo-bar button[aria-label="Outras mudanças"]');
  await page.click('[role=menuitem]:has-text("Fechar sem fatura")');
  await page.waitForSelector('#t-ok');
  await page.click('#t-ok');
  const eC = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta a carga do equipamento 1/.test(eC) && /Abre o relatório/.test(eC), '4: «Fechar sem fatura» recusa um relatório com o circuito por completar', eC);
  ok((await pedido(1)).versao === v1.versao && (await pedido(1)).dados.estado === 'em_execucao', '4: e o pedido não mudou', (await pedido(1)).dados.estado);
  await page.click('#sheetWrap .tform .row-end button:has-text("Voltar")');
  await page.click('#btnFecharT');
  await formularioPronto(page, '#fc-feito');
  await page.fill('#fc-feito', 'Troca de compressor.');
  await page.check('input[name="fc-estado"][value="concluido"]');
  await page.click('#t-ok');
  const e4c = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta a carga do equipamento 1/.test(e4c) && /Carrier P1/.test(e4c), '4: com «Não» no formulário, a página 1 por completar impede de fechar (a porta olha para todas as páginas)', e4c);
  ok((await pedido(1)).versao === v1.versao && (await pedido(1)).dados.estado === 'em_execucao', '4: o pedido não mudou', (await pedido(1)).dados.estado);
  await page.check('input[name="fc-circuito"][value="sim"]');
  const ops = await page.$$eval('#fc-fg-eq option', (o) => o.map((x) => x.textContent));
  ok(ops.length === 2 && /Carrier P1/.test(ops[1]), '4: o formulário lista as linhas dos relatórios de hoje por assinar (as das duas páginas)', ops);
  await page.fill('#fc-fg [data-eq="gas"]', 'R32'); await page.fill('#fc-fg [data-eq="carga"]', '1');
  await page.click('#t-ok');
  const e4d = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/marca, o modelo ou o n\.º de série/.test(e4d), '4: «Outro equipamento» sem marca, modelo nem série não cria uma linha sem nome', e4d);
  ok((await pedido(1)).versao === v1.versao, '4: e nada se gravou', (await pedido(1)).versao);
  // O equipamento do formulário completo e outra linha por completar: a mensagem manda abrir o relatório, não o formulário.
  await page.fill('#fc-fg-novo [data-eq="marca"]', 'Daikin');
  await page.click('#t-ok');
  const e4o = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta a carga do equipamento 1 \(Carrier P1\)/.test(e4o) && /Abre o relatório/.test(e4o) && !/Preenche-os no formulário/.test(e4o), '4: o que falta noutra linha manda abrir o relatório (o formulário só preenche a sua)', e4o);
  ok((await pedido(1)).versao === v1.versao, '4: e nada se gravou', (await pedido(1)).versao);
  await page.selectOption('#fc-fg-eq', '0:0');
  ok((await page.inputValue('#fc-fg [data-eq="gas"]')) === 'R32', '4: escolhida a linha, o gás dela passa para o formulário');
  ok(await page.isHidden('#fc-fg [data-eq="fgFugasRes"]'), '4: no formulário o resultado da verificação só aparece com a verificação feita');
  // Apagar o gás no formulário apaga-o na linha: o fecho recusa e diz que falta o gás.
  await page.fill('#fc-fg [data-eq="gas"]', '');
  await page.click('#t-ok');
  const e4g = await page.waitForSelector('#t-err:not([hidden])').then((x) => x.innerText()).catch(() => '');
  ok(/falta o gás e a carga do equipamento 1/.test(e4g) && /Preenche-os no formulário/.test(e4g), '4: o gás apagado no formulário conta (não fica o gravado) e o formulário é onde se completa', e4g);
  ok((await pedido(1)).versao === v1.versao, '4: e nada se gravou', (await pedido(1)).versao);
  await page.fill('#fc-fg [data-eq="gas"]', 'R32');
  await page.fill('#fc-fg [data-eq="carga"]', '0,75');
  await page.click('#t-ok');
  const p4c = await ateQue(async () => { const x = await pedido(1); return x.dados.estado !== 'em_execucao' ? x : null; });
  ok(p4c && p4c.dados.estado !== 'em_execucao', '4: com a linha escolhida e a carga o trabalho fecha', p4c && p4c.dados.estado);
  const q0 = p4c && p4c.dados.ris[0].equip[0], q1 = p4c && p4c.dados.ris[1];
  ok(q0 && q0.marca === 'Carrier' && q0.gas === 'R32' && q0.carga === '0,75' && q0.circuito === true && !!q0.fgTec, '4: os dados vão para a linha escolhida (Carrier P1 da página 1)', q0);
  ok(q1 && (q1.equip || []).length === 0, '4: e a página 2 não ganha uma linha sem nome', q1 && q1.equip);

  // 4d. Dois aparelhos: o formulário «Fechar o trabalho» aberto num, o RI mudado noutro. A escolha do equipamento não é
  // uma posição na lista: volta a procurar-se ao guardar, e um RI assinado entretanto não se toca.
  const B = await entrar(CONTAS.chefe);
  B.page.on('dialog', (d) => d.accept());
  const nConsola = E.ctx.consola.length; // o servidor recusa por conflito as gravações com o pedido desatualizado (400)
  const erroForm = (p) => p.$eval('#t-err', (x) => (x.hidden ? '' : x.innerText)).catch(() => '');
  // Carrega em «Guardar» até o pedido mudar de estado ou aparecer um erro que não seja o do conflito (que recarrega).
  async function guardaFecho(p, n, re) {
    for (let k = 0; k < 3; k++) {
      await p.evaluate(() => { const x = document.getElementById('t-err'); if (x) x.hidden = true; }); // o erro da tentativa anterior
      await p.click('#t-ok');
      const fim = await ateQue(async () => { const e = await erroForm(p); if (e && !/Alguém alterou/.test(e)) return e; const x = await pedido(n); return x.dados.estado !== 'em_execucao' ? 'fechou' : null; }, 6000);
      if (fim && (fim === 'fechou' || !re || re.test(fim))) return fim;
      await espera(800);
    }
    return erroForm(p);
  }
  async function abreFecho(p, n) {
    await abrePedido(p, n);
    await p.click('#btnFecharT');
    await formularioPronto(p, '#fc-feito');
    await p.fill('#fc-feito', 'Carga de gás no Daikin.');
    await p.check('input[name="fc-estado"][value="concluido"]');
    await p.check('input[name="fc-circuito"][value="sim"]');
  }
  // i. B tira da lista a primeira linha: os dados vão para o Daikin escolhido, não para a linha que ficou no lugar dele.
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{estado}', '"em_execucao"') where id = '${PED(5)}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abreRI(page, 5, false);
  await linha(page, 0, { marca: 'Mitsubishi', modelo: 'MSZ', serie: 'SN-2A-M', gas: 'R410A', carga: '2,1' });
  await linha(page, 1, { marca: 'Daikin', modelo: 'FTXM', serie: 'SN-2A-D' });
  await linha(page, 2, { marca: 'Fujitsu', modelo: 'ASY', serie: 'SN-2A-F', gas: 'R32', carga: '1,2' });
  await guardaRI(page); await fechaRI(page);
  await abreFecho(page, 5);
  await page.selectOption('#fc-fg-eq', '0:1');
  await page.fill('#fc-fg [data-eq="gas"]', 'R32'); await page.fill('#fc-fg [data-eq="carga"]', '0,75');
  await recarrega(B.page, CONTAS.chefe.nome);
  await abreRI(B.page, 5, false);
  // «Tirar da lista» está à vista, ou (depois do trabalho do iPad) no menu «⋯» da linha: serve nos dois casos.
  if (await B.page.$(`${EQ(0)} button:has-text("Tirar da lista")`)) await B.page.click(`${EQ(0)} button:has-text("Tirar da lista")`);
  else { await B.page.click(`${EQ(0)} .ri-eq-ac button[aria-label="Mais ações do equipamento"]`); await B.page.click('[role=menuitem]:has-text("Tirar da lista")'); }
  await guardaRI(B.page); await fechaRI(B.page);
  const r5 = await guardaFecho(page, 5);
  const p5 = await pedido(5), l5 = (p5.dados.ris[0].equip || []);
  const dk5 = l5.find((x) => x.marca === 'Daikin') || {}, fj5 = l5.find((x) => x.marca === 'Fujitsu') || {};
  ok(r5 === 'fechou' && dk5.circuito === true && dk5.gas === 'R32' && dk5.carga === '0,75', '4d: com a lista mudada noutro aparelho, os dados vão para o equipamento escolhido (Daikin)', [r5, l5]);
  ok(fj5.carga === '1,2' && fj5.circuito === undefined && l5.length === 2, '4d: e o equipamento que ficou no lugar dele (Fujitsu) não muda', l5);
  // ii. B muda o gás e a carga da linha escolhida: não se grava por cima; o formulário mostra os valores novos.
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{estado}', '"em_execucao"') where id = '${PED(6)}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abreRI(page, 6, false);
  await linha(page, 0, { marca: 'Daikin', modelo: 'FTXM', serie: 'SN-2B-D' });
  await page.fill('input[aria-label="Técnico responsável"]', 'Técnico Teste');
  await page.click(CIRC(0, 'sim'));
  await page.click('#riGuardar');
  await page.waitForFunction(() => /Guardado a/.test(document.getElementById('riBarEstado').textContent), null, { timeout: 8000 });
  await fechaRI(page);
  await abreFecho(page, 6);
  await page.selectOption('#fc-fg-eq', '0:0');
  ok((await page.inputValue('#fc-fg [data-eq="fgTec"]')) === 'Técnico Teste', '4d: escolhida a linha, o técnico certificado dela passa para o formulário (não o de quem fecha)', await page.inputValue('#fc-fg [data-eq="fgTec"]'));
  await page.fill('#fc-fg [data-eq="gas"]', 'R32'); await page.fill('#fc-fg [data-eq="carga"]', '0,75');
  await recarrega(B.page, CONTAS.chefe.nome);
  await abreRI(B.page, 6, false);
  await B.page.fill(campo(0, 'gas'), 'R32'); await B.page.fill(campo(0, 'carga'), '0,9');
  await guardaRI(B.page); await fechaRI(B.page);
  const v6 = await pedido(6);
  const e6 = await guardaFecho(page, 6, /mudaram noutro aparelho/);
  ok(/mudaram noutro aparelho/.test(e6), '4d: o gás ou a carga mudados noutro aparelho não se escrevem por cima e o formulário diz porquê', e6);
  ok((await pedido(6)).dados.ris[0].equip[0].carga === '0,9' && (await pedido(6)).dados.estado === 'em_execucao', '4d: a carga gravada (0,9) fica e o pedido não fecha', (await pedido(6)).dados.ris[0].equip[0]);
  ok((await page.inputValue('#fc-fg [data-eq="carga"]')) === '0,9', '4d: o formulário mostra agora a carga gravada', await page.inputValue('#fc-fg [data-eq="carga"]'));
  const r6 = await guardaFecho(page, 6);
  const l6 = (await pedido(6)).dados.ris[0].equip[0];
  ok(r6 === 'fechou' && l6.carga === '0,9' && l6.circuito === true && l6.fgTec === 'Técnico Teste', '4d: guardando outra vez fecha, e o técnico certificado da linha fica', [r6, l6, v6.versao]);
  // iii. O cliente assina o RI noutro aparelho: o fecho não escreve no RI assinado nem cria uma página nova.
  await bd.sql(`update pedidos set dados = jsonb_set(dados, '{estado}', '"em_execucao"') where id = '${PED(6)}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abreFecho(page, 6);
  await page.selectOption('#fc-fg-eq', '0:0');
  await page.fill('#fc-fg [data-eq="carga"]', '1');
  await recarrega(B.page, CONTAS.chefe.nome);
  await abreRI(B.page, 6, false);
  await traco(B.page, 'Assinatura do cliente');
  await B.page.click('#riGuardar');
  await ateQue(async () => !!(await pedido(6)).dados.ris[0].assCli);
  const vs = await pedido(6);
  ok(!!vs.dados.ris[0].assCli, '4d: o cliente assinou o RI no outro aparelho');
  const e6s = await guardaFecho(page, 6, /assinado/);
  const ps = await pedido(6);
  ok(/assinado/.test(e6s), '4d: o fecho recusa escrever num relatório que o cliente já assinou e diz porquê', e6s);
  ok(ps.dados.ris.length === vs.dados.ris.length && ps.dados.ris[0].equip[0].carga === '0,9' && ps.dados.estado === 'em_execucao' && ps.versao === vs.versao, '4d: o RI assinado não mudou, não há página nova e o pedido não fecha', [ps.versao, vs.versao, ps.dados.ris.length, ps.dados.ris[0].equip[0]]);
  await page.click('#sheetWrap .tform .row-end button:has-text("Voltar")');
  const conflitos = E.ctx.consola.splice(nConsola);
  ok(conflitos.every((m) => /status of 400/.test(m)), '4d: na consola só as recusas por conflito que o teste provocou', conflitos);
  // A ficha do cliente: a última verificação de fugas mais antiga que a última intervenção leva a data.
  await bd.sql(`update clientes set dados = jsonb_set(dados, '{equipamentos,0,intervencoes}', '[{"data":"2025-01-10","circuito":true,"fugas":"sim","fugasRes":"sem"},{"data":"2025-06-10","circuito":true,"fugas":"nao"}]'::jsonb) where id = '${CLI}'`);
  await recarrega(page, CONTAS.escritorio.nome);
  await abrePedido(page, 2);
  await page.click('#sheetWrap #sheetSub button.lk');
  await page.waitForSelector('#sheetWrap h3:has-text("Equipamentos instalados")');
  const tabF = await page.$eval('#sheetWrap .block:has(h3:text-is("Equipamentos instalados")) table tbody tr', (x) => x.innerText.replace(/\s+/g, ' '));
  ok(/10\/06\/25/.test(tabF) && /fugas: sem fugas em 10\/01\/2025/.test(tabF), '5: uma verificação de fugas mais antiga que a última intervenção mostra a data dela', tabF);
  await page.click('#btnClose');

  // G. O técnico preenche os campos dos gases (não são custos) e a porta aplica-se-lhe também.
  const T = await entrar(CONTAS.tecnico);
  await abreRI(T.page, 2, true);
  await linha(T.page, 0, { marca: 'Gree', modelo: 'Pular', serie: 'SN-GAS-T', gas: 'R32' });
  await T.page.click(CIRC(0, 'sim'));
  ok(await T.page.$(`${EQ(0)} .ri-eq-fg`) !== null && await T.page.$(campo(0, 'fgAdic')) !== null, 'G: o técnico vê o bloco dos gases');
  await T.page.fill(campo(0, 'fgAdic'), '0,3');
  await T.page.click('#riGuardar');
  const tT = await esperaToast(T.page, /falta a carga/);
  ok(/falta a carga do equipamento 1/.test(tT), 'G: a porta aplica-se ao técnico e diz o que falta', tT);
  await T.page.fill(campo(0, 'carga'), '0,6');
  await guardaRI(T.page);
  const rT = (await pedido(2)).dados.ris.find((x) => (x.equip || []).some((e) => e.serie === 'SN-GAS-T'));
  ok(rT && rT.equip[0].fgAdic === '0,3' && rT.equip[0].carga === '0,6' && rT.equip[0].circuito === true, 'G: o técnico grava os campos', rT && rT.equip);
  ok(!/custo|margem/i.test(await T.page.textContent(EQ(0))), 'G: o painel do técnico não tem custos nem margens');
  await fechaRI(T.page);

  // J. Um RI antigo assinado (linha de equipamento sem a resposta do circuito): abre sem avisos, «Desbloquear» e a nova
  // assinatura não ficam presas, o PDF não leva o bloco e «Fechar o trabalho» não pede nada.
  await bd.sql(`update pedidos p set dados = jsonb_set(jsonb_set(p.dados, '{estado}', '"em_execucao"'), '{ris}', jsonb_build_array(
    ((select q.dados->'ris'->0 from pedidos q where q.id = '${PED(2)}') - 'pdf' - 'assinados' - 'cliNome')
    || '{"id":"riAntigoJ","grupo":"riAntigoJ","equip":[{"marca":"Antigo","modelo":"A1","serie":"SN-ANT-J","gas":"R410A","carga":"3","local":"","instaladoEm":""}]}'::jsonb))
    where p.id = '${PED(5)}'`);
  ok(!!(await pedido(5)).dados.ris[0].assCli, 'J: o RI antigo injetado está assinado');
  await recarrega(page, CONTAS.escritorio.nome);
  await abreRI(page, 5, false);
  ok(!/Falta|não é um número|maior que zero/.test(await page.textContent(EQ(0))), 'J: o RI antigo abre sem avisos do circuito');
  ok(await page.$(`${EQ(0)} .ri-eq-fg`) === null, 'J: e sem o bloco dos gases');
  await page.click('button:text-is("Desbloquear")');
  await page.waitForSelector(CIRC(0, 'sim'));
  ok((await page.getAttribute(CIRC(0, 'sim'), 'aria-pressed')) === 'false' && (await page.getAttribute(CIRC(0, 'nao'), 'aria-pressed')) === 'false', 'J: desbloqueado, a pergunta do circuito fica sem resposta');
  await traco(page, 'Assinatura do cliente');
  await page.fill('input[aria-label="Nome do cliente"]', 'Cliente Antigo');
  ok(!/não pode|Completa antes/.test(await toastTxt(page)), 'J: a nova assinatura não é recusada', await toastTxt(page));
  stub.limpa();
  await page.click('#riPdf');
  await ateQue(() => uploads().length === 1);
  const rJ = await ateQue(async () => { const x = (await pedido(5)).dados.ris[0]; return x.pdf && x.assCli && (x.assinados || []).length ? x : null; });
  ok(!!rJ && rJ.equip[0].circuito === undefined, 'J: grava assinado outra vez (com a versão desbloqueada guardada) e sem resposta inventada', rJ && { equip: rJ.equip, assinados: (rJ.assinados || []).length });
  try {
    const out = execFileSync('pdftotext', ['-layout', ficheiro(rJ ? rJ.pdf.caminho : ''), '-'], { encoding: 'utf8' });
    ok(!/Gases fluorados/.test(out), 'J: o PDF do RI antigo não leva o bloco «Gases fluorados»', out);
  } catch (e) {
    if (e.code === 'ENOENT' && !process.env.CI) console.log('AVISO: poppler (pdftotext) não está instalado; as verificações do PDF não correram (instalar: poppler-utils)');
    else ok(false, 'J: o pdftotext abriu o ficheiro', String(e.message).slice(0, 300));
  }
  await fechaRI(page);
  await page.click('#btnFecharT');
  await formularioPronto(page, '#fc-feito');
  await page.fill('#fc-feito', 'Revisão do equipamento antigo.');
  await page.check('input[name="fc-estado"][value="concluido"]');
  await page.click('#t-ok');
  const p5J = await ateQue(async () => { const x = await pedido(5); return x.dados.estado !== 'em_execucao' ? x : null; });
  ok(!!p5J, 'J: «Fechar o trabalho» com o RI antigo não fica preso', p5J && p5J.dados.estado);

  // 8. Ecrã: papel e iPad.
  const I = await entrar(CONTAS.escritorio, { largura: 820, altura: 1180, tatil: true });
  await abreRI(I.page, 2, true);
  await linha(I.page, 0, { marca: 'LG', modelo: 'Dual', serie: 'SN-IPAD', gas: 'R32', carga: '1' });
  await I.page.click(CIRC(0, 'sim'));
  const med = await I.page.evaluate((s) => {
    const q = (sel) => document.querySelector(sel);
    const bt = q(`${s} button[data-fg="circuito"][data-v="sim"]`).getBoundingClientRect();
    const campos = Array.from(document.querySelectorAll(`${s} .ri-eq-fg input, ${s} .ri-eq-fg select`)).map((x) => parseFloat(getComputedStyle(x).fontSize));
    const eq = q('#riEquip');
    return { alto: bt.height, campos, n: campos.length, sobra: eq.scrollWidth - eq.clientWidth };
  }, EQ(0));
  ok(med.alto >= 44, '8: no iPad os botões «Sim» e «Não» têm pelo menos 44 px de altura', med);
  ok(med.n >= 6 && med.campos.every((x) => x >= 16), '8: no iPad os campos do bloco têm 16 px', med);
  ok(med.sobra <= 1, '8: sem deslocação horizontal no painel', med);
  await I.page.emulateMedia({ media: 'print' });
  await I.page.evaluate(() => document.body.classList.add('a-imprimir-ri'));
  ok(await I.page.isHidden('#riEquip'), '8: ao imprimir o painel dos equipamentos (e o bloco dos gases) não aparece');
  const folha = () => I.page.$eval('#riPg .ri-sheet', (x) => { const b = x.getBoundingClientRect(); return [b.width, b.height].map((v) => Math.round(v)).join('x'); });
  const comDados = await folha();
  await I.page.evaluate(() => document.body.classList.remove('a-imprimir-ri'));
  await I.page.emulateMedia({ media: 'screen' });
  await I.page.click(CIRC(0, 'nao'));
  await I.page.emulateMedia({ media: 'print' });
  await I.page.evaluate(() => document.body.classList.add('a-imprimir-ri'));
  const semDados = await folha();
  ok(comDados === semDados && !/^0x|x0$/.test(comDados), '8: a folha impressa tem o mesmo tamanho com e sem dados do circuito', { comDados, semDados });
  await I.page.evaluate(() => document.body.classList.remove('a-imprimir-ri'));

  await espera(200);
  ok(E.ctx.erros.length === 0 && I.ctx.erros.length === 0 && T.ctx.erros.length === 0 && B.ctx.erros.length === 0, 'sem erros de JavaScript', [...E.ctx.erros, ...I.ctx.erros, ...T.ctx.erros, ...B.ctx.erros]);
  const consola = [...E.ctx.consola, ...I.ctx.consola, ...T.ctx.consola, ...B.ctx.consola].filter((m) => !/net::ERR_(INTERNET_DISCONNECTED|BLOCKED_BY_CLIENT|FAILED)/.test(m));
  ok(consola.length === 0, 'sem erros na consola além das falhas de rede provocadas', consola);
  await fim();
} catch (e) { await rebentou(e); }
