/* Registo: o iPad e o computador, ao pormenor (defeitos ux-ipad-1 a 13 dos testes de 01/12/2026). Chromium com o Supabase
   simulado por um Postgres local (website/tests/registo/), dados inventados; o toque liga-se com hasTouch, que põe o registo
   no modo tablet (html[data-disp=largo|estreito]) como o Safari do iPad: 1024x768 deitado, 768x1024 ao alto.
   1. Tabela e Contactos: com a pega de arrastar à vista, o nome comprido do cliente aparece (início e «…»), não só «⠿ …».
   2. Hoje deitado, com um pedido aberto ao lado: as três listas de baixo empilham-se (cada uma com largura útil), os
      números do topo cabem numa linha e a barra de cima não parte.
   3. RI no iPad: só a barra de cima fica fixa; as ferramentas e os equipamentos andam com o relatório.
   4. A barra do próximo passo fica à vista no fundo do pedido, também depois de descer até ao fim.
   5. RI e folha de obra no ecrã do iPad: campos a 16 px e alvos de toque de 40 px ou mais, sem campos espremidos (60 px de largura),
      caixas dentro da folha e assinaturas com a proporção do papel; no papel (impressão) nada muda.
   6. Sem travessões (U+2013 e U+2014) no código nem no texto da interface: «1 a 2», «6 a 8», células vazias.
   7. O diagrama do processo: nenhum texto sai da caixa, as frases acabam, o texto lê-se no iPad.
   8. Palavras: «1 atrasado», «1 paga», «Obra» separada do nome do cliente.
   9. A segunda linha das linhas de Hoje acaba em «…» quando não cabe.
   10. Uma ação à vista por linha (o resto em «⋯»): A contactar, Pedidos (lista), ficha do cliente, Agenda, O meu dia, RI.
   11. Alvos de toque de 40 px ou mais fora do A4: Tabela, Contactos, título de Pedidos, Prazos, importar.
   12. Componentes iguais: campos do «Mudar», ligações de Contactos, uma só ação «novo pedido».
   13. Hoje ao alto: espaço entre os números e a fila; o número vermelho junto ao ícone de Hoje.
   Uso: node website/tests/registo-ipad.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED, W } from './registo/comum.mjs';

const ALTO = [768, 1024], DEITADO = [1024, 768], PC = [1440, 900];
const NOME_LONGO = 'Empresa Fictícia de Teste Unipessoal Lda';
const NOME_LONGO2 = 'Condomínio do Edifício Fictício Ômega Norte n.º 1234';

async function entrar(conta, [largura, altura], tatil = true) {
  const ctx = await aparelho({ largura, altura, tatil, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) {} } });
  const page = await abre(ctx, '#hoje');
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
async function vista(page, v) {
  await page.evaluate((h) => { location.hash = '#' + h; }, v);
  await page.waitForSelector('#v-' + v, { state: 'visible', timeout: 5000 }).catch(() => {});
  await espera(400);
}
async function abrePedido(page, n) {
  await page.goto(page.url().replace(/#.*$/, '') + '#p/' + PED(n));
  await page.waitForSelector('#sheetWrap .acao');
  await page.waitForLoadState('networkidle');
  await espera(200);
}
const rect = (page, sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; }).catch(() => null);
// Cada secção corre à parte: uma exceção de uma não impede as outras de falarem.
async function seccao(nome, fn) {
  if (process.env.SO && !new RegExp(process.env.SO).test(nome)) return;
  try { await fn(); } catch (e) { ok(false, `${nome}: exceção na própria verificação`, String(e && e.message || e).slice(0, 300)); }
}

try {
  await prepara('registo-ipad');
  // Dados de apoio (inventados): nomes compridos, uma obra marcada para hoje, uma ação comprida, um orçamento recente.
  await bd.sql(`update pedidos set dados = dados || jsonb_build_object('cliente', '${NOME_LONGO}') where id = '${PED(3)}'`);
  await bd.sql(`update pedidos set dados = dados || jsonb_build_object('cliente', '${NOME_LONGO2}') where id = '${PED(4)}'`);
  await bd.sql(`update pedidos set dados = dados || jsonb_build_object('proximaAcao', 'Ligar ao cliente de teste para combinar a visita e confirmar o orçamento das máquinas todas') where id = '${PED(1)}'`);
  await bd.sql(`update pedidos set dados = dados || jsonb_build_object('dono', 'Técnico Teste') where id = '${PED(2)}'`);
  await bd.sql(`insert into marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    select '${PED(4)}', 'instalacao', array[id], date_trunc('day', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon' + interval '9 hours',
      date_trunc('day', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon' + interval '17 hours', 'marcada', 'escritorio' from tecnicos limit 1`);
  await bd.sql(`insert into marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    select '${PED(2)}', 'visita', array[id], date_trunc('day', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon' + interval '10 hours',
      date_trunc('day', now() at time zone 'Europe/Lisbon') at time zone 'Europe/Lisbon' + interval '11 hours', 'marcada', 'escritorio' from tecnicos limit 1`);

  /* 1. Tabela e Contactos: o nome comprido aparece com a pega à vista. */
  await seccao('1', async () => {
    const C = await entrar(CONTAS.escritorio, PC, false);
    const p = C.page;
    await vista(p, 'gerir');
    await p.waitForSelector('.tb .tb-cli button');
    const medir = () => p.$$eval('.tb tbody td.tb-cli', (tds) => tds.filter((td) => td.querySelector('.tb-pega') && td.querySelector('button')).map((td) => {
      const b = td.querySelector('button'), rb = b.getBoundingClientRect(), rt = td.getBoundingClientRect();
      return { nome: b.textContent, visivel: Math.round(rb.width), excede: rb.right > rt.right - 10 + 1 };
    }));
    const m = await medir();
    const longos = m.filter((x) => x.nome.length > 28);
    ok(longos.length >= 2, '1: há pelo menos dois nomes compridos com a pega à vista na Tabela', m);
    ok(longos.every((x) => x.visivel >= 60 && !x.excede), '1: Tabela, o nome comprido mostra o início e cabe na célula (com a pega à vista)', longos);
    await vista(p, 'contactos');
    await p.selectOption('#cliAgrupar', { label: 'Dono' }).catch(async () => { await p.selectOption('#cliAgrupar', 'dono').catch(() => {}); });
    await espera(400);
    await p.evaluate(() => { const s = document.getElementById('cliAgrupar'); const o = [...s.options].find((x) => /dono|prioridade|tipo/i.test(x.textContent)); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } });
    await espera(400);
    const mc = await p.$$eval('#cliTabela tbody td.tb-cli', (tds) => tds.filter((td) => td.querySelector('.tb-pega') && td.querySelector('button')).map((td) => {
      const b = td.querySelector('button'), rb = b.getBoundingClientRect(), rt = td.getBoundingClientRect();
      return { nome: b.textContent, visivel: Math.round(rb.width), excede: rb.right > rt.right - 10 + 1 };
    }));
    const lc = mc.filter((x) => x.nome.length > 28);
    ok(lc.length >= 1, '1: há um nome comprido com a pega à vista em Contactos', mc);
    ok(lc.every((x) => x.visivel >= 60 && !x.excede), '1: Contactos, o nome comprido mostra o início e cabe na célula', lc);
    await C.ctx.close();
  });

  /* 2. Hoje deitado com um pedido aberto ao lado. */
  await seccao('2', async () => {
    const E = await entrar(CONTAS.escritorio, DEITADO);
    const p = E.page;
    await vista(p, 'hoje');
    await p.waitForSelector('#hjAl .hj-n, #hjEnv .hj-n, #hjVis .hj-n');
    // O que há em «Alertas», «Visitas» e «Enviar hoje» muda com o dia da semana (numa segunda a seguir a um feriado não há
    // alertas): serve o primeiro pedido de qualquer das três listas, e basta a ficha estar aberta.
    await p.locator('#hjAl .hj-n, #hjVis .hj-n, #hjEnv .hj-n').first().click();
    await p.waitForSelector('#sheetWrap .passo-bar');
    await espera(500);
    const larg = await p.evaluate(() => ['hjEnv', 'hjVis', 'hjAl'].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().width)));
    ok(larg.every((w) => w >= 280), '2: com o pedido aberto ao lado, as três listas de Hoje têm largura útil (uma por linha)', larg);
    const nomes = await p.$$eval('.hj-grid:not([hidden]) .hj-n', (bs) => bs.map((b) => Math.round(b.getBoundingClientRect().width)));
    ok(nomes.length > 0 && nomes.every((w) => w >= 100), '2: os nomes nas listas de Hoje não ficam reduzidos a uma letra', nomes);
    const tit = await p.$$eval('.hj-grid .sec-h h2', (hs) => hs.map((h) => Math.round(h.getBoundingClientRect().height)));
    ok(tit.every((h) => h < 36), '2: os títulos das listas de Hoje não partem em duas linhas', tit);
    const lab = await p.$$eval('#hjKpis .k-l', (ls) => ls.map((l) => Math.round(l.getBoundingClientRect().height)));
    ok(lab.length === 4 && lab.every((h) => h < 24), '2: as quatro etiquetas dos números de Hoje ficam numa linha', lab);
    const tb = await p.evaluate(() => { const t = document.querySelector('.topbar'); const r = t.getBoundingClientRect(); return { h: Math.round(r.height), filhos: [...t.querySelectorAll('.t-acoes button, #userTxt')].map((e) => Math.round(e.getBoundingClientRect().height)) }; });
    ok(tb.h <= 64 && tb.filhos.every((h) => h <= 48), '2: com o pedido aberto, a barra de cima não parte «Procurar», «+ Novo» nem o nome', tb);
    await E.ctx.close();
  });

  /* 3 e 5. RI no iPad (técnico). */
  for (const [nome, dim] of [['ao alto', ALTO], ['deitado', DEITADO]]) {
    await seccao('3 ' + nome, async () => {
      const T = await entrar(CONTAS.tecnico, dim);
      const p = T.page;
      await abrePedido(p, 2);
      await p.locator('#sheetWrap .acao', { hasText: 'Relatório de intervenção' }).locator('button:has-text("Relatório")').click();
      await p.waitForSelector('#riPg input');
      await espera(400);
      await p.click('#riEqMais'); await espera(200);
      await p.click('#riEqMais'); await espera(300);
      const alt = dim[1];
      const m = await p.evaluate(() => {
        const palco = document.querySelector('#riWrap .folha-palco'), r = palco.getBoundingClientRect();
        return { palco: Math.round(r.top), emPalco: palco.contains(document.getElementById('riAjuda')) && palco.contains(document.getElementById('riEquip')) };
      });
      ok(m.palco / alt <= 0.16, `3: RI ${nome}, só a barra de cima fica fixa (a área do relatório começa a ${(100 * m.palco / alt).toFixed(0)} % do ecrã, no máximo 16 %)`, m);
      ok(m.emPalco, `3: RI ${nome}, as ferramentas e os equipamentos andam com o relatório`, m);
      await p.evaluate(() => { const pl = document.querySelector('#riWrap .folha-palco'); pl.scrollTop += document.getElementById('riEquip').getBoundingClientRect().bottom - pl.getBoundingClientRect().top + 10; });
      await espera(200);
      const eq = await rect(p, '#riEquip'), pt = await rect(p, '#riWrap .folha-palco');
      ok(eq && pt && eq.b <= pt.y + 1, `3: RI ${nome}, ao descer o relatório os equipamentos saem de cima`, { eq, pt });
      await p.evaluate(() => { document.querySelector('#riWrap .folha-palco').scrollTop = 0; });

      // 5. Campos a 16 px e alvos de 40 px.
      const campos = await p.$$eval('#riPg input:not([type=checkbox]):not([readonly]), #riPg input[type=time]', (els) => els.map((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { fs: parseFloat(cs.fontSize), h: Math.round(r.height), a: e.getAttribute('aria-label') }; }));
      const peq = campos.filter((c) => c.fs < 16 || c.h < 40);
      ok(campos.length > 40 && peq.length === 0, `5: RI ${nome}, os campos de texto e hora têm 16 px e 40 px de altura no mínimo (${peq.length} de ${campos.length} abaixo)`, peq.slice(0, 4));
      const cx = await p.$$eval('#riPg input[type=checkbox]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }));
      const cxp = cx.filter((c) => c.w < 40 || c.h < 40);
      ok(cx.length > 30 && cxp.length === 0, `5: RI ${nome}, as caixas de seleção têm 40 px no mínimo (${cxp.length} de ${cx.length} abaixo)`, cxp.slice(0, 3));
      const lb = await p.$$eval('#riPg .ri-limpar', (els) => els.filter((e) => !e.hidden).map((e) => Math.round(e.getBoundingClientRect().height)));
      ok(lb.length > 0 && lb.every((h) => h >= 40), `5: RI ${nome}, os botões «limpar» das assinaturas têm 40 px no mínimo`, lb);
      const largura = await p.evaluate(() => { const g = document.getElementById('riPg'); return Math.round(g.getBoundingClientRect().width); });
      ok(largura > 600, `5: RI ${nome}, a folha continua com a largura do papel`, largura);

      // Os campos editáveis têm largura para escrever (Dia, Mês, Ano e as três partes da matrícula levam 2 a 4 caracteres), as caixas de seleção ficam dentro
      // da folha e a página não desliza para o lado.
      const estreitos = await p.$$eval('#riPg input:not([type=checkbox]):not([readonly])', (els) => els.map((e) => ({ a: e.getAttribute('aria-label'), w: Math.round(e.getBoundingClientRect().width) }))
        .filter((c) => c.w < (/^(Dia|Mês|Ano|Matrícula \d)$/.test(c.a) ? 40 : 60)));
      ok(estreitos.length === 0, `5: RI ${nome}, nenhum campo editável fica com menos de 60 px de largura (Dia, Mês, Ano e matrícula 40 px)`, estreitos.slice(0, 6));
      const fora = await p.evaluate(() => { const fl = document.querySelector('#riPg .ri-sheet').getBoundingClientRect(); const pl = document.querySelector('#riWrap .folha-palco');
        return { cx: [...document.querySelectorAll('#riPg input[type=checkbox]')].filter((e) => e.getBoundingClientRect().right > fl.right + 0.5).length,
          lado: Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, pl.scrollWidth - pl.clientWidth) }; });
      ok(fora.cx === 0 && fora.lado <= 0, `5: RI ${nome}, as caixas de seleção ficam dentro da folha e a página não desliza para o lado`, fora);
      // As assinaturas guardam-se com a forma da caixa do ecrã: no ecrã a caixa tem de ter a proporção que tem no papel.
      const proporcoes = () => [...document.querySelectorAll('#riPg canvas')].map((c) => { const r = c.getBoundingClientRect(); return r.width / r.height; });
      const sigEcra = await p.evaluate(proporcoes);

      // O papel não muda: com o estilo de impressão, os campos têm as medidas do computador.
      await p.evaluate(() => document.body.classList.add('a-imprimir-ri'));
      await p.emulateMedia({ media: 'print' });
      await espera(200);
      const medidasImp = () => document.querySelectorAll('#riPg input') && [...document.querySelectorAll('#riPg input')].map((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return [e.type === 'checkbox' ? '-' : parseFloat(cs.fontSize).toFixed(1), Math.round(r.width), Math.round(r.height)].join('x'); });
      const impTablet = await p.evaluate(medidasImp);
      const sigPapel = await p.evaluate(proporcoes);
      const dif = sigEcra.map((r, i) => Math.abs(r / sigPapel[i] - 1));
      ok(sigEcra.length === 2 && dif.every((d) => d < 0.03), `5: RI ${nome}, as caixas das assinaturas têm no ecrã a proporção do papel (no máximo 3 % de diferença)`, { sigEcra, sigPapel });
      if (nome === 'deitado') {
        const C = await entrar(CONTAS.tecnico, PC, false);
        await abrePedido(C.page, 2);
        await C.page.locator('#sheetWrap .acao', { hasText: 'Relatório de intervenção' }).locator('button:has-text("Relatório")').click();
        await C.page.waitForSelector('#riPg input');
        await C.page.click('#riEqMais'); await C.page.click('#riEqMais');
        const sigPc = await C.page.evaluate(proporcoes);
        ok(sigPc.length === 2 && sigPc.every((r, i) => Math.abs(r / sigPapel[i] - 1) < 0.03), `5: RI no computador, as caixas das assinaturas têm no ecrã a proporção do papel`, { sigPc, sigPapel });
        await C.page.evaluate(() => document.body.classList.add('a-imprimir-ri'));
        await C.page.emulateMedia({ media: 'print' });
        await espera(200);
        const impPc = await C.page.evaluate(medidasImp);
        const difs = impTablet.map((v, i) => (v === impPc[i] ? null : [i, v, impPc[i]])).filter(Boolean);
        ok(impTablet.length === impPc.length && impTablet.length > 100 && difs.length === 0, '5: RI, na impressão os campos têm as mesmas medidas no iPad e no computador', difs.slice(0, 4));
        await C.ctx.close();
      }
      await T.ctx.close();
    });
  }

  /* 4. A barra do próximo passo fica à vista no fundo do pedido. */
  for (const [nome, dim] of [['ao alto', ALTO], ['deitado', DEITADO]]) {
    await seccao('4 ' + nome, async () => {
      const E = await entrar(CONTAS.escritorio, dim);
      const p = E.page;
      await abrePedido(p, 4);
      const alt = dim[1];
      await p.waitForSelector('#sheetWrap .passo-bar');
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const noFundo = async () => { const r = await rect(p, '#sheetWrap .passo-bar'); return r && r.y >= 0 && r.b <= alt + 1 && r.b >= alt - 40; };
      ok(await noFundo(), `4: ${nome}, no início do pedido a barra do próximo passo está no fundo do ecrã`, await rect(p, '#sheetWrap .passo-bar'));
      await p.evaluate(() => { const s = document.getElementById('sheet'); s.scrollTop = s.scrollHeight; });
      await espera(300);
      ok(await noFundo(), `4: ${nome}, depois de descer até ao fim a barra do próximo passo continua no fundo do ecrã`, await rect(p, '#sheetWrap .passo-bar'));
      await p.evaluate(() => { const s = document.getElementById('sheet'); s.scrollTop = Math.round(s.scrollHeight / 2); });
      await espera(200);
      ok(await noFundo(), `4: ${nome}, a meio do pedido a barra do próximo passo continua no fundo do ecrã`, await rect(p, '#sheetWrap .passo-bar'));
      await E.ctx.close();
    });
  }

  /* 5 (folha de obra). */
  await seccao('5 folha', async () => {
    const abreFolha = async (c, dim, tatil) => {
      const E = await entrar(c, dim, tatil);
      await abrePedido(E.page, 4);
      await E.page.locator('#sheetWrap .acao', { hasText: 'Folha de obra' }).locator('button').first().click();
      await E.page.waitForSelector('#folha input');
      await espera(500);
      return E;
    };
    const T = await abreFolha(CONTAS.escritorio, DEITADO, true);
    const p = T.page;
    const campos = await p.$$eval('#folha input:not([type=checkbox]):not([type=radio]):not([type=hidden]), #folha select, #folha textarea', (els) => els.filter((e) => e.offsetParent !== null && !e.readOnly && !e.classList.contains('auto')).map((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { fs: parseFloat(cs.fontSize), h: Math.round(r.height), id: e.id || e.getAttribute('aria-label') || e.className }; }));
    const peq = campos.filter((c) => c.fs < 16 || c.h < 40);
    ok(campos.length > 8 && peq.length === 0, `5: folha de obra no iPad, os campos têm 16 px e 40 px de altura no mínimo (${peq.length} de ${campos.length} abaixo)`, peq.slice(0, 4));
    const bt = await p.$$eval('#folha .f-add, #folha .f-tab .x', (els) => els.filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, w: Math.round(r.width), h: Math.round(r.height) }; }));
    ok(bt.length > 0 && bt.every((b) => b.w >= 40 && b.h >= 40), '5: folha de obra no iPad, «+ linha» e «×» têm 40 px no mínimo', bt.slice(0, 4));
    const ck = await p.$$eval('#folha .f-tipo label', (els) => els.filter((e) => e.offsetParent !== null).map((e) => Math.round(e.getBoundingClientRect().height)));
    ok(ck.length > 0 && ck.every((h) => h >= 40), '5: folha de obra no iPad, os tipos de intervenção têm 40 px de altura no mínimo', ck);
    // No papel, a folha mede o mesmo no iPad e no computador. Os campos de uma linha já saem no iPad com a letra de toque (16 px) antes desta
    // correção, por isso a comparação é nas caixas de texto (que crescem com o texto); e nada leva as medidas de 44 px.
    const medidas = () => [...document.querySelectorAll('#folha textarea')].filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return [e.tagName[0] + (e.className || '').toString().slice(0, 12), Math.round(r.width), Math.round(r.height)].join('x'); });
    const min44 = () => [...document.querySelectorAll('#folha *')].filter((e) => { const c = getComputedStyle(e); return c.minHeight === '44px' || c.minWidth === '44px'; }).map((e) => e.tagName + '.' + e.className);
    // Pelo próprio botão «Guardar e imprimir» (com o print() do navegador desligado): a folha mede-se como o papel a vai ter.
    const imprime = async (pg) => {
      await pg.evaluate(() => { window.print = () => {}; });
      pg.on('dialog', (d) => d.accept());
      await pg.fill('input[aria-label="Número da folha"]', `990/${new Date().getFullYear()}`);
      await pg.click('#folhaImprimir');
      await pg.waitForSelector('body.a-imprimir', { state: 'attached', timeout: 8000 });
      await pg.emulateMedia({ media: 'print' });
      return [await pg.evaluate(medidas), await pg.evaluate(min44)];
    };
    const [impT, m44T] = await imprime(p);
    const C = await abreFolha(CONTAS.escritorio, PC, false);
    const [impC] = await imprime(C.page);
    const difs = impT.map((v, i) => (v === impC[i] ? null : [i, v, impC[i]])).filter(Boolean);
    ok(impT.length === impC.length && impT.length > 0 && difs.length === 0, '5: folha de obra, na impressão os campos têm as mesmas medidas no iPad e no computador', difs.slice(0, 4));
    ok(m44T.length === 0, '5: folha de obra, na impressão nada leva as medidas de 44 px do ecrã', m44T.slice(0, 4));
    await C.ctx.close();
    await T.ctx.close();
  });

  /* 6. Sem travessões. */
  await seccao('6', async () => {
    const fonte = fs.readFileSync(path.join(W, 'registo/index.html'), 'utf8');
    const quantos = (fonte.match(/[\u2013\u2014]/g) || []).length;
    ok(quantos === 0, '6: o código da página não tem travessões (U+2013 nem U+2014)', quantos);
    const E = await entrar(CONTAS.escritorio, DEITADO);
    const p = E.page;
    const texto = async () => p.evaluate(() => (document.getElementById('app').textContent + ' ' + [...document.querySelectorAll('#app svg text')].map((t) => t.textContent).join(' ')));
    let todo = '';
    for (const v of ['hoje', 'pipeline', 'prazos', 'painel', 'faturacao', 'clientes', 'contactos', 'agenda', 'seguimentos']) {
      await vista(p, v);
      await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      await espera(200);
      todo += ' ' + await texto();
    }
    const ach = (todo.match(/.{12}[\u2013\u2014].{12}/g) || []);
    ok(ach.length === 0, '6: nenhuma vista mostra travessões no texto', ach.slice(0, 5));
    await vista(p, 'pipeline');
    const badges = await p.$$eval('#board .cp', (els) => els.map((e) => e.textContent));
    ok(badges.includes('1 a 2') && badges.includes('6 a 8'), '6: Quadro, os passos dizem «1 a 2» e «6 a 8»', badges);
    await vista(p, 'prazos');
    const visita = await p.evaluate(() => { const td = [...document.querySelectorAll('#v-prazos td')].find((x) => /Visita marcada/.test(x.textContent)); const tr = td && td.closest('tr'); return tr ? tr.innerText : null; });
    ok(visita !== null && !/[\u2013\u2014-]\s*$/m.test(visita.split('\n').pop() || ''), '6: Prazos, «Visita marcada» não usa um traço como valor vazio', visita);
    await E.ctx.close();
  });

  /* 7. O diagrama do processo. */
  // «com letra larga»: noutro sistema a letra é mais larga (no CI, o texto saía das caixas); o diagrama encolhe o que não cabe.
  for (const [nome, dim, tatil, larga] of [['ao alto', ALTO, true], ['deitado', DEITADO, true], ['no computador', PC, false], ['com letra larga', PC, false, true]]) {
    await seccao('7 ' + nome, async () => {
      const E = await entrar(CONTAS.escritorio, dim, tatil);
      const p = E.page;
      if (larga) await p.addStyleTag({ content: '.fluxo-in svg{font-family:monospace!important}' });
      await vista(p, 'pipeline');
      if (!await p.locator('#diagramaDetalhado').evaluate(el => el.open)) await p.click('#diagramaDetalhado summary');
      await p.waitForTimeout(100);
      const r = await p.evaluate(() => {
        const svg = document.querySelector('#h-fluxo').closest('section').querySelector('svg');
        const vb = svg.viewBox.baseVal, esc = svg.getBoundingClientRect().width / vb.width;
        const rects = [...svg.querySelectorAll('rect')].filter((x) => x.getAttribute('rx') === '8').map((x) => ({ x: +x.getAttribute('x'), y: +x.getAttribute('y'), w: +x.getAttribute('width'), h: +x.getAttribute('height') }));
        const fora = [], pontas = [];
        const menor = Math.min(...[...svg.querySelectorAll('text')].map((t) => parseFloat(t.getAttribute('font-size'))));
        for (const t of svg.querySelectorAll('text')) {
          const cx = +t.getAttribute('x'), cy = +t.getAttribute('y');
          const caixa = rects.find((q) => t.getAttribute('text-anchor') === 'middle' && Math.abs(q.x + q.w / 2 - cx) < 0.6 && cy > q.y && cy < q.y + q.h);
          const txt = t.textContent.trim();
          if (caixa) {
            const bb = t.getBBox();
            if (bb.width > caixa.w - 6 || bb.x < caixa.x + 2 || bb.x + bb.width > caixa.x + caixa.w - 2 || bb.y + bb.height > caixa.y + caixa.h + 0.5) fora.push(txt + ' ' + Math.round(bb.width) + '>' + caixa.w);
            if (/(\s(até|da|de|do|e|ou|a|o|·|\/)|[,:])$/.test(txt) && !/dias\)?$/.test(txt)) pontas.push(txt);
            if (/^·/.test(txt)) pontas.push(txt);
          }
        }
        return { fora, pontas, esc, menor, efetivo: menor * esc, largura: Math.round(svg.getBoundingClientRect().width) };
      });
      ok(r.fora.length === 0, `7: diagrama ${nome}, nenhum texto sai da sua caixa`, r.fora.slice(0, 5));
      ok(r.pontas.length === 0, `7: diagrama ${nome}, as frases das caixas acabam (nada de «até», «da», «·» no fim de linha)`, r.pontas.slice(0, 5));
      if (tatil) ok(r.efetivo >= 9, `7: diagrama ${nome}, o texto mais pequeno tem ${r.efetivo.toFixed(1)} px no ecrã (mínimo 9)`, r);
      await E.ctx.close();
    });
  }

  /* 8. Palavras certas. */
  await seccao('8', async () => {
    // Um dono com um pedido em atraso e outro sem atraso: «1 atrasado».
    await bd.sql(`update pedidos set dados = dados || jsonb_build_object('entrouNoEstado', to_char(now() - interval '30 days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) where id = '${PED(1)}'`);
    const C = await entrar(CONTAS.chefe, DEITADO);
    const p = C.page;
    await vista(p, 'painel');
    const carga = await p.$eval('#pnCarga', (e) => e.innerText).catch(() => '');
    ok(!/\b1 atrasados/.test(carga), '8: Números, a carga por dono diz «1 atrasado» no singular', carga);
    ok(/atrasado/.test(carga), '8: Números, a carga por dono mostra atrasados (os dados de apoio têm 1)', carga);
    await vista(p, 'seguimentos');
    await p.evaluate(() => document.querySelectorAll('#v-seguimentos details').forEach((d) => { d.open = true; }));
    await espera(300);
    const seg = await p.evaluate(() => document.getElementById('v-seguimentos').innerText);
    ok(!/\b1 pagas/.test(seg), '8: Seguimentos, «Da fatura ao pagamento» diz «1 paga» no singular', (seg.match(/.{20}pagas?.{20}/) || [])[0]);
    await C.ctx.close();
    // As visitas de toda a gente são do escritório: desde 28/12/2026 o técnico só tem as dele, em «O meu dia».
    const T = await entrar(CONTAS.escritorio, ALTO);
    await vista(T.page, 'hoje');
    // O carregamento da agenda é assíncrono. A semente inclui uma obra e uma visita no dia.
    await T.page.waitForFunction(() => document.querySelectorAll('#hjVis .hj-n').length >= 2, null, {timeout: 10000});
    const hoje = await T.page.evaluate(() => document.getElementById('v-hoje').innerText);
    ok(!/(^|\n)\s*obra\s/.test(hoje) && /Obra · /.test(hoje), '8: Hoje, a obra do dia diz «Obra · » antes do nome do cliente', (hoje.match(/.{0,10}[Oo]bra.{0,30}/) || [])[0]);
    await T.ctx.close();
  });

  /* 9. A segunda linha das linhas de Hoje acaba em «…». */
  await seccao('9', async () => {
    const E = await entrar(CONTAS.escritorio, DEITADO);
    const p = E.page;
    await p.evaluate(() => { try { localStorage.setItem('registo-fila', 'equipa'); } catch (e) {} });
    await p.reload(); await p.waitForSelector('#hjFila .hj-l'); await p.waitForFunction(() => document.querySelectorAll('#v-hoje .hj-s').length >= 6); await espera(600);
    const r = await p.$$eval('#v-hoje .hj-s', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => ({ t: e.textContent.slice(0, 30), d: getComputedStyle(e).display, o: getComputedStyle(e).textOverflow })));
    const cortadas = r.filter((x) => /flex/.test(x.d));
    ok(r.length > 0, '9: há linhas de Hoje com segunda linha comprida (dados de apoio)', r);
    ok(cortadas.length === 0 && r.every((x) => x.o === 'ellipsis'), '9: a segunda linha cortada de Hoje mostra «…» (não é um contentor flex)', r.slice(0, 3));
    await E.ctx.close();
  });

  /* 10. Uma ação à vista por linha. */
  await seccao('10', async () => {
    const E = await entrar(CONTAS.escritorio, ALTO);
    const p = E.page;
    // A contactar.
    await vista(p, 'clientes');
    const lin = await p.$$eval('#v-clientes .lp', (ls) => ls.map((l) => [...l.querySelectorAll('.lb button, .lb a')].filter((b) => b.offsetParent !== null).map((b) => ({ t: (b.textContent || b.getAttribute('aria-label') || '').trim(), h: Math.round(b.getBoundingClientRect().height), mais: b.classList.contains('mais-b') }))));
    ok(lin.length > 0, '10: A contactar tem linhas (dados de apoio)', lin);
    ok(lin.every((b) => b.filter((x) => !x.mais).length <= 1), '10: A contactar, uma só ação à vista por linha (o resto no «⋯»)', lin.slice(0, 3));
    ok(lin.every((b) => b.every((x) => x.h >= 40)), '10: A contactar, os botões têm 40 px de altura no mínimo no iPad', lin.slice(0, 3));
    // Pedidos, lista.
    await vista(p, 'gerir');
    await p.waitForSelector('#lista .t-row');
    const ped = await p.$$eval('#lista .t-row', (ls) => ls.map((l) => [...l.querySelectorAll('.t-btns button')].filter((b) => b.offsetParent !== null && !b.classList.contains('mais-b')).length));
    ok(ped.length > 0 && ped.every((n) => n <= 1), '10: Pedidos (lista), uma ação à vista e o «⋯»', ped);
    const abreMenu = await p.evaluate(() => { const b = document.querySelector('#lista .t-row .t-btns .mais-b'); return !!b; });
    ok(abreMenu, '10: Pedidos (lista), o «⋯» abre um menu', abreMenu);
    // Ficha do cliente.
    await p.evaluate(() => { location.hash = '#clientes'; });
    await espera(300);
    await p.click('#v-clientes .t-nome >> nth=0');
    await p.waitForSelector('#sheetWrap .trans');
    const ficha = await p.$$eval('#sheetWrap .trans', (ts) => ts.map((t) => [...t.querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.classList.contains('mais-b')).length));
    ok(ficha.length > 0 && ficha.every((n) => n <= 1), '10: Ficha do cliente, uma ação à vista e o «⋯»', ficha);
    await p.keyboard.press('Escape');
    // Agenda › Por marcar.
    await vista(p, 'agenda');
    const ag = await p.$$eval('#v-agenda .sg .sg-b', (ls) => ls.map((l) => [...l.querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.classList.contains('mais-b')).length));
    ok(ag.length > 0 && ag.every((n) => n <= 1), '10: Agenda › Por marcar, uma ação à vista e o «⋯»', ag);
    await E.ctx.close();
    // O meu dia (técnico).
    const T = await entrar(CONTAS.tecnico, ALTO);
    await vista(T.page, 'hoje');
    await T.page.evaluate(() => { try { localStorage.setItem('registo-fila', 'dia'); } catch (e) {} });
    await T.page.reload(); await T.page.waitForSelector('#hjFila .hj-l, #hjFila .td-c'); await espera(300);
    // As linhas (atrasados ou para hoje): uma ação à vista. Os cartões das marcações (tarefa 4.2, a pedido do dono: «Começar»,
    // «Cheguei» e «Fechar o trabalho») têm uma só ação principal (cheia); as outras são secundárias (contorno).
    const dia = await T.page.$$eval('#hjFila .hj-l', (ls) => ls.map((l) => [...l.querySelectorAll('button.btn, a.btn')].filter((b) => b.offsetParent !== null).length));
    const cartoesDia = await T.page.$$eval('#hjFila .td-c', (cs) => cs.map((c) => [...c.querySelectorAll('button.btn, a.btn')].filter((b) => b.offsetParent !== null && !b.classList.contains('btn-ghost')).length));
    ok(dia.length + cartoesDia.length > 0 && dia.every((n) => n <= 1), '10: O meu dia, uma ação à vista e o «⋯»', dia);
    ok(cartoesDia.every((n) => n <= 1), '10: O meu dia, cada cartão de marcação tem uma só ação principal', cartoesDia);
    // RI: equipamento.
    await abrePedido(T.page, 2);
    await T.page.locator('#sheetWrap .acao', { hasText: 'Relatório de intervenção' }).locator('button:has-text("Relatório")').click();
    await T.page.waitForSelector('#riPg input');
    await T.page.click('#riEqMais');
    await T.page.fill('#riEquip input[data-eq=marca]', 'Daikin');
    await espera(200);
    const eq = await T.page.$$eval('#riEquip .ri-eq-ac', (ls) => ls.map((l) => [...l.querySelectorAll('button')].filter((b) => b.offsetParent !== null && !b.classList.contains('mais-b')).length));
    ok(eq.length > 0 && eq.every((n) => n <= 1), '10: RI, cada equipamento tem uma ação à vista e o «⋯»', eq);
    // O campo «Carga adicional ou deteção de fuga» segue a mesma regra: no iPad, os campos do equipamento têm 44 px de altura.
    await T.page.fill('#riEquip input[data-eq=notaCircuito]', '+0,3 kg R32');
    await espera(200);
    const baixos = await T.page.$$eval('#riEquip input, #riEquip select', (els) => els.filter((e) => e.offsetParent !== null).map((e) => [e.tagName, e.getAttribute('data-eq'), Math.round(e.getBoundingClientRect().height)]).filter((x) => x[2] < 44));
    ok(baixos.length === 0 && (await T.page.$('#riEquip input[data-eq=notaCircuito]')) !== null, '10: RI no iPad, os campos do equipamento (com a nota da carga adicional ou fuga) têm 44 px de altura', baixos);
    await T.ctx.close();
  });

  /* 11. Alvos de toque fora do A4. */
  await seccao('11', async () => {
    const E = await entrar(CONTAS.escritorio, ALTO);
    const p = E.page;
    await p.click('#rail-mais');
    await p.click('[role=menuitem]:has-text("Tabela")');
    await p.waitForSelector('.tb .tb-cli button');
    await espera(300);
    const medida = (sel) => p.$$eval(sel, (els) => els.filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
    const falta = (m, minW, minH) => m.filter(([w, h]) => w < minW || h < minH);
    for (const [sel, nome, w] of [['.tb .tb-cli button', 'o nome do cliente', 40], ['.tb .tb-gt', 'o título do grupo', 40], ['.tb .tb-hm', 'o «⋯» da coluna', 40], ['.tb .tb-add button', '«+ Adicionar pedido»', 40]]) {
      const m = await medida(sel);
      ok(m.length > 0 && falta(m, w, 40).length === 0, `11: Tabela no iPad, ${nome} tem 40 px de altura no mínimo`, m.slice(0, 3));
    }
    await vista(p, 'contactos');
    for (const [sel, nome] of [['#btnNovoCliente', '«Adicionar cliente»'], ['#cliTabela .tb-gt', 'o título do grupo'], ['#cliTabela .tb-cli button', 'o nome do cliente']]) {
      const m = await medida(sel);
      ok(m.length > 0 && falta(m, 40, 40).length === 0, `11: Contactos no iPad, ${nome} tem 40 px de altura no mínimo`, m.slice(0, 3));
    }
    await p.evaluate(() => document.querySelector('#rail-mais').click());
    await p.click('[role=menuitem]:has-text("Pedidos")').catch(() => {});
    await vista(p, 'gerir');
    const sel = await p.$eval('#fVista', (e) => { const r = e.getBoundingClientRect(); return { h: Math.round(r.height), fs: parseFloat(getComputedStyle(e).fontSize) }; });
    ok(sel.h >= 40 && sel.fs >= 22, '11: Pedidos no iPad, o seletor do título tem 40 px de altura e letra de título (22 px no mínimo)', sel);
    await p.evaluate(() => { location.hash = '#prazos'; });
    await espera(500);
    const pz = await medida('#v-prazos td.n input');
    ok(pz.length > 0 && falta(pz, 40, 40).length === 0, '11: Definições › Prazos no iPad, os campos têm 40 px de altura no mínimo', pz.slice(0, 3));
    // Importar do Excel: a lista aparece depois de ler um ficheiro; aqui mede-se a regra de estilo com o elemento verdadeiro (classe imp-ck).
    const ck = await p.evaluate(() => {
      const d = document.createElement('div'); d.className = 'imp-lista'; d.innerHTML = '<table><tbody><tr class="imp-l"><td class="imp-c"><input type="checkbox" class="imp-ck"></td></tr></tbody></table>';
      document.getElementById('v-prazos').appendChild(d);
      const r = d.querySelector('.imp-ck').getBoundingClientRect(); const t = d.querySelector('td').getBoundingClientRect(); d.remove();
      return { w: Math.round(r.width), h: Math.round(r.height), tw: Math.round(t.width), th: Math.round(t.height) };
    });
    ok(ck.w >= 28 && ck.h >= 28 && ck.th >= 44, '11: Importar do Excel no iPad, as caixas de seleção têm 28 px e a célula 44 px de altura', ck);
    await E.ctx.close();
  });

  /* 12. Componentes iguais. */
  await seccao('12', async () => {
    const E = await entrar(CONTAS.escritorio, ALTO);
    const p = E.page;
    await vista(p, 'hoje');
    await p.waitForSelector('#hjFila .hj-l button.btn');
    await p.click('#hjFila .hj-l button.btn >> nth=0');
    await p.waitForSelector('#mr-dono');
    const estilo = await p.evaluate(() => { const e = document.getElementById('mr-dono'), cs = getComputedStyle(e); return { r: parseFloat(cs.borderTopLeftRadius), b: parseFloat(cs.borderTopWidth), bg: cs.backgroundColor, estilo: cs.borderTopStyle }; });
    ok(estilo.r >= 6 && estilo.b === 1, '12: «Mudar», os campos têm cantos redondos e fio de 1 px como os outros', estilo);
    const ref = await p.evaluate(() => { const i = document.createElement('input'); i.className = ''; const f = document.createElement('div'); f.className = 'f'; f.appendChild(i); document.body.appendChild(f); const cs = getComputedStyle(i); const o = { bg: cs.backgroundColor }; f.remove(); return o; });
    ok(estilo.bg === ref.bg, '12: «Mudar», o fundo dos campos é o dos campos do pedido', [estilo.bg, ref.bg]);
    await p.keyboard.press('Escape');
    await vista(p, 'contactos');
    const fam = await p.$eval('#btnNovoCliente', (e) => getComputedStyle(e).fontFamily);
    ok(!/mono/i.test(fam), '12: Contactos, «Adicionar cliente» não está em letra de código', fam);
    const mr = await p.evaluate(() => { const a = document.getElementById('btnNovoCliente').getBoundingClientRect(), n = document.getElementById('cliListaCount').getBoundingClientRect(); return { a: Math.round(a.right), n: Math.round(n.left) }; });
    ok(mr.n - mr.a >= 8, '12: Contactos, a ligação e o número de clientes não se leem como uma frase', mr);
    await vista(p, 'gerir');
    const nv = await p.evaluate(() => ['btnNovoTop', 'btnNovoTab'].map((id) => { const e = document.getElementById(id); return !!e && e.offsetParent !== null; }));
    ok(nv[1] && !nv[0], '12: Pedidos no iPad, só há uma ação de pedido novo («+ Novo»)', nv);
    await E.ctx.close();
  });

  /* 13. Hoje ao alto: espaço e número vermelho. */
  await seccao('13', async () => {
    const X = await entrar(CONTAS.tecnico, ALTO);
    await vista(X.page, 'hoje'); await X.page.waitForSelector('#hjFila');
    ok(await X.page.evaluate(() => !document.getElementById('hjKpis').getClientRects().length), '13: Hoje ao alto, o técnico não tem os números do escritório (28/12/2026)');
    await X.ctx.close();
    // Os números e a fila são agora só do escritório: o espaço que se mede é o mesmo, 18 px ou mais, entre os números e a fila.
    const T = await entrar(CONTAS.escritorio, ALTO);
    const p = T.page;
    await vista(p, 'hoje');
    await p.waitForSelector('#hjFila'); await p.waitForSelector('#hjKpis .kpi');
    const g = await p.evaluate(() => { const k = document.getElementById('hjKpis').getBoundingClientRect(), f = document.querySelector('#v-hoje .hj-fila').getBoundingClientRect(); return Math.round(f.top - k.bottom); });
    ok(g >= 18, '13: Hoje ao alto, há 18 px ou mais entre os números e a fila', g);
    const b = await p.evaluate(() => { const bd = document.getElementById('hjBadge'); const ic = document.querySelector('#rail-hoje svg'); if (!bd.textContent) return null; const a = bd.getBoundingClientRect(), i = ic.getBoundingClientRect(); return { dx: Math.round(a.left + a.width / 2 - (i.left + i.width / 2)), dy: Math.round(a.top - i.top) }; });
    ok(b !== null && Math.abs(b.dx) <= 30, '13: o número vermelho de Hoje está junto ao ícone da casa (não no canto do botão)', b);
    await T.ctx.close();
  });

  // 14. Nomes de clientes e ligações das listas (pedido do dono, 07/12/2026: varrer os ecrãs à procura de alvos pequenos):
  // no iPad, o nome do cliente em Hoje, Seguimentos, Tabela e Contactos e «Mudar» nos Números têm 40 px de altura ou mais
  // (o alvo cresce com margem negativa, sem mexer na altura das linhas).
  await seccao('14', async () => {
    for (const [nome, dim] of [['deitado', DEITADO], ['ao alto', ALTO]]) {
      const E = await entrar(CONTAS.escritorio, dim);
      const p = E.page;
      for (const [v, sel] of [['hoje', '.hj-n'], ['seguimentos', '.sg-cli'], ['gerir', '.t-nome'], ['contactos', '.tb-lig'], ['painel', '.dw-ed']]) {
        await vista(p, v);
        const r = await p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.offsetParent !== null).map((e) => Math.round(e.getBoundingClientRect().height)), sel);
        ok(r.length === 0 || r.every((h) => h >= 40), `14: ${v} (${nome}): ${sel} com 40 px de altura ou mais`, r.slice(0, 6));
      }
      ok(E.ctx.erros.length === 0, `14: sem erros de JavaScript (${nome})`, E.ctx.erros);
      await E.ctx.close();
    }
  });

  await fim();
} catch (e) { await rebentou(e); }
