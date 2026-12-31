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
   6. (28/12/2026) O que se vê bate certo com os filtros à vista: no computador, no tablet e no telemóvel, o que muda numa
      vista refaz a outra, já desenhada, nos dois sentidos (procura, dono, ordem, favorito, urgência do telemóvel).
   7. Um número abre exatamente os pedidos que contou, com filtros e grupos recolhidos esquecidos de antes: os de Hoje, os
      «Ver todos», as fugas, uma a uma, e o «Ver todos» do Procurar.
   8. Grupos recolhidos: abrem-se durante uma procura, são de cada conta e «Limpar» reabre-os.
   9. O autor no histórico do que a base escreve: o nome de quem tocou, «automático» no motor, «site» no pedido do site.
  10. Um pedido novo que o filtro esconde: a mensagem diz-o, com «Limpar», e a coluna vazia do Quadro diz porquê. O favorito
      de um dono sem pedidos mostra zero e diz porquê. O mês de um pedido sem data é o da hora de Lisboa.
   Uso: node website/tests/registo-flexibilidade.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, PED, ANO, listasDeHoje } from './registo/comum.mjs';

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
const vai = async (page, v) => { await page.evaluate((h) => { location.hash = '#' + h; }, v); await espera(400); if (v === 'hoje') await listasDeHoje(page); };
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

  // ================= F. O que se vê bate certo com os filtros à vista (revisão de 28/12/2026) =================
  for (const x of [C, T, D, M]) await x.ctx.close();
  bd.repoe();
  await bd.sql(`insert into public.segredos (nome, hash) values ('site_entrada', encode(extensions.digest('chave-de-teste', 'sha256'), 'hex')) on conflict (nome) do update set hash = excluded.hash`);
  const ha = (d) => new Date(Date.now() - d * 864e5).toISOString();
  const NOVO = (i) => `PED${String(100 + i).padStart(4, '0')}_${ANO}`;
  const mete = (id, o) => bd.sql(`insert into public.pedidos (id, dados) values ('${id}', '${JSON.stringify({ contacto: '900 000 080', localidade: 'Rua Inventada 9, 1000-009 Lisboa', tipo: 'reparacao', origem: 'telefone', prioridade: 'P3', estado: 'novo',
    criado: ha(20), entrouNoEstado: ha(20), ultimoContacto: ha(2), dataPedido: ha(20).slice(0, 10), proximaAcao: 'Ligar ao cliente de teste', dataProximaAcao: hojeLx(), acumuladoH: 0, seguimentos: 0, historico: [], ...o }).replace(/'/g, "''")}'::jsonb)`);
  // Doze pedidos novos com o prazo passado, dois deles sem dono; e um caso de cada regra das fugas e dos números de Hoje, com
  // outro parecido que não conta.
  for (let i = 1; i <= 12; i++) await mete(NOVO(i), { cliente: `Cliente Fictício Lote ${String(i).padStart(2, '0')}`, dono: i > 10 ? null : i % 2 ? 'Chefe Teste' : 'Escritório Teste', prioridade: i % 3 ? 'P3' : 'P2' });
  const amanha = new Date(Date.now() + 864e5).toISOString().slice(0, 10), emDias = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  await mete(NOVO(21), { cliente: 'Cliente Fictício Fornecedor A', dono: 'Chefe Teste', estado: 'espera_fornecedor', esperaDe: 'em_execucao', dataProximaAcao: emDias(5) });
  await mete(NOVO(22), { cliente: 'Cliente Fictício Fornecedor B', dono: 'Chefe Teste', estado: 'espera_fornecedor', esperaDe: 'em_execucao', entrouNoEstado: ha(0), dataProximaAcao: emDias(5) });
  await mete(NOVO(23), { cliente: 'Cliente Fictício Obra A', dono: 'Chefe Teste', estado: 'em_execucao', num: `ORC0090_${ANO}`, dataAceite: ha(3).slice(0, 10), obra: { dataInstalacao: amanha }, entrouNoEstado: ha(0), dataProximaAcao: emDias(5) });
  await mete(NOVO(24), { cliente: 'Cliente Fictício Obra B', dono: 'Chefe Teste', estado: 'em_execucao', num: `ORC0091_${ANO}`, dataAceite: ha(3).slice(0, 10), obra: { dataInstalacao: emDias(20) }, entrouNoEstado: ha(0), dataProximaAcao: emDias(5) });
  await mete(NOVO(25), { cliente: 'Empresa Fictícia Fatura A', dono: 'Escritório Teste', estado: 'faturado', fatura: `FT 80/${ANO}`, dataFatura: ha(80).slice(0, 10), valorFatura: 100, entrouNoEstado: ha(80), dataProximaAcao: emDias(5) });
  await mete(NOVO(26), { cliente: 'Empresa Fictícia Fatura B', dono: 'Escritório Teste', estado: 'faturado', fatura: `FT 81/${ANO}`, dataFatura: ha(45).slice(0, 10), valorFatura: 100, entrouNoEstado: ha(45), dataProximaAcao: emDias(5) });
  await mete(NOVO(27), { cliente: 'Empresa Fictícia Fatura C', dono: 'Escritório Teste', estado: 'faturado', fatura: `FT 82/${ANO}`, dataFatura: ha(2).slice(0, 10), valorFatura: 100, entrouNoEstado: ha(2), dataProximaAcao: emDias(5) });
  await mete(NOVO(28), { cliente: 'Cliente Fictício Orçamento', dono: 'Escritório Teste', estado: 'orcamento_por_fazer', entrouNoEstado: ha(0), dataProximaAcao: emDias(5) });
  await mete(NOVO(29), { cliente: 'Cliente Fictício Por Faturar', dono: 'Escritório Teste', estado: 'por_faturar', entrouNoEstado: ha(0), dataProximaAcao: emDias(5), num: `ORC0092_${ANO}`, dataFecho: ha(65).slice(0, 10) });
  for (let i = 30; i <= 36; i++) await mete(NOVO(i), { cliente: `Empresa Fictícia Atrasada ${i}`, dono: 'Escritório Teste', estado: 'faturado', fatura: `FT ${i}/${ANO}`, dataFatura: ha(50).slice(0, 10), valorFatura: 10, entrouNoEstado: ha(50), dataProximaAcao: emDias(5) });
  for (let i = 40; i <= 46; i++) await mete(NOVO(i), { cliente: `Cliente Fictício Por Orçamentar ${i}`, dono: 'Escritório Teste', estado: 'orcamento_por_fazer', entrouNoEstado: ha(0), dataProximaAcao: emDias(5) });
  // Duas marcações à mesma hora, com o mesmo técnico: um conflito na agenda em dois pedidos (um deles já com alerta).
  await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim) select p, 'visita', array[t.id], date_trunc('hour', now()) + interval '9 days', date_trunc('hour', now()) + interval '9 days 1 hour' from public.tecnicos t, unnest(array['${NOVO(1)}', '${NOVO(28)}']) p`);

  const visiveis = (page) => page.evaluate(() => { const vis = (x) => x.offsetParent !== null; const de = (s) => [...document.querySelectorAll(s)].filter(vis).map((e) => e.getAttribute('data-id'));
    const t = de('#tabela tr.tb-r'); return { linhas: (t.length ? t : de('#lista .t-row')).sort(), cartoes: de('#board .kcard').sort(), mosaico: [...document.querySelectorAll('#mosaico .tile .tn')].filter(vis).map((e) => e.textContent).sort(),
      urgencia: [...document.querySelectorAll('#mosLeg button b')].filter(vis).map((e) => Number(e.textContent)).reduce((a, b) => a + b, 0) }; });
  const recarrega = async (page, conta) => { await page.reload(); await page.waitForFunction((x) => document.getElementById('userTxt').textContent === x, conta.nome); await page.waitForLoadState('networkidle'); await espera(500); };
  const procura = async (page, t) => { await page.fill('#q', t); await espera(500); };

  // ---- 6. Nos dois sentidos, em três ecrãs ----
  for (const [ecra, disp] of [['computador', {}], ['tablet', { largura: 1024, altura: 768, tatil: true }], ['telemóvel', { largura: 390, altura: 844, tatil: true }]]) {
    const X = await entrar(CONTAS.chefe, disp), P = X.page;
    await vai(P, 'gerir'); const tudo = (await visiveis(P)).linhas;
    await vai(P, 'pipeline'); ok((await visiveis(P)).cartoes.length === tudo.length && tudo.length > 30, `F6 ${ecra}: (preparação) o Quadro mostra todos os abertos`, [tudo.length, (await visiveis(P)).cartoes.length]);
    // Procurar na Tabela, com o Quadro já desenhado, e abri-lo.
    await vai(P, 'gerir'); await procura(P, 'Lote 0'); await vai(P, 'pipeline');
    let v = await visiveis(P); b = await barra(P);
    ok(v.cartoes.length === 9 && b.chips.some((c) => /^Procura: Lote 0/.test(c)) && /^9 pedidos/.test(b.quadro), `F6 ${ecra}: a procura feita na lista vale no Quadro já desenhado`, [v.cartoes.length, b.chips, b.quadro]);
    // O caso da revisão: recarregar no Quadro com a procura, apagá-la na lista e voltar.
    await recarrega(P, CONTAS.chefe); await vai(P, 'gerir'); await procura(P, ''); await vai(P, 'pipeline');
    v = await visiveis(P); b = await barra(P);
    ok(v.cartoes.length === tudo.length && !b.chips.length && n(b.quadro) === tudo.length, `F6 ${ecra}: apagar a procura na lista devolve todos os pedidos ao Quadro, sem etiquetas`, [v.cartoes.length, tudo.length, b.chips, b.quadro]);
    // Ao contrário: mudar no Quadro e ver a lista; e com Esc, em vez de apagar à mão.
    await procura(P, 'Lote 1'); await vai(P, 'gerir'); v = await visiveis(P);
    ok(v.linhas.length === 3, `F6 ${ecra}: a procura feita no Quadro vale na lista`, v.linhas);
    if (ecra === 'telemóvel') ok(v.mosaico.length === 3 && v.mosaico.every((x) => /Lote 1/.test(x)) && v.urgencia === 3, 'F6 telemóvel: os botões da urgência e os mosaicos por cima da lista seguem a procura', [v.mosaico, v.urgencia]);
    await P.focus('#q'); await P.keyboard.press('Escape'); await espera(400); await vai(P, 'pipeline');
    ok((await visiveis(P)).cartoes.length === tudo.length, `F6 ${ecra}: Esc na procura da lista também refaz o Quadro`);
    // O dono, na lista e de volta no Quadro; a urgência, no telemóvel.
    await vai(P, 'gerir'); await P.selectOption('#fDono', 'Sem dono'); await espera(300); await vai(P, 'pipeline'); v = await visiveis(P);
    ok(v.cartoes.length === 2, `F6 ${ecra}: o dono escolhido na lista vale no Quadro`, v.cartoes);
    if (ecra === 'telemóvel') {
      await vai(P, 'gerir'); v = await visiveis(P);
      ok(v.mosaico.length === 2 && v.urgencia === 2, 'F6 telemóvel: os mosaicos seguem o dono', [v.mosaico, v.urgencia]);
      await limpa(P); await P.locator('#mosLeg button', { hasText: 'Alta' }).click(); await espera(300);
      const deP2 = (await visiveis(P)).linhas; await vai(P, 'pipeline'); v = await visiveis(P);
      ok(deP2.length > 0 && deP2.length < tudo.length && JSON.stringify(v.cartoes) === JSON.stringify(deP2), 'F6 telemóvel: a urgência escolhida nos botões vale no Quadro', [deP2.length, v.cartoes.length]);
    }
    await limpa(P);
    if (ecra === 'computador') {
      // A ordem e um favorito, com a outra vista já desenhada.
      await vai(P, 'gerir'); await procura(P, 'Lote 0'); await guardaFav(P, 'Lote zero'); await limpa(P); await vai(P, 'pipeline'); await vai(P, 'gerir');
      await P.click('#tabela th[data-col=cliente] .tb-ord'); await P.click('#tabela th[data-col=cliente] .tb-ord'); await espera(200); await vai(P, 'pipeline');
      const nomesQ = (await barra(P)).cartoesNovo.filter((x) => /Lote/.test(x));
      ok(nomesQ.length === 12 && JSON.stringify(nomesQ) === JSON.stringify(nomesQ.slice().sort().reverse()), 'F6 computador: a ordem mudada na Tabela vale no Quadro já desenhado', nomesQ);
      await P.locator('#fAtivos .fav-chip', { hasText: 'Lote zero' }).click(); await espera(400);
      ok((await visiveis(P)).linhas.length === 9 && (await barra(P)).tab === '#gerir', 'F6 computador: um favorito tocado no Quadro leva à Tabela com os pedidos dele');
      await vai(P, 'pipeline'); ok((await visiveis(P)).cartoes.length === 9, 'F6 computador: e ao voltar o Quadro mostra os mesmos');
    }
    ok(X.ctx.erros.length === 0, `F6 ${ecra}: sem erros de JavaScript`, X.ctx.erros);
    await X.ctx.close();
  }

  // ---- 7. Um número abre exatamente os pedidos que contou ----
  const F = await entrar(CONTAS.chefe), FP = F.page;
  // Filtros esquecidos de propósito: uma procura, um dono, a prioridade, uma vista e um grupo recolhido.
  const esquece = async () => {
    await vai(FP, 'gerir'); await limpa(FP);
    const novoG = FP.locator('#tabela tbody.tb-g .tb-gt', { hasText: 'Novo' }); if (await novoG.getAttribute('aria-expanded') === 'true') { await novoG.click(); await espera(200); }
    await FP.selectOption('#fDono', 'Chefe Teste'); await FP.evaluate(() => { const e = document.getElementById('fPrio'); e.value = 'P1'; e.dispatchEvent(new Event('change')); }); await procura(FP, 'nada disto existe');
  };
  // Depois do toque: a contagem escrita, as linhas à vista e nenhum filtro de antes nas etiquetas.
  const bate = async (N, nome) => {
    await espera(350); const v = await visiveis(FP); b = await barra(FP);
    ok(N > 0 && b.tab === '#gerir' && n(b.conta) === N && v.linhas.length === N && !b.chips.some((c) => /^(Procura|Dono|Prioridade|Cliente|Vista)/.test(c)), `F7: ${nome} (${N}) abre exatamente esses pedidos`, [N, b.conta, v.linhas.length, b.chips]);
    return v.linhas;
  };
  await esquece(); await vai(FP, 'hoje');
  let kpi = FP.locator('#hjKpis .kpi', { hasText: 'Atrasados' }), N = Number(await kpi.locator('.k-v').textContent());
  await kpi.click(); const atr = await bate(N, 'Hoje › «Atrasados»');
  ok(atr.filter((x) => /^PED01(0\d|1[0-2])_/.test(x)).length === 12, 'F7: (preparação) entre eles os doze do lote', atr);
  await captura(FP, 'chefe-numero-atrasados');
  await esquece(); await vai(FP, 'hoje');
  let vt = FP.locator('#hjAl .hj-mais'); N = n(await vt.textContent());
  await vt.click(); const alt = await bate(N, 'Hoje › Alertas › «Ver todos»');
  ok(alt.includes(NOVO(1)) && alt.includes(NOVO(28)), 'F7: os alertas incluem os pedidos com um conflito na agenda', alt);
  for (const [caixa, nome] of [['#hsOrc', 'Orçamentos › «Ver todos»'], ['#hsFat', 'Por faturar e por receber › «Ver todos»']]) {
    await esquece(); await vai(FP, 'hoje');
    vt = FP.locator(`${caixa} .hj-mais`); N = n(await vt.textContent().catch(() => '')); await vt.click({ timeout: 3000 }).catch(() => {}); await bate(N, `Hoje › ${nome}`);
  }
  // No tablet o Admin tem ainda os números do negócio.
  // As fugas, uma a uma.
  await limpa(FP); await vai(FP, 'pipeline');
  const nf = await FP.$$eval('#fugas .fuga', (xs) => xs.map((x) => [x.querySelector('.ft').firstChild.textContent, Number(x.querySelector('.fi').textContent)]));
  const dePedidos = nf.filter((x) => !/^Clientes/.test(x[0]));
  ok(['Pedido aberto sem dono', 'Prazo do passo passado', 'Pergunta ao fornecedor', 'Obra com passo por fazer', 'Pagamento em atraso', 'Ganho sem fatura'].every((k) => dePedidos.some((x) => x[0].indexOf(k) === 0)), 'F7: (preparação) há fugas de cada tipo', nf);
  ok((dePedidos.find((x) => /fornecedor/.test(x[0])) || [])[1] === 1 && (dePedidos.find((x) => /^Obra/.test(x[0])) || [])[1] === 1, 'F7: (preparação) o parecido que não conta fica de fora', dePedidos);
  for (const [nome, N1] of dePedidos) { await esquece(); await vai(FP, 'pipeline'); await FP.locator('#fugas .fuga', { hasText: nome }).click(); await bate(N1, `fuga «${nome}»`); }
  // «Ver todos» do Procurar.
  await esquece(); await FP.click('#btnProcurar'); await FP.fill('#procQ', 'Lote'); await espera(450);
  vt = FP.locator('#procRes .pr-mais'); N = n(await vt.textContent()); await vt.click(); await espera(400);
  let vv = await visiveis(FP); b = await barra(FP);
  ok(N === 12 && n(b.conta) === 12 && vv.linhas.length === 12 && b.q === 'Lote' && !b.chips.some((c) => /^(Dono|Prioridade|Cliente)/.test(c)), 'F7: «Ver todos (12)» do Procurar abre os 12', [N, b.conta, vv.linhas.length, b.chips]);

  // ---- 8. Grupos recolhidos ----
  await limpa(FP); await FP.selectOption('#tbAgrupar', 'dono'); await espera(300);
  await FP.locator('#tabela tbody.tb-g .tb-gt', { hasText: 'Chefe Teste' }).click(); await espera(250);
  ok((await grupos(FP)).find((x) => x.nome === 'Chefe Teste').aberto === false, 'F8: (preparação) o grupo do chefe recolhido');
  await procura(FP, 'Lote 03');
  g = await grupos(FP); vv = await visiveis(FP);
  ok(vv.linhas.length === 1 && vv.linhas[0] === NOVO(3) && g.every((x) => x.aberto), 'F8: durante uma procura os grupos abrem-se: o resultado vê-se', [vv.linhas, g.map((x) => [x.nome, x.aberto])]);
  await FP.locator('#tabela tbody.tb-g .tb-gt', { hasText: 'Chefe Teste' }).click(); await espera(250);
  ok((await grupos(FP)).find((x) => x.nome === 'Chefe Teste').aberto === false, 'F8: recolher durante a procura continua a funcionar');
  await procura(FP, 'Lote 02'); await procura(FP, '');
  g = await grupos(FP);
  ok(g.find((x) => x.nome === 'Chefe Teste').aberto === false && g.find((x) => x.nome === 'Escritório Teste').aberto, 'F8: acabada a procura, volta a escolha da pessoa', g.map((x) => [x.nome, x.aberto]));
  await recarrega(FP, CONTAS.chefe);
  g = await grupos(FP);
  ok(g.length > 1 && g.find((x) => x.nome === 'Chefe Teste').aberto === false, 'F8: e continua depois de recarregar', g.map((x) => [x.nome, x.aberto]));
  // Outra conta no mesmo computador: nem o agrupamento nem os grupos recolhidos.
  const troca = async (conta) => { await FP.evaluate(() => document.getElementById('btnSair').click()); await entra(FP, conta); await FP.waitForFunction((x) => document.getElementById('userTxt').textContent === x, conta.nome); await FP.waitForLoadState('networkidle'); await espera(500); await vai(FP, 'gerir'); };
  await troca(CONTAS.escritorio);
  g = await grupos(FP); b = await barra(FP);
  ok(b.grupo === 'estado' && g.every((x) => x.aberto) && (await visiveis(FP)).linhas.length === n(b.conta), 'F8: quem entra a seguir no mesmo computador não herda grupos recolhidos nem o agrupamento', [b.grupo, g.map((x) => [x.nome, x.aberto]), b.conta]);
  await FP.locator('#tabela tbody.tb-g .tb-gt', { hasText: 'Faturado' }).click(); await espera(200);
  await troca(CONTAS.chefe);
  g = await grupos(FP); b = await barra(FP);
  ok(b.grupo === 'dono' && g.find((x) => x.nome === 'Chefe Teste').aberto === false && g.find((x) => x.nome === 'Escritório Teste').aberto, 'F8: o chefe volta a entrar e tem as escolhas dele', [b.grupo, g.map((x) => [x.nome, x.aberto])]);
  await limpa(FP); await FP.selectOption('#tbAgrupar', 'dono'); await espera(300);
  ok((await grupos(FP)).every((x) => x.aberto), 'F8: «Limpar» reabre os grupos recolhidos', (await grupos(FP)).map((x) => [x.nome, x.aberto]));
  // As chaves antigas, sem conta: o agrupamento aproveita-se, os grupos recolhidos não.
  await FP.evaluate(() => { Object.keys(localStorage).filter((k) => /^registo-(agrupar|grupos-fechados)/.test(k)).forEach((k) => localStorage.removeItem(k)); localStorage.setItem('registo-agrupar', 'tipo'); localStorage.setItem('registo-grupos-fechados', '{"tipo|reparacao":true}'); });
  const FN = await abre(F.ctx, '#gerir'); // uma janela nova: a que está aberta guarda o que tinha à vista
  await FN.waitForFunction((x) => document.getElementById('userTxt').textContent === x, CONTAS.chefe.nome); await FN.waitForLoadState('networkidle'); await espera(500);
  g = await grupos(FN); b = await barra(FN);
  ok(b.grupo === 'tipo' && g.length > 1 && g.every((x) => x.aberto) && await FN.evaluate(() => !localStorage.getItem('registo-agrupar') && !localStorage.getItem('registo-grupos-fechados')), 'F8: o agrupamento guardado antes desta versão passa para a conta; os grupos recolhidos deitam-se fora', [b.grupo, g.map((x) => [x.nome, x.aberto])]);
  await FN.close();
  await limpa(FP);

  // ---- 10. Um pedido novo que o filtro esconde; o favorito de um dono sem pedidos; o mês ----
  await vai(FP, 'pipeline'); await FP.selectOption('#fDono', 'Sem dono'); await espera(300);
  const colunas = () => FP.$$eval('#board .col', (cs) => Object.fromEntries(cs.map((c) => [c.getAttribute('data-estado'), (c.querySelector('.vazio') || { textContent: '' }).textContent])));
  let col = await colunas();
  ok(col.faturado === 'Nenhum com estes filtros.' && col.visita_marcada !== undefined && col.novo === '', 'F10: uma coluna com pedidos escondidos diz «Nenhum com estes filtros.»', col);
  ok(Object.entries(col).filter(([, t]) => t === 'Nenhum pedido neste passo.').every(([k]) => k !== 'faturado' && k !== 'orcamento_por_fazer') && Object.values(col).includes('Nenhum pedido neste passo.'), 'F10: uma coluna mesmo vazia continua a dizer «Nenhum pedido neste passo.»', col);
  const registaNovo = async (nome) => { await FP.click('#railNovo'); await FP.waitForSelector('#d-cliente', { state: 'visible' }); await espera(200); await FP.fill('#d-cliente', nome); await FP.fill('#d-contacto', '900 000 091'); await FP.fill('#d-localidade', 'Rua Inventada 91, 1000-091 Lisboa');
    await FP.selectOption('#d-tipo', 'reparacao'); await FP.fill('#d-desc', 'Avaria de teste'); await FP.click('#t-ok'); return ateQue(async () => ((await bd.json(`select id from public.pedidos where dados ->> 'cliente' = '${nome}'`))[0] || {}).id); };
  const idN = await registaNovo('Cliente Fictício Escondido'); await espera(400);
  const aviso1 = await FP.textContent('#toast');
  ok(idN && aviso1.includes(`${idN} registado. Não aparece aqui por causa do filtro.`) && await FP.isVisible('#toast button'), 'F10: um pedido novo que o filtro esconde: a mensagem diz porquê, com «Limpar»', aviso1);
  await captura(FP, 'chefe-novo-escondido');
  await FP.locator('#toast button', { hasText: 'Limpar' }).click({ timeout: 3000 }).catch(() => {}); await espera(400);
  ok(await FP.evaluate(() => !document.getElementById('sheetWrap').hidden) && (await visiveis(FP)).cartoes.includes(idN), 'F10: «Limpar» na mensagem mostra-o no Quadro, sem fechar a ficha');
  await FP.click('#btnClose'); await espera(300);
  const idV = await registaNovo('Cliente Fictício À Vista'); await espera(400);
  ok(idV && !/filtro/.test(await FP.textContent('#toast')), 'F10: sem filtro, a mensagem é a de sempre', await FP.textContent('#toast'));
  await FP.click('#btnClose'); await espera(300);

  await vai(FP, 'gerir'); await FP.selectOption('#fDono', 'Escritório Teste'); await guardaFav(FP, 'Do escritório'); await limpa(FP);
  await bd.sql(`update public.pedidos set dados = dados || '{"dono": "Chefe Teste"}' where dados ->> 'dono' = 'Escritório Teste'`);
  await recarrega(FP, CONTAS.chefe);
  await FP.locator('#fAtivos .fav-chip', { hasText: 'Do escritório' }).click(); await espera(400);
  vv = await visiveis(FP); b = await barra(FP);
  const vazio = await FP.evaluate(() => [...document.querySelectorAll('.t-vazio')].filter((e) => e.offsetParent).map((e) => e.textContent).join(' '));
  ok(vv.linhas.length === 0 && b.conta === '0 pedidos' && b.dono === 'Escritório Teste' && b.chips.some((c) => c === 'Dono: Escritório Teste') && /Escritório Teste não tem nenhum pedido/.test(vazio), 'F10: o favorito de um dono sem pedidos mostra zero e diz porquê', [vv.linhas.length, b.conta, b.chips, vazio]);
  await captura(FP, 'chefe-dono-sem-pedidos');
  await vai(FP, 'pipeline'); b = await barra(FP);
  ok(b.cartoes.length === 0 && /^0 pedidos/.test(b.quadro) && /Escritório Teste não tem nenhum pedido/.test(b.quadro), 'F10: no Quadro também', b.quadro);
  await limpa(FP); await vai(FP, 'gerir');

  await mete(`PED0190_${ANO}`, { cliente: 'Cliente Fictício Meia-noite', dono: 'Chefe Teste', dataPedido: null, criado: '2026-06-30T23:30:00.000Z' });
  await mete(`PED0191_${ANO}`, { cliente: 'Cliente Fictício Inverno', dono: 'Chefe Teste', dataPedido: null, criado: '2026-01-31T23:30:00.000Z' });
  await recarrega(FP, CONTAS.chefe); await FP.selectOption('#tbAgrupar', 'mes'); await espera(300);
  const mesDe = (id) => FP.evaluate((x) => { const l = document.querySelector(`#tabela tr.tb-r[data-id="${x}"]`); return l ? l.closest('tbody').querySelector('.tb-gt').textContent.replace(/[▸▾]/g, '').trim() : null; }, id);
  ok(await mesDe(`PED0190_${ANO}`) === 'julho de 2026' && await mesDe(`PED0191_${ANO}`) === 'janeiro de 2026', 'F10: o mês de um pedido sem data é o da hora de Lisboa (00:30 de 1 de julho é julho; de inverno não muda)', [await mesDe(`PED0190_${ANO}`), await mesDe(`PED0191_${ANO}`)]);

  // ---- 9. O autor do que a base escreve ----
  const como = (email, s) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email })}'; ${s}; commit;`);
  await bd.sql(`update public.pedidos set dados = dados || '{"dono": "Escritório Teste"}' where id = '${P2}'`);
  await como(CONTAS.escritorio.email, `select public.agenda_marcar('${P2}', 'visita', (select array_agg(id) from public.tecnicos), now() + interval '20 days', now() + interval '20 days 1 hour', null, null)`);
  await como(CONTAS.escritorio.email, `select public.agenda_cancelar((select max(id) from public.marcacoes where pedido_id = '${P2}'))`);
  await como(CONTAS.escritorio.email, `select public.seg_enviar((select id from public.seguimentos where pedido_id = '${P2}' and estado = 'pendente' and fechado_em is null order by id desc limit 1))`);
  await bd.sql(`select public.seg_patch('${P2}', '{}'::jsonb, 'Rascunho pronto: teste', 'motor')`);
  const doSite = (await bd.sql(`begin; set local role anon; select public.pedido_do_site(p_chave := 'chave-de-teste', p_referencia := 'REF-F9', p_cliente := 'Cliente Fictício do Site', p_telefone := '900 000 092', p_email := null, p_localidade := 'Lisboa', p_tipo := 'reparacao', p_descricao := 'Avaria de teste', p_formulario := 'contacto'); commit;`)).trim();
  await recarrega(FP, CONTAS.chefe); await abrePedido(FP, P2);
  hi = await historico(FP);
  const por = (re) => (hi.entradas.find((x) => re.test(x.txt)) || {}).por;
  ok(['marcada para', 'cancelada', 'enviado por'].every((t) => por(new RegExp(t)) === 'por Escritório Teste'), 'F9: marcar, cancelar e enviar um seguimento ficam com o nome de quem o fez', hi.entradas.slice(0, 6));
  ok(por(/Rascunho pronto/) === 'automático', 'F9: o que o motor fez diz «automático»', por(/Rascunho pronto/));
  ok(por(/Pedido de teste registado/) === 'autor não registado', 'F9: a entrada antiga, sem autor, continua com «autor não registado»', hi.entradas.slice(-1));
  await captura(FP, 'chefe-historico-autores');
  await abrePedido(FP, doSite); hi = await historico(FP);
  ok(hi.entradas.length > 0 && hi.entradas.every((x) => x.por === 'site'), 'F9: o que veio do site diz «site»', hi.entradas);
  await FP.keyboard.press('Escape');
  ok(F.ctx.erros.length === 0 && F.ctx.consola.length === 0, 'F: sem erros de JavaScript nem na consola', F.ctx.erros.concat(F.ctx.consola));
  await F.ctx.close();

  // No tablet o Admin tem ainda os números do negócio: «Por pagar +60 dias» abre só essas faturas.
  const G = await entrar(CONTAS.chefe, { largura: 1180, altura: 820, tatil: true });
  await vai(G.page, 'gerir'); await procura(G.page, 'nada disto existe'); await vai(G.page, 'hoje');
  kpi = G.page.locator('#hjDono .kpi', { hasText: 'Por pagar +60 dias' }); N = Number(await kpi.locator('.k-v').textContent());
  await kpi.click(); await espera(400); vv = await visiveis(G.page); b = await barra(G.page);
  ok(N === 1 && vv.linhas.length === 1 && vv.linhas[0] === NOVO(25) && b.conta === '1 pedido', 'F7 tablet: «Por pagar +60 dias» abre exatamente essas faturas', [N, vv.linhas, b.conta]);
  await vai(G.page, 'gerir'); await limpa(G.page); await procura(G.page, 'nada disto existe'); await vai(G.page, 'hoje');
  await G.page.locator('#hjDono .kpi', { hasText: 'Previsão em aberto' }).click(); await espera(500); b = await barra(G.page);
  ok(b.q === '' && !b.chips.length && n(b.conta) > 30, 'F7 tablet: «Previsão em aberto» abre todos os abertos, sem a procura de antes', [b.q, b.chips, b.conta]);
  ok(G.ctx.erros.length === 0, 'F7 tablet: sem erros de JavaScript', G.ctx.erros);

  await fim();
} catch (e) { await rebentou(e); }
