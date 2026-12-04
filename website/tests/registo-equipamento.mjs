/* Registo: ficha de equipamento criada a partir do relatório de intervenção (RI), tarefa 3.3 do plano.
   Chromium com o Supabase simulado por um Postgres local (website/tests/registo/), dados inventados.
   No RI do PED0002 (cliente «Cliente Fictício Beta», ainda sem ficha na base de dados):
   1. Um toque em «Criar ficha» cria o equipamento na ficha do cliente com marca, modelo, série e gás (e carga, local e
      data de instalação), ligado ao pedido e ao n.º do RI; a base de dados (tabela clientes, versão 1 depois do insert)
      tem-no, o aviso diz «Ficha criada» e o botão passa a «Atualizar ficha».
   2. A mesma série num segundo RI do mesmo cliente (escrita com minúsculas e espaços) atualiza em vez de duplicar:
      continua um só equipamento, com o modelo novo e duas intervenções (o histórico).
   3. «Desfazer» tira o equipamento criado; o que já lá estava fica.
   4. Sem n.º de série: avisa «Sem n.º de série: pode ficar repetido» e cria um equipamento novo de cada vez.
   5. A ficha do cliente lista os equipamentos (marca e modelo, série, gás) com a data da última intervenção.
   6. Sem rede: o toque fica na fila do aparelho (nada chega à base de dados) e grava-se quando a rede volta.
   7. Séries de enchimento («s/n», «S/N», «---», «n/d», «Sem número») não são séries: nunca juntam equipamentos, avisam
      «Sem n.º de série» na linha e no aviso, e dois equipamentos diferentes ficam os dois na ficha. Números curtos e
      divisões com número («01», «123», «int 1», «sala 1») também não (7d); «Ser. Nº 54321» e «n 54321» acham «54321».
   8. «Criar ficha» usa o cliente do pedido: mudar o campo Cliente do relatório não cria nenhuma ficha de cliente nova.
   9. O técnico também o faz (e fica o email dele como quem gravou).
   Sem erros de JavaScript.
   Uso: node website/tests/registo-equipamento.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED } from './registo/comum.mjs';

const CLI = 'cliente ficticio beta';
const ficha = async () => (await bd.json(`select versao, atualizado_por, dados from clientes where id = '${CLI}'`))[0] || null;
const equips = async () => ((await ficha()) || { dados: {} }).dados.equipamentos || [];
const fila = (page) => page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => /^registo-fila-clientes:/.test(x));
  return k ? JSON.parse(localStorage.getItem(k)) : [];
});
const toast = (page) => page.$eval('#toast', (x) => (x.hidden ? '' : x.innerText));

// Abre o RI do PED0002 (o botão «Relatório» do cartão) e espera pelo painel dos equipamentos.
async function abreRI(page, novo) {
  await page.goto(page.url().replace(/#.*$/, '') + '#p/' + PED(2));
  await page.waitForSelector('#sheetWrap button:has-text("Mudar ação")');
  await page.click(novo ? '#sheetWrap button:text-is("Novo relatório")' : '#sheetWrap button:text-is("Relatório")');
  await page.waitForSelector('#riEquip:not([hidden])');
}
// Escreve uma linha de equipamento (a linha n, a partir de 0; junta-a se ainda não existe).
async function linha(page, n, v) {
  while ((await page.$$('#riEquip .ri-eq')).length <= n) await page.click('#riEqMais');
  for (const [campo, valor] of Object.entries(v)) await page.fill(`#riEquip .ri-eq:nth-of-type(${n + 1}) [data-eq="${campo}"]`, valor);
}
const botao = (n) => `#riEquip .ri-eq:nth-of-type(${n + 1}) .ri-eq-ficha`;
// «Tirar da lista» passou para o menu «⋯» da linha (no iPad, só a ação principal fica à vista).
async function tiraDaLista(page, n) {
  const antes = (await page.$$('#riEquip .ri-eq')).length;
  await page.click(`#riEquip .ri-eq:nth-of-type(${n + 1}) .ri-eq-ac .mais-b`);
  await page.click('[role=menuitem]:text-is("Tirar da lista")');
  await page.waitForFunction((k) => document.querySelectorAll('#riEquip .ri-eq').length === k, antes - 1, { timeout: 5000 });
}
async function guardaEFecha(page) {
  await page.click('#riGuardar');
  await page.waitForFunction(() => /Guardado a/.test(document.getElementById('riBarEstado').textContent), null, { timeout: 8000 });
  await page.click('#riFechar');
  await page.waitForSelector('#riWrap', { state: 'hidden' });
}

try {
  await prepara('registo-equipamento');
  const ctx = await aparelho();
  const page = await abre(ctx, '#p/' + PED(2));
  await entra(page, CONTAS.escritorio);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await page.waitForSelector('#sheetWrap button:has-text("Mudar ação")');
  await page.waitForLoadState('networkidle');
  page.on('dialog', (d) => d.accept());

  // 1. Um toque cria a ficha.
  await abreRI(page, false);
  ok(await page.$('#riEquip') !== null, '1: o RI tem o painel dos equipamentos');
  await linha(page, 0, { marca: 'Daikin', modelo: 'FTXM25R', serie: 'SN-0001-AB', gas: 'R32', carga: '0,75', local: 'Sala', instaladoEm: '2024-05-10' });
  ok((await page.textContent(botao(0))).trim() === 'Criar ficha', '1: o botão diz «Criar ficha»', await page.textContent(botao(0)));
  ok((await ficha()) === null, '1: antes do toque o cliente ainda não tem ficha na base de dados');
  await page.click(botao(0));
  let e = await ateQue(async () => { const x = await equips(); return x.length ? x : null; }) || [];
  ok(e.length === 1, '1: um toque cria um equipamento na ficha do cliente', e);
  const a = e[0] || {};
  ok(a.marca === 'Daikin' && a.modelo === 'FTXM25R' && a.serie === 'SN-0001-AB' && a.gas === 'R32', '1: com marca, modelo, série e gás', a);
  ok(a.carga === '0,75' && a.local === 'Sala' && a.instaladoEm === '2024-05-10', '1: e carga, local e data de instalação', a);
  ok(a.pedido === PED(2) && Array.isArray(a.intervencoes) && a.intervencoes.length === 1 && a.intervencoes[0].pedido === PED(2) && a.intervencoes[0].riId, '1: ligado ao pedido e ao RI', a);
  ok(/Ficha criada/.test(await toast(page)), '1: o aviso diz «Ficha criada»', await toast(page));
  ok(/Desfazer/.test(await toast(page)), '1: o aviso tem «Desfazer»');
  ok((await page.textContent(botao(0))).trim() === 'Atualizar ficha', '1: o botão passa a «Atualizar ficha»', await page.textContent(botao(0)));
  ok((await ficha()).atualizado_por === CONTAS.escritorio.email, '1: gravado com o email do escritório');
  // Atualizar a mesma linha não duplica.
  await page.fill('#riEquip .ri-eq:nth-of-type(1) [data-eq="local"]', 'Quarto');
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x[0] && x[0].local === 'Quarto' ? x : null; }) || await equips();
  ok(e.length === 1 && e[0].local === 'Quarto' && e[0].intervencoes.length === 1, '1: tocar outra vez na mesma linha atualiza (um equipamento, uma intervenção)', e);
  await guardaEFecha(page);

  // 2. A mesma série noutro RI atualiza.
  await abreRI(page, true);
  await linha(page, 0, { marca: 'Daikin', modelo: 'FTXM25R-2', serie: ' sn 0001-ab ', gas: 'R32' });
  ok((await page.textContent(botao(0))).trim() === 'Atualizar ficha', '2: com a mesma série (minúsculas e espaços) o botão diz «Atualizar ficha»', await page.textContent(botao(0)));
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x[0] && x[0].modelo === 'FTXM25R-2' ? x : null; }) || await equips();
  ok(e.length === 1, '2: a mesma série não duplica', e.length);
  ok(e[0] && e[0].modelo === 'FTXM25R-2' && e[0].marca === 'Daikin' && e[0].local === 'Quarto', '2: atualiza o modelo e mantém o resto', e[0]);
  ok(e[0] && e[0].intervencoes.length === 2, '2: guarda o histórico das duas intervenções', e[0] && e[0].intervencoes);
  ok(/Ficha atualizada/.test(await toast(page)), '2: o aviso diz «Ficha atualizada»', await toast(page));

  // 3. Desfazer.
  await linha(page, 1, { marca: 'Mitsubishi', modelo: 'MSZ-AP25', serie: 'SN-0002', gas: 'R32' });
  await page.click(botao(1));
  e = await ateQue(async () => { const x = await equips(); return x.length === 2 ? x : null; }) || await equips();
  ok(e.length === 2, '3: segundo equipamento criado', e.length);
  await page.click('#toast button:has-text("Desfazer")');
  e = await ateQue(async () => { const x = await equips(); return x.length === 1 ? x : null; }) || await equips();
  ok(e.length === 1 && e[0].serie === 'SN-0001-AB', '3: «Desfazer» tira o equipamento criado e fica o que lá estava', e);
  ok((await page.textContent(botao(1))).trim() === 'Criar ficha', '3: o botão volta a «Criar ficha»', await page.textContent(botao(1)));

  // 4. Sem série.
  await linha(page, 2, { marca: 'Midea', modelo: 'Xtreme', gas: 'R32' });
  ok(/Sem n\.º de série: pode ficar repetido/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(3)', (x) => x.innerText)), '4: a linha sem série avisa que pode ficar repetido');
  await page.click(botao(2));
  e = await ateQue(async () => { const x = await equips(); return x.length === 2 ? x : null; }) || await equips();
  ok(e.length === 2 && e[1].marca === 'Midea', '4: sem série cria o equipamento', e);
  ok(/Sem n\.º de série: pode ficar repetido/.test(await toast(page)), '4: o aviso diz «Sem n.º de série: pode ficar repetido»', await toast(page));
  await guardaEFecha(page);
  await abreRI(page, true);
  await linha(page, 0, { marca: 'Midea', modelo: 'Xtreme', gas: 'R32' });
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x.length === 3 ? x : null; }) || await equips();
  ok(e.length === 3, '4: sem série, outro RI cria um equipamento novo (pode ficar repetido)', e.length);
  await guardaEFecha(page);

  // 5. A ficha do cliente lista-os.
  await page.click('#sheetWrap #sheetSub button.lk');
  await page.waitForSelector('#sheetWrap h3:has-text("Equipamentos instalados")');
  const tabela = await page.$eval('#sheetWrap .block:has(h3:text-is("Equipamentos instalados")) table', (t) => t.innerText);
  ok(/Daikin FTXM25R-2/.test(tabela) && /SN-0001-AB/.test(tabela) && /R32/.test(tabela), '5: a ficha lista marca e modelo, série e gás', tabela);
  ok(/Midea Xtreme/.test(tabela), '5: e os sem série', tabela);
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Lisbon' });
  const [aa, mm, dd] = hoje.split('-');
  ok(tabela.includes(`${dd}/${mm}/${aa.slice(2)}`), '5: com a data da última intervenção', tabela);
  const kpi = await page.$eval('#sheetWrap .kpis', (x) => x.innerText);
  ok(/Equipamentos\s*3/i.test(kpi.replace(/\n/g, ' ')), '5: o cartão «Equipamentos» conta 3', kpi);
  await page.click('#btnClose');

  // 6. Sem rede.
  await abreRI(page, true);
  const antes = (await equips()).length, v0 = (await ficha()).versao;
  await ctx.setOffline(true);
  await espera(200);
  await linha(page, 0, { marca: 'Samsung', modelo: 'Wind-Free', serie: 'SN-OFF-1', gas: 'R32' });
  await page.click(botao(0));
  await page.waitForFunction(() => /Sem rede/.test(document.getElementById('toast').innerText), null, { timeout: 5000 }).catch(() => {});
  ok(/Sem rede/.test(await toast(page)), '6: sem rede o aviso diz que fica neste aparelho', await toast(page));
  const f = await fila(page);
  ok(f.length === 1 && f[0].k === CLI && f[0].patch.equipamentos.some((x) => x.serie === 'SN-OFF-1'), '6: a fila do aparelho tem o equipamento', f);
  ok((await equips()).length === antes && (await ficha()).versao === v0, '6: nada chegou à base de dados', [(await equips()).length, (await ficha()).versao]);
  ok((await page.textContent(botao(0))).trim() === 'Atualizar ficha', '6: o botão já diz «Atualizar ficha»');
  await ctx.setOffline(false);
  e = await ateQue(async () => { const x = await equips(); return x.some((y) => y.serie === 'SN-OFF-1') ? x : null; }, 12000) || await equips();
  ok(e.length === antes + 1 && e.some((y) => y.serie === 'SN-OFF-1'), '6: com a rede de volta grava-se', e.map((y) => y.serie));
  const f2 = await ateQue(async () => ((await fila(page)).length === 0 ? [] : null), 6000) || await fila(page);
  ok(f2.length === 0, '6: a fila fica vazia', f2.length);
  await guardaEFecha(page).catch(() => {});

  // 7. Séries de enchimento («s/n», «S/N», «---») não são séries: nunca juntam equipamentos e avisam.
  await abreRI(page, true);
  const n8 = (await equips()).length;
  await linha(page, 0, { marca: 'Daikin', modelo: 'Sala-1', serie: 's/n', local: 'Sala' });
  ok(/Sem n\.º de série: pode ficar repetido/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(1)', (x) => x.innerText)), '7: «s/n» avisa que não há n.º de série');
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8 + 1 ? x : null; }) || await equips();
  ok(e.length === n8 + 1 && e.some((y) => y.modelo === 'Sala-1'), '7: «s/n» cria o equipamento', e.map((y) => y.modelo));
  ok(/Sem n\.º de série: pode ficar repetido/.test(await toast(page)), '7: o aviso do toque também diz que não há n.º de série', await toast(page));
  await linha(page, 1, { marca: 'Mitsubishi', modelo: 'Quarto-2', serie: 'S/N', local: 'Quarto' });
  ok((await page.textContent(botao(1))).trim() === 'Criar ficha', '7: «S/N» noutra linha não acha o equipamento de «s/n» (continua «Criar ficha»)', await page.textContent(botao(1)));
  await page.click(botao(1));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8 + 2 ? x : null; }) || await equips();
  ok(e.length === n8 + 2 && e.some((y) => y.modelo === 'Sala-1') && e.some((y) => y.modelo === 'Quarto-2'), '7: dois equipamentos diferentes com «s/n» ficam separados, nenhum se perde', e.map((y) => y.modelo));
  for (const [i, ph] of ['---', '- - -', 'n/d', 'Sem número', 'N/A'].entries()) {
    await linha(page, 2, { marca: 'Gree', modelo: 'P' + i, serie: ph });
    ok(/Sem n\.º de série/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(3)', (x) => x.innerText)), `7: «${ph}» avisa que não há n.º de série`);
    ok((await page.textContent(botao(2))).trim() === 'Criar ficha', `7: «${ph}» nunca acha um equipamento (continua «Criar ficha»)`, await page.textContent(botao(2)));
  }
  await page.click(botao(2));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8 + 3 ? x : null; }) || await equips();
  ok(e.length === n8 + 3 && /Sem n\.º de série/.test(await toast(page)), '7: «Sem número» cria um equipamento novo e o aviso do toque diz que não há n.º de série', [e.length, await toast(page)]);
  await guardaEFecha(page);

  // 7b. Outras escritas comuns de «sem série» (a regra não pode depender de uma lista): nenhuma é série, e duas
  // unidades com o mesmo enchimento ficam as duas na ficha.
  const ENCHIMENTOS = ['sem nº', 'sem n.º', 'Sem Nº', 's/ número', 's/número', 's/ série', 'sem nr', 'sem n/s', 'não tem nº', 'n.º s/n', 'sem chapa', 'sem etiqueta', 'não sei', 'apagado', 'ñ tem', 'sem série visível'];
  await abreRI(page, true);
  for (const [i, ph] of ENCHIMENTOS.entries()) {
    await linha(page, 0, { marca: 'Fujitsu', modelo: 'E' + i, serie: ph });
    ok(/Sem n\.º de série/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(1)', (x) => x.innerText)), `7b: «${ph}» avisa que não há n.º de série`);
  }
  const n8b = (await equips()).length;
  await linha(page, 0, { marca: 'Daikin', modelo: 'Sala-3', serie: 'sem nº', local: 'Sala' });
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8b + 1 ? x : null; }) || await equips();
  await linha(page, 1, { marca: 'Mitsubishi', modelo: 'Quarto-4', serie: 'sem nº', local: 'Quarto' });
  ok((await page.textContent(botao(1))).trim() === 'Criar ficha', '7b: «sem nº» noutra linha não acha o equipamento anterior (continua «Criar ficha»)', await page.textContent(botao(1)));
  await page.click(botao(1));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8b + 2 ? x : null; }) || await equips();
  ok(e.length === n8b + 2 && e.some((y) => y.modelo === 'Sala-3') && e.some((y) => y.modelo === 'Quarto-4'), '7b: duas unidades com «sem nº» ficam as duas na ficha, nenhuma se perde', e.map((y) => y.modelo));
  await guardaEFecha(page);

  // 7c. Enchimento com um número à frente («s/n 1», «sem nº 2», «S/N 2019») também não é série; a mesma série com
  // outra marca é outro equipamento (fica à parte, nunca escreve por cima); «S/N: 54321» e «54321» são a mesma série.
  await abreRI(page, true);
  for (const [i, ph] of ['s/n 1', 'S/N 2', 'sem nº 2', 'sem série 2024', 'n/d 1', 'S/N 2019', 'nao tem 1', 'n.º 3'].entries()) {
    await linha(page, 0, { marca: 'Fujitsu', modelo: 'C' + i, serie: ph });
    ok(/Sem n\.º de série/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(1)', (x) => x.innerText)), `7c: «${ph}» avisa que não há n.º de série`);
  }
  const n8c = (await equips()).length;
  await linha(page, 0, { marca: 'Daikin', modelo: 'Sala-5', serie: 's/n 1', local: 'Sala' });
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8c + 1 ? x : null; }) || await equips();
  await linha(page, 1, { marca: 'Mitsubishi', modelo: 'Quarto-6', serie: 's/n 1', local: 'Quarto' });
  ok((await page.textContent(botao(1))).trim() === 'Criar ficha', '7c: «s/n 1» noutra linha não acha o equipamento anterior (continua «Criar ficha»)', await page.textContent(botao(1)));
  await page.click(botao(1));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8c + 2 ? x : null; }) || await equips();
  ok(e.length === n8c + 2 && e.some((y) => y.marca === 'Daikin' && y.modelo === 'Sala-5' && y.local === 'Sala') && e.some((y) => y.modelo === 'Quarto-6'), '7c: duas unidades com «s/n 1» ficam as duas na ficha, a primeira fica como estava', e.map((y) => [y.marca, y.modelo, y.local]));
  await linha(page, 2, { marca: 'LG', modelo: 'Escritorio', serie: 'XYZ98765' });
  await page.click(botao(2));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8c + 3 ? x : null; }) || await equips();
  await linha(page, 3, { marca: 'Samsung', modelo: 'Cozinha', serie: 'xyz-98765' });
  ok((await page.textContent(botao(3))).trim() === 'Criar ficha', '7c: a mesma série com outra marca não acha o equipamento (continua «Criar ficha»)', await page.textContent(botao(3)));
  ok(/outra marca/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(4)', (x) => x.innerText)), '7c: a linha avisa que a série já está noutro equipamento de outra marca', await page.$eval('#riEquip .ri-eq:nth-of-type(4)', (x) => x.innerText));
  await page.click(botao(3));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8c + 4 ? x : null; }) || await equips();
  ok(e.length === n8c + 4 && e.some((y) => y.marca === 'LG' && y.modelo === 'Escritorio') && e.some((y) => y.marca === 'Samsung'), '7c: a mesma série com outra marca fica à parte, a LG não se perde', e.map((y) => [y.marca, y.serie]));
  ok(/outra marca/.test(await toast(page)), '7c: o aviso do toque também o diz', await toast(page));
  await linha(page, 4, { marca: 'Toshiba', modelo: 'Hall', serie: 'S/N: 54321' });
  await page.click(botao(4));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8c + 5 ? x : null; }) || await equips();
  await linha(page, 5, { marca: 'Toshiba', modelo: 'Hall', serie: '54321' });
  ok((await page.textContent(botao(5))).trim() === 'Atualizar ficha', '7c: «54321» acha o equipamento guardado com «S/N: 54321»', await page.textContent(botao(5)));
  // Uma série só com letras não conta: sem marca nem modelo o botão não aparece e a linha diz porquê.
  await linha(page, 6, { serie: 'ABCDEF' });
  ok(await page.$eval(botao(6), (b) => b.hidden), '7c: só com uma série sem algarismos não há botão');
  ok(/não é um n\.º de série/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(7)', (x) => x.innerText)), '7c: e a linha diz que isso não é um n.º de série', await page.$eval('#riEquip .ri-eq:nth-of-type(7)', (x) => x.innerText));
  await tiraDaLista(page, 6);
  await guardaEFecha(page);

  // 7d. Um número curto sem rótulo («01», «12», «123») e uma divisão com número («int 1», «sala 1», «u1») também são
  // contagens e não séries: duas Daikin com «01» ficam as duas na ficha e a primeira não perde o modelo nem o sítio.
  // «Ser. Nº 54321» e «n 54321» acham «S/N: 54321», e a mesma marca escrita de outra forma («TOSHIBA Europe») também.
  await abreRI(page, true);
  for (const ph of ['01', '12', '123', '1234', 'int 1', 'ext 2', 'sala 1', 'quarto 2', 'u1', 's/n sala 1']) {
    await linha(page, 0, { marca: 'Fujitsu', modelo: 'D', serie: ph });
    ok(/Sem n\.º de série/.test(await page.$eval('#riEquip .ri-eq:nth-of-type(1)', (x) => x.innerText)), `7d: «${ph}» avisa que não há n.º de série`, await page.$eval('#riEquip .ri-eq:nth-of-type(1)', (x) => x.innerText));
  }
  const n8d = (await equips()).length;
  await linha(page, 0, { marca: 'Daikin', modelo: 'Sala-7', serie: '01', local: 'Sala' });
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8d + 1 ? x : null; }) || await equips();
  await linha(page, 1, { marca: 'Daikin', modelo: 'Quarto-8', serie: '01', local: 'Quarto' });
  ok((await page.textContent(botao(1))).trim() === 'Criar ficha', '7d: outra Daikin com «01» não acha a primeira (continua «Criar ficha»)', await page.textContent(botao(1)));
  await page.click(botao(1));
  e = await ateQue(async () => { const x = await equips(); return x.length === n8d + 2 ? x : null; }) || await equips();
  ok(e.length === n8d + 2 && e.some((y) => y.marca === 'Daikin' && y.modelo === 'Sala-7' && y.local === 'Sala') && e.some((y) => y.modelo === 'Quarto-8'), '7d: duas Daikin com «01» ficam as duas na ficha, a primeira fica como estava', e.map((y) => [y.marca, y.modelo, y.serie, y.local]));
  // Só a série «s/n 1» (tem algarismos, mas não é série): a linha não diz que faltam algarismos.
  await linha(page, 2, { serie: 's/n 1' });
  const txt7d = await page.$eval('#riEquip .ri-eq:nth-of-type(3)', (x) => x.innerText);
  ok(/não é um n\.º de série/.test(txt7d) && !/algarismos/.test(txt7d), '7d: «s/n 1» sozinho diz que não é um n.º de série, sem falar em algarismos', txt7d);
  for (const ph of ['Ser. Nº 54321', 'n 54321']) {
    await linha(page, 2, { marca: 'Toshiba', modelo: 'Hall', serie: ph });
    ok((await page.textContent(botao(2))).trim() === 'Atualizar ficha', `7d: «${ph}» acha o equipamento guardado com «S/N: 54321»`, await page.textContent(botao(2)));
  }
  await linha(page, 2, { marca: 'TOSHIBA Europe', modelo: 'Hall', serie: '54321' });
  const txt7e = await page.$eval('#riEquip .ri-eq:nth-of-type(3)', (x) => x.innerText);
  ok((await page.textContent(botao(2))).trim() === 'Atualizar ficha' && !/outra marca/.test(txt7e), '7d: «TOSHIBA Europe» é a mesma marca que «Toshiba» (acha o equipamento, sem aviso de outra marca)', [await page.textContent(botao(2)), txt7e]);
  await tiraDaLista(page, 2);
  await guardaEFecha(page);

  // 8. «Criar ficha» usa o cliente do pedido, nunca o campo Cliente do relatório (texto livre).
  const clientesAntes = (await bd.json(`select id from clientes order by id`)).map((x) => x.id);
  await abreRI(page, true);
  await page.fill('input[aria-label="Cliente"]', 'Cliente Fictício Beta - Loja 2');
  const n9 = (await equips()).length;
  await linha(page, 0, { marca: 'Daikin', modelo: 'FTXM35', serie: 'B-9', gas: 'R32' });
  ok((await page.textContent(botao(0))).trim() === 'Criar ficha', '8: com o Cliente do relatório mudado o botão continua a olhar para a ficha do pedido', await page.textContent(botao(0)));
  await page.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x.length === n9 + 1 ? x : null; }) || await equips();
  ok(e.length === n9 + 1 && e.some((y) => y.serie === 'B-9'), '8: o equipamento vai para a ficha do cliente do pedido', e.map((y) => y.serie));
  const clientesDepois = (await bd.json(`select id from clientes order by id`)).map((x) => x.id);
  ok(JSON.stringify(clientesDepois) === JSON.stringify(clientesAntes), '8: não nasce nenhuma ficha de cliente com o texto do campo Cliente do relatório', clientesDepois);
  await guardaEFecha(page);

  // 9. O técnico.
  const ct = await aparelho();
  const pt = await abre(ct, '#p/' + PED(2));
  await entra(pt, CONTAS.tecnico);
  await pt.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome);
  await pt.waitForSelector('#sheetWrap button:text-is("Novo relatório"), #sheetWrap button:text-is("Relatório")');
  await pt.waitForLoadState('networkidle');
  pt.on('dialog', (d) => d.accept());
  await pt.click('#sheetWrap button:text-is("Novo relatório"), #sheetWrap button:text-is("Relatório")');
  await pt.waitForSelector('#riEquip:not([hidden])');
  const n0 = (await equips()).length;
  await linha(pt, 0, { marca: 'Gree', modelo: 'Pular', serie: 'SN-TEC-1', gas: 'R32' });
  await pt.click(botao(0));
  e = await ateQue(async () => { const x = await equips(); return x.length === n0 + 1 ? x : null; }) || await equips();
  ok(e.length === n0 + 1 && e.some((y) => y.serie === 'SN-TEC-1' && y.marca === 'Gree'), '9: o técnico cria a ficha do equipamento', e.map((y) => y.serie));
  ok((await ficha()).atualizado_por === CONTAS.tecnico.email, '9: gravado com o email do técnico', (await ficha()).atualizado_por);

  await espera(200);
  ok(ctx.erros.length === 0 && ct.erros.length === 0, 'sem erros de JavaScript', [...ctx.erros, ...ct.erros]);
  const consola = [...ctx.consola, ...ct.consola].filter((m) => !/net::ERR_(INTERNET_DISCONNECTED|BLOCKED_BY_CLIENT|FAILED)/.test(m));
  ok(consola.length === 0, 'sem erros na consola além das falhas de rede provocadas', consola);
  await fim();
} catch (e) { await rebentou(e); }
