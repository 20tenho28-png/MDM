/* Registo: encontrar um pedido e abri-lo sem largar o teclado (Bloco 1 do plano de 09/12/2026). Prioridade ao
   computador (1366x800); o tablet e o telemóvel não podem piorar. Dados inventados: os seis pedidos da semente e uma
   ficha de cliente acrescentada aqui (NIF, email e morada do Cliente Fictício Gama).
   1. Pesquisa global no computador: «Procurar» à vista no topo em todos os ecrãs; «/» (fora de um campo) e Ctrl+K
      abrem o diálogo que já existia no tablet.
   2. Pesquisa por palavras, na lista (#q) e no diálogo: todas as palavras têm de aparecer, por qualquer ordem;
      «PED3», «PED 0003», «ped3», «ORC1» encontram PED0003 e ORC0001 (zeros e ano opcionais); código postal sem traço;
      telefone com espaços; descrição, nome do contacto, fatura, NIF, email e morada da ficha. O técnico não encontra
      pela fatura nem vê euros.
   3. Teclado: Enter abre o único resultado ou o realçado; as setas andam nos resultados; Esc limpa a pesquisa; ao fechar
      a ficha o foco volta à pesquisa ou à linha; abrir a página já em #gerir no computador põe o foco na pesquisa
      (no tablet não, para não abrir o teclado).
   4. A célula do cliente abre a ficha em qualquer sítio; as outras células continuam a editar; o campo diz o que se
      pode escrever.
   5. A linha (e o resultado do diálogo) diz porque foi encontrada quando o campo não está à vista; os pedidos fechados
      que o filtro esconde são anunciados, com atalho, também quando há abertos na lista.
   6. Clicar no cabeçalho ordena (outra vez inverte), com seta e aria-sort; o menu da coluna mantém-se; a ordem fica
      guardada por conta.
   R. Achados da revisão do bloco (as verificações «R:»): escrever um telefone aos poucos não esvazia a lista (vale
      também o texto inteiro dentro de um campo, como antes; um número curto só é «número inteiro» ao lado de outras
      palavras); Ctrl+K e «/» não abrem nada por trás da confirmação da agenda nem da folha de obra, fecham menus e
      editores, e com o diálogo aberto ficam na página; a linha realçada fica sempre à vista e a página não desliza;
      Enter abre o único resultado com o grupo fechado; o foco volta ao atalho dos fechados e ao cartão do Hoje; ordenar
      pelo teclado mantém o foco e só um cabeçalho é paragem do Tab; o motivo mostra o bocado do campo que acertou;
      escolher um cliente no «Procurar» com a ficha por guardar pergunta primeiro; as setas chegam a «Ver todos».
   Uso: node website/tests/registo-encontrar.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, bd, CONTAS, PED, ANO, maisDaFicha } from './registo/comum.mjs';

const TRAV = /[\u2013\u2014]/;
const GAMA = 'Cliente Fictício Gama';

async function entrar(conta, disp = {}, hash = '') {
  const ctx = await aparelho({ largura: 1366, altura: 800, ...disp });
  const page = await abre(ctx, hash);
  page.setDefaultTimeout(8000);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  await espera(400);
  return { ctx, page };
}
const vai = async (page, v) => { await page.evaluate((h) => { location.hash = '#' + h; }, v); await espera(350); };
// Os nomes das linhas da tabela, pela ordem em que se veem.
const nomes = (page) => page.$$eval('#tabela tr.tb-r', (trs) => trs.filter((t) => t.offsetParent).map((t) => t.querySelector('.tb-cli button:not(.tb-folha)').textContent));
const pesquisa = async (page, txt) => { await page.fill('#q', txt); await espera(380); return nomes(page); };
const fichaAberta = (page) => page.evaluate(() => (document.getElementById('sheetWrap').hidden ? null : location.hash.replace('#p/', '')));
const fechaFicha = async (page) => { await page.keyboard.press('Escape'); await espera(250); };
const foco = (page) => page.evaluate(() => { const a = document.activeElement; const l = a && a.closest ? a.closest('[data-id]') : null; return { id: a ? a.id : '', tag: a ? a.tagName : '', linha: l ? l.getAttribute('data-id') : null }; });
const procuraAberta = (page) => page.evaluate(() => !document.getElementById('procura').hidden);
const resProcura = async (page, txt) => { await page.fill('#procQ', txt); await espera(380); return page.$eval('#procRes', (b) => b.innerText); };
const porque = (page, id) => page.evaluate((i) => { const e = document.querySelector(`#tabela tr[data-id="${i}"] .tb-porque`); return e && e.offsetParent ? e.textContent : null; }, id);
const semSaltoHorizontal = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

try {
  await prepara('registo-encontrar');
  await bd.sql(`insert into public.clientes (id, dados) values ('cliente ficticio gama',
    '{"nome": "Cliente Fictício Gama", "telefone": "910 000 333", "nif": "509999990", "email": "gama@exemplo.invalid", "morada": "Travessa Inventada 9, 2000-123 Santarém", "tipo": "particular"}')`);

  const C = await entrar(CONTAS.chefe);
  const P = C.page;

  // ---------- 1. Pesquisa global no computador ----------
  for (const v of ['hoje', 'gerir', 'agenda', 'prazos']) {
    await vai(P, v);
    const b = await P.evaluate(() => { const e = document.getElementById('btnProcurar'), q = e.getBoundingClientRect(); return { vis: !!e.offsetParent, x: q.left, y: q.top, w: q.width, h: q.height, dentro: q.right <= window.innerWidth && q.bottom <= window.innerHeight && q.top >= 0, txt: e.textContent }; });
    ok(b.vis && b.dentro && b.w >= 80 && b.h >= 28, `1: «Procurar» à vista no topo no computador (${v})`, b);
  }
  await vai(P, 'hoje');
  await P.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await P.keyboard.press('/'); await espera(200);
  ok(await procuraAberta(P) && (await foco(P)).id === 'procQ', '1: «/» abre o diálogo «Procurar» no computador, com o foco no campo', await foco(P));
  await P.keyboard.press('Escape'); await espera(150);
  ok(!(await procuraAberta(P)), '1: Esc fecha o diálogo');
  await P.keyboard.press('Control+k'); await espera(200);
  ok(await procuraAberta(P) && (await foco(P)).id === 'procQ', '1: Ctrl+K abre o diálogo «Procurar»');
  await P.keyboard.press('Escape'); await espera(150);
  await P.click('#btnProcurar'); await espera(200);
  ok(await procuraAberta(P), '1: o botão «Procurar» abre o diálogo com o rato');
  await P.keyboard.press('Escape'); await espera(150);
  await P.click('#rail-gerir'); await espera(400);
  await P.fill('#q', ''); await P.focus('#q');
  await P.keyboard.type('a/b'); await espera(150);
  ok(!(await procuraAberta(P)) && await P.$eval('#q', (x) => x.value) === 'a/b', '1: dentro de um campo de texto, «/» escreve-se e não abre o diálogo');
  await P.keyboard.press('Control+k'); await espera(200);
  ok(await procuraAberta(P), '1: Ctrl+K abre o diálogo mesmo com o foco num campo');
  await P.keyboard.press('Escape'); await espera(150);
  await P.fill('#q', ''); await espera(300);

  // ---------- 2. Pesquisa por palavras ----------
  const so = (xs) => xs.length === 1 && xs[0] === GAMA;
  for (const t of ['Gama Cliente', 'cliente gama', 'PED3', 'PED 0003', 'ped3', 'ped 3', `PED3_${ANO}`, 'ORC1', 'orc 1', 'ORC0001', '1000003', '900 000 003', '900000003', '+351 900 000 003',
    'Rua Inventada 3', '1000-003', 'teste n.º 3', 'Contacto 3', '509999990', 'gama@exemplo', 'Santarém', '2000123', '910000333', 'gama 900000003', 'gama lisboa']) {
    const r = await pesquisa(P, t);
    ok(so(r), `2: a lista encontra só o pedido do Gama com «${t}»`, r);
  }
  let r = await pesquisa(P, 'FT 1/');
  ok(r.length === 1 && /Épsilon/.test(r[0]), '2: a lista encontra pela fatura («FT 1/»)', r);
  r = await pesquisa(P, 'ligar ao cliente');
  ok(r.length >= 4 && r.some((n) => /Alfa/.test(n)), '2: a próxima ação continua a ser procurada', r);
  r = await pesquisa(P, `0001_${ANO}`);
  ok(r.includes(GAMA), '2: o n.º do orçamento sem «ORC» continua a encontrar', r);
  r = await pesquisa(P, 'gama beta');
  ok(r.length === 0, '2: todas as palavras têm de aparecer no mesmo pedido («gama beta» não encontra nada)', r);
  r = await pesquisa(P, 'PED1');
  ok(r.length === 1 && /Alfa/.test(r[0]), '2: «PED1» é o PED0001 e não outro que tenha um 1', r);
  await P.fill('#q', ''); await espera(300);
  // O diálogo usa as mesmas regras.
  await P.keyboard.press('Control+k'); await espera(200);
  for (const t of ['Gama Cliente', 'PED3', 'ped 0003', 'ORC1', 'teste n.º 3', 'Contacto 3', '1000003', '900 000 003']) {
    const txt = await resProcura(P, t);
    ok(/Pedidos \(1\)/i.test(txt) && txt.includes(GAMA), `2: o diálogo encontra só o pedido do Gama com «${t}»`, txt.slice(0, 200));
  }
  ok(/Épsilon/.test(await resProcura(P, 'FT 1/')), '2: o diálogo encontra pela fatura');
  await P.keyboard.press('Escape'); await espera(150);

  // ---------- 3. Teclado ----------
  await P.focus('#q');
  await P.keyboard.type('gama');
  await P.keyboard.press('Enter'); await espera(300);
  ok(await fichaAberta(P) === PED(3), '3: Enter na pesquisa abre o único resultado (sem esperar)', await fichaAberta(P));
  await fechaFicha(P);
  ok((await foco(P)).id === 'q', '3: ao fechar a ficha o foco volta à pesquisa', await foco(P));
  await P.keyboard.press('Escape'); await espera(350);
  ok(await P.$eval('#q', (x) => x.value) === '' && (await nomes(P)).length === 5, '3: Esc na pesquisa limpa o texto e a lista volta inteira', await nomes(P));
  ok((await foco(P)).id === 'q', '3: depois de limpar, o foco continua na pesquisa');
  await P.keyboard.type('fict'); await espera(380);
  const ids = await P.$$eval('#tabela tr.tb-r', (trs) => trs.map((t) => t.getAttribute('data-id')));
  const realce = () => P.$$eval('#tabela tr.q-sel', (trs) => trs.map((t) => t.getAttribute('data-id')));
  ok((await realce()).length === 0, '3: sem setas, nenhuma linha realçada');
  await P.keyboard.press('ArrowDown');
  ok((await realce()).join() === ids[0], '3: seta para baixo realça a primeira linha', [await realce(), ids]);
  await P.keyboard.press('ArrowDown');
  ok((await realce()).join() === ids[1], '3: outra vez, a segunda');
  await P.keyboard.press('ArrowDown'); await P.keyboard.press('ArrowUp');
  ok((await realce()).join() === ids[1] && (await foco(P)).id === 'q', '3: seta para cima volta atrás e o foco fica na pesquisa', [await realce(), await foco(P)]);
  await P.keyboard.press('Enter'); await espera(300);
  ok(await fichaAberta(P) === ids[1], '3: Enter abre a linha realçada', [await fichaAberta(P), ids[1]]);
  await fechaFicha(P);
  ok((await foco(P)).id === 'q', '3: e o foco volta à pesquisa');
  await P.fill('#q', ''); await espera(350);
  // Aberta pelo nome na linha: o foco volta à linha.
  await P.click(`#tabela tr[data-id="${PED(2)}"] .tb-cli button:not(.tb-folha)`); await espera(300);
  ok(await fichaAberta(P) === PED(2), '3: o nome na linha abre a ficha');
  await fechaFicha(P);
  ok((await foco(P)).linha === PED(2), '3: ao fechar a ficha aberta pela linha, o foco volta a essa linha', await foco(P));
  // No diálogo.
  await vai(P, 'hoje');
  await P.keyboard.press('Control+k'); await espera(200);
  await P.keyboard.type('gama');
  await P.keyboard.press('Enter'); await espera(300);
  ok(await fichaAberta(P) === PED(3) && !(await procuraAberta(P)), '3: Enter no diálogo abre o único pedido encontrado', await fichaAberta(P));
  await fechaFicha(P);
  ok((await foco(P)).id === 'btnProcurar', '3: ao fechar a ficha aberta pelo diálogo, o foco volta ao «Procurar»', await foco(P));
  await P.keyboard.press('Control+k'); await espera(200);
  await P.keyboard.type('fict'); await espera(380);
  const linhasProc = await P.$$eval('#procRes .pr-l', (bs) => bs.map((b) => b.querySelector('b').textContent));
  await P.keyboard.press('ArrowDown'); await P.keyboard.press('ArrowDown');
  const selProc = await P.$$eval('#procRes .pr-l.pr-sel', (bs) => bs.map((b) => b.querySelector('b').textContent));
  ok(selProc.length === 1 && selProc[0] === linhasProc[1] && (await foco(P)).id === 'procQ', '3: as setas andam nos resultados do diálogo', [selProc, linhasProc]);
  await P.keyboard.press('Enter'); await espera(300);
  const tit = await P.$eval('#sheetTitle', (x) => x.textContent);
  ok(await fichaAberta(P) !== null && tit.includes(linhasProc[1]), '3: Enter abre o resultado realçado do diálogo', [tit, linhasProc[1]]);
  await fechaFicha(P);
  // Abrir a página já na lista.
  const P2 = await abre(C.ctx, '#gerir');
  await P2.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.chefe.nome);
  await P2.waitForSelector('#tabela tr.tb-r'); await espera(400);
  ok((await foco(P2)).id === 'q', '3: abrir a página já em #gerir no computador põe o foco na pesquisa', await foco(P2));
  await P2.close();

  // ---------- 4. Linha inteira e rótulo ----------
  await P.click('#rail-gerir'); await espera(400);
  const cel = await P.evaluate((id) => { const td = document.querySelector(`#tabela tr[data-id="${id}"] td.tb-cli`), q = td.getBoundingClientRect(), b = td.querySelector('button:not(.tb-folha)').getBoundingClientRect();
    return { x: q.right - 6, y: q.top + q.height / 2, fimNome: b.right, cursor: getComputedStyle(td).cursor }; }, PED(1));
  ok(cel.x > cel.fimNome + 4, '4: (preparação) o ponto do clique fica fora do texto do nome', cel);
  await P.mouse.click(cel.x, cel.y); await espera(300);
  ok(await fichaAberta(P) === PED(1), '4: clicar na célula do cliente, fora do nome, abre a ficha', await fichaAberta(P));
  ok(cel.cursor === 'pointer', '4: a célula do cliente mostra o cursor de clicar', cel.cursor);
  await fechaFicha(P);
  ok((await foco(P)).linha === PED(1), '4: ao fechar, o foco volta à linha', await foco(P));
  await P.click(`#tabela tr[data-id="${PED(1)}"] td.k-proximaAcao`); await espera(250);
  const ed = await P.evaluate(() => ({ ficha: !document.getElementById('sheetWrap').hidden, pop: (document.querySelector('.pop') || {}).innerText || '' }));
  ok(!ed.ficha && /Próxima ação/.test(ed.pop), '4: as outras células continuam a editar no sítio', ed);
  await P.keyboard.press('Escape'); await espera(150);
  await P.mouse.click(5, 400); await espera(150);
  const rot = await P.$eval('#q', (x) => ({ p: x.placeholder, a: x.getAttribute('aria-label') }));
  ok(/telefone/i.test(rot.p) && /morada/i.test(rot.p) && /n\.º/.test(rot.p) && /telefone/i.test(rot.a), '4: o campo diz o que se pode escrever (nome, telefone, morada ou n.º)', rot);

  // ---------- 5. Porque foi encontrado ----------
  await pesquisa(P, 'gama');
  ok(await porque(P, PED(3)) === null, '5: encontrado pelo nome (que está à vista), a linha não acrescenta nada', await porque(P, PED(3)));
  for (const [t, re] of [['900000003', /Telefone.*900 000 003/], ['Rua Inventada 3', /Morada.*Rua Inventada 3/], ['PED3', new RegExp('N\\.º do pedido.*' + PED(3))], ['ORC1', new RegExp('N\\.º do orçamento.*ORC0001_' + ANO)],
    ['509999990', /NIF.*509999990/], ['gama@exemplo', /Email.*gama@exemplo\.invalid/], ['Contacto 3', /Contacto.*Contacto 3/], ['1000003', /Morada.*1000-003/]]) {
    await pesquisa(P, t);
    const pq = await porque(P, PED(3));
    ok(pq !== null && re.test(pq), `5: com «${t}», a linha diz o campo e o valor que acertou`, pq);
  }
  await pesquisa(P, 'FT 1/');
  ok(/Fatura.*FT 1\//.test(await porque(P, PED(5)) || ''), '5: encontrado pela fatura, a linha diz a fatura (escritório)', await porque(P, PED(5)));
  const naVista = await P.evaluate((id) => { const e = document.querySelector(`#tabela tr[data-id="${id}"] .tb-porque`), q = e.getBoundingClientRect(), td = e.closest('td').getBoundingClientRect(); return q.width > 0 && q.bottom <= td.bottom + 0.5 && q.top >= td.top - 0.5; }, PED(5));
  ok(naVista, '5: o texto do porquê cabe dentro da célula');
  await P.fill('#q', ''); await espera(300);
  await P.keyboard.press('Control+k'); await espera(200);
  let tx = await resProcura(P, 'PED3');
  ok(tx.includes(PED(3)), '5: o diálogo mostra o n.º do pedido que se escreveu (mesmo havendo orçamento)', tx.slice(0, 200));
  tx = await resProcura(P, '900000003');
  ok(/Telefone.*900 000 003/.test(tx), '5: o diálogo diz o telefone que acertou', tx.slice(0, 200));
  await P.keyboard.press('Escape'); await espera(150);
  // Fechados que o filtro esconde: também quando a lista tem abertos.
  r = await pesquisa(P, 'fict');
  const vz = await P.locator('.vazio-fechados').locator('visible=true').allTextContents();
  ok(r.length === 5 && vz.length === 1 && /1 pedido fechado/.test(vz[0]) && /Zeta/.test(vz[0]), '5: com abertos na lista, diz que também há um fechado', [r.length, vz]);
  await P.locator('.vazio-fechados').locator('visible=true').first().click(); await espera(300);
  ok(await fichaAberta(P) === PED(6), '5: e o atalho abre-o', await fichaAberta(P));
  await fechaFicha(P);
  r = await pesquisa(P, 'zeta');
  const vz2 = await P.locator('.vazio-fechados').locator('visible=true').allTextContents();
  ok(r.length === 0 && vz2.length === 1 && /Zeta/.test(vz2[0]), '5: sem abertos, o aviso dos fechados continua (uma só vez)', vz2);
  await P.focus('#q'); await P.keyboard.press('Enter'); await espera(300);
  ok(await fichaAberta(P) === PED(6), '5: Enter abre o único pedido encontrado, mesmo fechado', await fichaAberta(P));
  await fechaFicha(P);
  await P.fill('#q', ''); await espera(300);

  // ---------- 6. Ordenar pelo cabeçalho ----------
  await P.selectOption('#tbAgrupar', 'nenhum'); await espera(300);
  const th = (col) => P.evaluate((c) => { const e = document.querySelector(`#tabela th[data-col="${c}"]`); return { sort: e.getAttribute('aria-sort'), seta: (e.querySelector('.tb-seta') || {}).textContent || '' }; }, col);
  const pt = (xs) => xs.slice().sort((a, b) => a.localeCompare(b, 'pt'));
  await P.click('#tabela th[data-col="cliente"] > span:first-child'); await espera(300);
  let ns = await nomes(P);
  ok(ns.join('|') === pt(ns).join('|') && ns.length === 5, '6: clicar em «Cliente» ordena de A a Z', ns);
  let t1 = await th('cliente');
  ok(t1.sort === 'ascending' && t1.seta !== '', '6: o cabeçalho fica com aria-sort e seta', t1);
  await P.click('#tabela th[data-col="cliente"] > span:first-child'); await espera(300);
  ns = await nomes(P);
  ok(ns.join('|') === pt(ns).reverse().join('|'), '6: clicar outra vez inverte', ns);
  const t2 = await th('cliente');
  ok(t2.sort === 'descending' && t2.seta !== '' && t2.seta !== t1.seta, '6: aria-sort e seta mudam', t2);
  ok((await th('dono')).sort !== 'ascending' && (await th('dono')).seta === '', '6: as outras colunas não ficam marcadas', await th('dono'));
  const chaves = await P.evaluate(() => Object.keys(localStorage).filter((k) => /orden/.test(k)));
  ok(chaves.length === 1 && chaves[0].includes(CONTAS.chefe.email.split("@")[0]), '6: a ordem fica guardada por conta', chaves);
  await P.reload();
  await P.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.chefe.nome);
  await P.waitForSelector('#tabela tr.tb-r'); await espera(400);
  ns = await nomes(P);
  ok((await th('cliente')).sort === 'descending' && ns.join('|') === pt(ns).reverse().join('|'), '6: depois de recarregar, a ordem escolhida mantém-se', [await th('cliente'), ns]);
  await P.click('#tabela th[data-col="valor"] > span:first-child'); await espera(300);
  ns = await nomes(P);
  ok(ns[0] === GAMA && /Delta/.test(ns[1]) && (await th('valor')).sort === 'ascending' && (await th('cliente')).seta === '', '6: «Valor» ordena pelos números, com os vazios no fim', ns);
  await P.click('#tabela th[data-col="dono"] .tb-hm'); await espera(200);
  const menu = await P.$eval('.pop', (x) => x.innerText);
  ok(/Agrupar por esta coluna/.test(menu) && /Esconder/.test(menu), '6: o menu da coluna mantém-se (agrupar, esconder)', menu);
  await P.keyboard.press('Escape'); await P.mouse.click(5, 400); await espera(150);
  await P.selectOption('#tbAgrupar', 'estado'); await espera(300);
  ok((await nomes(P)).length === 5 && (await th('valor')).sort === 'ascending', '6: com grupos, a ordem vale dentro de cada grupo e a tabela mantém as linhas');
  ok(await semSaltoHorizontal(P), 'computador: a página não ganha deslocamento horizontal');
  const visivel = await P.evaluate(() => document.querySelector('.topbar').innerText + ' ' + document.getElementById('v-gerir').innerText);
  ok(!TRAV.test(visivel), 'sem travessões no texto novo');

  // ---------- O técnico: nem fatura nem euros na pesquisa ----------
  const T = await entrar(CONTAS.tecnico, {}, '#gerir');
  r = await pesquisa(T.page, 'FT 1/');
  ok(!r.some((n) => /Épsilon/.test(n)), 'técnico: a lista não encontra pela fatura', r);
  r = await pesquisa(T.page, 'ORC1');
  let tt = await T.page.$eval('#v-gerir', (x) => document.getElementById('tabela').innerText + ' ' + document.getElementById('qMais').innerText);
  ok(r.includes(GAMA) && !/€/.test(tt) && !/Fatura:/.test(tt) && !/ORC\d/.test(tt) && !/N\.º do orçamento/.test(tt), 'técnico: a lista encontrada não mostra euros, fatura nem orçamento', tt.slice(0, 300));
  r = await pesquisa(T.page, '900000003');
  ok(r.length === 1 && r[0] === GAMA && /Telefone/.test(await porque(T.page, PED(3)) || ''), 'técnico: encontra pelo telefone e vê porquê', r);
  await T.page.fill('#q', ''); await espera(300);
  await T.page.keyboard.press('Control+k'); await espera(200);
  tt = await resProcura(T.page, 'FT 1/');
  ok(!/Épsilon/.test(tt), 'técnico: o diálogo não encontra pela fatura', tt.slice(0, 200));
  tt = await resProcura(T.page, 'fict');
  ok(/Pedidos/i.test(tt) && !/€/.test(tt) && !/Fatura:/.test(tt) && !/ORC\d/.test(tt), 'técnico: os resultados do diálogo não mostram euros, fatura nem orçamento', tt.slice(0, 400));
  await T.page.keyboard.press('Escape'); await espera(150);
  await T.page.click('#tabela th[data-col="cliente"] > span:first-child'); await espera(300);
  ns = await nomes(T.page);
  ok(ns.join('|') === pt(ns).join('|') && ns.length > 1, 'técnico: também pode ordenar pelo cabeçalho', ns);

  // ---------- Tablet e telemóvel não pioram ----------
  const TB = await entrar(CONTAS.chefe, { largura: 1180, altura: 820, tatil: true }, '#gerir');
  const tb = await TB.page.evaluate(() => { const e = document.getElementById('btnProcurar'), q = e.getBoundingClientRect(), n = document.getElementById('btnNovoTab'); return { disp: document.documentElement.getAttribute('data-disp'), vis: !!e.offsetParent, h: q.height, novo: !!n.offsetParent, foco: document.activeElement ? document.activeElement.id : '' }; });
  ok(tb.disp === 'largo' && tb.vis && tb.h >= 44 && tb.novo, 'tablet: «Procurar» e «+ Novo» continuam no topo, com 44 px', tb);
  ok(tb.foco !== 'q', 'tablet: abrir em #gerir não põe o foco na pesquisa (não abre o teclado)', tb.foco);
  await TB.page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await TB.page.keyboard.press('/'); await espera(200);
  ok(await procuraAberta(TB.page), 'tablet: «/» continua a abrir o diálogo');
  tx = await resProcura(TB.page, 'Gama Cliente');
  ok(tx.includes(GAMA), 'tablet: o diálogo procura por palavras');
  await TB.page.keyboard.press('Escape'); await espera(150);
  ok(await semSaltoHorizontal(TB.page), 'tablet: sem deslocamento horizontal da página');
  const TL = await entrar(CONTAS.chefe, { largura: 390, altura: 800, tatil: true }, '#gerir');
  const tl = await TL.page.evaluate(() => ({ disp: document.documentElement.getAttribute('data-disp'), procurar: !!document.getElementById('btnProcurar').offsetParent, barra: document.querySelector('.topbar').getBoundingClientRect().height }));
  ok(!tl.procurar && tl.barra < 70, 'telemóvel: a barra de cima fica como estava, numa só linha (sem mais um botão)', tl);
  ok(tl.disp === 'telefone' && await semSaltoHorizontal(TL.page), 'telemóvel: sem deslocamento horizontal da página', tl);
  await TL.page.fill('#q', 'Gama Cliente'); await espera(400);
  const cart = await TL.page.$$eval('#lista .t-row', (xs) => xs.filter((x) => x.offsetParent).map((x) => x.querySelector('.t-nome').textContent));
  ok(cart.length === 1 && cart[0] === GAMA, 'telemóvel: a lista procura por palavras', cart);
  await TL.page.fill('#q', '900000003'); await espera(400);
  const pqTl = await TL.page.$$eval('#lista .t-row .tb-porque', (xs) => xs.filter((x) => x.offsetParent).map((x) => x.textContent));
  ok(pqTl.length === 1 && /Telefone.*900 000 003/.test(pqTl[0]), 'telemóvel: a linha diz porque foi encontrada', pqTl);

  // ---------- Achados da revisão do Bloco 1 (dados inventados acrescentados só aqui) ----------
  // Um pedido com o telefone guardado sem espaços e com a morada e a descrição compridas; 60 pedidos com o mesmo nome.
  const OMI = 'Cliente Inventado Ómicron', P50 = `PED0050_${ANO}`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${P50}', dados || jsonb_build_object('cliente', '${OMI}', 'contacto', '912345678', 'contactoNome', '',
      'localidade', 'Urbanizacao Imaginada das Quintas do Sol Nascente, Lote 14, Bloco B, 5.o Esquerdo, 2000-456 Santarém',
      'descricao', 'Quer trocar a unidade exterior da sala, que faz barulho desde o inverno passado; a entrada da garagem fica nas traseiras do predio e convem falar com o porteiro Zeferino'),
      1, now(), atualizado_por from public.pedidos where id = '${PED(1)}'`);
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select 'PED' || lpad((100 + n)::text, 4, '0') || '_${ANO}', dados || jsonb_build_object('cliente', 'Muitos Inventado ' || n, 'contacto', '', 'contactoNome', '',
      'localidade', 'Avenida Imaginada', 'descricao', 'Linha imaginada'), 1, now(), atualizado_por from public.pedidos, generate_series(1, 60) n where id = '${PED(2)}'`);
  const K = await entrar(CONTAS.chefe, {}, '#gerir');
  const Q = K.page;
  await Q.waitForSelector(`#tabela tr[data-id="${P50}"]`);
  const dialogos = []; let aceitar = false;
  Q.on('dialog', (d) => { dialogos.push(d.message()); (aceitar ? d.accept() : d.dismiss()).catch(() => {}); });
  const soOmi = (xs) => xs.length === 1 && xs[0] === OMI;
  // Entre blocos: fecha o que tiver ficado aberto, para uma falha num bloco não esconder as dos seguintes.
  const arruma = async () => {
    for (let i = 0; i < 4; i++) {
      const ab = await Q.evaluate(() => ({ proc: !document.getElementById('procura').hidden, pop: !!document.querySelector('.pop'), ficha: !document.getElementById('sheetWrap').hidden, folha: !document.getElementById('folhaWrap').hidden }));
      if (!ab.proc && !ab.pop && !ab.ficha && !ab.folha) break;
      aceitar = true; await Q.keyboard.press('Escape'); await espera(250); aceitar = false;
    }
    dialogos.length = 0;
  };

  // Números: escrever um telefone aos poucos não esvazia a lista, e o que a pesquisa antiga encontrava continua a encontrar-se.
  for (const t of ['900', '900 0', '900 00', '900 000', '900 000 0']) {
    r = await pesquisa(Q, t);
    ok(r.length === 5 && r.includes(GAMA), `R: «${t}» (um telefone a meio) mostra os 5 pedidos em aberto com esse telefone`, r);
  }
  for (const t of ['9', '91', '912', '9123', '912 3', '912 34', '912 345', '912345678']) {
    r = await pesquisa(Q, t);
    ok(r.includes(OMI) && (t.length < 3 || soOmi(r)), `R: «${t}» encontra o telefone guardado sem espaços`, r.slice(0, 8));
  }
  ok(/Telefone.*912345678/.test(await porque(Q, P50) || ''), 'R: e a linha diz o telefone', await porque(Q, P50));
  r = await pesquisa(Q, '100');
  ok(r.filter((n) => /Fict/.test(n)).length === 5, 'R: «100» continua a encontrar os códigos postais 1000-00N', r.slice(0, 8));
  r = await pesquisa(Q, String(ANO).slice(0, 3));
  ok(r.length >= 6, 'R: parte do ano do n.º do pedido continua a encontrar', r.length);
  r = await pesquisa(Q, 'inventada 3');
  ok(so(r), 'R: com outras palavras, um número curto é o número inteiro («inventada 3» é só a Rua Inventada 3)', r);
  r = await pesquisa(Q, 'gama 3');
  ok(so(r), 'R: «gama 3» encontra o Gama', r);
  r = await pesquisa(Q, 'alfa 3');
  ok(r.length === 0, 'R: «alfa 3» não encontra o Alfa por um 3 no meio de outro número', r);
  await Q.fill('#q', ''); await espera(300);
  await Q.keyboard.press('Control+k'); await espera(200);
  tx = await resProcura(Q, '912');
  ok(tx.includes(OMI), 'R: o diálogo encontra «912» no telefone sem espaços', tx.slice(0, 200));
  tx = await resProcura(Q, '900 0');
  ok(/Pedidos \(6\)/i.test(tx), 'R: o diálogo não fica vazio a meio do telefone («900 0»)', tx.slice(0, 120));

  // Ctrl+K com o diálogo já aberto fica na página (o navegador não o recebe) e não apaga o que se escreveu.
  await Q.fill('#procQ', 'gama'); await espera(380);
  await Q.evaluate(() => { window.__ck = null; window.addEventListener('keydown', (e) => { if (e.key === 'k' || e.key === 'K') window.__ck = e.defaultPrevented; }); });
  await Q.keyboard.press('Control+k'); await espera(150);
  ok(await Q.evaluate(() => window.__ck) === true && await procuraAberta(Q) && await Q.$eval('#procQ', (x) => x.value) === 'gama', 'R: Ctrl+K com o diálogo aberto é intercetado e o texto fica', await Q.evaluate(() => window.__ck));

  // As setas chegam a «Ver todos (N)».
  await resProcura(Q, 'muitos');
  for (let i = 0; i < 9; i++) await Q.keyboard.press('ArrowDown');
  const selMais = await Q.$$eval('#procRes .pr-sel', (xs) => xs.map((x) => x.textContent));
  ok(selMais.length === 1 && /Ver todos \(60\)/.test(selMais[0]), 'R: a seta para baixo depois do 8.º pedido realça «Ver todos (60)»', selMais);
  await Q.keyboard.press('Enter'); await espera(400);
  ok(!(await procuraAberta(Q)) && await Q.$eval('#q', (x) => x.value) === 'muitos' && (await nomes(Q)).length === 60, 'R: e Enter abre a lista com todos', (await nomes(Q)).length);

  // Setas na lista comprida: a linha realçada fica sempre à vista (nem por baixo do cabeçalho da tabela nem fora do ecrã).
  if (await procuraAberta(Q)) { await Q.keyboard.press('Escape'); await espera(150); }
  if (await fichaAberta(Q) !== null) await fechaFicha(Q);
  await vai(Q, 'gerir');
  await Q.selectOption('#fEstado', 'abertos'); await espera(300); // «Ver todos» põe o filtro em «Todos»
  await Q.selectOption('#tbAgrupar', 'nenhum'); await espera(300);
  // «a» encontra os 66 abertos e o fechado: com o aviso dos fechados por cima, a caixa da tabela tem de caber no ecrã.
  r = await pesquisa(Q, 'a');
  ok(r.length === 66 && await Q.locator('#qMais .vazio-fechados').isVisible(), 'R: (preparação) lista comprida com o aviso dos fechados por cima', r.length);
  await Q.focus('#q');
  const realcada = () => Q.evaluate(() => { const l = document.querySelector('#tabela tr.q-sel'); if (!l) return null; const q = l.getBoundingClientRect(), th = document.querySelector('#tabela thead th').getBoundingClientRect(),
    m = document.elementFromPoint(q.left + 80, q.top + q.height / 2), tb = document.querySelector('.topbar').getBoundingClientRect(), c = document.getElementById('q').getBoundingClientRect();
    return { id: l.getAttribute('data-id'), top: Math.round(q.top), bottom: Math.round(q.bottom), cab: Math.round(th.bottom), naLinha: !!(m && l.contains(m)), barra: Math.round(tb.bottom), q: Math.round(c.top), alt: window.innerHeight, y: Math.round(window.scrollY) }; });
  for (let i = 0; i < 70; i++) await Q.keyboard.press('ArrowDown');
  await espera(150);
  let rl = await realcada();
  ok(rl && rl.naLinha && rl.bottom <= rl.alt && rl.top >= rl.cab, 'R: no fim da lista, a linha realçada está à vista', rl);
  ok(rl && rl.q >= rl.barra && rl.y === 0, 'R: andar com as setas não desliza a página nem põe a pesquisa por baixo da barra de cima', rl);
  for (let i = 0; i < 25; i++) await Q.keyboard.press('ArrowUp');
  await espera(150);
  rl = await realcada();
  ok(rl && rl.naLinha && rl.top >= rl.cab, 'R: a subir, a linha realçada não fica por baixo do cabeçalho da tabela', rl);
  for (let i = 0; i < 70; i++) await Q.keyboard.press('ArrowUp');
  await espera(150);
  rl = await realcada();
  ok(rl && rl.naLinha && rl.top >= rl.cab, 'R: e a primeira linha também não', rl);
  await Q.fill('#q', ''); await espera(300);
  await Q.evaluate(() => window.scrollTo(0, 0));

  // Um menu ou um editor de célula aberto fecha-se quando o «Procurar» abre.
  await Q.click('#tabela th[data-col="dono"] .tb-hm'); await espera(200);
  await Q.keyboard.press('Control+k'); await espera(200);
  ok(await procuraAberta(Q) && !(await Q.$('.pop')), 'R: Ctrl+K fecha o menu da coluna ao abrir o «Procurar»');
  await Q.keyboard.press('Escape'); await espera(150);
  ok(!(await procuraAberta(Q)), 'R: e um só Esc fecha o diálogo');
  await arruma();
  await Q.click(`#tabela tr[data-id="${PED(1)}"] td.k-proximaAcao`); await espera(250);
  await Q.keyboard.press('Control+k'); await espera(200);
  ok(await procuraAberta(Q) && !(await Q.$('.pop')), 'R: Ctrl+K fecha o editor da célula ao abrir o «Procurar»');
  await arruma();

  // Com a folha de obra aberta (ecrã inteiro), os atalhos não abrem o «Procurar» por cima nem pedidos por baixo.
  await Q.click(`#tabela tr[data-id="${PED(4)}"] .tb-folha`);
  await Q.waitForSelector('#folhaWrap', { state: 'visible' }); await espera(300);
  await Q.keyboard.press('Control+k'); await espera(200);
  ok(!(await procuraAberta(Q)), 'R: com a folha de obra aberta, Ctrl+K não abre o «Procurar»');
  await Q.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await Q.keyboard.press('/'); await espera(200);
  ok(!(await procuraAberta(Q)) && await Q.evaluate(() => !document.getElementById('folhaWrap').hidden), 'R: nem «/»; a folha continua aberta');
  await arruma();
  ok(await Q.evaluate(() => document.getElementById('folhaWrap').hidden), 'R: (arrumação) a folha fechou');

  // Com a ficha com alterações por guardar, escolher um cliente ou «+ Novo pedido» no «Procurar» pergunta primeiro.
  await Q.click(`#tabela tr[data-id="${PED(1)}"] .tb-nome`); await espera(300);
  await maisDaFicha(Q, 'Mudar a próxima ação');
  await Q.waitForSelector('#t-acao', { state: 'visible' }); await espera(150);
  await Q.fill('#t-acao', 'TEXTO POR GUARDAR');
  // «+ Novo pedido para este número» já perguntava (abrirNovo); fica verificado.
  await Q.keyboard.press('Control+k'); await espera(200);
  await resProcura(Q, '961 111 222');
  await Q.locator('#procRes .pr-novo').click(); await espera(300);
  let suja = await Q.evaluate(() => ({ acao: (document.getElementById('t-acao') || {}).value || null, hash: location.hash }));
  ok(dialogos.length === 1 && suja.acao === 'TEXTO POR GUARDAR' && suja.hash === '#p/' + PED(1), 'R: «+ Novo pedido para este número» com a ficha por guardar pergunta antes', [dialogos, suja]);
  dialogos.length = 0;
  if (await procuraAberta(Q)) { await Q.keyboard.press('Escape'); await espera(150); }
  await Q.keyboard.press('Control+k'); await espera(200);
  await resProcura(Q, 'Gama');
  await Q.locator('#procRes .pr-l:not([data-ped])').first().click(); await espera(300);
  suja = await Q.evaluate(() => ({ acao: (document.getElementById('t-acao') || {}).value || null, hash: location.hash, tit: document.getElementById('sheetTitle').textContent }));
  ok(dialogos.length === 1 && /alterações por guardar/.test(dialogos[0]) && suja.acao === 'TEXTO POR GUARDAR' && suja.hash === '#p/' + PED(1), 'R: escolher um cliente no «Procurar» com a ficha por guardar pergunta antes e, dizendo que não, nada se perde', [dialogos, suja]);
  await arruma();
  ok(await fichaAberta(Q) === null, 'R: (arrumação) a ficha fechou');

  // Um grupo fechado abre-se durante a procura (28/12/2026), para o resultado se ver; fechado outra vez a meio dela, o Enter
  // continua a abrir o único resultado.
  await Q.selectOption('#tbAgrupar', 'estado'); await espera(300);
  await Q.evaluate((id) => document.querySelector(`#tabela tr[data-id="${id}"]`).closest('tbody').querySelector('.tb-gt').click(), PED(3)); await espera(300);
  await Q.focus('#q'); await Q.keyboard.type('gama'); await espera(380);
  ok((await nomes(Q)).length === 1 && /^1 pedido/.test(await Q.$eval('#listaCount', (x) => x.textContent)), 'R: um resultado dentro de um grupo fechado vê-se: a procura abre o grupo', await nomes(Q));
  await Q.click('#tabela .tb-gt'); await espera(300); await Q.focus('#q');
  ok((await nomes(Q)).length === 0 && /^1 pedido/.test(await Q.$eval('#listaCount', (x) => x.textContent)), 'R: (preparação) um resultado, dentro de um grupo fechado');
  await Q.keyboard.press('Enter'); await espera(300);
  ok(await fichaAberta(Q) === PED(3), 'R: Enter abre o único resultado mesmo com o grupo fechado', await fichaAberta(Q));
  await arruma();
  await pesquisa(Q, '');
  await Q.evaluate(() => { const b = document.querySelector('#tabela .tb-gt[aria-expanded="false"]'); if (b) b.click(); }); await espera(300);
  ok(await Q.evaluate(() => !document.querySelector('#tabela .tb-gt[aria-expanded="false"]')), 'R: (arrumação) sem procura, o grupo estava fechado como ficou, e reabriu-se');

  // Esc duas vezes seguidas fecha a ficha e não apaga a pesquisa.
  await pesquisa(Q, 'fict');
  await Q.focus('#q'); await Q.keyboard.press('ArrowDown'); await Q.keyboard.press('Enter'); await espera(300);
  await Q.keyboard.press('Escape'); await espera(120); await Q.keyboard.press('Escape'); await espera(400);
  ok(await fichaAberta(Q) === null && await Q.$eval('#q', (x) => x.value) === 'fict', 'R: dois Esc seguidos fecham a ficha e a pesquisa fica', await Q.$eval('#q', (x) => x.value));
  await pesquisa(Q, 'fict');

  // O foco volta ao atalho dos fechados e ao nome do cartão do Hoje.
  await Q.locator('.vazio-fechados').locator('visible=true').first().click(); await espera(300);
  ok(await fichaAberta(Q) === PED(6), 'R: (preparação) o atalho dos fechados abriu o pedido');
  await fechaFicha(Q); await espera(100);
  let fa = await Q.evaluate(() => { const a = document.activeElement; return { tag: a.tagName, cls: a.className, id: a.id }; });
  ok(/vazio-fechados/.test(fa.cls) || fa.id === 'q', 'R: ao fechar a ficha aberta pelo atalho dos fechados, o foco volta ao atalho', fa);
  await Q.fill('#q', ''); await espera(300);
  await vai(Q, 'hoje');
  const hjN = await Q.locator('.hj-n').locator('visible=true').first();
  const hjTxt = await hjN.textContent();
  await hjN.click(); await espera(300);
  const abriuHj = await Q.evaluate(() => !document.getElementById('sheetWrap').hidden);
  await fechaFicha(Q); await espera(100);
  fa = await Q.evaluate(() => { const a = document.activeElement; return { tag: a.tagName, cls: a.className, txt: a.textContent.slice(0, 60) }; });
  ok(abriuHj && /hj-n/.test(fa.cls) && fa.txt === hjTxt, 'R: ao fechar a ficha aberta por um cartão do Hoje, o foco volta ao nome desse cartão', [abriuHj, fa, hjTxt]);

  // Fechar a ficha com o rato: vê-se a que linha o foco voltou.
  await vai(Q, 'gerir');
  const c1 = await Q.evaluate((id) => { const q = document.querySelector(`#tabela tr[data-id="${id}"] td.tb-cli`).getBoundingClientRect(); return { x: q.right - 6, y: q.top + q.height / 2 }; }, PED(1));
  await Q.mouse.click(c1.x, c1.y); await espera(300);
  await Q.click('#btnClose'); await espera(250);
  fa = await Q.evaluate(() => { const a = document.activeElement, l = a.closest ? a.closest('tr') : null, s = getComputedStyle(a), sl = l ? getComputedStyle(l) : null;
    return { cls: a.className, linha: l ? l.getAttribute('data-id') : null, marca: s.outlineStyle !== 'none' || s.boxShadow !== 'none' || (!!sl && sl.outlineStyle !== 'none') }; });
  ok(fa.linha === PED(1) && fa.marca, 'R: fechada com o rato, a linha para onde o foco voltou fica marcada', fa);

  // Ordenar pelo teclado: o foco fica no cabeçalho e a tecla seguinte inverte; só um cabeçalho é paragem do Tab.
  await Q.selectOption('#tbAgrupar', 'nenhum'); await espera(300);
  await Q.focus('#tabela th[data-col="valor"] .tb-ord');
  const focoCab = () => Q.evaluate(() => { const a = document.activeElement, t = a && a.closest ? a.closest('th') : null; return t ? t.getAttribute('data-col') + ':' + (t.getAttribute('aria-sort') || '') : (a ? a.tagName : ''); });
  await Q.keyboard.press('Enter'); await espera(250);
  ok(await focoCab() === 'valor:ascending', 'R: Enter no cabeçalho ordena e o foco fica nele', await focoCab());
  await Q.keyboard.press('Space'); await espera(250);
  ok(await focoCab() === 'valor:descending', 'R: espaço a seguir inverte', await focoCab());
  await Q.keyboard.press('Enter'); await espera(250);
  ok(await focoCab() === 'valor:', 'R: e a terceira tecla volta à ordem normal, com o foco no mesmo cabeçalho', await focoCab());
  await Q.keyboard.press('ArrowLeft'); await espera(100);
  const viz = await focoCab();
  ok(/^\w+:$/.test(viz) && viz !== 'valor:', 'R: as setas para os lados andam de cabeçalho em cabeçalho', viz);
  await Q.selectOption('#tbAgrupar', 'estado'); await espera(300);
  await Q.focus('#q'); await Q.keyboard.type('Gama'); await espera(380);
  let tabs = 0;
  for (; tabs < 40; tabs++) { await Q.keyboard.press('Tab'); if ((await foco(Q)).linha === PED(3)) { tabs++; break; } }
  // Bloco 5 (11/12/2026): entre a pesquisa e a tabela passou a haver a etiqueta «Procura: Gama», o «Limpar» e «Favoritos»
  // (três paragens novas, de propósito): o limite passa de 16 para 19; os cabeçalhos continuam a ser uma só paragem.
  ok(tabs <= 19, 'R: da pesquisa ao nome do pedido com Tab não passa por todos os cabeçalhos (até 19 paragens, com as 3 da barra das etiquetas)', tabs);
  await Q.fill('#q', ''); await espera(300);

  // O motivo mostra o texto que acertou, também num campo comprido.
  const acerto = (page, id, t) => page.evaluate(([i, t2]) => { const e = document.querySelector(`#tabela tr[data-id="${i}"] .tb-porque`); if (!e || !e.firstChild) return null; const k = e.textContent.indexOf(t2);
    if (k < 0) return { txt: e.textContent }; const g = document.createRange(); g.setStart(e.firstChild, k); g.setEnd(e.firstChild, k + t2.length);
    return { txt: e.textContent, dentro: g.getBoundingClientRect().right <= e.getBoundingClientRect().right + 0.5, title: e.title }; }, [id, t]);
  for (const [t, v] of [['Zeferino', 'Zeferino'], ['Esquerdo', 'Esquerdo'], ['2000456', '2000-456'], ['garagem traseiras', 'garagem']]) {
    await pesquisa(Q, t);
    const a = await acerto(Q, P50, v);
    ok(a && a.dentro === true && a.title.includes(v), `R: com «${t}», a linha mostra «${v}» à vista (e o campo inteiro ao passar o rato)`, a);
  }
  await Q.fill('#q', ''); await espera(300);
  await Q.keyboard.press('Control+k'); await espera(200);
  tx = await resProcura(Q, 'Zeferino');
  ok(/Descrição:.*Zeferino/.test(tx), 'R: o diálogo também mostra a palavra que acertou', tx.slice(0, 300));
  await Q.keyboard.press('Escape'); await espera(150);

  // A confirmação da agenda fica por cima de tudo: com ela aberta, os atalhos não abrem o «Procurar» por trás.
  await vai(Q, 'agenda');
  await Q.waitForSelector('#agPor .ag-bolha:has-text("Cliente Fictício Alfa")', { timeout: 6000 });
  // Na semana seguinte: da tarde de sexta a domingo, a semana de hoje já não tem vagas e o teste falhava só nesses dias.
  await Q.click('#agNext');
  await Q.click('#agPor .ag-bolha:has-text("Cliente Fictício Alfa") .sg-meta');
  // À sexta à noite e ao fim de semana a semana à vista já não tem vagas livres: avança-se até uma que tenha (no máximo três).
  for (let s = 0; s < 3 && !(await Q.waitForSelector('#agSemana .ag-vaga:not(.indisp):not(.ocupada)', { timeout: 3000 }).catch(() => null)); s++) { await Q.click('#agNext'); await espera(400); }
  await Q.waitForSelector('#agSemana .ag-vaga:not(.indisp):not(.ocupada)', { timeout: 6000 });
  await Q.locator('#agSemana .ag-vaga:not(.indisp):not(.ocupada)').first().click();
  await Q.waitForSelector('#agConfirma', { state: 'visible', timeout: 4000 }); await espera(200);
  await Q.keyboard.press('/'); await espera(200);
  const comConf = await procuraAberta(Q);
  await Q.keyboard.press('Control+k'); await espera(200);
  ok(!comConf && !(await procuraAberta(Q)) && !!(await Q.$('#agConfirma')), 'R: com «Marcar a visita?» aberta, «/» e Ctrl+K não abrem o «Procurar» por trás', comConf);
  await Q.evaluate(() => { document.getElementById('procura').hidden = true; if (!document.getElementById('sheetWrap').hidden) document.getElementById('btnClose').click(); });
  await Q.click('#agc-nao'); await espera(200);
  ok(dialogos.length === 0, 'R: sem perguntas do navegador fora das esperadas', dialogos);

  const erros = [C, T, TB, TL, K].flatMap((x) => x.ctx.erros), consola = [C, T, TB, TL, K].flatMap((x) => x.ctx.consola);
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  ok(consola.length === 0, 'sem erros na consola', consola);
  await fim();
} catch (e) { await rebentou(e); }
