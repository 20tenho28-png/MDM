/* Registo: apagar pedidos sem andar à procura (pedido do dono, 07/12/2026: «falta acessibilidade para eliminar»).
   Antes só se apagava dentro da ficha, no fundo de «Dados do pedido» (fechado), com dois toques no mesmo botão.
   Página (Chromium, Postgres local com os SQL de produção e dados inventados; pedidos extra criados aqui):
   1. Computador, Tabela: cada linha tem o botão de apagar à vista (sem passar o rato), com o nome do cliente no
      aria-label, alcançável pelo teclado; um toque abre a confirmação na página (cliente e número); «Cancelar» não apaga;
      «Apagar» tira a linha logo, a base de dados só apaga quando acaba o «Desfazer» (com «Pedido apagado» nos eventos).
   2. «Desfazer» devolve o pedido com o mesmo id e tudo o que tinha (dados, versão, marcação, eventos), e nada se apaga
      depois.
   3. Na ficha: o «⋯» do cabeçalho tem «Apagar o pedido»; o «Apagar» de «Dados do pedido» abre a mesma confirmação.
   4. Vários de uma vez: «Selecionar» também no computador, caixas na Tabela, «Apagar» na barra, «Apagar 2 pedidos?».
   5. Sem rede: diz que apagar precisa de rede e não apaga; a rede que cai durante o «Desfazer» também não apaga nada.
   6. Recarregar a página durante o «Desfazer» não apaga (fica como estava, e nada se apaga mais tarde).
   7. iPad: na Tabela o botão tem 44 px; na lista de toque, «⋯» e «Apagar o pedido» (dois toques) e a confirmação;
      «Apagar» na barra da seleção, com 44 px.
   8. O técnico não vê nenhum controlo de apagar (Tabela, lista, ficha, barra da seleção) e a base de dados recusa-lho
      (supabase/apagar.sql): pela página (rpc e REST) e no Postgres.
   9. Computador (revisão de 07/12/2026): a 1366 e a 1280, agrupada por Passo, o caixote de cada linha está dentro da
      parte visível da Tabela sem a arrastar para o lado; a confirmação diz que é de vez; o aviso diz «A apagar» até a
      base de dados apagar mesmo e só então «apagado»; outro aviso no meio não tira o «Desfazer»; apagar dois seguidos
      junta-os (nenhum se apaga antes do tempo e «Desfazer» devolve os dois); «Desfazer» depois de um colega mudar o
      pedido mostra a versão nova.
   10. iPad deitado (1024): o caixote dentro da parte visível da Tabela; dois toques rápidos em «Apagar o pedido» não
      apagam (a confirmação fica à vista); «Desfazer» do aviso e o «⋯» da ficha com 44 px.
   11. A rede cai logo a seguir a apagar, antes da leitura seguinte: ao abrir outra vez sem rede, o pedido não volta com a cópia.
   Nenhuma caixa do browser (confirm, alert, prompt) em toda a suite.
   Uso: node website/tests/registo-apagar.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, ANO } from './registo/comum.mjs';
import { SUPABASE_HOST } from './registo/stub-supabase.mjs';

const JANELA = 8000; // o «Desfazer» da página (APAGAR_MS)
const DEPOIS = JANELA + 2500; // tempo para a página apagar de facto, com folga
const ALTO = [768, 1024];
const ID = (n) => `PED09${String(n).padStart(2, '0')}_${ANO}`;
const NOME = (n) => `Cliente Apagar ${String.fromCharCode(64 + n)}`;
let caixas = 0;

// Pedidos extra, abertos (cópias do PED0001 da semente com outro id, nome e contacto).
async function criaPedidos(n) {
  const linhas = [];
  for (let i = 1; i <= n; i++) linhas.push(`('${ID(i)}', '${NOME(i)}', ${i})`);
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
    select v.id, p.dados || jsonb_build_object('cliente', v.nome, 'contacto', '910 000 0' || lpad(v.n::text, 2, '0')), 1, now(), 'chefe@registo-teste.invalid'
    from public.pedidos p, (values ${linhas.join(', ')}) as v(id, nome, n) where p.id = 'PED0001_${ANO}'`);
  await bd.sql(`insert into public.eventos (pedido_id, por, texto) select id, 'chefe@registo-teste.invalid', 'Pedido de teste registado' from public.pedidos where id like 'PED09%'`);
}
const existe = async (id) => (await bd.sql(`select count(*) from public.pedidos where id = '${id}'`)).trim() === '1';
const apagadoEv = async (id) => Number((await bd.sql(`select count(*) from public.eventos where pedido_id = '${id}' and texto = 'Pedido apagado'`)).trim());

async function entrar(conta, { tam = [1280, 900], tatil = false } = {}) {
  const ctx = await aparelho({ largura: tam[0], altura: tam[1], tatil, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) {} } });
  const page = await abre(ctx);
  page.on('dialog', (d) => { caixas++; d.dismiss().catch(() => {}); });
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
async function pedidos(page) {
  await page.click('#rail-gerir'); await espera(200);
  await page.click('#sub-gerir'); await espera(300);
  await page.selectOption('#fEstado', 'todos'); await espera(400);
}
const linhaTb = (id) => `#tabela .tb-r[data-id="${id}"]`;
const temLinha = (page, sel) => page.$(sel).then((x) => !!x);
const visivel = (page, sel) => page.$eval(sel, (b) => !b.hidden && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden').catch(() => false);
const medida = (page, sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }).catch(() => null);
const textoToast = (page) => page.$eval('#toast', (t) => (t.hidden ? '' : t.textContent)).catch(() => '');
const confirmacao = (page) => page.$eval('.pop.apagar', (p) => p.textContent).catch(() => '');
// Um pedido REST feito de dentro da página, com a sessão que o supabase-js guardou (passa pelo stub, como a app).
async function api(page, metodo, caminho, corpo) {
  return page.evaluate(async ({ metodo, caminho, corpo, host }) => {
    const k = Object.keys(localStorage).find((x) => /-auth-token$/.test(x));
    const s = JSON.parse(localStorage.getItem(k));
    const r = await fetch(`https://${host}${caminho}`, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { apikey: 'chave-publica', authorization: 'Bearer ' + s.access_token, 'content-type': 'application/json', prefer: 'return=representation' } });
    const t = await r.text();
    let j = null; try { j = JSON.parse(t); } catch (e) { j = t; }
    return { status: r.status, corpo: j };
  }, { metodo, caminho, corpo, host: SUPABASE_HOST });
}

try {
  await prepara('registo-apagar');
  await criaPedidos(20);
  // Uma marcação no pedido do «Desfazer»: apagar a sério levava-a em cascata (agenda.sql); o «Desfazer» tem de a manter.
  await bd.sql(`insert into public.marcacoes (pedido_id, tipo, inicio, fim, notas) values ('${ID(2)}', 'visita', now() + interval '3 days', now() + interval '3 days 1 hour', 'Marcação de teste')`);

  /* 1. Computador, Tabela, botão na linha. */
  const E = await entrar(CONTAS.escritorio);
  const p = E.page;
  await pedidos(p);
  ok(await visivel(p, '#tabela'), '1: a Tabela está à vista no computador');
  const semBotao = await p.$$eval('#tabela .tb-r', (ls) => ls.filter((l) => { const b = l.querySelector('.tb-apagar'); return !b || b.offsetParent === null || getComputedStyle(b).visibility === 'hidden' || getComputedStyle(b).opacity === '0'; }).map((l) => l.dataset.id));
  const nLinhas = (await p.$$('#tabela .tb-r')).length;
  ok(nLinhas >= 12 && semBotao.length === 0, '1: cada linha da Tabela tem o botão de apagar à vista, sem passar o rato', { nLinhas, semBotao });
  const rot = await p.$eval(`${linhaTb(ID(1))} .tb-apagar`, (b) => [b.tagName, b.getAttribute('aria-label') || '']).catch(() => null);
  ok(rot && rot[0] === 'BUTTON' && rot[1].includes(NOME(1)) && rot[1].includes(ID(1)), '1: o botão é um <button> e o aria-label diz o cliente e o número', rot);
  // Teclado: o foco chega ao botão e Enter abre a confirmação.
  await p.focus(`${linhaTb(ID(1))} .tb-apagar`);
  await p.keyboard.press('Enter'); await espera(200);
  let txt = await confirmacao(p);
  ok(txt.includes(NOME(1)) && txt.includes(ID(1)), '1: Enter no botão abre a confirmação na página, com o cliente e o número', txt);
  const foco = await p.evaluate(() => (document.activeElement && document.activeElement.closest('.pop.apagar') ? document.activeElement.textContent : ''));
  ok(foco === 'Cancelar', '1: o foco vai para «Cancelar» (Enter outra vez não apaga sem querer)', foco);
  await p.click('.pop.apagar button:text-is("Cancelar")'); await espera(200);
  ok(!(await p.$('.pop.apagar')) && await temLinha(p, linhaTb(ID(1))) && await existe(ID(1)), '1: «Cancelar» fecha a confirmação e não apaga nada');
  // Esc também cancela.
  await p.click(`${linhaTb(ID(1))} .tb-apagar`); await espera(150);
  await p.keyboard.press('Escape'); await espera(150);
  ok(!(await p.$('.pop.apagar')) && await existe(ID(1)), '1: Esc fecha a confirmação sem apagar');
  // Um toque e a confirmação.
  await p.click(`${linhaTb(ID(1))} .tb-apagar`); await espera(150);
  await p.click('.pop.apagar button:text-is("Apagar")'); await espera(300);
  ok(!(await temLinha(p, linhaTb(ID(1)))), '1: depois de confirmar, a linha sai logo da Tabela');
  txt = await textoToast(p);
  ok(txt.includes(NOME(1)) && /Desfazer/.test(txt), '1: o aviso diz o que foi apagado e tem «Desfazer»', txt);
  ok(await existe(ID(1)), '1: durante o «Desfazer», a base de dados ainda tem o pedido');
  ok(await ateQue(async () => !(await existe(ID(1))), DEPOIS + 4000), '1: acabado o «Desfazer», o pedido sai da base de dados');
  ok(await apagadoEv(ID(1)) === 1, '1: fica «Pedido apagado» nos eventos');
  await espera(500);
  ok(!(await temLinha(p, linhaTb(ID(1)))), '1: e não volta à Tabela com a leitura seguinte');

  /* 2. «Desfazer» devolve tudo. */
  const antes = await bd.json(`select id, versao, dados, atualizado from public.pedidos where id = '${ID(2)}'`);
  const marcAntes = await bd.json(`select id, tipo, inicio, notas from public.marcacoes where pedido_id = '${ID(2)}' order by id`);
  const evAntes = await bd.json(`select id, texto from public.eventos where pedido_id = '${ID(2)}' order by id`);
  await p.click(`${linhaTb(ID(2))} .tb-apagar`); await espera(150);
  await p.click('.pop.apagar button:text-is("Apagar")'); await espera(300);
  ok(!(await temLinha(p, linhaTb(ID(2)))), '2: a linha sai');
  await p.click('#toast button:text-is("Desfazer")'); await espera(400);
  ok(await temLinha(p, linhaTb(ID(2))), '2: «Desfazer» devolve a linha à Tabela');
  ok(/voltou/.test(await textoToast(p)), '2: o aviso diz que o pedido voltou', await textoToast(p));
  await espera(DEPOIS);
  const depois = await bd.json(`select id, versao, dados, atualizado from public.pedidos where id = '${ID(2)}'`);
  ok(depois.length === 1 && JSON.stringify(depois) === JSON.stringify(antes), '2: passado o tempo, o pedido continua com o mesmo id, dados, versão e data', { antes, depois });
  ok(JSON.stringify(await bd.json(`select id, tipo, inicio, notas from public.marcacoes where pedido_id = '${ID(2)}' order by id`)) === JSON.stringify(marcAntes) && marcAntes.length === 1, '2: a marcação do pedido continua lá');
  ok(JSON.stringify(await bd.json(`select id, texto from public.eventos where pedido_id = '${ID(2)}' order by id`)) === JSON.stringify(evAntes), '2: os eventos ficam iguais (sem «Pedido apagado»)');
  ok(await temLinha(p, linhaTb(ID(2))), '2: e a linha continua na Tabela');

  /* 3. Na ficha. */
  await p.click(`${linhaTb(ID(3))} .tb-cli button`); await espera(400);
  ok(await visivel(p, '#sheetWrap'), '3: a ficha abriu');
  const mais = await p.$('#sheetAcoes .mais-b');
  ok(!!mais && await visivel(p, '#sheetAcoes .mais-b'), '3: o cabeçalho da ficha tem o «⋯» à vista');
  await p.click('#sheetAcoes .mais-b'); await espera(150);
  ok(!!(await p.$('[role=menuitem]:text-is("Apagar o pedido")')), '3: o «⋯» da ficha tem «Apagar o pedido»');
  await p.click('[role=menuitem]:text-is("Apagar o pedido")'); await espera(150);
  txt = await confirmacao(p);
  ok(txt.includes(NOME(3)) && txt.includes(ID(3)), '3: a confirmação diz o cliente e o número', txt);
  await p.click('.pop.apagar button:text-is("Apagar")'); await espera(400);
  ok(await p.$eval('#sheetWrap', (x) => x.hidden), '3: a ficha fecha ao apagar');
  ok(!(await temLinha(p, linhaTb(ID(3)))), '3: a linha sai da Tabela');
  ok(await ateQue(async () => !(await existe(ID(3))), DEPOIS + 4000), '3: acabado o «Desfazer», o pedido sai da base de dados');
  // O botão antigo de «Dados do pedido» abre a mesma confirmação (já não é «Toca outra vez para apagar»).
  await p.click(`${linhaTb(ID(4))} .tb-cli button`); await espera(400);
  await p.$eval('#sheetBody details.dados', (d) => { d.open = true; }); await espera(150);
  await p.click('#btnDel'); await espera(200);
  txt = await confirmacao(p);
  ok(txt.includes(NOME(4)) && txt.includes(ID(4)), '3: o «Apagar» de «Dados do pedido» abre a mesma confirmação', txt);
  ok(!/Toca outra vez/.test(await p.$eval('#btnDel', (b) => b.textContent)), '3: sem o «Toca outra vez para apagar»');
  await p.click('.pop.apagar button:text-is("Cancelar")'); await espera(150);
  ok(await existe(ID(4)), '3: «Cancelar» não apaga');
  await p.click('#btnClose'); await espera(300);

  /* 4. Vários de uma vez. */
  ok(await visivel(p, '#btnSelecionar'), '4: «Selecionar» aparece também no computador');
  await p.click('#btnSelecionar'); await espera(300);
  ok(!(await visivel(p, `${linhaTb(ID(4))} .tb-apagar`)), '4: a escolher, o botão de cada linha dá lugar à caixa');
  for (const n of [4, 5]) await p.click(`${linhaTb(ID(n))} .tb-sel input`);
  await espera(150);
  ok((await p.$eval('#selConta', (x) => x.textContent)) === '2 pedidos', '4: a barra conta 2 pedidos');
  ok(await visivel(p, '#selApagar'), '4: a barra tem «Apagar»');
  await p.click('#selApagar'); await espera(200);
  txt = await confirmacao(p);
  ok(/Apagar 2 pedidos/.test(txt) && txt.includes(NOME(4)) && txt.includes(NOME(5)), '4: a confirmação diz «Apagar 2 pedidos» e quais', txt);
  await p.click('.pop.apagar button:text-is("Apagar")'); await espera(400);
  ok(!(await temLinha(p, linhaTb(ID(4)))) && !(await temLinha(p, linhaTb(ID(5)))), '4: as duas linhas saem');
  ok(await p.$eval('#selBar', (x) => x.hidden), '4: a seleção acaba');
  ok(/A apagar 2 pedidos/.test(await textoToast(p)), '4: o aviso diz «A apagar 2 pedidos»', await textoToast(p));
  ok(await ateQue(async () => !(await existe(ID(4))) && !(await existe(ID(5))), DEPOIS + 5000), '4: acabado o «Desfazer», os dois saem da base de dados');
  ok(await ateQue(async () => /2 pedidos apagados/.test(await textoToast(p)), 3000), '4: e só então o aviso diz «2 pedidos apagados»', await textoToast(p));
  // Desfazer também funciona com vários.
  await p.click('#btnSelecionar'); await espera(300);
  for (const n of [6, 7]) await p.click(`${linhaTb(ID(n))} .tb-sel input`);
  await p.click('#selApagar'); await espera(200);
  await p.click('.pop.apagar button:text-is("Apagar")'); await espera(300);
  await p.click('#toast button:text-is("Desfazer")'); await espera(400);
  ok(await temLinha(p, linhaTb(ID(6))) && await temLinha(p, linhaTb(ID(7))), '4: «Desfazer» devolve os dois');
  await espera(DEPOIS);
  ok(await existe(ID(6)) && await existe(ID(7)), '4: e nenhum se apaga depois');

  /* 5. Sem rede. */
  await E.ctx.setOffline(true); await espera(300);
  await p.click(`${linhaTb(ID(8))} .tb-apagar`); await espera(300);
  ok(!(await p.$('.pop.apagar')) && /rede/i.test(await textoToast(p)), '5: sem rede, diz que apagar precisa de rede e não pede confirmação', await textoToast(p));
  ok(await temLinha(p, linhaTb(ID(8))) && await existe(ID(8)), '5: sem rede, nada sai');
  await E.ctx.setOffline(false); await espera(500);
  // A rede cai durante o «Desfazer»: o pedido volta e não se apaga.
  await p.click(`${linhaTb(ID(8))} .tb-apagar`); await espera(150);
  await p.click('.pop.apagar button:text-is("Apagar")'); await espera(300);
  await E.ctx.setOffline(true);
  await espera(DEPOIS);
  ok(await temLinha(p, linhaTb(ID(8))), '5: a rede caiu antes de apagar: a linha volta');
  ok(/rede/i.test(await textoToast(p)) && /não foi apagado/.test(await textoToast(p)), '5: e o aviso diz que não foi apagado por falta de rede', await textoToast(p));
  await E.ctx.setOffline(false); await espera(1500);
  ok(await existe(ID(8)) && await apagadoEv(ID(8)) === 0, '5: a base de dados ficou com o pedido');

  /* 6. Recarregar durante o «Desfazer». */
  await p.click(`${linhaTb(ID(9))} .tb-apagar`); await espera(150);
  await p.click('.pop.apagar button:text-is("Apagar")'); await espera(300);
  await p.reload();
  await p.waitForFunction((n) => document.getElementById('userTxt') && document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await p.waitForLoadState('networkidle');
  await pedidos(p);
  ok(await temLinha(p, linhaTb(ID(9))), '6: recarregar durante o «Desfazer»: o pedido continua na Tabela');
  await espera(DEPOIS);
  ok(await existe(ID(9)) && await apagadoEv(ID(9)) === 0, '6: e nada se apaga mais tarde');
  await E.ctx.close();

  /* 7. iPad. */
  const I = await entrar(CONTAS.escritorio, { tam: ALTO, tatil: true });
  const q = I.page;
  await pedidos(q);
  ok(await visivel(q, '#lista'), '7: no iPad, a lista de toque está à vista');
  await q.$eval(`#lista .t-row[data-id="${ID(10)}"] .t-btns .mais-b`, (b) => b.scrollIntoView());
  await q.tap(`#lista .t-row[data-id="${ID(10)}"] .t-btns .mais-b`); await espera(200);
  ok(!!(await q.$('[role=menuitem]:text-is("Apagar o pedido")')), '7: o «⋯» da linha tem «Apagar o pedido»');
  await q.tap('[role=menuitem]:text-is("Apagar o pedido")'); await espera(200);
  txt = await confirmacao(q);
  ok(txt.includes(NOME(10)), '7: dois toques e a confirmação, com o cliente', txt);
  const bts = await q.$$eval('.pop.apagar button', (bs) => bs.map((b) => Math.round(b.getBoundingClientRect().height)));
  ok(bts.length === 2 && bts.every((x) => x >= 44), '7: os botões da confirmação têm 44 px', bts);
  await q.tap('.pop.apagar button:text-is("Apagar")'); await espera(300);
  ok(!(await temLinha(q, `#lista .t-row[data-id="${ID(10)}"]`)), '7: a linha sai da lista');
  // A Tabela no iPad (pelo «Mais»): o botão tem 44 px.
  await q.click('#rail-mais');
  await q.click('[role=menuitem]:has-text("Tabela")');
  await q.waitForSelector('.tb .tb-cli button'); await espera(300);
  const m = await medida(q, `${linhaTb(ID(11))} .tb-apagar`);
  ok(m && m[0] >= 44 && m[1] >= 44, '7: na Tabela do iPad, o botão de apagar tem 44 px', m);
  await q.tap('#btnSelecionar'); await espera(300);
  await q.tap(`${linhaTb(ID(11))} .tb-sel input`).catch(() => {});
  const cx = await medida(q, `${linhaTb(ID(11))} .tb-sel`);
  ok(cx && cx[0] >= 44 && cx[1] >= 44, '7: a caixa da seleção tem 44 px', cx);
  const sa = await medida(q, '#selApagar');
  ok(sa && sa[1] >= 44 && await visivel(q, '#selApagar'), '7: «Apagar» na barra da seleção tem 44 px', sa);
  await q.tap('#selSair'); await espera(200);
  ok(await ateQue(async () => !(await existe(ID(10))), DEPOIS + 4000), '7: o pedido apagado no iPad sai da base de dados');
  await I.ctx.close();

  /* 8. O técnico. */
  const T = await entrar(CONTAS.tecnico);
  const t = T.page;
  await pedidos(t);
  ok((await t.$$('#tabela .tb-r')).length > 0 && (await t.$$('#tabela .tb-apagar')).length === 0, '8: na Tabela do técnico, nenhum botão de apagar');
  await t.click(`${linhaTb(ID(11))} .tb-cli button`); await espera(400);
  const itensT = await t.$$eval('#sheetAcoes .mais-b', (bs) => bs.length);
  if (itensT) { await t.click('#sheetAcoes .mais-b'); await espera(150); }
  ok(!(await t.$('[role=menuitem]:text-is("Apagar o pedido")')), '8: a ficha do técnico não tem «Apagar o pedido»');
  if (itensT) { await t.keyboard.press('Escape'); await espera(100); }
  await t.$eval('#sheetBody details.dados', (d) => { d.open = true; }).catch(() => {});
  ok(!(await t.$('#btnDel')), '8: «Dados do pedido» do técnico sem «Apagar»');
  await t.click('#btnClose'); await espera(300);
  if (await visivel(t, '#btnSelecionar')) { await t.click('#btnSelecionar'); await espera(200); }
  ok(!(await visivel(t, '#selApagar')), '8: a barra da seleção do técnico sem «Apagar»');
  await T.ctx.close();
  const TI = await entrar(CONTAS.tecnico, { tam: ALTO, tatil: true });
  await pedidos(TI.page);
  await TI.page.tap(`#lista .t-row[data-id="${ID(11)}"] .t-btns .mais-b`).catch(() => {}); await espera(200);
  ok(!(await TI.page.$('[role=menuitem]:text-is("Apagar o pedido")')), '8: o «⋯» da lista do técnico sem «Apagar o pedido»');
  // A base de dados recusa (apagar.sql): pela página, com a sessão do técnico.
  let r = await api(TI.page, 'POST', '/rest/v1/rpc/apagar_pedido', { p_id: ID(11) });
  ok(r.status >= 400 && await existe(ID(11)), '8: apagar_pedido recusado ao técnico pela base de dados', r);
  r = await api(TI.page, 'DELETE', `/rest/v1/pedidos?id=eq.${ID(11)}`);
  ok(await existe(ID(11)), '8: apagar pela tabela (REST) também não apaga ao técnico', r);
  ok(await apagadoEv(ID(11)) === 0, '8: sem «Pedido apagado» nos eventos');
  await TI.ctx.close();
  // E no Postgres, com as claims de cada um.
  const como = (email, q2) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '{"role":"authenticated","email":"${email}"}'; ${q2}; commit;`);
  let codigo = null;
  try { await como(CONTAS.tecnico.email, `select public.apagar_pedido('${ID(11)}')`); } catch (e) { codigo = e.code || String(e.message || e); }
  ok(codigo === '42501' && await existe(ID(11)), '8: no Postgres, apagar_pedido do técnico dá 42501', codigo);
  await como(CONTAS.tecnico.email, `delete from public.pedidos where id = '${ID(11)}'`).catch(() => {});
  ok(await existe(ID(11)), '8: no Postgres, o técnico não apaga pela tabela');
  await como(CONTAS.chefe.email, `select public.apagar_pedido('${ID(12)}')`);
  ok(!(await existe(ID(12))) && await apagadoEv(ID(12)) === 1, '8: o chefe (Admin) continua a apagar');

  /* 9. Computador: o caixote à vista sem arrastar, os avisos e os apagar seguidos. */
  // Todos os caixotes da Tabela dentro da parte visível (horizontal) do .tb-wrap e da janela; o da primeira linha à
  // vista é mesmo o que recebe o clique (nada por cima).
  const caixotesForaDeVista = (pg) => pg.evaluate(() => {
    const w = document.querySelector('.tb-wrap:has(#tabela)') || document.querySelector('#tabela').closest('.tb-wrap');
    const wr = w.getBoundingClientRect();
    const fora = [];
    let tapado = null, visto = false;
    for (const b of document.querySelectorAll('#tabela .tb-apagar')) {
      const r = b.getBoundingClientRect();
      if (r.left < wr.left - 1 || r.right > Math.min(wr.right, window.innerWidth) + 1) fora.push([b.closest('tr').dataset.id, Math.round(r.left), Math.round(r.right)]);
      else if (!visto && r.top >= wr.top + 40 && r.bottom <= Math.min(wr.bottom, window.innerHeight)) {
        visto = true;
        const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!e || !b.contains(e)) tapado = [b.closest('tr').dataset.id, e ? e.outerHTML.slice(0, 80) : null];
      }
    }
    return { n: document.querySelectorAll('#tabela .tb-apagar').length, fora: fora.slice(0, 4), nFora: fora.length, tapado, visto, scrollLeft: w.scrollLeft, larg: [w.scrollWidth, w.clientWidth] };
  });
  for (const tam of [[1366, 768], [1280, 800]]) {
    const D = await entrar(CONTAS.escritorio, { tam });
    await pedidos(D.page);
    await D.page.evaluate(() => { try { localStorage.setItem('registo-agrupar', 'estado'); } catch (e) {} });
    await D.page.reload(); await D.page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
    await D.page.waitForLoadState('networkidle'); await pedidos(D.page);
    const v = await caixotesForaDeVista(D.page);
    ok(v.n >= 8 && v.nFora === 0 && v.visto && !v.tapado, `9: a ${tam[0]}, agrupada por Passo, todos os caixotes estão na parte visível da Tabela sem a arrastar`, v);
    await D.ctx.close();
  }
  const C = await entrar(CONTAS.escritorio, { tam: [1366, 768] });
  const c = C.page;
  await pedidos(c);
  const apaga = async (pg, id) => { await pg.click(`${linhaTb(id)} .tb-apagar`); await espera(450); await pg.click('.pop.apagar button:text-is("Apagar")'); await espera(300); };
  // A confirmação diz que é de vez.
  await c.click(`${linhaTb(ID(13))} .tb-apagar`); await espera(200);
  txt = await confirmacao(c);
  ok(/de vez/.test(txt) && /8 segundos/.test(txt), '9: a confirmação diz que o pedido é apagado de vez e que há 8 segundos para desfazer', txt);
  await c.keyboard.press('Escape'); await espera(150);
  // Outro aviso durante o «Desfazer» não o tira.
  await apaga(c, ID(13));
  await c.click('#btnSelecionar'); await espera(200);
  await c.click('#selApagar'); await espera(200);
  txt = await textoToast(c);
  ok(/Escolhe primeiro/.test(txt) && /Desfazer/.test(txt), '9: outro aviso durante o «Desfazer» continua com o «Desfazer»', txt);
  await c.click('#btnSelecionar'); await espera(200);
  await c.click('#toast button:text-is("Desfazer")'); await espera(400);
  ok(await temLinha(c, linhaTb(ID(13))), '9: e esse «Desfazer» devolve o pedido');
  await espera(DEPOIS);
  ok(await existe(ID(13)) && await apagadoEv(ID(13)) === 0, '9: e nada se apaga depois');
  // Dois seguidos, com «Desfazer»: nenhum se apaga antes do tempo e voltam os dois.
  await apaga(c, ID(14));
  await apaga(c, ID(15));
  ok(!(await temLinha(c, linhaTb(ID(14)))) && !(await temLinha(c, linhaTb(ID(15)))), '9: dois seguidos: as duas linhas saem');
  ok(await existe(ID(14)) && await existe(ID(15)), '9: o primeiro não se apaga quando se confirma o segundo');
  txt = await textoToast(c);
  ok(/A apagar 2 pedidos/.test(txt) && /Desfazer/.test(txt) && !/apagado/.test(txt), '9: o aviso junta os dois («A apagar 2 pedidos», sem dizer já «apagado») e tem «Desfazer»', txt);
  await c.click('#toast button:text-is("Desfazer")'); await espera(400);
  ok(await temLinha(c, linhaTb(ID(14))) && await temLinha(c, linhaTb(ID(15))), '9: «Desfazer» devolve os dois');
  await espera(DEPOIS);
  ok(await existe(ID(14)) && await existe(ID(15)), '9: e nenhum se apaga depois');
  // Dois seguidos sem «Desfazer»: «A apagar» até a base de dados apagar, e então «apagados».
  await apaga(c, ID(14));
  await apaga(c, ID(15));
  ok(!/apagado/.test(await textoToast(c)), '9: durante o «Desfazer», o aviso ainda não diz «apagado»', await textoToast(c));
  ok(await ateQue(async () => !(await existe(ID(14))) && !(await existe(ID(15))), DEPOIS + 5000), '9: acabado o tempo, os dois saem da base de dados');
  ok(await ateQue(async () => /2 pedidos apagados/.test(await textoToast(c)), 3000), '9: e o aviso diz «2 pedidos apagados»', await textoToast(c));
  // Um colega muda o pedido durante o «Desfazer»: o que volta ao ecrã é a versão nova.
  await apaga(c, ID(16));
  await bd.sql(`update public.pedidos set dados = dados || '{"cliente":"Nome Mudado Pelo Colega"}', versao = versao + 1 where id = '${ID(16)}'`);
  await c.evaluate(() => window.dispatchEvent(new Event('online'))); await espera(1500);
  ok(!(await temLinha(c, linhaTb(ID(16)))), '9: a leitura nova não traz o pedido de volta durante o «Desfazer»');
  await c.click('#toast button:text-is("Desfazer")');
  ok(await ateQue(async () => /Nome Mudado Pelo Colega/.test(await c.$eval(linhaTb(ID(16)), (r) => r.textContent).catch(() => '')), 4000), '9: «Desfazer» mostra o pedido como o colega o deixou', await c.$eval(linhaTb(ID(16)), (r) => r.textContent.slice(0, 80)).catch(() => 'sem linha'));
  await espera(DEPOIS);
  ok(await existe(ID(16)), '9: e o pedido do colega continua na base de dados');
  await C.ctx.close();

  /* 10. iPad deitado. */
  const J = await entrar(CONTAS.escritorio, { tam: [1024, 768], tatil: true });
  const j = J.page;
  await pedidos(j);
  // Dois toques rápidos em «Apagar o pedido» (o segundo cai onde a confirmação abre): não apagam.
  const linhaL = (id) => `#lista .t-row[data-id="${id}"]`;
  await j.$eval(`${linhaL(ID(17))} .t-btns .mais-b`, (b) => b.scrollIntoView({ block: 'center' }));
  await j.tap(`${linhaL(ID(17))} .t-btns .mais-b`); await espera(250);
  const it = await j.$eval('[role=menuitem]:text-is("Apagar o pedido")', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  for (const fx of [0.2, 0.5, 0.85]) {
    if (!(await j.$('[role=menuitem]:text-is("Apagar o pedido")'))) { await j.tap(`${linhaL(ID(17))} .t-btns .mais-b`); await espera(250); }
    const x = it.x + it.w * fx, y = it.y + it.h / 2;
    await j.touchscreen.tap(x, y); await espera(60); await j.touchscreen.tap(x, y); await espera(300);
    ok(await temLinha(j, linhaL(ID(17))) && !/A apagar/.test(await textoToast(j)), `10: dois toques rápidos em «Apagar o pedido» (a ${Math.round(fx * 100)}% da largura) não apagam`, await textoToast(j));
    ok(!!(await j.$('.pop.apagar')), '10: a confirmação fica à vista para ser lida');
    await j.keyboard.press('Escape'); await espera(200);
  }
  // O «Desfazer» do aviso tem 44 px.
  await j.tap(`${linhaL(ID(17))} .t-btns .mais-b`); await espera(250);
  await j.tap('[role=menuitem]:text-is("Apagar o pedido")'); await espera(500);
  await j.tap('.pop.apagar button:text-is("Apagar")'); await espera(300);
  ok(!(await temLinha(j, linhaL(ID(17)))), '10: com tempo para ler, «Apagar» apaga');
  const dz = await medida(j, '#toast button:text-is("Desfazer")');
  ok(dz && dz[0] >= 44 && dz[1] >= 44, '10: o «Desfazer» do aviso tem 44 px', dz);
  await j.tap('#toast button:text-is("Desfazer")'); await espera(400);
  ok(await temLinha(j, linhaL(ID(17))), '10: e devolve o pedido');
  // O «⋯» do cabeçalho da ficha tem 44 px.
  const lr = await j.$eval(linhaL(ID(18)), (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height }; });
  await j.touchscreen.tap(lr.x + 30, lr.y + lr.h / 2); await espera(500);
  const sm = await medida(j, '#sheetAcoes .mais-b');
  ok(sm && sm[0] >= 44 && sm[1] >= 44, '10: o «⋯» do cabeçalho da ficha tem 44 px', sm);
  await j.tap('#btnClose').catch(() => {}); await espera(300);
  // A Tabela no iPad deitado: os caixotes dentro da parte visível.
  await j.click('#rail-mais');
  await j.click('[role=menuitem]:has-text("Tabela")');
  await j.waitForSelector('.tb .tb-cli button'); await espera(300);
  const vi = await caixotesForaDeVista(j);
  ok(vi.n >= 8 && vi.nFora === 0 && vi.visto && !vi.tapado, '10: na Tabela do iPad deitado, todos os caixotes estão na parte visível sem a arrastar', vi);
  await J.ctx.close();
  await espera(DEPOIS);
  ok(await existe(ID(17)) && await existe(ID(18)), '10: nada se apagou no iPad sem querer');

  /* 11. Sem rede logo a seguir a apagar. */
  const N = await entrar(CONTAS.escritorio), n = N.page;
  await pedidos(n);
  ok(await temLinha(n, linhaTb(ID(19))) && await temLinha(n, linhaTb(ID(20))), '11: os dois pedidos estão na Tabela');
  let lidas = 0; stub.perdeResposta = (r) => r.metodo === 'GET' && ++lidas > 0;
  await n.click(`${linhaTb(ID(19))} .tb-apagar`); await espera(300); await n.click('.pop.apagar button:text-is("Apagar")');
  ok(await ateQue(async () => !(await existe(ID(19))), DEPOIS + 4000), '11: apagou-se na base de dados'); await espera(500);
  stub.perdeResposta = null; stub.cortado = true;
  await n.reload(); await ateQue(() => temLinha(n, linhaTb(ID(20))), 15000);
  ok(await temLinha(n, linhaTb(ID(20))) && !(await temLinha(n, linhaTb(ID(19)))), '11: ao abrir sem rede, o apagado não volta com a cópia', [await temLinha(n, linhaTb(ID(20))), await temLinha(n, linhaTb(ID(19)))]);
  stub.cortado = false; await N.ctx.close();

  ok(caixas === 0, 'nenhuma caixa do browser (confirm, alert, prompt) em toda a suite', caixas);
  await fim();
} catch (e) { await rebentou(e); }
