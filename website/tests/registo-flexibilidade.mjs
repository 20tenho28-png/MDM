/* Registo: flexibilidade à moda do Odoo nos Pedidos (Bloco 5, 11/12/2026). Prioridade ao computador (1366x800), Admin e
   escritório; o técnico, o tablet e o telemóvel não podem piorar. Dados inventados: os pedidos da semente, com moradas e
   datas mudadas aqui para haver zonas e meses diferentes.
   1. Filtros mantidos entre vistas: o filtro, a procura, o agrupamento e a ordem da Tabela valem no Quadro e ao voltar,
      ao abrir e fechar uma ficha e ao recarregar a página. O que está ativo vê-se em etiquetas que se tiram uma a uma
      (#fAtivos .fa-chip) e há um «Limpar» único (#fLimpar). A contagem é a mesma na Tabela (#listaCount) e no Quadro
      (#fQuadro), que diz quantos pedidos fechados ficam fora das colunas.
   2. Agrupar por zona (Lisboa, Parque das Nações, Arredores e «Sem zona», pela morada do pedido) e por mês (da data do
      pedido, do mais recente para o mais antigo), com contagem por grupo e grupos que abrem e fecham. No Quadro as
      colunas são sempre os passos, e a barra diz isso.
   3. Favoritos por pessoa: guardar a combinação com um nome, usar num toque, marcar o que abre por omissão, mudar o nome
      e apagar. Ficam neste aparelho, por conta: outra pessoa no mesmo aparelho não os vê.
   4. Histórico ao lado da ficha no computador (#fichaLado), com o autor de cada entrada; as antigas dizem «autor não
      registado». No tablet e no telemóvel fica no fim da ficha, como estava. O técnico lê-o sem euros nem cobranças.
   5. Teclado e leitores de ecrã: etiquetas, favoritos e grupos são botões com nome; Enter e Esc funcionam.
   Uso: node website/tests/registo-flexibilidade.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const CAPTURAS = process.env.MDM_CAPTURAS || '';
const TRAV = /[\u2013\u2014]/;
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// O dia 15 de há n meses (n = 0: este mês), e o nome desse mês como a página o escreve.
const mesAtras = (n) => { const [y, m] = hojeLx().split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 - n, 15)); return d.toISOString().slice(0, 10); };
const mesNome = (iso) => `${MESES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;

async function entrar(conta, disp = {}, ctx0 = null, hash = '') {
  const ctx = ctx0 || await aparelho({ largura: 1366, altura: 800, ...disp });
  const page = await abre(ctx, hash);
  page.setDefaultTimeout(8000);
  page.on('dialog', (d) => { page.__dialogos = (page.__dialogos || []).concat(d.message()); d.accept().catch(() => {}); });
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  await espera(400);
  return { ctx, page };
}
const vai = async (page, v) => { await page.evaluate((h) => { location.hash = '#' + h; }, v); await espera(400); };
const captura = async (page, nome) => { if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nome}.png` }); };
const nomes = (page) => page.$$eval('#tabela tr.tb-r', (trs) => trs.filter((t) => t.offsetParent).map((t) => t.querySelector('.tb-cli button:not(.tb-folha)').textContent));
// Os grupos da tabela, pela ordem do ecrã: nome, contagem escrita, aberto ou fechado e o nome para leitores de ecrã.
const grupos = (page) => page.$$eval('#tabela tbody.tb-g', (gs) => gs.map((g) => { const b = g.querySelector('.tb-gt'); return {
  nome: b.textContent.replace(/[▸▾]/g, '').trim(), conta: g.querySelector('.tb-gn').textContent.trim(), aberto: b.getAttribute('aria-expanded') === 'true',
  rotulo: b.getAttribute('aria-label') || '', linhas: g.querySelectorAll('tr.tb-r').length, botao: b.tagName === 'BUTTON' }; }));
// O estado da barra dos filtros, tal como se vê na vista que está à frente.
const barra = (page) => page.evaluate(() => {
  const vis = (x) => !!x && x.offsetParent !== null;
  const v = (id) => { const e = document.getElementById(id); return e ? e.value : null; };
  const box = document.getElementById('fAtivos');
  const chips = box ? [...box.querySelectorAll('.fa-chip')].filter(vis) : [];
  const th = document.querySelector('#tabela th[aria-sort]');
  const t = (id) => { const e = document.getElementById(id); return e && vis(e) ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  return {
    aVista: vis(box), papel: box ? box.getAttribute('role') : '', nomeGrupo: box ? box.getAttribute('aria-label') : '',
    chips: chips.map((c) => c.textContent.replace(/\s+/g, ' ').replace(/[✕×]/g, '').trim()),
    rotulos: chips.map((c) => c.getAttribute('aria-label') || ''), botoes: chips.every((c) => c.tagName === 'BUTTON' && c.tabIndex >= 0),
    alturas: chips.map((c) => Math.round(c.getBoundingClientRect().height)),
    limpar: vis(document.getElementById('fLimpar')), fav: vis(document.getElementById('fFav')),
    favs: [...document.querySelectorAll('#fAtivos .fav-chip')].filter(vis).map((c) => ({ nome: c.textContent.replace(/[★☆]/g, '').trim(), ativo: c.getAttribute('aria-pressed') === 'true', rotulo: c.getAttribute('aria-label') || '' })),
    estado: v('fEstado'), dono: v('fDono'), grupo: v('tbAgrupar'), q: v('q'), vista: v('fVista'),
    ordem: th ? [th.getAttribute('data-col'), th.getAttribute('aria-sort')] : null,
    conta: t('listaCount'), quadro: t('fQuadro'), cartoes: [...document.querySelectorAll('#board .kcard')].filter(vis).map((c) => c.getAttribute('data-id')),
    cartoesNovo: [...document.querySelectorAll('#board .col[data-estado=novo] .kcard .kn')].map((c) => c.textContent.replace(/^P\d/, '').trim()),
    tab: location.hash, larguraPagina: document.documentElement.scrollWidth, janela: window.innerWidth,
    texto: (document.querySelector('.filtros') ? document.querySelector('.filtros').parentNode.innerText : ''),
  };
});
const n = (txt) => { const m = /(\d+)/.exec(txt || ''); return m ? Number(m[1]) : null; };
const tiraChip = async (page, re) => { await page.locator('#fAtivos .fa-chip', { hasText: re }).first().click(); await espera(300); };
const limpa = async (page) => { if (await page.locator('#fLimpar').isVisible().catch(() => false)) { await page.click('#fLimpar'); await espera(300); } };
const abreFav = async (page) => { if (!(await page.$('.pop.fav'))) { await page.click('#fFav'); await espera(150); } };
const guardaFav = async (page, nome) => { await abreFav(page); await page.fill('#favNome', nome); await page.keyboard.press('Enter'); await espera(250); await page.keyboard.press('Escape'); await espera(120); };
const linhasFav = (page) => page.$$eval('.pop.fav .fav-i', (xs) => xs.map((x) => ({ nome: x.querySelector('.fav-usar').textContent.trim(), omissao: x.querySelector('.fav-omissao').getAttribute('aria-pressed') === 'true',
  rotulos: [...x.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()) }))).catch(() => []);
const abrePedido = async (page, id) => {
  await page.evaluate(() => { if (!document.getElementById('sheetWrap').hidden) document.getElementById('btnClose').click(); });
  await espera(200);
  await page.evaluate((x) => { location.hash = '#p/' + x; }, id);
  await page.waitForSelector('#sheetWrap:not([hidden]) #sheetBody .status', { timeout: 8000 }).catch(() => {});
  await espera(350);
};
// O histórico da ficha aberta: onde está (ao lado ou no fim), se se vê sem deslizar e o que diz cada entrada.
const historico = (page) => page.evaluate(() => {
  const sheet = document.getElementById('sheet'), corpo = document.getElementById('sheetBody'), lado = document.getElementById('fichaLado');
  const vis = (x) => !!x && x.offsetParent !== null;
  const ul = [...sheet.querySelectorAll('ul.hist-ped')].filter(vis);
  const u = ul[0], q = u ? u.getBoundingClientRect() : null, c = corpo.getBoundingClientRect(), pri = document.getElementById('btnPrincipal'), est = sheet.querySelector('.est-barra');
  const caixa = u ? u.closest('#fichaLado, .block') : null, tit = caixa ? caixa.querySelector('h3') : null;
  return {
    listas: ul.length, aoLado: !!u && !!lado && lado.contains(u) && vis(lado), noCorpo: !!u && corpo.contains(u),
    topo: q ? Math.round(q.top) : null, esquerda: q ? Math.round(q.left) : null, corpoDireita: Math.round(c.right), janela: [window.innerWidth, window.innerHeight],
    titulo: tit ? tit.textContent.trim() : '', nomeLado: lado ? (lado.getAttribute('aria-label') || '') : '', botoesNoLado: lado ? lado.querySelectorAll('button').length : 0,
    entradas: u ? [...u.querySelectorAll('li')].map((li) => ({ txt: li.innerText.replace(/\s+/g, ' ').trim(), por: (li.querySelector('.hist-por') || { textContent: '' }).textContent.trim() })) : [],
    principal: pri && vis(pri) ? Math.round(pri.getBoundingClientRect().bottom) : null, barraEstados: est && vis(est) ? Math.round(est.getBoundingClientRect().top) : null,
    fichaLargura: Math.round(sheet.getBoundingClientRect().width), paginaLargura: document.documentElement.scrollWidth, texto: sheet.innerText,
  };
});

try {
  await prepara('registo-flexibilidade');
  const [P1, P2, P3, P4, P5, P6] = [1, 2, 3, 4, 5, 6].map(PED);
  const ESTE = mesAtras(0), ANTES = mesAtras(1), ANTES2 = mesAtras(2);
  // Zonas e meses diferentes: PED1 e PED5 em Lisboa, PED2 no Parque das Nações, PED3 nos arredores, PED4 sem morada.
  // PED2 passa a «Novo» (dois cartões na mesma coluna do Quadro, para se ver a ordem). Um histórico com euros e uma
  // cobrança no PED1, para o técnico.
  const muda = (id, o) => bd.sql(`update public.pedidos set dados = dados || '${JSON.stringify(o).replace(/'/g, "''")}'::jsonb where id = '${id}'`);
  await muda(P1, { dataPedido: ESTE });
  await muda(P2, { localidade: 'Avenida Inventada 2, 1990-002 Lisboa', dataPedido: ESTE, estado: 'novo' });
  await muda(P3, { localidade: 'Rua Inventada 3, 2700-003 Amadora', dataPedido: ANTES });
  await muda(P4, { localidade: null, dataPedido: ANTES2 });
  await muda(P5, { dataPedido: ANTES });
  await bd.sql(`update public.pedidos set dados = jsonb_set(dados, '{historico}', (dados -> 'historico') || '${JSON.stringify([
    { em: new Date(Date.now() - 3600e3).toISOString(), texto: `Orçamento ORC0007_${ANO} emitido (rev. 1, 1 opção: 1 000,00 € s/IVA)` },
    { em: new Date(Date.now() - 1800e3).toISOString(), texto: `Pagamento 1/3 enviado por email` },
    { em: new Date(Date.now() - 900e3).toISOString(), texto: 'Folha de obra guardada (120,00 € a debitar)', por: 'Escritório Teste' }])}'::jsonb) where id = '${P1}'`);

  // ================= A. Chefe, computador 1366x800 =================
  const C = await entrar(CONTAS.chefe);
  const Q = C.page;
  await vai(Q, 'gerir');
  let b = await barra(Q);
  ok(b.conta === '5 pedidos' && b.chips.length === 0 && !b.limpar, 'A1: ao abrir, 5 pedidos em aberto, sem etiquetas nem «Limpar»', [b.conta, b.chips, b.limpar]);
  ok(b.fav, 'A3: o botão «Favoritos» está à vista na barra dos filtros');

  // ---- 2. Agrupar por zona ----
  const opcoes = await Q.$$eval('#tbAgrupar option', (os) => os.map((o) => [o.value, o.textContent]));
  ok(opcoes.some((o) => o[0] === 'zona' && /Zona/.test(o[1])) && opcoes.some((o) => o[0] === 'mes' && /Mês/.test(o[1])), 'A2: «Agrupar» tem Zona e Mês', opcoes);
  ok(['estado', 'dono', 'prioridade', 'tipo', 'trimestre', 'nenhum'].every((k) => opcoes.some((o) => o[0] === k)), 'A2: os grupos que já havia continuam (Passo, Dono, Prioridade, Tipo, Trimestre, Sem grupos)', opcoes);
  await Q.selectOption('#tbAgrupar', 'zona').catch(() => {}); await espera(300);
  let g = await grupos(Q);
  ok(JSON.stringify(g.map((x) => x.nome)) === JSON.stringify(['Lisboa', 'Parque das Nações', 'Arredores', 'Sem zona']), 'A2 zona: os grupos Lisboa, Parque das Nações, Arredores e, no fim, «Sem zona»', g.map((x) => x.nome));
  ok(g.length === 4 && /^2 pedidos/.test(g[0].conta) && /^1 pedido\b/.test(g[1].conta) && /^1 pedido\b/.test(g[3].conta), 'A2 zona: cada grupo diz quantos pedidos tem', g.map((x) => x.conta));
  ok(g.length === 4 && g.every((x) => x.botao && x.rotulo.includes(x.nome) && /\d+ pedidos?/.test(x.rotulo)), 'A5 zona: o cabeçalho de cada grupo é um botão com nome (grupo e contagem) para leitores de ecrã', g.map((x) => x.rotulo));
  await captura(Q, 'chefe-agrupar-zona');
  // Abrir e fechar pelo teclado.
  await Q.locator('#tabela tbody.tb-g .tb-gt', { hasText: 'Sem zona' }).focus().catch(() => {});
  await Q.keyboard.press('Enter'); await espera(250);
  g = await grupos(Q);
  let sz = g.find((x) => x.nome === 'Sem zona');
  ok(sz && !sz.aberto && sz.linhas === 0 && /^1 pedido\b/.test(sz.conta), 'A2 zona: Enter no cabeçalho fecha o grupo (a contagem fica)', sz);
  ok(await Q.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains('tb-gt') && /Sem zona/.test(a.textContent); }), 'A5 zona: depois de fechar o grupo pelo teclado, o foco fica no cabeçalho dele');
  await Q.keyboard.press('Enter'); await espera(250);
  sz = (await grupos(Q)).find((x) => x.nome === 'Sem zona');
  ok(sz && sz.aberto && sz.linhas === 1, 'A2 zona: outro Enter volta a abri-lo', sz);
  b = await barra(Q);
  ok(b.chips.some((c) => /Agrupar.*Zona/.test(c)) && b.limpar, 'A1: agrupar por zona aparece como etiqueta, com «Limpar»', b.chips);

  // ---- 2. Agrupar por mês ----
  await Q.selectOption('#tbAgrupar', 'mes').catch(() => {}); await espera(300);
  g = await grupos(Q);
  ok(JSON.stringify(g.map((x) => x.nome)) === JSON.stringify([mesNome(ESTE), mesNome(ANTES), mesNome(ANTES2)]), 'A2 mês: um grupo por mês da data do pedido, do mais recente para o mais antigo', g.map((x) => x.nome));
  ok(g.length === 3 && /^2 pedidos/.test(g[0].conta) && /^2 pedidos/.test(g[1].conta) && /^1 pedido\b/.test(g[2].conta), 'A2 mês: contagem por grupo', g.map((x) => x.conta));
  await captura(Q, 'chefe-agrupar-mes');

  // ---- 1. Filtros mantidos entre vistas ----
  await Q.selectOption('#tbAgrupar', 'zona').catch(() => {});
  await Q.selectOption('#fDono', 'Chefe Teste');
  await Q.fill('#q', 'Fict'); await espera(450);
  await Q.click('#tabela th[data-col=cliente] .tb-ord'); await espera(200);
  await Q.click('#tabela th[data-col=cliente] .tb-ord'); await espera(300);
  b = await barra(Q);
  const ANTES_DE_MUDAR = { dono: 'Chefe Teste', grupo: 'zona', q: 'Fict', ordem: JSON.stringify(['cliente', 'descending']) };
  const igual = (x) => x.dono === ANTES_DE_MUDAR.dono && x.grupo === ANTES_DE_MUDAR.grupo && x.q === ANTES_DE_MUDAR.q && JSON.stringify(x.ordem) === ANTES_DE_MUDAR.ordem;
  ok(igual(b) && b.conta === '3 pedidos', 'A1: (preparação) dono, procura, agrupar por zona e ordem pelo cliente ao contrário: 3 pedidos', b);
  ok(b.aVista && b.papel === 'group' && /Filtros ativos/.test(b.nomeGrupo), 'A5: as etiquetas estão num grupo com nome («Filtros ativos»)', [b.papel, b.nomeGrupo]);
  ok(['Dono', 'Procura', 'Agrupar', 'Ordem'].every((k) => b.chips.some((c) => c.indexOf(k) === 0)), 'A1: uma etiqueta por coisa ativa (Dono, Procura, Agrupar, Ordem)', b.chips);
  ok(b.chips.some((c) => /Dono: Chefe Teste/.test(c)) && b.chips.some((c) => /Procura: Fict/.test(c)) && b.chips.some((c) => /Ordem: Cliente/.test(c)), 'A1: cada etiqueta diz o valor', b.chips);
  ok(b.botoes && b.rotulos.length > 0 && b.rotulos.every((r) => /^Tirar/.test(r)), 'A5: cada etiqueta é um botão com nome «Tirar …»', b.rotulos);
  ok(!TRAV.test(b.texto), 'A1: sem travessões na barra dos filtros');
  await captura(Q, 'chefe-tabela-filtros');
  const nomesTabela = await nomes(Q);

  await vai(Q, 'pipeline');
  b = await barra(Q);
  ok(b.aVista && ['Dono', 'Procura', 'Agrupar', 'Ordem'].every((k) => b.chips.some((c) => c.indexOf(k) === 0)) && b.limpar, 'A1 Quadro: as mesmas etiquetas e o «Limpar» veem-se no Quadro', b.chips);
  ok(n(b.quadro) === 3 && /^3 pedidos/.test(b.quadro), 'A1 Quadro: a contagem é a da Tabela (3 pedidos)', b.quadro);
  ok(b.cartoes.length === 3 && [P1, P3, P5].every((id) => b.cartoes.includes(id)), 'A1 Quadro: só os 3 pedidos filtrados têm cartão', b.cartoes);
  ok(/coluna|passo/i.test(b.quadro) && /Zona/.test(b.quadro) && /Tabela/.test(b.quadro), 'A2 Quadro: a barra diz que no Quadro as colunas são os passos e que o agrupar por zona vale na Tabela', b.quadro);
  ok(await Q.evaluate(() => { const q = document.getElementById('q'); return !!q && q.offsetParent !== null && q.value === 'Fict'; }), 'A1 Quadro: a procura está à vista no Quadro, com o que se escreveu');
  await captura(Q, 'chefe-quadro-filtros');
  // Mudar no Quadro vale na Tabela: tirar a procura e o dono; ver a ordem dentro de uma coluna.
  await tiraChip(Q, /^Procura/);
  await tiraChip(Q, /^Dono/);
  b = await barra(Q);
  ok(b.q === '' && !b.chips.some((c) => /^(Procura|Dono)/.test(c)) && n(b.quadro) === 5 && b.cartoes.length === 5, 'A1 Quadro: tirar duas etiquetas no Quadro tira esses filtros (5 pedidos, 5 cartões)', [b.chips, b.quadro, b.cartoes.length]);
  ok(JSON.stringify(b.cartoesNovo) === JSON.stringify(['Cliente Fictício Beta', 'Cliente Fictício Alfa']), 'A1 Quadro: a ordem da Tabela (cliente, ao contrário) vale dentro de cada coluna', b.cartoesNovo);
  await vai(Q, 'gerir');
  b = await barra(Q);
  ok(b.dono === '' && b.q === '' && b.grupo === 'zona' && JSON.stringify(b.ordem) === ANTES_DE_MUDAR.ordem && b.conta === '5 pedidos', 'A1: ao voltar à Tabela, o que se mudou no Quadro mantém-se, e o agrupar e a ordem também', b);
  // Repõe a combinação e segue: ficha, recarregar.
  await Q.selectOption('#fDono', 'Chefe Teste'); await Q.fill('#q', 'Fict'); await espera(450);
  ok(JSON.stringify(await nomes(Q)) === JSON.stringify(nomesTabela), 'A1: (preparação) a mesma lista de antes', await nomes(Q));
  await Q.locator(`#tabela tr.tb-r[data-id="${P3}"] .tb-nome`).click(); await espera(400);
  ok(await Q.evaluate(() => !document.getElementById('sheetWrap').hidden), 'A1: (preparação) a ficha abriu');
  await Q.keyboard.press('Escape'); await espera(350);
  b = await barra(Q);
  ok(igual(b) && b.conta === '3 pedidos', 'A1: abrir e fechar uma ficha mantém filtro, procura, agrupar e ordem', b);
  await Q.reload(); await Q.waitForFunction((x) => document.getElementById('userTxt').textContent === x, CONTAS.chefe.nome); await Q.waitForLoadState('networkidle'); await espera(500);
  b = await barra(Q);
  ok(b.tab === '#gerir' && igual(b) && b.conta === '3 pedidos', 'A1: recarregar a página mantém filtro, procura, agrupar e ordem', b);
  ok(['Dono', 'Procura', 'Agrupar', 'Ordem'].every((k) => b.chips.some((c) => c.indexOf(k) === 0)), 'A1: depois de recarregar, as etiquetas dizem o que está ativo', b.chips);
  ok(JSON.stringify(await nomes(Q)) === JSON.stringify(nomesTabela), 'A1: depois de recarregar, as mesmas linhas pela mesma ordem', await nomes(Q));
  // Estado e Vista também: «Todos os pedidos» conta 6, e o Quadro diz que 1 fechado fica fora.
  await limpa(Q);
  b = await barra(Q);
  ok(b.chips.length === 0 && !b.limpar && b.dono === '' && b.q === '' && b.grupo === 'estado' && b.ordem === null && b.estado === 'abertos' && b.conta === '5 pedidos', 'A1: «Limpar» tira tudo de uma vez (filtros, procura, agrupar e ordem) e desaparece', b);
  await Q.selectOption('#fVista', 'todos'); await espera(300);
  b = await barra(Q);
  ok(b.conta === '6 pedidos' && b.chips.some((c) => /Todos os pedidos/.test(c)), 'A1: «Todos os pedidos» conta 6 e aparece como etiqueta', [b.conta, b.chips]);
  await vai(Q, 'pipeline');
  b = await barra(Q);
  ok(/^6 pedidos/.test(b.quadro) && b.cartoes.length === 5 && /1 (pedido )?fechado/.test(b.quadro) && /Tabela/.test(b.quadro), 'A1 Quadro: a contagem bate (6 pedidos) e diz que 1 fechado não tem coluna (vê-se na Tabela)', [b.quadro, b.cartoes.length]);
  await Q.reload(); await Q.waitForFunction((x) => document.getElementById('userTxt').textContent === x, CONTAS.chefe.nome); await Q.waitForLoadState('networkidle'); await espera(500);
  b = await barra(Q);
  ok(b.tab === '#pipeline' && /^6 pedidos/.test(b.quadro) && b.chips.some((c) => /Todos os pedidos/.test(c)), 'A1 Quadro: recarregar no Quadro mantém a vista e o filtro', [b.tab, b.quadro, b.chips]);
  await vai(Q, 'gerir');
  await Q.selectOption('#fEstado', 'novo'); await espera(300);
  b = await barra(Q);
  ok(b.conta === '2 pedidos' && b.chips.some((c) => /Estado: Novo/.test(c)), 'A1: o filtro do estado aparece como etiqueta', [b.conta, b.chips]);
  await tiraChip(Q, /^Estado/);
  b = await barra(Q);
  ok(b.conta === '6 pedidos' && !b.chips.some((c) => /^Estado/.test(c)), 'A1: tirar a etiqueta do estado volta aos 6 pedidos', [b.conta, b.chips]);
  // Enter numa etiqueta, pelo teclado.
  await Q.locator('#fAtivos .fa-chip').first().focus();
  await Q.keyboard.press('Enter'); await espera(300);
  b = await barra(Q);
  ok(b.chips.length === 0 && b.conta === '5 pedidos' && b.vista === 'abertos', 'A5: Enter numa etiqueta tira esse filtro', b);

  // ---- 3. Favoritos ----
  await Q.selectOption('#fDono', 'Escritório Teste'); await Q.selectOption('#tbAgrupar', 'mes'); await espera(300);
  await Q.focus('#fFav'); await Q.keyboard.press('Enter'); await espera(200);
  let pop = await Q.evaluate(() => { const p = document.querySelector('.pop.fav'); return p ? { papel: p.getAttribute('role'), nome: p.getAttribute('aria-label') || '', campo: !!p.querySelector('#favNome'), rotuloCampo: (p.querySelector('#favNome') || { getAttribute: () => '' }).getAttribute('aria-label') || '' } : null; });
  ok(pop && pop.campo && /Favoritos/.test(pop.nome) && pop.rotuloCampo.length > 3, 'A3/A5: Enter em «Favoritos» abre a caixa dos favoritos, com nome e um campo com rótulo', pop);
  await Q.fill('#favNome', 'Do escritório por mês').catch(() => {}); await Q.keyboard.press('Enter'); await espera(300);
  let lf = await linhasFav(Q);
  ok(lf.length === 1 && lf[0].nome === 'Do escritório por mês' && !lf[0].omissao, 'A3: escrever um nome e Enter guarda a combinação atual', lf);
  ok(lf.length === 1 && lf[0].rotulos.length >= 4 && lf[0].rotulos.every((r) => r.length > 3), 'A5: usar, abrir por omissão, mudar o nome e apagar são botões com nome', lf[0] && lf[0].rotulos);
  await captura(Q, 'chefe-favoritos');
  await Q.keyboard.press('Escape'); await espera(200);
  ok(!(await Q.$('.pop.fav')) && await Q.evaluate(() => document.activeElement && document.activeElement.id === 'fFav'), 'A5: Esc fecha a caixa e o foco volta a «Favoritos»');
  b = await barra(Q);
  ok(b.favs.length === 1 && b.favs[0].nome === 'Do escritório por mês' && b.favs[0].ativo, 'A3: o favorito fica à vista na barra, aceso enquanto a combinação for a dele', b.favs);
  // Um segundo favorito, no Quadro, com outra combinação.
  await limpa(Q);
  await Q.selectOption('#fEstado', 'novo'); await espera(200);
  await vai(Q, 'pipeline');
  await guardaFav(Q, 'Novos no Quadro');
  await limpa(Q); await vai(Q, 'gerir');
  b = await barra(Q);
  ok(b.favs.length === 2 && b.favs.every((f) => !f.ativo) && b.conta === '5 pedidos', 'A3: (preparação) dois favoritos guardados, nenhum aceso depois de «Limpar»', b.favs);
  // Um toque.
  await Q.locator('#fAtivos .fav-chip', { hasText: 'Do escritório por mês' }).click(); await espera(350);
  b = await barra(Q);
  ok(b.dono === 'Escritório Teste' && b.grupo === 'mes' && b.conta === '2 pedidos' && b.tab === '#gerir' && b.favs.find((f) => f.nome === 'Do escritório por mês').ativo, 'A3: um toque no favorito repõe filtro, agrupar e vista', b);
  await Q.locator('#fAtivos .fav-chip', { hasText: 'Novos no Quadro' }).click(); await espera(450);
  b = await barra(Q);
  ok(b.tab === '#pipeline' && b.estado === 'novo' && b.dono === '' && /^2 pedidos/.test(b.quadro) && b.cartoes.length === 2, 'A3: o outro favorito leva ao Quadro com o filtro dele (a vista faz parte do favorito)', b);
  // Abrir por omissão.
  await abreFav(Q);
  await Q.locator('.pop.fav .fav-i', { hasText: 'Do escritório por mês' }).locator('.fav-omissao').click(); await espera(250);
  lf = await linhasFav(Q);
  ok(lf.find((x) => x.nome === 'Do escritório por mês').omissao && !lf.find((x) => x.nome === 'Novos no Quadro').omissao, 'A3: marcar um favorito como o que abre por omissão (só um de cada vez)', lf);
  await Q.keyboard.press('Escape');
  // Uma janela nova da mesma pessoa no mesmo aparelho: abre com o favorito por omissão.
  const Q2 = await abre(C.ctx, '#gerir');
  await Q2.waitForFunction((x) => document.getElementById('userTxt').textContent === x, CONTAS.chefe.nome); await Q2.waitForLoadState('networkidle'); await espera(500);
  b = await barra(Q2);
  ok(b.dono === 'Escritório Teste' && b.grupo === 'mes' && b.conta === '2 pedidos' && b.chips.some((c) => /Dono: Escritório Teste/.test(c)), 'A3: ao abrir o registo de novo, os Pedidos vêm com o favorito por omissão (e as etiquetas dizem-no)', b);
  await Q2.close();
  // Mudar o nome e apagar.
  await abreFav(Q);
  await Q.locator('.pop.fav .fav-i', { hasText: 'Novos no Quadro' }).locator('.fav-nome').click(); await espera(150);
  await Q.keyboard.press('Control+a'); await Q.keyboard.type('Novos'); await Q.keyboard.press('Enter'); await espera(250);
  lf = await linhasFav(Q);
  ok(lf.length === 2 && lf.some((x) => x.nome === 'Novos') && !lf.some((x) => x.nome === 'Novos no Quadro'), 'A3: mudar o nome de um favorito (Enter guarda)', lf);
  await Q.locator('.pop.fav .fav-i', { hasText: 'Novos' }).locator('.fav-apagar').click(); await espera(150);
  lf = await linhasFav(Q);
  ok(lf.length === 2, 'A3: apagar pede um segundo toque (o primeiro não apaga)', lf);
  await Q.locator('.pop.fav .fav-i', { hasText: 'Novos' }).locator('.fav-apagar').click(); await espera(250);
  lf = await linhasFav(Q);
  ok(lf.length === 1 && lf[0].nome === 'Do escritório por mês', 'A3: o segundo toque apaga o favorito', lf);
  await Q.keyboard.press('Escape'); await espera(150);
  ok(!(Q.__dialogos || []).length, 'A3: sem diálogos do browser nos favoritos', Q.__dialogos);
  const favGuardado = await Q.evaluate((email) => Object.keys(localStorage).filter((k) => /favorit/i.test(k)).map((k) => [k, k.indexOf(email) >= 0]), CONTAS.chefe.email);
  ok(favGuardado.length === 1 && favGuardado[0][1], 'A3: os favoritos ficam neste aparelho numa chave com o email da pessoa', favGuardado);
  const pedidosAntes = (await bd.json(`select count(*)::int as n from public.config where chave ilike '%favorit%'`))[0].n;
  ok(pedidosAntes === 0, 'A3: nada de favoritos na base de dados (sem SQL novo)');

  // ---- 4. Histórico ao lado, com autor ----
  await limpa(Q); await vai(Q, 'gerir');
  await Q.locator(`#tabela tr.tb-r[data-id="${P1}"] td.k-dono`).click(); await espera(200);
  await Q.locator('.pop [role=menuitem]', { hasText: 'Escritório Teste' }).click();
  await ateQue(async () => (await bd.json(`select dados ->> 'dono' as d from public.pedidos where id = '${P1}'`))[0].d === 'Escritório Teste');
  await espera(400);
  await abrePedido(Q, P1);
  let hi = await historico(Q);
  await captura(Q, 'chefe-ficha-historico');
  ok(hi.listas === 1 && hi.aoLado && !hi.noCorpo, 'A4: no computador o histórico está ao lado da ficha (uma só vez)', [hi.listas, hi.aoLado, hi.noCorpo]);
  ok(hi.aoLado && hi.topo < hi.janela[1] - 80 && hi.esquerda >= hi.corpoDireita - 2, 'A4: vê-se sem deslizar, à direita do corpo da ficha', [hi.topo, hi.esquerda, hi.corpoDireita, hi.janela]);
  ok(hi.titulo === 'Histórico' && /Histórico/.test(hi.nomeLado), 'A5: a coluna do histórico tem título e nome para leitores de ecrã', [hi.titulo, hi.nomeLado]);
  ok(hi.botoesNoLado === 0, 'A4: a coluna do histórico não junta botões à ficha', hi.botoesNoLado);
  ok(hi.principal !== null && hi.principal <= hi.janela[1] && hi.barraEstados !== null, 'A4: o botão principal e a barra de estados continuam à vista', [hi.principal, hi.barraEstados]);
  ok(hi.paginaLargura <= hi.janela[0] + 1 && hi.fichaLargura <= hi.janela[0], 'A4: a ficha com o histórico ao lado cabe na janela', [hi.fichaLargura, hi.paginaLargura]);
  let eDono = hi.entradas.find((e) => /Dono: Chefe Teste → Escritório Teste/.test(e.txt));
  ok(eDono && /Chefe Teste/.test(eDono.por) && hi.entradas.indexOf(eDono) === 0, 'A4: a mudança de agora diz o que mudou, quando e quem (a mais recente em cima)', hi.entradas.slice(0, 2));
  ok(eDono && /\d{2}\/\d{2}.*\d{2}:\d{2}/.test(eDono.txt), 'A4: cada entrada tem a data e a hora', eDono);
  const eVelha = hi.entradas.find((e) => /Pedido de teste registado/.test(e.txt));
  ok(eVelha && /autor não registado/i.test(eVelha.por), 'A4: a entrada antiga, sem autor guardado, diz «autor não registado» (não inventa)', eVelha);
  const eFolha = hi.entradas.find((e) => /Folha de obra guardada/.test(e.txt));
  ok(eFolha && /Escritório Teste/.test(eFolha.por) && /120,00 €/.test(eFolha.txt), 'A4: o chefe lê a entrada de outra pessoa com o nome dela e o valor', eFolha);
  const guardado = (await bd.json(`select dados -> 'historico' -> -1 as h from public.pedidos where id = '${P1}'`))[0].h;
  ok(guardado && guardado.por === 'Chefe Teste' && /Dono:/.test(guardado.texto), 'A4: o autor fica guardado na própria nota do histórico (campo «por»)', guardado);
  ok(await Q.evaluate(() => { const l = document.getElementById('fichaLado'), r = l && l.querySelector('[tabindex="0"]'); return !!r || (l && l.scrollHeight <= l.clientHeight + 1); }), 'A5: se o histórico for comprido, a lista alcança-se por Tab para deslizar com as setas');
  await Q.keyboard.press('Escape'); await espera(300);
  // Janela estreita no computador (menos de 1180 px): o histórico volta para o fim da ficha.
  await Q.setViewportSize({ width: 1000, height: 800 }); await espera(300);
  await abrePedido(Q, P1);
  hi = await historico(Q);
  ok(hi.listas === 1 && hi.noCorpo && !hi.aoLado && hi.entradas.some((e) => /Chefe Teste/.test(e.por)), 'A4: numa janela estreita o histórico fica no fim da ficha, com o autor', [hi.listas, hi.noCorpo, hi.aoLado]);
  await Q.setViewportSize({ width: 1366, height: 800 }); await espera(400);
  hi = await historico(Q);
  ok(hi.listas === 1 && hi.aoLado, 'A4: ao alargar a janela com a ficha aberta, o histórico passa para o lado', [hi.listas, hi.aoLado]);
  await Q.keyboard.press('Escape'); await espera(300);

  // ---- 3. Outra pessoa no mesmo aparelho ----
  await Q.selectOption('#fDono', 'Chefe Teste'); await espera(200);
  await Q.evaluate(() => document.getElementById('btnSair').click());
  await entra(Q, CONTAS.escritorio);
  await Q.waitForFunction((x) => document.getElementById('userTxt').textContent === x, CONTAS.escritorio.nome); await Q.waitForLoadState('networkidle'); await espera(500);
  await vai(Q, 'gerir');
  b = await barra(Q);
  ok(b.favs.length === 0, 'B3: o escritório, no mesmo aparelho, não vê os favoritos do chefe', b.favs);
  ok(b.dono === '' && b.chips.length === 0 && b.conta === '5 pedidos', 'B1: nem herda os filtros que o chefe deixou', b);
  await abreFav(Q);
  ok((await linhasFav(Q)).length === 0, 'B3: a caixa dos favoritos do escritório está vazia');
  await Q.keyboard.press('Escape');
  await guardaFav(Q, 'Tudo em aberto');
  // Filtros, Quadro e histórico com a conta do escritório.
  await Q.selectOption('#tbAgrupar', 'zona'); await Q.selectOption('#fDono', 'Chefe Teste'); await espera(300);
  b = await barra(Q);
  const contaE = b.conta;
  await vai(Q, 'pipeline');
  b = await barra(Q);
  ok(contaE === '2 pedidos' && /^2 pedidos/.test(b.quadro) && b.cartoes.length === 2 && b.chips.some((c) => /^Dono/.test(c)), 'B1: escritório: o filtro da Tabela vale no Quadro e a contagem bate', [contaE, b.quadro, b.cartoes]);
  await limpa(Q); await vai(Q, 'gerir');
  await abrePedido(Q, P1);
  hi = await historico(Q);
  ok(hi.aoLado && hi.entradas.some((e) => /Chefe Teste/.test(e.por)) && hi.entradas.some((e) => /autor não registado/i.test(e.por)), 'B4: escritório: histórico ao lado, com autores', hi.entradas.slice(0, 3));
  await Q.keyboard.press('Escape'); await espera(250);
  // O chefe volta a entrar: os favoritos dele continuam lá, os do escritório não se misturam.
  await Q.evaluate(() => document.getElementById('btnSair').click());
  await entra(Q, CONTAS.chefe);
  await Q.waitForFunction((x) => document.getElementById('userTxt').textContent === x, CONTAS.chefe.nome); await Q.waitForLoadState('networkidle'); await espera(500);
  await vai(Q, 'gerir');
  b = await barra(Q);
  ok(b.favs.length === 1 && b.favs[0].nome === 'Do escritório por mês', 'A3: o chefe volta a entrar e tem só os favoritos dele', b.favs);
  ok(C.ctx.erros.length === 0 && C.ctx.consola.length === 0, 'A/B: sem erros de JavaScript nem na consola', C.ctx.erros.concat(C.ctx.consola));

  // ================= C. Técnico, computador =================
  const T = await entrar(CONTAS.tecnico);
  const TP = T.page;
  await vai(TP, 'gerir');
  await TP.selectOption('#tbAgrupar', 'zona').catch(() => {}); await espera(300);
  g = await grupos(TP);
  ok(JSON.stringify(g.map((x) => x.nome)) === JSON.stringify(['Lisboa', 'Parque das Nações', 'Arredores', 'Sem zona']), 'C2: o técnico também agrupa por zona', g.map((x) => x.nome));
  ok(g.every((x) => !/€/.test(x.conta)), 'C2: os grupos do técnico não têm euros', g.map((x) => x.conta));
  await TP.selectOption('#tbAgrupar', 'mes').catch(() => {}); await TP.selectOption('#fDono', 'Chefe Teste'); await espera(300);
  b = await barra(TP);
  ok(b.chips.some((c) => /Agrupar.*Mês/.test(c)) && b.chips.some((c) => /^Dono/.test(c)) && b.limpar, 'C1: o técnico vê as etiquetas do que está ativo', b.chips);
  const contaT = b.conta;
  const opT = await TP.$$eval('#tbAgrupar option, #fEstado option', (os) => os.map((o) => o.textContent).join(' | '));
  ok(!/€|[Ff]atura[çc]|[Oo]rçamento em|valor/i.test(opT.replace(/Por faturar|Faturado[^|]*|Orçamento por fazer/g, '')), 'C1: as escolhas de filtro e de agrupar do técnico não falam de valores nem de faturação', opT);
  await guardaFav(TP, 'Os do chefe');
  await vai(TP, 'pipeline');
  b = await barra(TP);
  ok(n(b.quadro) === n(contaT) && b.cartoes.length === n(contaT) && b.favs.length === 1, 'C1/C3: técnico: a contagem bate no Quadro e o favorito dele está na barra', [contaT, b.quadro, b.cartoes, b.favs]);
  ok(!/€/.test(b.texto) && !/€/.test(await TP.$eval('#v-pipeline', (x) => x.innerText)), 'C1: técnico: nenhum euro na barra nem no Quadro');
  await abreFav(TP);
  ok(!/€|fatura/i.test(await TP.$eval('.pop.fav', (x) => x.innerText).catch(() => '€')), 'C3: técnico: a caixa dos favoritos não tem euros nem faturação');
  await TP.keyboard.press('Escape');
  await limpa(TP); await vai(TP, 'gerir');
  await abrePedido(TP, P1);
  hi = await historico(TP);
  await captura(TP, 'tecnico-ficha-historico');
  ok(hi.listas === 1 && hi.aoLado, 'C4: técnico no computador: histórico ao lado', [hi.listas, hi.aoLado]);
  ok(!/€/.test(hi.texto), 'C4: técnico: nenhum euro na ficha nem no histórico', hi.entradas);
  ok(!hi.entradas.some((e) => /Pagamento 1\/3/.test(e.txt)), 'C4: técnico: a entrada da cobrança não aparece', hi.entradas);
  const eOrc = hi.entradas.find((e) => /Orçamento ORC0007/.test(e.txt)), eFol = hi.entradas.find((e) => /Folha de obra guardada/.test(e.txt));
  ok(eOrc && !/1 000/.test(eOrc.txt) && eFol && !/120/.test(eFol.txt) && /Escritório Teste/.test(eFol.por), 'C4: técnico: as entradas com valores aparecem sem eles, com o autor', [eOrc, eFol]);
  ok(hi.entradas.some((e) => /Dono: Chefe Teste → Escritório Teste/.test(e.txt) && /Chefe Teste/.test(e.por)), 'C4: técnico: lê quem mudou o dono', hi.entradas.slice(0, 2));
  await TP.keyboard.press('Escape'); await espera(200);
  ok(T.ctx.erros.length === 0 && T.ctx.consola.length === 0, 'C: sem erros de JavaScript nem na consola', T.ctx.erros.concat(T.ctx.consola));

  // ================= D. Tablet 1024x768, dedo (o PED1 passou para o escritório em A4: o chefe fica com 2 abertos) =================
  const D = await entrar(CONTAS.chefe, { largura: 1024, altura: 768, tatil: true });
  const DP = D.page;
  await vai(DP, 'gerir');
  await DP.selectOption('#fDono', 'Chefe Teste'); await espera(300);
  b = await barra(DP);
  await captura(DP, 'tablet-lista-filtros');
  ok(b.aVista && b.chips.some((c) => /^Dono/.test(c)) && b.limpar && b.conta === '2 pedidos', 'D1: tablet: etiqueta e «Limpar» na lista', b);
  ok(b.alturas.every((a) => a >= 44), 'D5: tablet: as etiquetas têm pelo menos 44 px de altura', b.alturas);
  ok(b.larguraPagina <= b.janela + 1, 'D: tablet: a página não desliza para o lado', [b.larguraPagina, b.janela]);
  await vai(DP, 'pipeline');
  b = await barra(DP);
  ok(/^2 pedidos/.test(b.quadro) && b.cartoes.length === 2 && b.chips.some((c) => /^Dono/.test(c)), 'D1: tablet: o filtro vale no Quadro e a contagem bate', [b.quadro, b.cartoes]);
  ok(b.larguraPagina <= b.janela + 1, 'D: tablet: o Quadro com a barra dos filtros não alarga a página', [b.larguraPagina, b.janela]);
  await vai(DP, 'gerir');
  await DP.locator(`#lista .t-row[data-id="${P3}"] .t-nome`).click(); await espera(500);
  ok(await DP.evaluate(() => !document.getElementById('sheetWrap').hidden), 'D4: (preparação) tocar na linha abre a ficha ao lado da lista');
  await abrePedido(DP, P1);
  hi = await historico(DP);
  await captura(DP, 'tablet-ficha');
  ok(hi.listas === 1 && hi.noCorpo && !hi.aoLado, 'D4: tablet: o histórico fica no fim da ficha, como estava', [hi.listas, hi.noCorpo, hi.aoLado]);
  ok(hi.entradas.some((e) => /Chefe Teste/.test(e.por)) && hi.entradas.some((e) => /autor não registado/i.test(e.por)), 'D4: tablet: com o autor de cada entrada', hi.entradas.slice(0, 3));
  ok(hi.paginaLargura <= hi.janela[0] + 1, 'D4: tablet: a ficha não alarga a página', [hi.paginaLargura, hi.janela]);
  b = await barra(DP);
  ok(b.dono === 'Chefe Teste', 'D1: tablet: com a ficha aberta ao lado o filtro mantém-se', b.dono);
  ok(D.ctx.erros.length === 0 && D.ctx.consola.length === 0, 'D: sem erros de JavaScript nem na consola', D.ctx.erros.concat(D.ctx.consola));

  // ================= E. Telemóvel 390x844 =================
  const M = await entrar(CONTAS.chefe, { largura: 390, altura: 844, tatil: true });
  const MP = M.page;
  await vai(MP, 'gerir');
  await MP.selectOption('#fDono', 'Chefe Teste'); await espera(300);
  b = await barra(MP);
  await captura(MP, 'telemovel-lista-filtros');
  ok(b.aVista && b.chips.some((c) => /^Dono/.test(c)) && b.limpar && b.conta === '2 pedidos', 'E1: telemóvel: etiqueta e «Limpar» na lista', b);
  ok(b.alturas.every((a) => a >= 44), 'E5: telemóvel: as etiquetas têm pelo menos 44 px de altura', b.alturas);
  ok(b.larguraPagina <= b.janela + 1, 'E: telemóvel: a página não desliza para o lado', [b.larguraPagina, b.janela]);
  ok(!b.chips.some((c) => /^Agrupar/.test(c)), 'E2: telemóvel: a lista não tem grupos, por isso não há etiqueta de agrupar', b.chips);
  await vai(MP, 'pipeline');
  b = await barra(MP);
  ok(/^2 pedidos/.test(b.quadro) && b.cartoes.length === 2, 'E1: telemóvel: o filtro vale no Quadro e a contagem bate', [b.quadro, b.cartoes]);
  ok(b.larguraPagina <= b.janela + 1, 'E: telemóvel: o Quadro com a barra dos filtros não alarga a página', [b.larguraPagina, b.janela]);
  await tiraChip(MP, /^Dono/);
  await vai(MP, 'gerir');
  b = await barra(MP);
  ok(b.conta === '5 pedidos' && b.chips.length === 0, 'E1: telemóvel: tirar a etiqueta no Quadro vale na lista', [b.conta, b.chips]);
  await MP.locator(`#lista .t-row[data-id="${P1}"] .t-nome`).click(); await espera(500);
  hi = await historico(MP);
  await captura(MP, 'telemovel-ficha');
  ok(hi.listas === 1 && hi.noCorpo && !hi.aoLado && hi.entradas.some((e) => /Chefe Teste/.test(e.por)), 'E4: telemóvel: o histórico fica no fim da ficha, com o autor', [hi.listas, hi.noCorpo, hi.aoLado]);
  ok(hi.paginaLargura <= hi.janela[0] + 1, 'E4: telemóvel: a ficha não alarga a página', [hi.paginaLargura, hi.janela]);
  ok(M.ctx.erros.length === 0 && M.ctx.consola.length === 0, 'E: sem erros de JavaScript nem na consola', M.ctx.erros.concat(M.ctx.consola));

  await fim();
} catch (e) { await rebentou(e); }
