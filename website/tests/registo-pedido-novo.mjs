/* Registo: registar um pedido novo a partir de uma chamada, sem largar o teclado (Bloco 2 do plano de 09/12/2026).
   Prioridade ao computador (1366x800, quem atende o telefone); o tablet e o telemóvel não podem piorar. Dados
   inventados: os seis pedidos da semente e uma ficha de cliente sem pedidos acrescentada aqui (Cliente Fictício Ómega).
   1. Reconhecer pelo telefone: escrever no Contacto um telefone que já existe (pedido aberto, pedido fechado ou ficha)
      sugere o cliente ali mesmo; escolher (clique, ou Enter/Tab com a sugestão realçada) preenche nome e morada. Só os
      algarismos contam (espaços e +351 não).
   2. Reconhecer pelo nome escrito por inteiro: mostrar a ficha para escolher e só preencher depois da escolha.
   3. Sugestões pelo teclado: setas, Enter escolhe, Esc fecha a lista sem fechar o formulário; a lista flutua.
   4. Menos campos à vista: a origem (num toque, no cimo), Cliente, Contacto, Localidade ou morada, Tipo e Descrição; o
      resto em «Mais dados», com os
      valores por omissão e uma linha de resumo do que vai ser gravado.
   5. Tipo: opcional, mas o formulário diz que a prioridade depende dele e propõe-o pela descrição, com um toque.
   6. Gravar pelo teclado: Enter nos campos de uma linha, Ctrl+Enter em qualquer campo; depois o foco fica na ficha.
   7. Erros à vista: junto ao campo, sem deslizar, com o foco no campo e aria-invalid.
   8. Cliente com pedido aberto: aviso com «Abrir esse pedido» (pergunta antes de deitar fora texto) e «É outro
      trabalho: registar novo»; a ficha nova diz que o cliente tem outro pedido aberto, com ligação.
   9. Partir da ficha do cliente traz o contacto e a morada.
   10. No computador o botão «Novo pedido» vê-se com texto e tem o atalho «n» (com as guardas do «/»).
   Depois, as correções da revisão do Bloco 2 (letras A a N): mudar de cliente não deixa dados do anterior; Enter sem
   sugestão realçada grava o que está escrito; dois clientes com o mesmo nome não se misturam; e as outras.
   Uso: node website/tests/registo-pedido-novo.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, PED, maisDaFicha } from './registo/comum.mjs';

const TRAV = /[\u2013\u2014]/;
const BETA = 'Cliente Fictício Beta', ZETA = 'Cliente Fictício Zeta', OMEGA = 'Cliente Fictício Ómega';

async function entrar(conta, disp = {}, hash = '') {
  const ctx = await aparelho({ largura: 1366, altura: 800, ...disp });
  const page = await abre(ctx, hash);
  page.setDefaultTimeout(8000);
  page.dialogos = []; page.aceita = true;
  page.on('dialog', (d) => { page.dialogos.push(d.message()); return page.aceita ? d.accept() : d.dismiss(); });
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  await espera(400);
  return { ctx, page };
}
const vai = async (page, v) => { await page.evaluate((h) => { location.hash = '#' + h; }, v); await espera(350); };
const quantos = async () => (await bd.json('select count(*)::int as n from pedidos'))[0].n;
const pedido = async (id) => (await bd.json(`select id, dados from pedidos where id = '${id}'`))[0] || null;
const v = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); return e ? e.value : null; }, id);
const foco = (page) => page.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.tagName + ':' + (a.textContent || '').trim().slice(0, 40)) : ''; });
const modoNovo = (page) => page.evaluate(() => !document.getElementById('sheetWrap').hidden && document.getElementById('sheetTitle').textContent === 'Novo pedido' && !!document.getElementById('d-cliente'));
const fechaTudo = async (page) => {
  for (let i = 0; i < 3; i++) { if (await page.evaluate(() => document.getElementById('sheetWrap').hidden)) return; await page.keyboard.press('Escape'); await espera(200); }
};
// Abre o formulário limpo (fecha o que houver; os diálogos de «por guardar» são aceites).
const novo = async (page) => {
  page.aceita = true;
  await fechaTudo(page);
  await page.click('#railNovo');
  await page.waitForSelector('#d-cliente', { state: 'visible' });
  await espera(150);
  page.dialogos.length = 0;
};
// Escrever como uma pessoa, tecla a tecla, e esperar pela lista de sugestões (200 ms na página).
const tecla = async (page, sel, txt) => { await page.click(sel); await page.keyboard.type(txt); await espera(380); };
// (aVista usa checkVisibility: o que está dentro de um «details» fechado não conta como à vista.)
// As sugestões à vista junto a um campo: os textos e qual está realçada.
const sugs = (page, id) => page.evaluate((i) => {
  const c = document.getElementById(i).closest('.f'), l = c && c.querySelector('.sug-cli');
  if (!l || l.hidden || !l.offsetParent) return { n: 0, t: [], sel: -1 };
  const bs = Array.prototype.slice.call(l.querySelectorAll('.pr-l'));
  const q = l.getBoundingClientRect();
  return { n: bs.length, t: bs.map((b) => b.innerText.replace(/\s+/g, ' ').trim()), sel: bs.findIndex((b) => b.classList.contains('pr-sel')), pos: getComputedStyle(l).position, topo: q.top, fundo: q.bottom };
}, id);
const aviso = (page) => page.evaluate(() => { const a = document.querySelector('.ja-aberto'); if (!a || !a.offsetParent || !a.innerText.trim()) return null; const q = a.getBoundingClientRect(); return { txt: a.innerText.replace(/\s+/g, ' ').trim(), bts: Array.prototype.slice.call(a.querySelectorAll('button')).filter((b) => b.offsetParent).map((b) => b.textContent.trim()), dentro: q.top >= 0 && q.bottom <= window.innerHeight }; });
const aVista = (page) => page.evaluate(() => Array.prototype.slice.call(document.querySelectorAll('#sheetBody input, #sheetBody select, #sheetBody textarea')).filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0).map((e) => e.id));
const erro = (page) => page.evaluate(() => {
  const e = document.getElementById('d-err'); if (!e || e.hidden || !e.offsetParent) return null;
  const q = e.getBoundingClientRect(), b = document.querySelector('.novo-fim').getBoundingClientRect(), s = document.getElementById('sheet').getBoundingClientRect();
  const a = document.activeElement;
  return { txt: e.textContent, dentro: q.top >= Math.max(0, s.top) && q.bottom <= Math.min(window.innerHeight, b.top) + 1, foco: a ? a.id : '', invalido: a ? a.getAttribute('aria-invalid') : null,
    marcados: Array.prototype.slice.call(document.querySelectorAll('#sheetBody [aria-invalid="true"]')).map((x) => x.id) };
});

try {
  await prepara('registo-pedido-novo');
  await bd.sql(`insert into public.clientes (id, dados) values ('cliente ficticio omega',
    '{"nome": "Cliente Fictício Ómega", "telefone": "910 000 444", "morada": "Largo Inventado 4, 3000-004 Coimbra", "tipo": "particular"}')`);
  const N0 = await quantos();

  const C = await entrar(CONTAS.chefe);
  const P = C.page;

  // ---------- 10. Entrada no computador ----------
  for (const vista of ['hoje', 'gerir', 'agenda']) {
    await vai(P, vista);
    const b = await P.evaluate(() => { const e = document.getElementById('btnNovoTab'), q = e.getBoundingClientRect(); return { vis: !!e.offsetParent, txt: e.innerText.replace(/\s+/g, ' ').trim(), dentro: q.top >= 0 && q.bottom <= window.innerHeight && q.right <= window.innerWidth, w: Math.round(q.width) }; });
    ok(b.vis && b.dentro && /Novo pedido/.test(b.txt), `10: no computador o botão «Novo pedido» vê-se com texto no topo (${vista})`, b);
  }
  await vai(P, 'hoje');
  await P.click('#btnNovoTab'); await espera(250);
  ok(await modoNovo(P) && (await foco(P)) === 'd-cliente', '10: o botão abre o formulário com o foco no Cliente', await foco(P));
  await fechaTudo(P);
  await P.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await P.keyboard.press('n'); await espera(250);
  ok(await modoNovo(P) && (await foco(P)) === 'd-cliente', '10: «n» (fora de um campo) abre o pedido novo com o foco no Cliente', await foco(P));
  ok((await v(P, 'd-cliente')) === '', '10: e a letra «n» não fica escrita no campo', await v(P, 'd-cliente'));
  await P.keyboard.press('n'); await espera(200);
  ok((await v(P, 'd-cliente')) === 'n' && P.dialogos.length === 0, '10: com o formulário aberto, «n» é só uma letra', [await v(P, 'd-cliente'), P.dialogos]);
  await fechaTudo(P);
  await P.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await P.keyboard.press('Control+n'); await espera(200);
  ok(!(await modoNovo(P)), '10: Ctrl+N não é o atalho (fica para o navegador)');
  await fechaTudo(P);
  await vai(P, 'gerir');
  await P.click('#q'); await P.keyboard.press('n'); await espera(200);
  ok(!(await modoNovo(P)) && (await v(P, 'q')) === 'n', '10: dentro da pesquisa, «n» escreve-se na pesquisa', await v(P, 'q'));
  await P.fill('#q', ''); await espera(300);
  await P.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await P.keyboard.press('/'); await espera(200);
  await P.evaluate(() => { document.getElementById('procQ').blur(); });
  await P.keyboard.press('n'); await espera(200);
  ok(!(await modoNovo(P)) && await P.evaluate(() => !document.getElementById('procura').hidden), '10: com o diálogo «Procurar» aberto, «n» não abre nada por trás');
  await P.keyboard.press('Escape'); await espera(200);
  await P.click(`#tabela tr[data-id="${PED(1)}"] .tb-cli button:not(.tb-folha)`); await espera(350);
  await P.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await P.keyboard.press('n'); await espera(200);
  ok(!(await modoNovo(P)) && (await P.evaluate(() => location.hash)) === '#p/' + PED(1), '10: com um pedido aberto, «n» não o troca por um pedido novo', await P.evaluate(() => location.hash));
  await fechaTudo(P);
  await vai(P, 'hoje');

  // ---------- 4. Menos campos à vista ----------
  await novo(P);
  let vis = await aVista(P);
  ok(vis.join(',') === 'd-origem,d-cliente,d-contacto,d-localidade,d-tipo,d-desc', '4: ao abrir veem-se só a Origem, Cliente, Contacto, Localidade ou morada, Tipo e Descrição', vis);
  const md = await P.evaluate(() => {
    const d = document.querySelector('#sheetBody details.mais-dados');
    const dentro = (id) => { const e = document.getElementById(id); return !!(e && d && d.contains(e)); };
    const ids = ['d-unid', 'd-prio', 'n-dono', 'n-data', 'n-acao', 'd-canal', 'd-cnome', 'd-dimp', 'd-dped', 'd-pasta', 'd-notas'];
    const g = (id) => document.getElementById(id).value;
    return { existe: !!d, aberto: d && d.open, fora: ids.filter((i) => !dentro(i)), origem: g('d-origem'), prio: g('d-prio'), dono: g('n-dono'), data: g('n-data'), acao: g('n-acao'), dped: g('d-dped') };
  });
  ok(md.existe && !md.aberto && md.fora.length === 0, '4: Unidades, Prioridade, Dono, Data e Próxima ação estão dentro de «Mais dados», fechado', md);
  ok(md.origem === 'telefone' && md.prio === 'P3' && md.dono === CONTAS.chefe.nome && md.acao === 'Marcar a visita' && /^\d{4}-\d{2}-\d{2}$/.test(md.data),
    '4: com os valores por omissão de sempre (Telefone, P3, o próprio, Marcar a visita, data proposta)', md);
  const resumo = (page) => page.evaluate(() => { const e = document.getElementById('novoResumo'); if (!e || !e.offsetParent) return null; const q = e.getBoundingClientRect(); return { txt: e.innerText.replace(/\s+/g, ' ').trim(), dentro: q.top >= 0 && q.bottom <= window.innerHeight }; });
  let rs = await resumo(P);
  const dm = md.data.slice(8, 10) + '/' + md.data.slice(5, 7);
  const sem = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(md.data + 'T12:00:00').getDay()];
  ok(rs && rs.dentro && rs.txt.includes('Telefone') && rs.txt.includes('P3') && rs.txt.includes(CONTAS.chefe.nome) && rs.txt.includes(`Marcar a visita até ${sem} ${dm}`),
    '4: a linha de resumo diz o que vai ser gravado (origem, P, dono, ação e data), à vista sem abrir', [rs, sem, dm]);
  ok(rs && !TRAV.test(rs.txt), '4: o resumo não tem travessões', rs);
  const cabe = await P.evaluate(() => { const b = document.getElementById('t-ok').getBoundingClientRect(), s = document.getElementById('sheet'); return { fundo: b.bottom, alto: window.innerHeight, desliza: s.scrollHeight > s.clientHeight + 1 }; });
  ok(cabe.fundo <= cabe.alto && !cabe.desliza, '4: o formulário inteiro cabe em 1366x800 sem deslizar', cabe);
  await P.selectOption('#d-tipo', 'reparacao'); await espera(150);
  rs = await resumo(P);
  ok(rs && rs.txt.includes('P1') && (await v(P, 'd-prio')) === 'P1', '4: escolher o tipo muda o P no resumo (avaria: P1)', rs);
  await P.click('#sheetBody details.mais-dados > summary'); await espera(150);
  vis = await aVista(P);
  ok(['d-origem', 'd-unid', 'd-prio', 'n-dono', 'n-data', 'n-acao', 'd-notas'].every((i) => vis.includes(i)), '4: abrir «Mais dados» mostra os campos todos (nenhum foi retirado)', vis);
  await P.fill('#n-acao', 'Ligar de volta ao cliente'); await P.selectOption('#d-origem', 'email'); await espera(150);
  rs = await resumo(P);
  ok(rs && rs.txt.includes('Email') && rs.txt.includes('Ligar de volta ao cliente até'), '4: o resumo acompanha o que se muda em «Mais dados»', rs);

  // ---------- 1. Reconhecer pelo telefone ----------
  await novo(P);
  await tecla(P, '#d-contacto', '900 000 006');
  let s = await sugs(P, 'd-contacto');
  ok(s.n === 1 && s.t[0].includes(ZETA), '1: o telefone de um cliente só com pedidos fechados sugere o cliente no Contacto', s);
  ok(s.sel === 0, '1: com o número inteiro e um só cliente, a sugestão vem realçada', s);
  await P.keyboard.press('Tab'); await espera(200);
  ok((await v(P, 'd-cliente')) === ZETA && (await v(P, 'd-localidade')) === 'Rua Inventada 6, 1000-006 Lisboa', '1: Tab com a sugestão realçada preenche o nome e a morada',
    [await v(P, 'd-cliente'), await v(P, 'd-localidade')]);
  ok((await v(P, 'd-cnome')) === 'Contacto 6', '1: e o resto (o nome nas mensagens), como a sugestão pelo nome', await v(P, 'd-cnome'));
  ok((await sugs(P, 'd-contacto')).n === 0 && !(await aviso(P)), '1: a lista fecha-se e não há aviso (o pedido dele está fechado)', await aviso(P));
  ok(await modoNovo(P) && (await quantos()) === N0, '1: escolher uma sugestão não grava nada');

  await novo(P);
  await tecla(P, '#d-contacto', '+351900000002');
  s = await sugs(P, 'd-contacto');
  ok(s.n === 1 && s.t[0].includes(BETA), '1: com +351 e sem espaços encontra o mesmo cliente (pedido aberto)', s);
  await P.click('#d-contacto ~ .sug-cli .pr-l'); await espera(200);
  ok((await v(P, 'd-cliente')) === BETA && (await v(P, 'd-localidade')) === 'Rua Inventada 2, 1000-002 Lisboa', '1: um clique na sugestão preenche o nome e a morada', [await v(P, 'd-cliente'), await v(P, 'd-localidade')]);
  let av = await aviso(P);
  ok(av && av.txt.includes(`Já tem ${PED(2)} aberto`), '1: e aparece o aviso do pedido aberto', av);

  await novo(P);
  await tecla(P, '#d-contacto', '910000444');
  s = await sugs(P, 'd-contacto');
  ok(s.n === 1 && s.t[0].includes(OMEGA), '1: o telefone de uma ficha de cliente sem pedidos também sugere o cliente', s);
  await P.keyboard.press('Enter'); await espera(250);
  ok((await v(P, 'd-cliente')) === OMEGA && (await v(P, 'd-localidade')) === 'Largo Inventado 4, 3000-004 Coimbra', '1: Enter com a sugestão realçada preenche a partir da ficha', [await v(P, 'd-cliente'), await v(P, 'd-localidade')]);
  ok(await modoNovo(P) && (await quantos()) === N0, '1: esse Enter escolhe a sugestão, não grava o pedido');

  await novo(P);
  await P.fill('#d-localidade', 'Outra morada escrita à mão');
  await tecla(P, '#d-contacto', '900 000 00');
  s = await sugs(P, 'd-contacto');
  ok(s.n >= 2 && s.sel === -1, '1: um número a meio mostra os clientes possíveis, sem realçar nenhum', s);
  await P.keyboard.press('Tab'); await espera(200);
  ok((await v(P, 'd-cliente')) === '', '1: sem sugestão realçada, o Tab segue em frente e não preenche nada', await v(P, 'd-cliente'));
  await P.click('#d-contacto'); await P.keyboard.type('2'); await espera(380);
  await P.keyboard.press('Enter'); await espera(200);
  ok((await v(P, 'd-cliente')) === BETA && (await v(P, 'd-localidade')) === 'Outra morada escrita à mão', '1: escolher não escreve por cima da morada que a pessoa já escreveu', [await v(P, 'd-cliente'), await v(P, 'd-localidade')]);

  await novo(P);
  await tecla(P, '#d-contacto', '900 000 777');
  ok((await sugs(P, 'd-contacto')).n === 0, '1: um telefone desconhecido não sugere ninguém', await sugs(P, 'd-contacto'));
  await P.fill('#d-contacto', ''); await tecla(P, '#d-contacto', 'alguem@exemplo.invalid');
  ok((await sugs(P, 'd-contacto')).n === 0, '1: um email com poucos algarismos não é tratado como telefone', await sugs(P, 'd-contacto'));

  // ---------- 2. Reconhecer pelo nome escrito por inteiro ----------
  await novo(P);
  await tecla(P, '#d-cliente', BETA);
  const proprio = await sugs(P, 'd-cliente');
  ok(proprio.n===1 && proprio.t[0].includes('900 000 002') && proprio.t[0].includes('Rua Inventada 2'), '2: o nome exato mostra o telefone e a morada para confirmar',proprio);
  ok(!await v(P,'d-contacto')&&!await v(P,'d-localidade'),'2: sem escolher, o nome exato não copia dados');
  await P.keyboard.press('ArrowDown');await P.keyboard.press('Enter');await espera(250);
  await P.focus('#d-cliente');await P.keyboard.press('End');
  ok((await v(P, 'd-contacto')) === '900 000 002' && (await v(P, 'd-localidade')) === 'Rua Inventada 2, 1000-002 Lisboa', '2: a escolha explícita pelo nome preenche o contacto e a morada',
    [await v(P, 'd-contacto'), await v(P, 'd-localidade')]);
  ok((await v(P, 'd-cnome')) === 'Contacto 2', '2: e o nome nas mensagens', await v(P, 'd-cnome'));
  av = await aviso(P);
  ok(av && av.txt.includes(PED(2)), '2: com o aviso do pedido aberto', av);
  await P.keyboard.type('o'); await espera(380);
  ok((await v(P, 'd-contacto')) === '' && (await v(P, 'd-localidade')) === '', '2: se o nome continua e deixa de ser esse cliente, o que foi preenchido sozinho sai',
    [await v(P, 'd-contacto'), await v(P, 'd-localidade')]);
  await P.keyboard.press('Backspace'); await espera(380);
  ok(!await v(P,'d-contacto'),'2: repor o nome volta a pedir escolha');
  await P.click('#d-cliente-sug .pr-l'); await espera(200);
  ok((await v(P, 'd-contacto')) === '900 000 002', '2: a segunda escolha volta a preencher o telefone', await v(P, 'd-contacto'));
  await P.fill('#d-localidade', 'Morada corrigida à mão');
  await P.click('#d-cliente'); await P.keyboard.press('End'); await P.keyboard.type('o'); await espera(380);
  ok((await v(P, 'd-localidade')) === 'Morada corrigida à mão', '2: o que a pessoa corrigiu à mão nunca é apagado', await v(P, 'd-localidade'));

  await novo(P);
  await P.fill('#d-contacto', '911 111 111');
  await tecla(P, '#d-cliente', BETA);
  ok((await v(P, 'd-contacto')) === '911 111 111' && (await v(P, 'd-localidade')) === '', '2: com o contacto já escrito, o nome inteiro não preenche nada por cima', [await v(P, 'd-contacto'), await v(P, 'd-localidade')]);
  await novo(P);
  await tecla(P, '#d-cliente', 'Cliente Fictício');
  ok((await v(P, 'd-contacto')) === '' && (await v(P, 'd-localidade')) === '', '2: um nome que é só o princípio de vários clientes não preenche nada', await v(P, 'd-contacto'));
  await novo(P);
  await tecla(P, '#d-cliente', 'cliente ficticio omega');
  await P.click('#d-cliente-sug .pr-l');await espera(180);
  ok((await v(P, 'd-contacto')) === '910 000 444' && (await v(P, 'd-localidade')) === 'Largo Inventado 4, 3000-004 Coimbra', '2: vale para um cliente só com ficha, sem contar maiúsculas nem acentos',
    [await v(P, 'd-contacto'), await v(P, 'd-localidade')]);

  // ---------- 3. Sugestões pelo teclado ----------
  await novo(P);
  const topoAntes = await P.evaluate(() => document.getElementById('d-contacto').getBoundingClientRect().top);
  await tecla(P, '#d-cliente', 'Cliente Fic');
  s = await sugs(P, 'd-cliente');
  const topoDepois = await P.evaluate(() => document.getElementById('d-contacto').getBoundingClientRect().top);
  ok(s.n >= 4 && s.sel === -1, '3: escrever parte do nome mostra as sugestões', s);
  ok(Math.abs(topoDepois - topoAntes) < 1 && s.pos === 'absolute', '3: a lista flutua por cima e não empurra os campos de baixo', [topoAntes, topoDepois, s.pos]);
  const comb = await P.evaluate(() => { const e = document.getElementById('d-cliente'); return [e.getAttribute('role'), e.getAttribute('aria-expanded'), e.getAttribute('aria-controls')]; });
  ok(comb[0] === 'combobox' && comb[1] === 'true' && !!comb[2], '3: o campo anuncia a lista aos leitores de ecrã (combobox, aberta)', comb);
  await P.keyboard.press('ArrowDown'); await P.keyboard.press('ArrowDown'); await espera(100);
  ok((await sugs(P, 'd-cliente')).sel === 1, '3: a seta para baixo anda na lista', await sugs(P, 'd-cliente'));
  await P.keyboard.press('ArrowUp'); await espera(100);
  s = await sugs(P, 'd-cliente');
  ok(s.sel === 0 && (await foco(P)) === 'd-cliente', '3: a seta para cima volta atrás e o foco fica no campo', [s.sel, await foco(P)]);
  const escolhido = s.t[0];
  await P.keyboard.press('Enter'); await espera(250);
  ok(escolhido.startsWith(await v(P, 'd-cliente')) && (await v(P, 'd-cliente')).length > 'Cliente Fic'.length && (await v(P, 'd-contacto')) !== '', '3: Enter escolhe a sugestão realçada e preenche o contacto', [escolhido, await v(P, 'd-cliente'), await v(P, 'd-contacto')]);
  ok(await modoNovo(P) && (await quantos()) === N0, '3: esse Enter não grava o pedido');

  await novo(P);
  await tecla(P, '#d-cliente', 'Cliente Fic');
  await P.keyboard.press('Escape'); await espera(250);
  ok((await sugs(P, 'd-cliente')).n === 0 && await modoNovo(P) && (await v(P, 'd-cliente')) === 'Cliente Fic' && P.dialogos.length === 0, '3: Esc fecha a lista sem fechar o formulário nem perguntar nada', [await sugs(P, 'd-cliente'), P.dialogos]);
  await P.keyboard.type('t'); await espera(380);
  ok((await sugs(P, 'd-cliente')).n >= 4, '3: continuar a escrever volta a mostrar a lista', await sugs(P, 'd-cliente'));
  // (Enter com a lista aberta e nada realçado já não realça a primeira sugestão: fecha a lista e grava, como nos outros
  // campos de uma linha. Está verificado mais abaixo, em «Correções da revisão», B.)
  ok(await modoNovo(P) && (await quantos()) === N0 && (await sugs(P, 'd-cliente')).sel === -1, '3: a lista reaberta não traz nenhuma sugestão realçada e nada foi gravado', await sugs(P, 'd-cliente'));
  await P.click('#sheetTitle'); await espera(350);
  ok((await sugs(P, 'd-cliente')).n === 0, '3: sair do campo fecha a lista (não fica por cima dos outros campos)', await sugs(P, 'd-cliente'));

  // ---------- 5. Tipo ----------
  await novo(P);
  const tipoAux = await P.evaluate(() => { const f = document.getElementById('d-tipo').closest('.f'); return f.innerText.replace(/\s+/g, ' '); });
  ok(/prioridade/i.test(tipoAux) && !TRAV.test(tipoAux), '5: junto ao Tipo o formulário diz que a prioridade depende dele', tipoAux);
  const proposta = (page) => page.evaluate(() => { const e = document.getElementById('tipoSug'); return e && !e.hidden && e.offsetParent ? { txt: e.innerText.replace(/\s+/g, ' ').trim(), bt: !!e.querySelector('button') } : null; });
  ok(!(await proposta(P)), '5: sem descrição, não há proposta de tipo');
  await tecla(P, '#d-desc', 'Ar condicionado da sala não arrefece');
  let pr = await proposta(P);
  ok(pr && pr.bt && /Parece uma reparação/.test(pr.txt) && /usar/i.test(pr.txt), '5: «não arrefece» na descrição propõe reparação', pr);
  ok((await v(P, 'd-tipo')) === '', '5: a proposta não põe o tipo sozinha', await v(P, 'd-tipo'));
  await P.click('#tipoSug button'); await espera(150);
  ok((await v(P, 'd-tipo')) === 'reparacao' && (await v(P, 'd-prio')) === 'P1' && !(await proposta(P)), '5: um toque em «usar» põe o tipo (e a prioridade segue as regras)', [await v(P, 'd-tipo'), await v(P, 'd-prio')]);
  ok((await foco(P)) === 'd-desc', '5: e o foco volta à descrição, para continuar a escrever', await foco(P));
  for (const [txt, chave, nome] of [['Instalar um aparelho no quarto', 'instalacao', 'instalação'], ['Montar duas máquinas', 'instalacao', 'instalação'], ['Quer um aparelho novo na sala', 'instalacao', 'instalação'],
    ['Limpeza anual das máquinas', 'manutencao', 'manutenção'], ['Fazer a revisão dos aparelhos', 'manutencao', 'manutenção'], ['Manutenção do costume', 'manutencao', 'manutenção'],
    ['A máquina pinga para a varanda', 'reparacao', 'reparação'], ['Faz barulho de noite', 'reparacao', 'reparação'], ['O comando não liga', 'reparacao', 'reparação'], ['Avaria no aparelho novo', 'reparacao', 'reparação']]) {
    await P.selectOption('#d-tipo', ''); await P.fill('#d-desc', txt); await espera(380);
    pr = await proposta(P);
    const temChave = await P.evaluate((k) => Array.prototype.some.call(document.getElementById('d-tipo').options, (o) => o.value === k), chave);
    ok(pr && pr.txt.includes(`Parece uma ${nome}`) && temChave, `5: «${txt}» propõe ${nome} (uma chave de tipo que já existe)`, pr);
  }
  await P.fill('#d-desc', 'Quer saber quando podemos passar lá'); await espera(380);
  ok(!(await proposta(P)), '5: sem palavras óbvias, não propõe nada', await proposta(P));
  await P.selectOption('#d-tipo', 'obra'); await P.fill('#d-desc', 'Avaria no aparelho'); await espera(380);
  ok(!(await proposta(P)) && (await v(P, 'd-tipo')) === 'obra', '5: com o tipo já escolhido, não propõe outro', await proposta(P));

  // ---------- 7. Erros à vista ----------
  await novo(P);
  await P.click('#t-ok'); await espera(250);
  let er = await erro(P);
  ok(er && er.txt === 'Falta o nome do cliente.' && er.dentro, '7: sem nome, a mensagem de erro vê-se sem deslizar', er);
  ok(er && er.foco === 'd-cliente' && er.invalido === 'true', '7: o foco vai para o Cliente e o campo fica marcado (aria-invalid)', er);
  const descrito = await P.evaluate(() => { const e = document.getElementById('d-cliente'), m = document.getElementById('d-err'); return [e.getAttribute('aria-describedby'), m.getAttribute('role'), e.closest('.f').contains(m)]; });
  ok(descrito[0] === 'd-err' && descrito[1] === 'alert' && descrito[2], '7: a mensagem fica junto ao campo e ligada a ele (aria-describedby, role=alert)', descrito);
  await P.keyboard.type('C'); await espera(150);
  ok(!(await erro(P)) && (await P.getAttribute('#d-cliente', 'aria-invalid')) !== 'true', '7: começar a escrever tira o erro e a marca', await erro(P));
  await P.fill('#d-cliente', ''); await P.press('#d-localidade', 'Enter'); await espera(250);
  er = await erro(P);
  ok(er && er.foco === 'd-cliente' && er.dentro && (await quantos()) === N0, '7: o mesmo com Enter: nada é gravado e o erro fica à vista', er);
  await P.fill('#d-cliente', 'Cliente Erro de Teste');
  await P.fill('#d-contacto','900 000 075'); await P.fill('#d-localidade','Rua de Teste 11'); await P.fill('#d-desc','Visita');
  await P.evaluate(() => { document.getElementById('d-unid').value = 'duas'; });
  await P.click('#t-ok'); await espera(250);
  er = await erro(P);
  ok(er && /unidades/.test(er.txt) && er.dentro && er.foco === 'd-unid' && er.invalido === 'true', '7: um erro num campo de «Mais dados» abre-o, mostra a mensagem e põe lá o foco', er);
  ok(er && er.marcados.join(',') === 'd-unid', '7: só o campo em falta fica marcado', er && er.marcados);
  await P.evaluate(() => { document.getElementById('d-unid').value = ''; document.getElementById('n-acao').value = ''; document.querySelector('#sheetBody details.mais-dados').open = false; });
  await P.click('#t-ok'); await espera(250);
  er = await erro(P);
  ok(er && /dono, próxima ação e data/.test(er.txt) && er.dentro && er.foco === 'n-acao' && er.invalido === 'true' && er.marcados.join(',') === 'n-acao', '7: sem próxima ação, o erro aponta a Próxima ação (dentro de «Mais dados»)', er);
  ok((await quantos()) === N0, '7: nenhum destes erros gravou um pedido');

  // ---------- 6. Gravar pelo teclado ----------
  await novo(P);
  await P.fill('#d-cliente', 'Cliente Tecla Um');
  await P.fill('#d-contacto', '900 000 071');
  await P.fill('#d-localidade', 'Rua Inventada 71, 1000-071 Lisboa');
  await P.fill('#d-desc','Visita'); await P.press('#d-localidade', 'Enter');
  let p7 = await ateQue(() => pedido(PED(7)));
  ok(p7 && p7.dados.cliente === 'Cliente Tecla Um' && p7.dados.estado === 'novo', '6: Enter num campo de uma linha grava o pedido', p7 && p7.dados.cliente);
  ok(p7 && p7.dados.origem === 'telefone' && p7.dados.prioridade === 'P3' && p7.dados.dono === CONTAS.chefe.nome && p7.dados.proximaAcao === 'Marcar a visita' && /^\d{4}-/.test(p7.dados.dataProximaAcao || ''),
    '6: com os valores por omissão de «Mais dados», sem o abrir', p7 && p7.dados);
  await espera(500);
  const fc = await P.evaluate(() => { const a = document.activeElement, q = a.getBoundingClientRect(); return { tag: a.tagName, id: a.id, txt: (a.textContent || '').trim().slice(0, 30), naFicha: !!a.closest('#sheet'), passo: !!a.closest('.passo-bar'), dentro: q.top >= 0 && q.bottom <= window.innerHeight, hash: location.hash }; });
  ok(fc.hash === '#p/' + PED(7) && fc.naFicha && fc.tag === 'BUTTON' && (fc.passo || fc.id === 'btnClose') && fc.dentro, '6: depois de gravar, o foco fica num botão útil da ficha (o passo seguinte ou o fechar), não no body', fc);
  await novo(P);
  await P.fill('#d-cliente', 'Cliente Tecla Dois');
  await P.fill('#d-contacto','900 000 075'); await P.fill('#d-localidade','Rua de Teste 11');
  await P.click('#d-desc'); await P.keyboard.type('Primeira linha'); await P.keyboard.press('Enter'); await P.keyboard.type('segunda linha'); await espera(300);
  ok(await modoNovo(P) && (await v(P, 'd-desc')) === 'Primeira linha\nsegunda linha' && (await quantos()) === N0 + 1, '6: Enter na descrição muda de linha, não grava', await v(P, 'd-desc'));
  await P.keyboard.press('Control+Enter');
  const p8 = await ateQue(() => pedido(PED(8)));
  ok(p8 && p8.dados.cliente === 'Cliente Tecla Dois' && p8.dados.descricao === 'Primeira linha\nsegunda linha', '6: Ctrl+Enter na descrição grava', p8 && p8.dados.descricao);
  await espera(600);
  ok((await quantos()) === N0 + 2, '6: cada gravação pelo teclado cria um só pedido', await quantos());
  await novo(P);
  await P.fill('#d-cliente', 'Cliente Tecla Três');
  await P.fill('#d-contacto','900 000 079'); await P.fill('#d-localidade','Rua de Teste 11'); await P.fill('#d-desc','Visita');
  await P.focus('#d-tipo');
  await P.keyboard.press('Control+Enter');
  const p9 = await ateQue(() => pedido(PED(9)));
  ok(p9 && p9.dados.cliente === 'Cliente Tecla Três', '6: Ctrl+Enter grava a partir de qualquer campo (aqui, a lista do Tipo)', p9 && p9.dados.cliente);
  await espera(400);
  await novo(P);
  await P.fill('#d-cliente', 'Cliente Tecla Quatro');
  await P.focus('#d-tipo'); await P.keyboard.press('Enter'); await espera(500);
  ok(await modoNovo(P) && (await quantos()) === N0 + 3, '6: Enter na lista do Tipo não grava (não é um campo de escrever)', await quantos());
  await P.keyboard.press('Escape'); await espera(150);

  // ---------- 8. Cliente com pedido aberto ----------
  await novo(P);
  await tecla(P, '#d-cliente', BETA); await P.click('#d-cliente-sug .pr-l'); await espera(200);
  av = await aviso(P);
  ok(av && av.dentro && av.txt.includes(`Já tem ${PED(2)} aberto`) && av.bts.includes('Abrir esse pedido') && av.bts.includes('É outro trabalho: registar novo'), '8: o aviso vê-se, com as duas opções escritas', av);
  const caixa = await P.evaluate(() => { const a = document.querySelector('.ja-aberto'), s = getComputedStyle(a), f = document.querySelector('#sheetBody .fields').getBoundingClientRect(), q = a.getBoundingClientRect(); return { borda: parseFloat(s.borderTopWidth) + parseFloat(s.borderLeftWidth), larga: q.width >= f.width - 2 }; });
  ok(caixa.borda >= 1 && caixa.larga, '8: o aviso é uma caixa a toda a largura do formulário, não uma linha por baixo do campo', caixa);
  await P.click('.ja-aberto button:has-text("Abrir esse pedido")'); await espera(350);
  ok(P.dialogos.length === 0 && (await P.evaluate(() => location.hash)) === '#p/' + PED(2), '8: sem texto escrito, «Abrir esse pedido» abre logo o pedido', [P.dialogos, await P.evaluate(() => location.hash)]);
  await novo(P);
  await tecla(P, '#d-cliente', BETA); await P.click('#d-cliente-sug .pr-l'); await espera(200);
  await P.fill('#d-desc', 'Texto que não se pode perder');
  P.aceita = false;
  await P.click('.ja-aberto button:has-text("Abrir esse pedido")'); await espera(350);
  ok(P.dialogos.length === 1 && await modoNovo(P) && (await v(P, 'd-desc')) === 'Texto que não se pode perder', '8: com a descrição escrita, «Abrir» pergunta antes; recusando, fica tudo como estava', P.dialogos);
  ok(P.dialogos.length === 1 && !TRAV.test(P.dialogos[0]), '8: a pergunta não tem travessões', P.dialogos);
  P.aceita = true; P.dialogos.length = 0;
  await P.click('.ja-aberto button:has-text("É outro trabalho")'); await espera(250);
  av = await aviso(P);
  ok(await modoNovo(P) && av && av.txt.includes(PED(2)) && !av.bts.includes('É outro trabalho: registar novo') && P.dialogos.length === 0, '8: «É outro trabalho» fica no formulário e o aviso passa a dizer que se regista um pedido novo', av);
  ok(['d-tipo', 'd-desc'].includes(await foco(P)), '8: e o foco segue para o que falta preencher', await foco(P));
  const antes8 = await quantos();
  await P.click('#t-ok');
  await ateQue(async () => (await quantos()) === antes8 + 1);
  await P.waitForSelector('#avisoOutroAberto', { timeout: 6000 }).catch(() => {});
  const of = await P.evaluate(() => { const a = document.getElementById('avisoOutroAberto'); return a ? { txt: a.innerText.replace(/\s+/g, ' ').trim(), bts: Array.prototype.slice.call(a.querySelectorAll('button, a')).map((b) => b.textContent.trim()), hash: location.hash } : null; });
  ok(of && of.txt.includes('outro pedido aberto') && of.txt.includes(PED(2)) && of.bts.length >= 1, '8: a ficha do pedido novo diz que o cliente tem outro pedido aberto, com ligação', of);
  ok(of && !TRAV.test(of.txt), '8: sem travessões', of);
  await P.click('#avisoOutroAberto button, #avisoOutroAberto a'); await espera(350);
  ok((await P.evaluate(() => location.hash)) === '#p/' + PED(2), '8: a ligação abre o outro pedido', await P.evaluate(() => location.hash));
  const of2 = await P.evaluate(() => { const a = document.getElementById('avisoOutroAberto'); return a ? a.innerText : null; });
  ok(of2 && of2.includes(of.hash.replace('#p/', '')), '8: e lá também se vê o pedido novo', of2);
  await fechaTudo(P);
  await P.click(`#hjFila button:has-text("Cliente Fictício Gama"), #hoje button:has-text("Cliente Fictício Gama")`).catch(() => {});
  await vai(P, 'p/' + PED(3)); await espera(300);
  ok(await P.evaluate(() => !document.getElementById('avisoOutroAberto')), '8: um pedido de um cliente sem outros pedidos abertos não mostra o aviso');
  await fechaTudo(P);

  // ---------- 9. Partir da ficha do cliente ----------
  await vai(P, 'p/' + PED(2)); await espera(300);
  await maisDaFicha(P, 'Ficha do cliente'); await espera(350);
  P.dialogos.length = 0;
  await P.click('#sheetBody button:has-text("Novo pedido")'); await espera(400);
  ok(await modoNovo(P) && (await v(P, 'd-cliente')) === BETA, '9: «Novo pedido» na ficha do cliente abre o formulário com o nome', await v(P, 'd-cliente'));
  ok((await v(P, 'd-contacto')) === '900 000 002' && (await v(P, 'd-localidade')) === 'Rua Inventada 2, 1000-002 Lisboa', '9: e também com o contacto e a morada', [await v(P, 'd-contacto'), await v(P, 'd-localidade')]);
  ok((await v(P, 'd-cnome')) === 'Contacto 2' && (await v(P, 'd-canal')) === 'whatsapp', '9: e o canal e o nome nas mensagens do último pedido', [await v(P, 'd-cnome'), await v(P, 'd-canal')]);
  av = await aviso(P);
  ok(av && av.txt.includes('aberto'), '9: e avisa logo do pedido que o cliente já tem aberto', av);
  ok(['d-tipo', 'd-desc'].includes(await foco(P)), '9: o foco começa no primeiro campo por preencher', await foco(P));
  await fechaTudo(P);

  ok(C.ctx.erros.length === 0 && C.ctx.consola.length === 0, 'computador: sem erros de página nem de consola', [C.ctx.erros, C.ctx.consola]);
  await C.ctx.close();

  // ================= Correções da revisão do Bloco 2 =================
  // Mais dois pedidos fechados, inventados: outra pessoa com o nome «Cliente Fictício Gama» (outro telefone, outra
  // morada) e um cliente com telefone estrangeiro. Entram só agora para não mexer na numeração dos pedidos de cima.
  const GAMA = 'Cliente Fictício Gama', FORA = 'Cliente Estrangeiro Inventado';
  for (const [n, extra] of [[50, { contacto: '900 000 050', localidade: 'Avenida Inventada 50, 4000-050 Porto', contactoNome: 'Outro Gama' }], [51, { cliente: FORA, contacto: '+34 600 111 222', localidade: 'Travessa Inventada 51, 2000-051 Santarém', contactoNome: 'Contacto 51' }]]) {
    await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por)
      select '${PED(n)}', dados || '${JSON.stringify({ estado: 'resolvido', num: null, seq: null, valor: null, ...extra })}'::jsonb, 1, now(), atualizado_por from public.pedidos where id = '${PED(3)}'`);
  }
  const R = await entrar(CONTAS.chefe);
  const Q = R.page;
  const campos = async (page) => ({ cliente: await v(page, 'd-cliente'), contacto: await v(page, 'd-contacto'), morada: await v(page, 'd-localidade'), cnome: await v(page, 'd-cnome'), canal: await v(page, 'd-canal') });
  const canalVazio = await (async () => { await novo(Q); return v(Q, 'd-canal'); })();

  // ---------- A. Mudar de cliente não deixa dados do cliente anterior ----------
  await novo(Q);
  await tecla(Q, '#d-cliente', 'Fictício Be'); await Q.keyboard.press('ArrowDown'); await Q.keyboard.press('Enter'); await espera(250);
  let cs = await campos(Q);
  ok(cs.cliente === BETA && cs.contacto === '900 000 002', 'A: (preparação) a sugestão pelo nome preenche o Beta', cs);
  await Q.fill('#d-cliente', ''); await tecla(Q, '#d-cliente', 'Fictício Ze'); await Q.keyboard.press('ArrowDown'); await Q.keyboard.press('Enter'); await espera(250);
  cs = await campos(Q);
  ok(cs.cliente === ZETA && cs.contacto === '900 000 006' && cs.morada === 'Rua Inventada 6, 1000-006 Lisboa' && cs.cnome === 'Contacto 6', 'A: trocar de cliente pelo nome troca também o contacto, a morada e o nome nas mensagens', cs);
  ok(!(await aviso(Q)), 'A: e o aviso do pedido aberto do cliente anterior não fica', await aviso(Q));
  await novo(Q);
  await tecla(Q, '#d-contacto', '900 000 001'); await Q.keyboard.press('Enter'); await espera(250);
  cs = await campos(Q);
  ok(cs.cliente === 'Cliente Fictício Alfa' && cs.morada === 'Rua Inventada 1, 1000-001 Lisboa', 'A: (preparação) o telefone preenche o Alfa', cs);
  await Q.fill('#d-contacto', ''); await tecla(Q, '#d-contacto', '900 000 006');
  s = await sugs(Q, 'd-contacto');
  ok(s.n === 1 && s.sel === 0, 'A: com o nome posto por uma sugestão (não escrito à mão), outro telefone inteiro vem realçado', s);
  await Q.keyboard.press('Enter'); await espera(250);
  cs = await campos(Q);
  ok(cs.cliente === ZETA && cs.contacto === '900 000 006' && cs.morada === 'Rua Inventada 6, 1000-006 Lisboa' && cs.cnome === 'Contacto 6', 'A: trocar de cliente pelo telefone troca também a morada e o nome nas mensagens', cs);
  ok(await modoNovo(Q), 'A: e nada foi gravado por esse Enter');
  await novo(Q);
  await tecla(Q, '#d-cliente', 'Fictício Be'); await Q.keyboard.press('ArrowDown'); await Q.keyboard.press('Enter'); await espera(250);
  await Q.fill('#d-localidade', 'Morada escrita à mão, 9'); await Q.fill('#d-cliente', ''); await tecla(Q, '#d-cliente', 'Fictício Ze'); await Q.keyboard.press('ArrowDown'); await Q.keyboard.press('Enter'); await espera(250);
  cs = await campos(Q);
  ok(cs.cliente === ZETA && cs.morada === 'Morada escrita à mão, 9' && cs.contacto === '900 000 006', 'A: o que a pessoa escreveu à mão (a morada) fica, o resto troca', cs);
  await fechaTudo(Q);
  await vai(Q, 'p/' + PED(2)); await espera(300);
  await maisDaFicha(Q, 'Ficha do cliente'); await espera(350);
  await Q.click('#sheetBody button:has-text("Novo pedido")'); await espera(400);
  cs = await campos(Q);
  ok(cs.cliente === BETA && cs.contacto === '900 000 002' && cs.canal === 'whatsapp', 'A: (preparação) a partir da ficha do cliente vem tudo preenchido', cs);
  await Q.fill('#d-cliente', ''); await tecla(Q, '#d-cliente', 'Outra Pessoa Inventada');
  cs = await campos(Q);
  ok(cs.contacto === '' && cs.morada === '' && cs.cnome === '', 'A: trocar o nome que veio da ficha do cliente tira o contacto, a morada e o nome nas mensagens dele', cs);
  ok(!(await aviso(Q)), 'A: e o aviso do pedido aberto dele', await aviso(Q));

  // ---------- B. Enter com a lista aberta e nada realçado grava o que está escrito ----------
  await novo(Q);
  let nB = await quantos();
  // Fora do telefone podem faltar morada e contacto. Mantém-se o teste de não misturar clientes.
  await Q.click('#sheetBody details.mais-dados > summary'); await Q.selectOption('#d-origem','outro'); await Q.click('#sheetBody details.mais-dados > summary');
  await Q.fill('#d-cliente', 'Maria Nova Inventada');
  await tecla(Q, '#d-contacto', '900 000 004');
  s = await sugs(Q, 'd-contacto');
  ok(s.n === 1 && s.sel === -1, 'B: com o nome escrito à mão, o telefone conhecido sugere o cliente sem o realçar', s);
  await Q.keyboard.press('Enter');
  ok(await ateQue(async () => (await quantos()) === nB + 1), 'B: Enter no Contacto, sem nada realçado, grava o pedido', await quantos());
  let ult = (await bd.json(`select dados from pedidos where dados->>'cliente' = 'Maria Nova Inventada'`))[0];
  ok(ult && ult.dados.contacto === '900 000 004' && ult.dados.localidade === null, 'B: com o nome que a pessoa escreveu (não o do cliente sugerido) e sem morada alheia', ult && ult.dados);
  await espera(400);
  await novo(Q);
  nB = await quantos();
  await Q.click('#sheetBody details.mais-dados > summary'); await Q.selectOption('#d-origem','outro'); await Q.click('#sheetBody details.mais-dados > summary');
  await Q.click('#d-cliente'); await Q.keyboard.type('Cliente Fictício'); await Q.keyboard.press('Enter');
  ok(await ateQue(async () => (await quantos()) === nB + 1), 'B: um nome novo que é parte de nomes que já existem grava-se com um Enter', await quantos());
  ult = (await bd.json(`select dados from pedidos where dados->>'cliente' = 'Cliente Fictício'`))[0];
  ok(ult && ult.dados.contacto === null, 'B: tal como foi escrito, sem o contacto de outro cliente', ult && ult.dados);
  await espera(400);
  await novo(Q);
  await tecla(Q, '#d-cliente', 'Cliente Fic'); await Q.keyboard.press('ArrowDown'); await Q.keyboard.press('Enter'); await espera(250);
  ok(await modoNovo(Q) && (await v(Q, 'd-cliente')) === 'Cliente Fictício Alfa' && (await quantos()) === nB + 1, 'B: com a seta para baixo, Enter continua a escolher a sugestão sem gravar', await v(Q, 'd-cliente'));

  // ---------- C. Dois clientes com o mesmo nome não se misturam ----------
  await novo(Q);
  await tecla(Q, '#d-contacto', '900 000 003');
  s = await sugs(Q, 'd-contacto');
  ok(s.n === 1 && s.t[0].includes(PED(3)) && s.t[0].includes('Rua Inventada 3') && !/Porto/.test(s.t[0]), 'C: a sugestão pelo telefone mostra o pedido e a morada do dono desse telefone', s);
  await Q.keyboard.press('Tab'); await espera(250);
  cs = await campos(Q);
  ok(cs.cliente === GAMA && cs.morada === 'Rua Inventada 3, 1000-003 Lisboa' && cs.cnome === 'Contacto 3', 'C: e preenche a morada e o nome nas mensagens dele, não os do outro cliente com o mesmo nome', cs);
  await novo(Q);
  await tecla(Q, '#d-contacto', '900 000 050'); await Q.keyboard.press('Tab'); await espera(250);
  cs = await campos(Q);
  ok(cs.cliente === GAMA && cs.morada === 'Avenida Inventada 50, 4000-050 Porto' && cs.cnome === 'Outro Gama', 'C: o telefone do outro Gama traz os dados do outro Gama', cs);
  await novo(Q);
  await tecla(Q, '#d-cliente', GAMA);
  cs = await campos(Q);
  s = await sugs(Q, 'd-cliente');
  ok(cs.contacto === '' && cs.morada === '', 'C: o nome inteiro de dois clientes diferentes não preenche nada sozinho', cs);
  ok(s.n === 2 && s.t.some((t) => t.includes('900 000 003')) && s.t.some((t) => t.includes('900 000 050')), 'C: a lista mostra as duas pessoas com esse nome, cada uma com o seu telefone', s);
  const qual = s.t.findIndex((t) => t.includes('900 000 003'));
  for (let i = 0; i <= qual; i++) await Q.keyboard.press('ArrowDown');
  await Q.keyboard.press('Enter'); await espera(250);
  cs = await campos(Q);
  ok(cs.contacto === '900 000 003' && cs.morada === 'Rua Inventada 3, 1000-003 Lisboa', 'C: escolher uma delas preenche os dados dessa', cs);
  await fechaTudo(Q);
  await vai(Q, 'p/' + PED(3)); await espera(300);
  await maisDaFicha(Q, 'Ficha do cliente'); await espera(350);
  await Q.click('#sheetBody button:has-text("Novo pedido")'); await espera(600);
  cs = await campos(Q);
  s = await sugs(Q, 'd-cliente');
  ok(cs.cliente === GAMA && cs.contacto === '' && cs.morada === '', 'C: a partir da ficha de um nome com duas pessoas, vem só o nome (não se adivinha qual)', cs);
  ok(s.n === 2 && (await foco(Q)) === 'd-cliente', 'C: e a lista abre-se logo com as duas, para escolher', [s, await foco(Q)]);
  await Q.keyboard.press('Escape'); await espera(150);

  // ---------- D. O erro sai quando uma sugestão preenche o campo em falta ----------
  await novo(Q);
  await Q.press('#d-contacto', 'Enter'); await espera(250);
  ok(((await erro(Q)) || {}).txt === 'Falta o nome do cliente.', 'D: (preparação) sem nome, aparece o erro', await erro(Q));
  await tecla(Q, '#d-contacto', '900 000 006'); await Q.keyboard.press('Enter'); await espera(250);
  ok((await v(Q, 'd-cliente')) === ZETA && !(await erro(Q)) && (await Q.getAttribute('#d-cliente', 'aria-invalid')) !== 'true', 'D: a sugestão que preenche o nome tira a mensagem «Falta o nome do cliente.» e a marca do campo', [await erro(Q), await Q.getAttribute('#d-cliente', 'aria-invalid')]);

  // ---------- E. «Abrir esse pedido» pergunta antes de deitar fora o que foi escrito à mão ----------
  const abrirPergunta = async (nome, prepara2) => {
    await novo(Q);
    await tecla(Q, '#d-cliente', BETA); await Q.click('#d-cliente-sug .pr-l'); await espera(200);
    await prepara2();
    Q.aceita = false; Q.dialogos.length = 0;
    await Q.click('.ja-aberto button:has-text("Abrir")'); await espera(350);
    ok(Q.dialogos.length === 1 && await modoNovo(Q), `E: com ${nome}, «Abrir» pergunta primeiro; recusando, fica tudo como estava`, Q.dialogos);
    Q.aceita = true; Q.dialogos.length = 0;
  };
  await abrirPergunta('a morada trocada à mão', async () => { await Q.fill('#d-localidade', 'Morada nova ditada ao telefone 123'); });
  await abrirPergunta('o contacto trocado à mão', async () => { await Q.fill('#d-contacto', '911 111 111'); });
  await abrirPergunta('o tipo escolhido', async () => { await Q.selectOption('#d-tipo', 'reparacao'); });
  await abrirPergunta('a próxima ação escrita', async () => { await Q.click('#sheetBody details.mais-dados > summary'); await Q.fill('#n-acao', 'Ligar depois das 18h'); });
  await abrirPergunta('o nome nas mensagens escrito', async () => { await Q.click('#sheetBody details.mais-dados > summary'); await Q.fill('#d-cnome', 'Dona Inventada'); });
  await novo(Q);
  await tecla(Q, '#d-contacto', '900 000 002'); await Q.click('#d-contacto ~ .sug-cli .pr-l'); await espera(250);
  Q.dialogos.length = 0;
  await Q.click('.ja-aberto button:has-text("Abrir")'); await espera(350);
  ok(Q.dialogos.length === 0 && !(await modoNovo(Q)) && /^#p\/PED/.test(await Q.evaluate(() => location.hash)), 'E: só com o telefone do próprio pedido escrito (nada se perde), «Abrir» abre logo', [Q.dialogos, await Q.evaluate(() => location.hash)]);

  // ---------- N. Vários pedidos abertos do mesmo cliente: uma ligação para cada um ----------
  const abertosBeta = (await bd.json(`select id from pedidos where dados->>'cliente' = '${BETA}' and dados->>'estado' not in ('resolvido','perdido','cancelado') order by id`)).map((x) => x.id);
  await novo(Q);
  await tecla(Q, '#d-cliente', BETA); await Q.click('#d-cliente-sug .pr-l'); await espera(200);
  av = await aviso(Q);
  ok(abertosBeta.length >= 2 && av && abertosBeta.every((id) => av.bts.includes('Abrir ' + id)) && av.bts.includes('É outro trabalho: registar novo'), 'N: com vários pedidos abertos, o aviso tem um «Abrir» para cada um (com o número) e «É outro trabalho»', [abertosBeta, av]);
  ok(av && !TRAV.test(av.txt), 'N: sem travessões', av);
  await Q.click(`.ja-aberto button:has-text("Abrir ${abertosBeta[abertosBeta.length - 1]}")`, { timeout: 3000 }).catch(() => {}); await espera(350);
  ok((await Q.evaluate(() => location.hash)) === '#p/' + abertosBeta[abertosBeta.length - 1], 'N: o botão do pedido mais recente abre esse pedido', await Q.evaluate(() => location.hash));

  // ---------- F. Telefone com 00, com 351 a meio da escrita e com uma palavra a seguir ----------
  await novo(Q);
  await tecla(Q, '#d-contacto', '0034 600 111 222');
  s = await sugs(Q, 'd-contacto');
  ok(s.n === 1 && s.t[0].includes(FORA), 'F: um número estrangeiro escrito com 00 encontra o cliente guardado com +', s);
  await Q.fill('#d-contacto', ''); await tecla(Q, '#d-contacto', '351 900 000');
  s = await sugs(Q, 'd-contacto');
  ok(s.n >= 2, 'F: «351 900 000» (sem +) já mostra os clientes, como «900 000»', s);
  await Q.fill('#d-contacto', ''); await tecla(Q, '#d-contacto', '900 000 001 esposa');
  s = await sugs(Q, 'd-contacto');
  ok(s.n === 1 && s.t[0].includes('Cliente Fictício Alfa'), 'F: uma palavra a seguir ao número não desliga o reconhecimento', s);
  await Q.keyboard.press('Enter'); await espera(250);
  ok((await v(Q, 'd-cliente')) === 'Cliente Fictício Alfa' && (await v(Q, 'd-contacto')) === '900 000 001 esposa', 'F: e escolher mantém o que a pessoa escreveu no Contacto', await v(Q, 'd-contacto'));
  await Q.fill('#d-contacto', ''); await tecla(Q, '#d-contacto', 'alguem900000001@exemplo.invalid');
  ok((await sugs(Q, 'd-contacto')).n === 0, 'F: um email com algarismos continua a não ser tratado como telefone', await sugs(Q, 'd-contacto'));

  // ---------- G. Proposta de tipo: enganos e formas que faltavam ----------
  await novo(Q);
  for (const [txt, nome] of [['O ar deixou de funcionar de novo', null], ['É um cliente novo', null], ['Instalação elétrica com problema, salta o disjuntor', null],
    ['O aparelho não está a arrefecer', 'reparação'], ['Não\narrefece', 'reparação'], ['A máquina não está a ligar', 'reparação'], ['Voltou a pingar de novo', 'reparação'], ['Instalação de um aparelho novo', 'instalação']]) {
    await Q.fill('#d-desc', txt); await espera(380);
    pr = await proposta(Q);
    ok(nome ? !!pr && pr.txt.includes(`Parece uma ${nome}`) : !pr, `G: «${txt.replace('\n', ' / ')}» ${nome ? 'propõe ' + nome : 'não propõe nada'}`, pr);
  }

  // ---------- H. «usar» não repõe a prioridade nem a data mudadas à mão ----------
  await novo(Q);
  await Q.fill('#d-cliente', 'Data Mão Inventada');
  await Q.click('#sheetBody details.mais-dados > summary'); await espera(150);
  await Q.fill('#n-data', '2027-03-15'); await Q.selectOption('#d-prio', 'P1');
  await Q.fill('#d-desc', 'instalar novo'); await espera(380);
  await Q.click('#tipoSug button'); await espera(200);
  const rsH = await Q.evaluate(() => document.getElementById('novoResumo').innerText);
  ok((await v(Q, 'd-tipo')) === 'instalacao' && (await v(Q, 'n-data')) === '2027-03-15' && (await v(Q, 'd-prio')) === 'P1', 'H: aceitar a proposta de tipo deixa a data e a prioridade que a pessoa pôs à mão', [await v(Q, 'n-data'), await v(Q, 'd-prio')]);
  ok(rsH.includes('P1') && rsH.includes('15/03'), 'H: e o resumo continua a dizê-las', rsH);
  const auxH = await Q.evaluate(() => document.getElementById('d-tipo-aux').textContent);
  ok(/P1/.test(auxH) && /P3/.test(auxH) && /à mão/.test(auxH), 'H: junto ao Tipo diz-se que a prioridade foi escolhida à mão e qual seria pelas regras', auxH);
  await novo(Q);
  await Q.selectOption('#d-tipo', 'reparacao'); await espera(150);
  ok((await v(Q, 'd-prio')) === 'P1', 'H: sem nada mudado à mão, o tipo continua a pôr a prioridade pelas regras', await v(Q, 'd-prio'));

  // ---------- L. Um segundo Enter logo depois de gravar não abre o passo seguinte ----------
  await novo(Q);
  nB = await quantos();
  await Q.click('#sheetBody details.mais-dados > summary'); await Q.selectOption('#d-origem','outro'); await Q.click('#sheetBody details.mais-dados > summary');
  await Q.fill('#d-cliente', 'Enter Duplo Inventado');
  await Q.click('#d-contacto'); await Q.keyboard.type('915 000 222'); await Q.keyboard.press('Enter');
  await ateQue(async () => (await quantos()) === nB + 1);
  await espera(400);
  const noPasso = () => Q.evaluate(() => ({ passo: !!document.getElementById('t-acao') || !!document.querySelector('#sheetBody .bloco-agenda .ag-acao'), foco: (document.activeElement.closest('.passo-bar') ? 'passo' : document.activeElement.id || document.activeElement.tagName) }));
  const antesL = await noPasso();
  await Q.keyboard.press('Enter'); await espera(300);
  ok(!antesL.passo && antesL.foco === 'passo' && !(await noPasso()).passo, 'L: um segundo Enter 0,4 s depois de gravar não abre o passo seguinte (o formulário ou as horas livres de «Marcar a visita»)', [antesL, await noPasso()]);
  await espera(900);
  await Q.keyboard.press('Enter'); await espera(350);
  ok((await noPasso()).passo, 'L: passado um instante, o Enter no botão do passo seguinte volta a valer', await noPasso());
  await Q.keyboard.press('Escape'); await espera(200);
  await fechaTudo(Q);

  // ---------- M. Fechar a ficha acabada de gravar não deixa o foco no body ----------
  await Q.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await Q.keyboard.press('n'); await espera(250);
  nB = await quantos();
  await Q.keyboard.type('Foco Volta Inventado'); await Q.keyboard.press('Control+Enter');
  await ateQue(async () => (await quantos()) === nB + 1);
  await espera(1200);
  await Q.keyboard.press('Escape'); await espera(400);
  ok(await Q.evaluate(() => document.getElementById('sheetWrap').hidden) && (await foco(Q)) === 'btnNovoTab', 'M: aberto pelo «n», gravado e fechado com Esc, o foco volta ao botão «Novo pedido»', await foco(Q));

  ok(R.ctx.erros.length === 0 && R.ctx.consola.length === 0, 'correções: sem erros de página nem de consola', [R.ctx.erros, R.ctx.consola]);
  await R.ctx.close();

  // ---------- J. A barra de cima do computador não passa a duas linhas em janelas estreitas ----------
  const alturaBarra = async (largura) => {
    const X = await entrar(CONTAS.chefe, { largura, altura: 700 });
    const r = await X.page.evaluate(() => { const t = document.querySelector('.topbar').getBoundingClientRect(), b = document.getElementById('btnNovoTab'), q = b.getBoundingClientRect(); return { disp: document.documentElement.getAttribute('data-disp'), h: Math.round(t.height), vis: !!b.offsetParent, txt: b.innerText.replace(/\s+/g, ' ').trim(), dentro: q.right <= window.innerWidth && q.top >= t.top && q.bottom <= t.bottom }; });
    await X.ctx.close();
    return r;
  };
  const b1366 = await alturaBarra(1366);
  for (const largura of [860, 800, 700]) {
    const b = await alturaBarra(largura);
    ok(b.disp === 'escritorio' && b.h <= b1366.h + 1 && b.vis && b.dentro && /Novo/.test(b.txt), `J: com a janela a ${largura} px, a barra de cima fica numa linha só e o botão de pedido novo vê-se`, [b, b1366]);
  }

  // ---------- Técnico: sem euros nem faturação no pedido novo ----------
  const T = await entrar(CONTAS.tecnico);
  const podeT = await T.page.evaluate(() => { const e = document.getElementById('railNovo'); return !!e && !e.hidden && !!e.offsetParent; });
  if (podeT) {
    await novo(T.page);
    await T.page.click('#sheetBody details.mais-dados > summary'); await espera(150);
    const tt = await T.page.evaluate(() => document.getElementById('sheetBody').innerText);
    ok(!/€|fatura|orçamento/i.test(tt), 'técnico: o pedido novo não mostra euros, faturas nem orçamentos', tt.slice(0, 300));
    await tecla(T.page, '#d-contacto', '900 000 005');
    const st = await sugs(T.page, 'd-contacto');
    ok(st.n === 1 && !/€|FT /.test(st.t.join(' ')), 'técnico: a sugestão pelo telefone não mostra a fatura nem valores', st);
    await fechaTudo(T.page);
  } else {
    ok(!(await T.page.evaluate(() => { const e = document.getElementById('btnNovoTab'); return !!e && !e.hidden && !!e.offsetParent; })), 'técnico: sem permissão para registar, não vê o botão «Novo pedido»');
  }
  ok(T.ctx.erros.length === 0, 'técnico: sem erros de página', T.ctx.erros);
  await T.ctx.close();

  // ---------- Tablet e telemóvel não pioram ----------
  for (const [nome, disp, esperado] of [['tablet', { largura: 1180, altura: 820, tatil: true }, 'largo'], ['tablet ao alto', { largura: 768, altura: 1024, tatil: true }, 'estreito'], ['telemóvel', { largura: 390, altura: 844, tatil: true }, 'telefone']]) {
    const M = await entrar(CONTAS.chefe, disp);
    const p = M.page;
    const d = await p.evaluate(() => document.documentElement.getAttribute('data-disp'));
    ok(d === esperado, `${nome}: o aparelho é reconhecido (${esperado})`, d);
    if (esperado !== 'telefone') {
      const bt = await p.evaluate(() => { const e = document.getElementById('btnNovoTab'); return { vis: !!e.offsetParent, txt: e.innerText.replace(/\s+/g, ' ').trim(), h: e.getBoundingClientRect().height }; });
      ok(bt.vis && bt.txt === '+ Novo' && bt.h >= 44, `${nome}: o botão do topo continua «+ Novo», com 44 px`, bt);
      await p.click('#btnNovoTab');
    } else {
      // No telemóvel a barra de cima não tem o botão: o pedido novo abre-se pelo «+» do menu, como antes.
      await p.click('#railNovo');
    }
    await p.waitForSelector('#d-cliente', { state: 'visible' }); await espera(200);
    vis = await aVista(p);
    ok(vis.join(',') === 'd-origem,d-cliente,d-contacto,d-localidade,d-tipo,d-desc', `${nome}: os mesmos campos à vista`, vis);
    await p.fill('#d-contacto', '900 000 002'); await espera(380);
    s = await sugs(p, 'd-contacto');
    const alvo = await p.evaluate(() => { const b = document.querySelector('#d-contacto ~ .sug-cli .pr-l'); if (!b) return null; const q = b.getBoundingClientRect(); return { h: q.height, dentro: q.left >= 0 && q.right <= window.innerWidth + 1 }; });
    ok(s.n === 1 && alvo && alvo.h >= 44 && alvo.dentro, `${nome}: a sugestão pelo telefone aparece, com 44 px de altura e dentro do ecrã`, [s, alvo]);
    await p.tap('#d-contacto ~ .sug-cli .pr-l'); await espera(250);
    ok((await v(p, 'd-cliente')) === BETA && (await v(p, 'd-localidade')) !== '', `${nome}: um toque na sugestão preenche o nome e a morada`, await v(p, 'd-cliente'));
    av = await aviso(p);
    const alvos = await p.evaluate(() => Array.prototype.slice.call(document.querySelectorAll('.ja-aberto button')).map((b) => Math.round(b.getBoundingClientRect().height)));
    // (O cliente já tem vários pedidos abertos nesta altura: «abrir» é um botão por pedido, e a outra opção é uma só.)
    ok(av && av.bts.length >= 2 && av.bts.filter((b) => /^Abrir /.test(b)).length === av.bts.length - 1 && av.bts.includes('É outro trabalho: registar novo') && alvos.every((h) => h >= 44), `${nome}: o aviso do pedido aberto tem as duas opções (abrir e registar novo), com 44 px`, [av, alvos]);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('sheet').scrollWidth <= document.getElementById('sheet').clientWidth + 1), `${nome}: nada sai para o lado`);
    await p.fill('#d-desc', 'A máquina faz barulho');  await espera(380);
    ok(await p.evaluate(() => { const b = document.querySelector('#tipoSug button'); return !!b && !!b.offsetParent && b.getBoundingClientRect().height >= 44; }), `${nome}: a proposta de tipo tem um alvo de 44 px`);
    const usar = await p.evaluate(() => { const b = document.querySelector('#tipoSug button').getBoundingClientRect(), f = document.querySelector('.novo-fim').getBoundingClientRect(); return { fundo: Math.round(b.bottom), barra: Math.round(f.top), topo: Math.round(b.top) }; });
    ok(usar.fundo <= usar.barra + 1 && usar.topo >= 0, `${nome}: o botão «usar» fica inteiro à vista, acima da barra «Cancelar / Registar pedido»`, usar);
    const antes = await quantos();
    await p.tap('#t-ok');
    ok(await ateQue(async () => (await quantos()) === antes + 1), `${nome}: «Registar pedido» grava como antes`);
    await espera(400);
    ok(M.ctx.erros.length === 0, `${nome}: sem erros de página`, M.ctx.erros);
    await M.ctx.close();
  }

  // O ficheiro da página não tem travessões.
  const fs = await import('node:fs');
  const { REGISTO } = await import('./registo/comum.mjs');
  ok(!TRAV.test(fs.readFileSync(REGISTO + '/index.html', 'utf8')), 'index.html sem travessões');
  await fim();
} catch (e) { await rebentou(e); }
