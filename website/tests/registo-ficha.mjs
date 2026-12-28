/* Registo: a ficha do pedido com um só passo seguinte (Bloco 3, 10/12/2026).
   Medido antes, num computador de 1366x800: 14 a 19 botões na ficha, o botão do passo seguinte quase sempre fora da vista
   (y 776 a 949 numa janela de 752), dois ou mais botões cheios a competir, Enter sem confirmar os formulários de mudança
   e nada a dizer qual é o passo seguinte. O que esta suite verifica, em cada estado aberto do percurso:
   1. Barra de estados no cabeçalho da ficha (não desliza): os estados do percurso normal em linha, o atual realçado, os
      já passados marcados, «Resolvido» (ou «Perdido») como fim. Um estado com transição permitida é um botão que abre essa
      mesma transição; os outros não se carregam e dizem porquê. No telemóvel encolhe para «estado · passo N de M».
   2. Um só botão cheio em toda a ficha, o do passo seguinte, sempre dentro da janela; quando o passo não é de quem está a
      ver (espera do cliente, do fornecedor ou do escritório), o lugar diz de quem se espera, sem botão cheio.
   3. As ações raras num único menu «Mais» (outros caminhos, pausas, perdido, contacto, apagar): no máximo 8 botões à vista
      ao abrir a ficha em 1366x800. Conta-se como na medição de antes: os botões, sem a ligação «Ligar» nem a dobra
      «Dados do pedido»; os passos da barra de estados, que não existiam, contam-se à parte.
   4. Uma linha «o que falta» por baixo da barra: de quem é a bola, a próxima ação, o dono e a data, uma vez só.
   5. Teclado: Enter nos campos de uma linha e Ctrl+Enter em qualquer campo confirmam (uma gravação só); Esc fecha só o
      formulário e à segunda fecha a ficha (com a pergunta de sempre se houver alterações); o foco vai para o primeiro
      campo obrigatório vazio, ou para «Confirmar»; ao abrir a ficha vai para o botão principal.
   6. «E» (fora de um campo) abre «Dados do pedido», e o atalho lê-se no próprio botão.
   7. O técnico vê a mesma barra e o seu passo, sem orçamento, fatura, pagamento nem euros; quando o passo é do escritório
      lê-se «Com o escritório».
   Tablet (1024x768, dedo) e telemóvel (390x844): a barra encolhe e cabe, o botão principal está dentro da janela, alvos de 44 px.
   Uso: node website/tests/registo-ficha.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const CAPTURAS = process.env.MDM_CAPTURAS || '';
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

// Os estados abertos do percurso, com o que a ficha tem de dizer em cada um. «principal» é o rótulo do botão cheio (null:
// espera-se por outro e não há botão cheio); «espera» é o que a linha «o que falta» tem de dizer nesse caso.
const ORC = { num: `ORC0009_${ANO}`, seq: 9, ano: ANO, valor: 1000, dataEnvio: hojeLx() };
const ESTADOS = [
  { k: 'novo', l: 'Novo', principal: 'Marcar a visita', tecnico: 'Marcar a visita' },
  { k: 'visita_por_marcar', l: 'Visita por marcar', principal: 'Marcar a visita', tecnico: 'Marcar a visita' },
  { k: 'visita_marcada', l: 'Visita marcada', extra: { dataVisita: soma(hojeLx(), -1) }, principal: 'Visita feita: fazer orçamento', tecnico: 'Visita feita: fazer orçamento' },
  { k: 'orcamento_por_fazer', l: 'Orçamento por fazer', principal: 'Orçamento enviado', tecnico: null, esperaTec: /Com o escritório/ },
  { k: 'espera_cliente', l: 'À espera do cliente', extra: { ...ORC, esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao' }, principal: null, espera: /espera do cliente/i, tecnico: null, esperaTec: /espera do cliente/i },
  { k: 'espera_fornecedor', l: 'À espera de peça/fornecedor', extra: { ...ORC, esperaDe: 'em_execucao', esperaMotivo: 'pausa' }, principal: null, espera: /espera do fornecedor/i, tecnico: null, esperaTec: /espera do fornecedor/i },
  // Com a obra já feita (data da instalação), o passo é o RI; sem obra marcada nem RI é «Marcar a instalação» (secção R).
  { k: 'em_execucao', l: 'Em execução', extra: { ...ORC, obra: { dataInstalacao: soma(hojeLx(), -1) } }, principal: 'Instalação feita: RI assinado', tecnico: 'Fechar o trabalho', maisTec: 'Instalação feita: RI assinado' }, // o técnico fecha o trabalho com o relatório (28/12/2026)
  { k: 'por_faturar', l: 'Por faturar', extra: ORC, principal: 'Fatura emitida', tecnico: null, esperaTec: /Com o escritório/ },
  { k: 'faturado', l: 'Faturado, à espera do pagamento', extra: { ...ORC, fatura: `FT 9/${ANO}`, valorFatura: 1000, dataFatura: hojeLx() }, principal: null, espera: /espera do cliente/i, tecnico: null, esperaTec: /Com o escritório/ },
];
// O percurso normal, pela ordem (os estados que já existem na página; a espera do fornecedor é um desvio e só aparece quando o pedido lá está).
const PERCURSO = ['Novo', 'Visita por marcar', 'Visita marcada', 'Orçamento por fazer', 'À espera do cliente', 'Em execução', 'Por faturar', 'Faturado, à espera do pagamento'];

try {
  await prepara('registo-ficha');
  const P1 = PED(1);
  const dadosDe = async (id) => (await bd.json(`select versao, dados from public.pedidos where id = '${id}'`))[0];
  const nEventos = async (id) => (await bd.json(`select count(*)::int as n from public.eventos where pedido_id = '${id}'`))[0].n;
  // Põe o pedido num estado, limpo do que os outros estados lá deixaram, a entrar no estado agora mesmo (sem escalada).
  const LIMPO = { esperaDe: null, esperaMotivo: null, num: null, seq: null, ano: null, valor: null, dataEnvio: null, fatura: null, valorFatura: null, dataFatura: null, dataVisita: null,
    motivo: null, dataFecho: null, falta: null, obra: null, escalado: false, prioridade: 'P2', dono: 'Chefe Teste', proximaAcao: 'Ligar ao cliente de teste', dataProximaAcao: soma(hojeLx(), 1) };
  async function poe(e, id = P1) {
    await bd.sql(`delete from public.marcacoes where pedido_id = '${id}'; delete from public.seguimentos where pedido_id = '${id}';
      update public.pedidos set dados = dados || '${JSON.stringify({ ...LIMPO, ...(e.extra || {}), estado: e.k })}'::jsonb
        || jsonb_build_object('entrouNoEstado', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) where id = '${id}'`);
  }
  async function entrar(conta, disp = {}) {
    const ctx = await aparelho({ largura: 1366, altura: 800, ...disp });
    const page = await abre(ctx);
    page.on('dialog', (d) => { page.__dialogos = (page.__dialogos || []).concat(d.message()); (page.__aceita === false ? d.dismiss() : d.accept()).catch(() => {}); });
    await entra(page, conta);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
    await page.waitForLoadState('networkidle');
    return { ctx, page };
  }
  // Fecha a ficha (se aberta), relê a base de dados e abre o pedido de novo, como quem lhe toca na lista.
  async function abrePedido(page, id = P1) {
    await page.evaluate(() => { if (!document.getElementById('sheetWrap').hidden) document.getElementById('btnClose').click(); });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await espera(700);
    await page.evaluate((x) => { location.hash = '#p/' + x; }, id);
    await page.waitForSelector('#sheetWrap:not([hidden]) #sheetBody .status', { timeout: 8000 }).catch(() => {});
    await page.waitForSelector('#sheetWrap:not([hidden]) .est-barra', { timeout: 1500 }).catch(() => {});
    await espera(250);
  }
  // Tudo o que se mede da ficha aberta, sem deslizar.
  const mede = (page) => page.evaluate(() => {
    const sheet = document.getElementById('sheet'), s = sheet.getBoundingClientRect(), fundo = Math.min(window.innerHeight, s.bottom);
    const vis = (x) => { if (!x || x.offsetParent === null) return false; const q = x.getBoundingClientRect(); return q.width > 0 && q.height > 0 && q.top >= s.top - 1 && q.bottom <= fundo + 1 && q.left >= s.left - 1 && q.right <= s.right + 1; };
    const txt = (x) => (x.innerText || x.getAttribute('aria-label') || x.title || '').replace(/\s+/g, ' ').trim();
    const cheio = (x) => { const c = getComputedStyle(x); return x.classList.contains('btn') && !/rgba\(0, 0, 0, 0\)|transparent/.test(c.backgroundColor) && c.backgroundColor === c.borderTopColor && !x.classList.contains('btn-danger'); };
    const todos = [...sheet.querySelectorAll('button')];
    const barra = sheet.querySelector('.est-barra');
    const fora = (x) => !!x.closest('.est-barra');
    const pri = document.getElementById('btnPrincipal'), q = pri && pri.getBoundingClientRect();
    const falta = sheet.querySelector('.falta');
    return {
      botoes: todos.filter((x) => vis(x) && !fora(x)).map(txt),
      ligacoes: [...sheet.querySelectorAll('a[href]')].filter(vis).map(txt),
      dobras: [...sheet.querySelectorAll('summary')].filter(vis).map(txt),
      cheios: todos.filter((x) => x.offsetParent !== null && cheio(x)).map(txt),
      principal: pri ? { txt: txt(pri), vis: vis(pri), y: Math.round(q.top), b: Math.round(q.bottom), alt: Math.round(q.height), cheio: cheio(pri), naBarra: !!pri.closest('.passo-bar') } : null,
      falta: falta ? { txt: txt(falta), vis: vis(falta), y: Math.round(falta.getBoundingClientRect().top) } : null,
      acoes: sheet.querySelectorAll('.acao .what').length ? [...sheet.querySelectorAll('.acao')].filter((a) => /Ligar ao cliente de teste/.test(a.innerText)).length : 0,
      barra: barra ? {
        vis: vis(barra), y: Math.round(barra.getBoundingClientRect().top), alt: Math.round(barra.getBoundingClientRect().height), transborda: barra.scrollWidth > barra.clientWidth + 1,
        passos: [...barra.querySelectorAll('[data-estado]')].filter((x) => x.offsetParent !== null).map((x) => ({ k: x.getAttribute('data-estado'), txt: txt(x), atual: x.getAttribute('aria-current') === 'step', feito: x.classList.contains('feito'),
          botao: x.tagName === 'BUTTON' && !x.disabled, fim: x.classList.contains('est-fim'), inativo: x.getAttribute('aria-disabled') === 'true', porque: x.getAttribute('title') || '', larg: Math.round(x.getBoundingClientRect().width) })),
        curta: (() => { const c = barra.querySelector('.est-curta'); return c && c.offsetParent !== null ? txt(c) : ''; })(),
      } : null,
      janela: [window.innerWidth, window.innerHeight], ficha: [Math.round(s.top), Math.round(fundo)], pagina: document.documentElement.scrollWidth,
      foco: (() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName) : ''; })(),
      texto: sheet.innerText,
    };
  });
  const itensMais = async (page) => {
    await page.click('#sheetAcoes .mais-b').catch(() => {});
    await espera(150);
    const its = await page.$$eval('.pop [role=menuitem]', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ').trim())).catch(() => []);
    await page.keyboard.press('Escape'); await espera(80);
    return its;
  };
  const fechaForm = async (page) => { await page.evaluate(() => { const b = [...document.querySelectorAll('#sheetBody .tform .row-end button, #sheetBody .tform .t-cab button')].find((x) => /Voltar|Cancelar/.test(x.textContent)); if (b) b.click(); }); await espera(120); };

  // ---------- A. Chefe, computador 1366x800: os 4 primeiros pontos em cada estado aberto ----------
  const C = await entrar(CONTAS.chefe);
  const medidas = {};
  for (const e of ESTADOS) {
    await poe(e);
    await abrePedido(C.page);
    const m = await mede(C.page);
    medidas[e.k] = m;
    if (CAPTURAS) await C.page.screenshot({ path: `${CAPTURAS}/chefe-${e.k}.png` });
    const N = `A ${e.l}`;
    // 1. Barra de estados.
    ok(!!m.barra && m.barra.vis, `${N}: 1 a barra de estados está à vista ao abrir`, m.barra && [m.barra.y, m.ficha]);
    const passos = (m.barra && m.barra.passos) || [];
    const linha = passos.filter((p) => !p.fim).map((p) => p.txt.replace(/\s*\(em pausa\)$/, ''));
    const esperado = e.k === 'espera_fornecedor' ? PERCURSO : PERCURSO;
    ok(linha.join('|') === esperado.join('|'), `${N}: 1 a barra tem os estados do percurso normal, pela ordem, com os nomes de sempre`, linha);
    const atual = passos.filter((p) => p.atual);
    const kAtual = e.k === 'espera_fornecedor' ? 'em_execucao' : e.k;
    ok(atual.length === 1 && atual[0].k === kAtual, `${N}: 1 um só estado realçado, o atual${e.k === 'espera_fornecedor' ? ' (em pausa: o de onde veio)' : ''}`, atual);
    if (e.k === 'espera_fornecedor') ok(atual.length === 1 && /em pausa/.test(atual[0].txt), `${N}: 1 o estado em pausa diz «em pausa»`, atual);
    const iAtual = passos.findIndex((p) => p.atual);
    ok(iAtual >= 0 && passos.slice(0, iAtual).every((p) => p.feito) && passos.slice(iAtual).every((p) => !p.feito), `${N}: 1 os estados já passados estão marcados, os outros não`, passos.map((p) => [p.k, p.feito]));
    const fimB = passos.filter((p) => p.fim);
    ok(fimB.length === 1 && fimB[0].txt === 'Resolvido' && !fimB[0].botao, `${N}: 1 «Resolvido» aparece como fim, sem ser um passo que se carregue`, fimB);
    ok(passos.filter((p) => !p.botao && !p.atual).every((p) => p.inativo && p.porque.length > 10), `${N}: 1 os estados sem transição não se carregam e dizem porquê`, passos.filter((p) => !p.botao && !p.atual).map((p) => [p.k, p.inativo, p.porque]));
    ok(m.barra && !m.barra.transborda && m.pagina <= m.janela[0], `${N}: 1 a barra cabe na ficha, sem transbordar`, m.barra && m.barra.passos.map((p) => p.larg));
    // 2. Um só botão cheio, dentro da janela.
    if (e.principal) {
      ok(!!m.principal && m.principal.txt.replace(/\s*↵$/, '') === e.principal, `${N}: 2 o botão principal é «${e.principal}»`, m.principal);
      ok(!!m.principal && m.principal.vis && m.principal.cheio, `${N}: 2 o botão principal é cheio e está dentro da janela ao abrir`, m.principal && [m.principal.y, m.principal.b, m.ficha, m.principal.cheio]);
      ok(m.cheios.length === 1 && !!m.principal && m.cheios[0] === m.principal.txt, `${N}: 2 em toda a ficha só o botão principal tem o estilo cheio`, m.cheios);
    } else {
      ok(!m.principal && m.cheios.length === 0, `${N}: 2 à espera de outro: nenhum botão cheio`, [m.principal, m.cheios]);
      ok(!!m.falta && e.espera.test(m.falta.txt), `${N}: 2 o lugar diz de quem se espera`, m.falta);
    }
    // 3. No máximo 8 botões à vista (sem contar os passos da barra de estados).
    ok(m.botoes.length <= 8, `${N}: 3 no máximo 8 botões à vista ao abrir (${m.botoes.length})`, m.botoes);
    ok((await C.page.$$('#sheet .mais-b[aria-label="Mais"]')).length === 1 && !(await C.page.$('#sheetBody .passo-bar .mais-b')), `${N}: 3 um único menu «Mais» para as mudanças raras`);
    // 4. A linha «o que falta».
    ok(!!m.falta && m.falta.vis && !!m.barra && m.falta.y >= m.barra.y, `${N}: 4 a linha do que falta está à vista, por baixo da barra`, m.falta);
    ok(!!m.falta && /Ligar ao cliente de teste/.test(m.falta.txt) && /Chefe Teste/.test(m.falta.txt) && new RegExp(soma(hojeLx(), 1).slice(8, 10) + '/' + soma(hojeLx(), 1).slice(5, 7)).test(m.falta.txt),
      `${N}: 4 diz a próxima ação, o dono e a data`, m.falta);
    ok(m.acoes === 1, `${N}: 4 a próxima ação aparece uma vez só (sem cartão repetido)`, m.acoes);
    // A barra e o botão ficam à vista com a ficha deslizada até ao fim.
    await C.page.evaluate(() => { const s = document.getElementById('sheet'); s.scrollTop = s.scrollHeight; });
    await espera(120);
    const f = await mede(C.page);
    ok(!!f.barra && f.barra.vis && (!e.principal || (f.principal && f.principal.vis)) && !!f.falta && f.falta.vis, `${N}: 1 e 2 com a ficha deslizada até ao fim, a barra, a linha e o botão continuam à vista`, [f.barra && f.barra.y, f.principal && f.principal.y, f.ficha]);
    await C.page.evaluate(() => { document.getElementById('sheet').scrollTop = 0; });
  }
  console.log('Botões à vista ao abrir (1366x800, chefe): ' + ESTADOS.map((e) => `${e.l} ${medidas[e.k].botoes.length}`).join(' · '));
  console.log('À parte (estados da barra que se carregam / ligações / dobras): ' + ESTADOS.map((e) => `${e.l} ${medidas[e.k].barra ? medidas[e.k].barra.passos.filter((p) => p.botao).length : 0}/${medidas[e.k].ligacoes.length}/${medidas[e.k].dobras.length}`).join(' · '));
  console.log('Botão principal (y de cima a baixo, janela de 800): ' + ESTADOS.map((e) => `${e.l} ${medidas[e.k].principal ? medidas[e.k].principal.y + '-' + medidas[e.k].principal.b : 'sem botão'}`).join(' · '));

  // 1 (continuação). Carregar num estado com transição abre essa mesma transição; os que não têm não fazem nada.
  await poe(ESTADOS[0]); await abrePedido(C.page);
  let m = await mede(C.page);
  const clic = m.barra ? m.barra.passos.filter((p) => p.botao).map((p) => p.txt) : [];
  const ja = await C.page.$eval('#sheetBody .passo-bar [data-ja]', (x) => `${x.textContent.trim()}|${x.title}|${x.classList.contains('btn-ghost')}`).catch(() => '');
  ok(/^Fica por marcar\|Passar já: Precisa de visita.*Desfazer.*\|true$/.test(ja), 'B Novo: ao lado de «Marcar a visita» fica o toque único «Fica por marcar» (secundário, com «Desfazer»)', ja);
  // A pausa «Falta resposta do cliente» deixou de se abrir pela barra (o pedido fica em «Novo (em pausa)» e a barra não ia
  // para onde se carregou): está no menu «Mais», e o passo diz isso mesmo (revisão do Bloco 3).
  ok(clic.join('|') === 'Visita por marcar|Visita marcada|Orçamento por fazer', 'B Novo: carregam-se os estados para onde há um passo do percurso (visita, visita marcada pela agenda, orçamento)', clic);
  const pqEspera = (m.barra ? m.barra.passos.find((p) => p.k === 'espera_cliente') : null) || {};
  ok(!pqEspera.botao && /Falta resposta do cliente/.test(pqEspera.porque || '') && /menu «Mais»/.test(pqEspera.porque || ''), 'B Novo: «À espera do cliente» não se carrega e diz que a pausa está no menu «Mais»', pqEspera);
  await C.page.click('.est-barra [data-estado="orcamento_por_fazer"]').catch(() => {});
  await C.page.waitForSelector('#sheetBody .tform #t-ok', { timeout: 3000 }).catch(() => {});
  ok(/Passar a Orçamento por fazer/.test(await C.page.$eval('#sheetBody .tform', (x) => x.innerText).catch(() => '')), 'B Novo: carregar em «Orçamento por fazer» abre o formulário «Passar a Orçamento por fazer»');
  ok((await dadosDe(P1)).dados.estado === 'novo', 'B Novo: e nada se grava sem confirmar');
  await fechaForm(C.page);
  await C.page.click('.est-barra [data-estado="visita_marcada"]').catch(() => {});
  ok(await C.page.waitForSelector('#sheetBody .ag-s, #sheetBody .ag-sug, #sheetBody [id^="ag-"]', { timeout: 6000 }).then(() => true, () => false), 'B Novo: carregar em «Visita marcada» abre as sugestões da agenda (o mesmo que «Marcar a visita»)');
  await C.page.evaluate(() => { const x = document.querySelector('.est-barra [data-estado="em_execucao"]'); if (x) x.click(); });
  await espera(200);
  ok(!(await C.page.$('#sheetBody .tform')) && (await dadosDe(P1)).dados.estado === 'novo', 'B Novo: carregar num estado sem transição («Em execução») não faz nada');
  // Cada estado que se carrega abre o formulário do seu destino, em todos os estados abertos.
  for (const e of ESTADOS.filter((x) => !['novo', 'visita_por_marcar'].includes(x.k))) {
    await poe(e); await abrePedido(C.page);
    const ps = ((await mede(C.page)).barra || { passos: [] }).passos.filter((p) => p.botao);
    let certos = 0; const maus = [];
    for (const p of ps) {
      await C.page.click(`.est-barra button[data-estado="${p.k}"]`);
      await C.page.waitForSelector('#sheetBody .tform #t-ok', { timeout: 3000 }).catch(() => {});
      const t = await C.page.$eval('#sheetBody .tform', (x) => x.innerText).catch(() => '');
      if (t.includes('Passar a ' + p.txt.replace(/\s*\(em pausa\)$/, ''))) certos++; else maus.push([p.txt, t.slice(0, 60)]);
      await fechaForm(C.page);
    }
    // De «Faturado» só se sai com o pagamento, que leva ao fim («Resolvido» não é um passo que se carregue: é o botão do passo).
    if (e.k === 'faturado') ok(ps.length === 0 && !!(await C.page.$('#sheetBody .passo-bar button:text-is("Pagamento recebido")')), 'B Faturado: nenhum estado se carrega; «Pagamento recebido» é o botão (discreto) do passo', ps.map((p) => p.txt));
    else ok(ps.length > 0 && certos === ps.length, `B ${e.l}: cada estado que se carrega abre «Passar a» esse estado (${ps.map((p) => p.txt).join(', ')})`, maus);
  }
  // Fechados: a barra mostra o fim, sem botão cheio, e «Reabrir» está no menu «Mais».
  await abrePedido(C.page, PED(6));
  m = await mede(C.page);
  ok(!!m.barra && m.barra.passos.some((p) => p.fim && p.atual && p.txt === 'Resolvido') && !m.principal && m.cheios.length === 0, 'B Resolvido: a barra acaba em «Resolvido», realçado, e não há botão cheio', m.barra && m.barra.passos.filter((p) => p.fim));
  await bd.sql(`update public.pedidos set dados = dados || '{"estado":"perdido","motivo":"Preço","dataFecho":"${hojeLx()}"}'::jsonb where id = '${PED(6)}'`);
  await abrePedido(C.page, PED(6));
  m = await mede(C.page);
  ok(!!m.barra && m.barra.passos.some((p) => p.fim && p.atual && p.txt === 'Perdido') && !m.barra.passos.some((p) => p.feito), 'B Perdido: a barra acaba em «Perdido», sem passos dados por feitos', m.barra && m.barra.passos.filter((p) => p.fim || p.feito));
  ok(!m.principal && m.cheios.length === 0 && !m.barra.passos.some((p) => p.botao), 'B Perdido: sem botão cheio e sem estados que se carreguem', [m.principal, m.cheios]);
  const maisR = await itensMais(C.page);
  ok(maisR.some((t) => /^Reabrir: marcar visita/.test(t)) && maisR.some((t) => /^Reabrir: rever o orçamento/.test(t)), 'B Perdido: «Reabrir» está no menu «Mais»', maisR);

  // 3 (continuação). O menu «Mais» tem tudo o que saiu da vista: nenhuma ação se perde.
  await poe(ESTADOS[0]); await abrePedido(C.page);
  const maisN = await itensMais(C.page);
  for (const t of ['Precisa de visita', 'Fazer orçamento sem visita', 'Resolvido ao telefone, sem fatura', 'Falta resposta do cliente', 'Falta peça ou cotação', 'Perdido', 'Registar contacto com o cliente', 'Apagar o pedido'])
    ok(maisN.includes(t), `C Novo: o menu «Mais» tem «${t}»`, maisN);
  await poe(ESTADOS[2]); await abrePedido(C.page);
  const maisV = await itensMais(C.page);
  for (const t of ['Visita feita: o trabalho continua', 'Resolvido na visita: faturar', 'Precisa de outra visita', 'Perdido'])
    ok(maisV.includes(t), `C Visita marcada: o menu «Mais» tem «${t}»`, maisV);
  ok(!maisV.includes('Visita feita: fazer orçamento'), 'C Visita marcada: o passo do botão principal não se repete no menu', maisV);
  await poe(ESTADOS[6]); await abrePedido(C.page);
  const maisX = await itensMais(C.page);
  ok(maisX.includes('Fechar sem fatura (garantia, contrato)') && maisX.includes('Marcar a obra ou outra visita'), 'C Em execução: «Fechar sem fatura» e «Marcar a obra ou outra visita» estão no menu «Mais»', maisX);
  // Um item do menu abre a mesma transição de sempre.
  await C.page.click('#sheetAcoes .mais-b'); await espera(150);
  await C.page.click('.pop [role=menuitem]:text-is("Perdido")');
  await C.page.waitForSelector('#sheetBody .tform #t-motivo', { timeout: 3000 }).catch(() => {});
  ok(/Passar a Perdido/.test(await C.page.$eval('#sheetBody .tform', (x) => x.innerText).catch(() => '')), 'C: «Perdido» no menu abre o formulário de sempre, com o motivo');
  await espera(120);
  ok(await C.page.evaluate(() => document.activeElement && document.activeElement.id) === 't-motivo', '5: no fecho como perdido o foco vai para o motivo (obrigatório e vazio)', await C.page.evaluate(() => document.activeElement && document.activeElement.id));
  await fechaForm(C.page);

  // ---------- 5. Teclado ----------
  // a) Abrir a ficha põe o foco no botão principal; Enter abre o passo; com tudo preenchido o foco vai para «Confirmar»;
  //    Esc fecha só o formulário; o segundo Esc fecha a ficha.
  await poe(ESTADOS[2]); await abrePedido(C.page);
  ok(await C.page.evaluate(() => document.activeElement && document.activeElement.id) === 'btnPrincipal', '5a: ao abrir a ficha o foco está no botão principal (não no «Fechar»)', await C.page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName)));
  await C.page.keyboard.press('Enter');
  await C.page.waitForSelector('#sheetBody .tform #t-ok', { timeout: 3000 }).catch(() => {});
  await espera(150);
  ok(await C.page.evaluate(() => document.activeElement && document.activeElement.id) === 't-ok', '5a: com os campos obrigatórios todos preenchidos, o foco vai para «Confirmar»', await C.page.evaluate(() => document.activeElement && document.activeElement.id));
  const formY = await C.page.$eval('#t-ok', (x) => { const q = x.getBoundingClientRect(); return [Math.round(q.top), Math.round(q.bottom), window.innerHeight]; }).catch(() => null);
  ok(!!formY && formY[0] >= 0 && formY[1] <= formY[2], '5a: e o «Confirmar» está dentro da janela, sem deslizar', formY);
  await C.page.keyboard.press('Escape'); await espera(200);
  ok(!(await C.page.$('#sheetBody .tform')) && await C.page.$eval('#sheetWrap', (x) => !x.hidden), '5a: o primeiro Esc fecha só o formulário, a ficha continua aberta');
  ok(await C.page.evaluate(() => document.activeElement && document.activeElement.id) === 'btnPrincipal', '5a: e o foco volta ao botão principal', await C.page.evaluate(() => document.activeElement && document.activeElement.id));
  ok((await dadosDe(P1)).dados.estado === 'visita_marcada', '5a: nada se gravou');
  await C.page.keyboard.press('Escape'); await espera(250);
  ok(await C.page.$eval('#sheetWrap', (x) => x.hidden), '5a: o segundo Esc fecha a ficha');
  // b) Enter, Enter: abre o passo e confirma, com uma gravação só. A tecla segurada (repetição) não faz nada.
  await abrePedido(C.page);
  let v0 = (await dadosDe(P1)).versao, ev0 = await nEventos(P1);
  await C.page.evaluate(() => document.getElementById('btnPrincipal').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })) );
  await C.page.keyboard.press('Enter');
  await C.page.waitForSelector('#sheetBody .tform #t-ok', { timeout: 3000 }).catch(() => {});
  await espera(150);
  const repetida = await C.page.evaluate(() => { const b = document.getElementById('t-ok'); const e = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }); b.dispatchEvent(e); return e.defaultPrevented; }).catch(() => false);
  ok(repetida, '5b: a tecla Enter segurada (repetição) em «Confirmar» não conta');
  await C.page.keyboard.press('Enter');
  let d = await ateQue(async () => { const x = await dadosDe(P1); return x.dados.estado === 'orcamento_por_fazer' ? x : null; }, 5000) || await dadosDe(P1);
  await espera(400);
  ok(d.dados.estado === 'orcamento_por_fazer', '5b: Enter no botão principal e Enter em «Confirmar» passam o pedido a «Orçamento por fazer»', d.dados.estado);
  ok((await dadosDe(P1)).versao === v0 + 1 && await nEventos(P1) === ev0 + 1, '5b: com uma gravação só (uma versão, um evento)', [(await dadosDe(P1)).versao - v0, await nEventos(P1) - ev0]);
  ok(await ateQue(() => C.page.$eval('#toast', (x) => !x.hidden && /Desfazer/.test(x.innerText)).catch(() => false), 3000), '5b: e o «Desfazer» de sempre continua no aviso');
  // c) O foco vai para o primeiro campo obrigatório vazio (o valor); Enter num campo de uma linha confirma.
  await abrePedido(C.page);
  await C.page.click('#btnPrincipal').catch(() => {});
  await C.page.waitForSelector('#sheetBody .tform #t-valor', { timeout: 3000 }).catch(() => {});
  await espera(150);
  ok(await C.page.evaluate(() => document.activeElement && document.activeElement.id) === 't-valor', '5c: em «Orçamento enviado» o foco vai para o valor, o primeiro campo obrigatório vazio', await C.page.evaluate(() => document.activeElement && document.activeElement.id));
  v0 = (await dadosDe(P1)).versao; ev0 = await nEventos(P1);
  await C.page.keyboard.type('1000');
  await C.page.keyboard.press('Enter');
  d = await ateQue(async () => { const x = await dadosDe(P1); return x.dados.estado === 'espera_cliente' ? x : null; }, 5000) || await dadosDe(P1);
  await espera(400);
  ok(d.dados.estado === 'espera_cliente' && Number(d.dados.valor) === 1000, '5c: Enter no campo do valor confirma o passo', [d.dados.estado, d.dados.valor]);
  ok((await dadosDe(P1)).versao === v0 + 1 && await nEventos(P1) === ev0 + 1, '5c: com uma gravação só', [(await dadosDe(P1)).versao - v0, await nEventos(P1) - ev0]);
  // d) Ctrl+Enter confirma de qualquer campo (uma data, uma lista); Enter simples no campo do dono (com lista) não confirma.
  await poe(ESTADOS[6]); await abrePedido(C.page);
  await C.page.click('#btnPrincipal').catch(() => {});
  await C.page.waitForSelector('#sheetBody .tform #t-ri', { timeout: 3000 }).catch(() => {});
  await espera(150);
  await C.page.focus('#t-dono').catch(() => {});
  await C.page.keyboard.press('Enter'); await espera(300);
  ok((await dadosDe(P1)).dados.estado === 'em_execucao' && !!(await C.page.$('#sheetBody .tform')), '5d: Enter simples no campo do dono (que tem lista de nomes) não confirma');
  await C.page.focus('#t-data').catch(() => {});
  v0 = (await dadosDe(P1)).versao;
  await C.page.keyboard.press('Control+Enter');
  d = await ateQue(async () => { const x = await dadosDe(P1); return x.dados.estado === 'por_faturar' ? x : null; }, 5000) || await dadosDe(P1);
  await espera(300);
  ok(d.dados.estado === 'por_faturar' && (await dadosDe(P1)).versao === v0 + 1, '5d: Ctrl+Enter num campo de data confirma o passo, com uma gravação só', [d.dados.estado, (await dadosDe(P1)).versao - v0]);
  // e) O formulário de fecho do trabalho: foco no primeiro obrigatório vazio, Ctrl+Enter confirma (aqui falta escolher como
  //    ficou, e o formulário di-lo), Esc fecha só o formulário.
  await poe(ESTADOS[6]); await abrePedido(C.page);
  await C.page.evaluate(() => { const b = document.getElementById('btnFecharT'); if (b) b.click(); });
  if (!(await C.page.$('#fcForm'))) { await C.page.click('#sheetAcoes .mais-b').catch(() => {}); await espera(150); await C.page.click('.pop [role=menuitem]:text-is("Fechar o trabalho")').catch(() => {}); }
  await C.page.waitForSelector('#fcForm #fc-feito', { timeout: 3000 }).catch(() => {});
  await espera(150);
  ok(await C.page.evaluate(() => document.activeElement && document.activeElement.id) === 'fc-feito', '5e: em «Fechar o trabalho» o foco vai para «O que foi feito», o primeiro obrigatório vazio', await C.page.evaluate(() => document.activeElement && document.activeElement.id));
  await C.page.keyboard.type('Limpeza de teste');
  await C.page.keyboard.press('Control+Enter'); await espera(300);
  ok(/Escolhe o estado do trabalho/.test(await C.page.$eval('#t-err', (x) => (x.hidden ? '' : x.innerText)).catch(() => '')), '5e: Ctrl+Enter na caixa de texto confirma o fecho (que aqui pede o estado do trabalho)');
  ok(await C.page.evaluate(() => document.activeElement && document.activeElement.name) === 'fc-estado', '5e: e o foco vai para a escolha que falta (como ficou o trabalho)', await C.page.evaluate(() => document.activeElement && (document.activeElement.name || document.activeElement.id)));
  C.page.__dialogos = [];
  await C.page.keyboard.press('Escape'); await espera(200);
  ok(!(await C.page.$('#fcForm')) && await C.page.$eval('#sheetWrap', (x) => !x.hidden), '5e: Esc fecha só o formulário de fecho');
  ok((C.page.__dialogos || []).some((t) => /alterações por guardar/.test(t)), '5e: com o que foi feito já escrito, o Esc pergunta antes de o deitar fora', C.page.__dialogos);
  // f) Com alterações por guardar nos dados, o Esc que fecha a ficha faz a pergunta de sempre.
  await abrePedido(C.page);
  await C.page.keyboard.press('e'); await espera(250);
  await C.page.fill('#fsDados input:not([type=checkbox]):not([type=date]) >> nth=0', 'Texto por guardar').catch(() => {});
  C.page.__dialogos = []; C.page.__aceita = false;
  await C.page.keyboard.press('Escape'); await espera(250);
  ok((C.page.__dialogos || []).some((t) => /alterações por guardar/.test(t)) && await C.page.$eval('#sheetWrap', (x) => !x.hidden), '5f: com alterações por guardar, Esc pergunta antes de fechar a ficha (e fica aberta se se disser que não)', C.page.__dialogos);
  C.page.__aceita = true;
  await C.page.keyboard.press('Escape'); await espera(250);
  ok(await C.page.$eval('#sheetWrap', (x) => x.hidden), '5f: dizendo que sim, fecha');

  // ---------- 6. Atalho «E»: abre «Dados do pedido» ----------
  await poe(ESTADOS[0]); await abrePedido(C.page);
  const sum = await C.page.$eval('#sheetBody details.dados > summary', (x) => ({ t: x.innerText.replace(/\s+/g, ' ').trim(), title: x.getAttribute('title') || '', atalho: x.getAttribute('aria-keyshortcuts') || '' })).catch(() => null);
  ok(!!sum && /Dados do pedido/.test(sum.t) && (/\bE\b/.test(sum.t.replace('Dados do pedido', '')) || /tecla E/i.test(sum.title)) && /^e$/i.test(sum.atalho), '6: «Dados do pedido» mostra o atalho (E) no próprio botão', sum);
  await C.page.keyboard.press('e'); await espera(300);
  const ab = await C.page.evaluate(() => { const d = document.querySelector('#sheetBody details.dados'); const a = document.activeElement; return { aberto: !!d && d.open, dentro: !!(a && a.closest && a.closest('#fsDados')), y: d ? Math.round(d.querySelector('summary').getBoundingClientRect().top) : -1, alt: window.innerHeight }; });
  ok(ab.aberto && ab.dentro && ab.y >= 0 && ab.y < ab.alt, '6: «E» abre «Dados do pedido», à vista, com o foco no primeiro campo', ab);
  await C.page.keyboard.type('e'); await espera(150);
  ok(await C.page.evaluate(() => document.querySelector('#sheetBody details.dados').open), '6: a letra «e» escrita num campo é só uma letra (não fecha nem muda nada)');
  C.page.__aceita = true; await C.page.keyboard.press('Escape'); await espera(250);
  ok(await C.page.$eval('#sheetWrap', (x) => x.hidden), '6: (a ficha fecha)');
  await C.page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await C.page.keyboard.press('e'); await espera(250);
  ok(await C.page.$eval('#sheetWrap', (x) => x.hidden), '6: sem ficha aberta, «E» não faz nada');
  await abrePedido(C.page);
  await C.page.click('#btnPrincipal').catch(() => {});
  await espera(300);
  await C.page.keyboard.press('Escape'); await espera(150);
  await C.page.evaluate(() => { const b = document.querySelector('#sheetBody .folha-bloco button, #sheetBody .acao button'); if (b) b.focus(); });
  ok((await dadosDe(P1)).dados.estado === 'novo', '6: nenhum atalho de uma letra muda o estado sozinho', (await dadosDe(P1)).dados.estado);
  // ---------- R. Revisão do Bloco 3 (11/12/2026): o foco não se perde, nada muda de estado sem se ver, nada se deita fora ----------
  const ativo = (page) => page.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.name || (a.closest && a.closest('#sheetAcoes') ? 'mais' : '') || a.className || a.tagName) : ''; });
  const releitura = async (page, ms = 1500) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await espera(ms); };
  // R1. A ficha redesenha-se sozinha (voltar ao separador, a releitura): o foco fica no botão principal e o Enter continua a valer.
  await poe(ESTADOS[3]); await abrePedido(C.page);
  ok(await ativo(C.page) === 'btnPrincipal', 'R1: (o foco está no botão principal ao abrir)', await ativo(C.page));
  await releitura(C.page);
  ok(await ativo(C.page) === 'btnPrincipal', 'R1: depois de a ficha se redesenhar sozinha (voltar ao separador), o foco continua no botão principal', await ativo(C.page));
  await C.page.keyboard.press('Enter');
  ok(await C.page.waitForSelector('#sheetBody .tform #t-valor', { timeout: 3000 }).then(() => true, () => false), 'R1: e o Enter continua a abrir o passo');
  // R4. Esc com texto escrito no formulário pergunta antes de o deitar fora (e fica tudo se se disser que não).
  await espera(150);
  await C.page.keyboard.type('4321');
  C.page.__dialogos = []; C.page.__aceita = false;
  await C.page.keyboard.press('Escape'); await espera(250);
  ok((C.page.__dialogos || []).some((t) => /alterações por guardar/.test(t)) && await C.page.$eval('#t-valor', (x) => x.value).catch(() => '') === '4321', 'R4: Esc com um valor escrito no formulário pergunta antes de o deitar fora, e dizendo que não fica tudo', [C.page.__dialogos, await C.page.$eval('#t-valor', (x) => x.value).catch(() => null)]);
  // R9. Outro aparelho muda o estado com o formulário aberto: o «Confirmar» recusa em vez de gravar por cima.
  await bd.sql(`update public.pedidos set versao = versao + 1, dados = dados || '{"estado":"visita_por_marcar"}'::jsonb where id = '${P1}'`);
  await releitura(C.page);
  await C.page.focus('#t-valor').catch(() => {});
  await C.page.keyboard.press('Enter'); await espera(600);
  const errV = await C.page.$eval('#t-err', (x) => (x.hidden ? '' : x.innerText)).catch(() => '');
  ok(/passou entretanto a «Visita por marcar»/.test(errV) && (await dadosDe(P1)).dados.estado === 'visita_por_marcar' && (await dadosDe(P1)).dados.valor == null, 'R9: com o estado mudado noutro aparelho, «Confirmar» recusa e nada se grava por cima', [errV, (await dadosDe(P1)).dados.estado]);
  C.page.__dialogos = []; C.page.__aceita = true;
  await C.page.keyboard.press('Escape'); await espera(250);
  ok((C.page.__dialogos || []).length === 1 && !(await C.page.$('#sheetBody .tform')) && await C.page.$eval('#sheetWrap', (x) => !x.hidden), 'R4: dizendo que sim, o Esc fecha só o formulário', C.page.__dialogos);
  C.page.__dialogos = [];
  // R2. Depois de uma mudança gravada o foco vai para o novo botão principal; o Enter que gravou não o aciona também.
  await poe(ESTADOS[2]); await abrePedido(C.page);
  await C.page.keyboard.press('Enter');
  await C.page.waitForSelector('#sheetBody .tform #t-ok', { timeout: 3000 }).catch(() => {});
  await espera(150);
  await C.page.keyboard.press('Enter');
  const focoDepois = await C.page.waitForFunction(() => { const a = document.activeElement; return a && a.id === 'btnPrincipal' && /Orçamento enviado/.test(a.textContent); }, null, { timeout: 5000 }).then(() => true, () => false);
  ok(focoDepois, 'R2: depois de «Confirmar», o foco vai para o novo botão principal («Orçamento enviado»)', await ativo(C.page));
  const travado = await C.page.evaluate(() => { const b = document.getElementById('btnPrincipal'); const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); if (b) b.dispatchEvent(e); return e.defaultPrevented; });
  ok(travado, 'R2: um Enter dado no mesmo instante da gravação não aciona o botão para onde o foco foi');
  await espera(1100);
  await C.page.keyboard.press('Enter');
  ok(await C.page.waitForSelector('#sheetBody .tform #t-valor', { timeout: 3000 }).then(() => true, () => false), 'R2: passado um instante, o Enter abre o passo seguinte (o ciclo faz-se só pelo teclado)');
  await fechaForm(C.page);
  // R5. Enter segurado no menu «Mais» não escolhe a primeira entrada («Desfazer»).
  await poe(ESTADOS[2]); await abrePedido(C.page);
  await C.page.click('#sheetBody .passo-bar [data-ja]').catch(() => {});
  await ateQue(async () => (await dadosDe(P1)).dados.estado === 'orcamento_por_fazer', 5000);
  ok(await C.page.waitForFunction(() => { const a = document.activeElement; return a && a.id === 'btnPrincipal' && /Orçamento enviado/.test(a.textContent); }, null, { timeout: 4000 }).then(() => true, () => false), 'R2: depois de «Passar já», o foco vai para o novo botão principal', await ativo(C.page));
  await espera(300);
  const vR5 = (await dadosDe(P1)).versao;
  await C.page.focus('#sheetAcoes .mais-b');
  await C.page.keyboard.down('Enter'); await C.page.keyboard.down('Enter'); await C.page.keyboard.down('Enter'); await C.page.keyboard.up('Enter');
  await espera(700);
  const prim = await C.page.$eval('.pop [role=menuitem]', (x) => x.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
  ok(/^Desfazer: voltar a Visita marcada/.test(prim) && (await dadosDe(P1)).versao === vR5 && (await dadosDe(P1)).dados.estado === 'orcamento_por_fazer', 'R5: Enter segurado em «Mais» abre o menu e não escolhe «Desfazer» (nada se grava)', [prim, (await dadosDe(P1)).versao - vR5, (await dadosDe(P1)).dados.estado]);
  // «Desfazer» escolhido de propósito continua a valer, e o foco volta ao passo.
  await C.page.keyboard.press('Enter');
  ok(await ateQue(async () => (await dadosDe(P1)).dados.estado === 'visita_marcada', 5000), 'R5: «Desfazer» escolhido de propósito (um Enter novo) desfaz', (await dadosDe(P1)).dados.estado);
  ok(await C.page.waitForFunction(() => { const a = document.activeElement; return a && a.id === 'btnPrincipal'; }, null, { timeout: 4000 }).then(() => true, () => false), 'R2: depois de «Desfazer» pelo menu, o foco volta ao botão principal', await ativo(C.page));
  // R6 e R7. A pausa com o cliente: o foco vai para «O que falta» (obrigatório); o erro leva lá o foco; a barra explica-se.
  await poe(ESTADOS[0]); await abrePedido(C.page);
  const maisPrim = await itensMais(C.page);
  ok(maisPrim[0] === 'Mudar a próxima ação', 'R: «Mudar a próxima ação» é a primeira entrada do menu «Mais»', maisPrim.slice(0, 3));
  await C.page.click('#sheetAcoes .mais-b'); await espera(150);
  await C.page.click('.pop [role=menuitem]:text-is("Falta resposta do cliente")');
  await C.page.waitForSelector('#sheetBody .tform #t-falta-0', { timeout: 3000 }).catch(() => {});
  await espera(150);
  ok(await ativo(C.page) === 't-falta-0', 'R6: na pausa com o cliente o foco vai para «O que falta», a escolha obrigatória por fazer (não para «Confirmar»)', await ativo(C.page));
  await C.page.focus('#t-ok'); await C.page.keyboard.press('Enter'); await espera(300);
  ok(/Escolhe o que falta/.test(await C.page.$eval('#t-err', (x) => (x.hidden ? '' : x.innerText)).catch(() => '')) && await ativo(C.page) === 't-falta-0', 'R6: confirmar sem escolher diz o que falta e leva o foco à escolha', await ativo(C.page));
  await C.page.keyboard.press('Space');
  await C.page.keyboard.press('Control+Enter');
  ok(await ateQue(async () => { const x = (await dadosDe(P1)).dados; return x.estado === 'espera_cliente' && x.esperaMotivo === 'pausa'; }, 5000), 'R6: escolhido o que falta, Ctrl+Enter grava a pausa', (await dadosDe(P1)).dados.estado);
  await espera(500);
  m = await mede(C.page);
  const pAt = m.barra.passos.find((p) => p.atual) || {}, pEsp = m.barra.passos.find((p) => p.k === 'espera_cliente') || {};
  ok(pAt.k === 'novo' && /em pausa/.test(pAt.txt), 'R7: em pausa com o cliente, a barra mostra «Novo (em pausa)»', pAt);
  ok(!pEsp.botao && /em pausa/.test(pEsp.porque) && /volta a «Novo»/.test(pEsp.porque) && !/De «À espera do cliente»/.test(pEsp.porque), 'R7: o passo «À espera do cliente» explica a pausa (e não «de À espera do cliente não se passa a À espera do cliente»)', pEsp.porque);
  ok(m.barra.passos.filter((p) => !p.botao && !p.atual && !p.fim && p.k !== 'espera_cliente').every((p) => /De «Novo \(em pausa\)»/.test(p.porque)), 'R7: os outros passos dizem «De «Novo (em pausa)» não se passa...»', m.barra.passos.map((p) => p.porque));
  // R13. Leitor de ecrã: o porquê de cada estado que não se carrega está também em texto (não só no title).
  const lidos = await C.page.$$eval('.est-barra ol > li', (ls) => ls.map((li) => { const p = li.querySelector('[data-estado]'), s = li.querySelector('.so-leitor'); return { botao: p.tagName === 'BUTTON', atual: p.getAttribute('aria-current') === 'step', porque: p.getAttribute('title') || '', lido: s ? s.textContent : '', larg: s ? s.getBoundingClientRect().width : 0 }; }));
  ok(lidos.filter((x) => !x.botao && !x.atual).length > 0 && lidos.filter((x) => !x.botao && !x.atual).every((x) => x.porque.length > 10 && x.lido.includes(x.porque) && x.larg <= 1), 'R13: o porquê dos estados que não se carregam está também em texto para leitores de ecrã (fora da vista)', lidos);
  // R16. O estado e a bola não se repetem logo por baixo do cabeçalho.
  const st = await C.page.$eval('#sheetBody .status', (x) => ({ pill: !!x.querySelector('.pill'), t: x.innerText }));
  ok(!st.pill && !/bola com/i.test(st.t) && !/À espera do cliente/.test(st.t), 'R16: a linha por baixo do cabeçalho já não repete o estado nem de quem é a bola', st);
  // R8. «Marcar a visita» com Enter: as horas chegam, o foco vai para a primeira, mas o Enter dado nesse instante não marca; Esc fecha só as horas.
  await poe(ESTADOS[0]); await abrePedido(C.page);
  const marc0 = (await bd.json(`select count(*)::int as n from public.marcacoes where pedido_id = '${P1}'`))[0].n;
  await C.page.keyboard.press('Enter');
  const naSug = await C.page.waitForFunction(() => { const a = document.activeElement; return !!(a && a.classList && a.classList.contains('ag-s')); }, null, { timeout: 8000 }).then(() => true, () => false);
  ok(naSug, 'R8: com as horas livres à vista, o foco vai para a primeira', await ativo(C.page));
  const travaSug = await C.page.evaluate(() => { const b = document.activeElement; const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); b.dispatchEvent(e); return e.defaultPrevented; });
  ok(travaSug, 'R8: um Enter dado no instante em que as horas chegam não marca a primeira hora');
  await C.page.keyboard.press('Escape'); await espera(300);
  ok(await C.page.$eval('#sheetWrap', (x) => !x.hidden) && !(await C.page.$('#sheetBody .ag-acao')) && await ativo(C.page) === 'btnPrincipal', 'R8: Esc com as horas da agenda abertas fecha só as horas (a ficha fica, o foco volta ao botão principal)', await ativo(C.page));
  ok((await bd.json(`select count(*)::int as n from public.marcacoes where pedido_id = '${P1}'`))[0].n === marc0 && (await dadosDe(P1)).dados.estado === 'novo', 'R8: e nada ficou marcado');
  // R14. A visita ainda no futuro: não há botão cheio a dá-la por feita; o formulário abre com o foco em «Voltar».
  await poe({ k: 'visita_marcada', extra: { dataVisita: soma(hojeLx(), 5) } }); await abrePedido(C.page);
  m = await mede(C.page);
  ok(!m.principal && m.cheios.length === 0 && !!m.falta && /ainda por fazer/.test(m.falta.txt), 'R14: com a visita daqui a 5 dias não há botão cheio, e a linha diz que a visita ainda está por fazer', [m.principal, m.cheios, m.falta]);
  ok(m.botoes.some((t) => t === 'Visita feita: fazer orçamento') && !(await C.page.$('#sheetBody .passo-bar [data-ja]')), 'R14: «Visita feita: fazer orçamento» continua lá, discreto e sem «Passar já»', m.botoes);
  await C.page.keyboard.press('Enter');
  await C.page.waitForSelector('#sheetBody .tform #t-vis-futura', { timeout: 3000 }).catch(() => {});
  await espera(200);
  const focoAviso = await C.page.evaluate(() => { const a = document.activeElement; return a ? a.textContent.trim() : ''; });
  ok(!!(await C.page.$('#t-vis-futura')) && focoAviso === 'Voltar', 'R14: o formulário avisa que a visita ainda não aconteceu e o foco fica em «Voltar» (não em «Confirmar»)', focoAviso);
  await C.page.keyboard.press('Enter'); await espera(400);
  ok((await dadosDe(P1)).dados.estado === 'visita_marcada' && !(await C.page.$('#sheetBody .tform')), 'R14: Enter, Enter já não dá por feita uma visita que ainda não aconteceu', (await dadosDe(P1)).dados.estado);
  // R15. Em execução sem obra marcada nem relatório: o botão principal é «Marcar a instalação» (o que a linha do que falta pede).
  await poe({ k: 'em_execucao', extra: ORC }); await abrePedido(C.page);
  m = await mede(C.page);
  ok(!!m.principal && m.principal.txt === 'Marcar a instalação' && m.principal.vis && m.cheios.length === 1, 'R15: em execução sem obra marcada, o botão principal (único cheio) é «Marcar a instalação»', [m.principal, m.cheios]);
  ok((await C.page.$$('#sheet button:text-is("Marcar a instalação")')).length === 1, 'R15: «Marcar a instalação» aparece uma vez só (o do bloco da agenda saiu)');
  ok((await itensMais(C.page)).includes('Instalação feita: RI assinado') && m.botoes.length <= 8, 'R15: «Instalação feita: RI assinado» continua no menu «Mais», e os botões à vista não passam de 8', m.botoes);
  await C.page.click('#btnPrincipal');
  ok(await C.page.waitForSelector('#sheetBody .bloco-agenda .ag-acao', { timeout: 6000 }).then(() => true, () => false), 'R15: e abre as horas livres para a obra');
  await C.page.keyboard.press('Escape'); await espera(200);
  // R1 (continuação). Recarregar a página com o pedido no endereço: o foco fica no botão principal.
  await poe(ESTADOS[3]);
  await C.page.evaluate((x) => { location.hash = '#p/' + x; }, P1);
  await C.page.reload();
  await C.page.waitForSelector('#sheetWrap:not([hidden]) .est-barra', { timeout: 10000 }).catch(() => {});
  await C.page.waitForLoadState('networkidle').catch(() => {});
  await espera(1500);
  ok(await ativo(C.page) === 'btnPrincipal', 'R1: depois de recarregar a página com o pedido aberto, o foco está no botão principal', await ativo(C.page));
  ok(C.ctx.erros.length === 0, 'chefe: sem erros de JavaScript', C.ctx.erros);
  await C.ctx.close();

  // ---------- 7. Técnico: a mesma barra, o passo dele, sem dinheiro; «Com o escritório» quando o passo não é dele ----------
  const T = await entrar(CONTAS.tecnico);
  for (const e of ESTADOS) {
    await poe(e); await abrePedido(T.page);
    const t = await mede(T.page);
    if (CAPTURAS && ['orcamento_por_fazer', 'por_faturar', 'visita_marcada'].includes(e.k)) await T.page.screenshot({ path: `${CAPTURAS}/tecnico-${e.k}.png` });
    const N = `7 técnico, ${e.l}`;
    const linha = t.barra ? t.barra.passos.filter((p) => !p.fim).map((p) => p.txt.replace(/\s*\(em pausa\)$/, '')) : [];
    ok(linha.join('|') === PERCURSO.join('|') && !!t.barra && t.barra.vis, `${N}: vê a mesma barra de estados`, linha);
    if (e.tecnico) ok(!!t.principal && t.principal.txt.replace(/\s*↵$/, '') === e.tecnico && t.principal.vis && t.cheios.length === 1, `${N}: o botão principal é «${e.tecnico}», o único cheio, dentro da janela`, [t.principal, t.cheios]);
    else ok(!t.principal && t.cheios.length === 0 && !!t.falta && e.esperaTec.test(t.falta.txt), `${N}: sem botão cheio; lê-se de quem se espera (${e.esperaTec})`, [t.principal, t.cheios, t.falta]);
    ok(!/€|\bEUR\b/.test(t.texto), `${N}: sem euros na ficha`, (t.texto.match(/.{0,30}€.{0,10}/) || [])[0]);
    const mais = await itensMais(T.page);
    if (e.maisTec) ok(mais.includes(e.maisTec), `${N}: «${e.maisTec}» continua no menu «Mais»`, mais);
    const tudo = (t.barra ? t.barra.passos.filter((p) => p.botao).map((p) => p.txt) : []).concat(mais, t.botoes);
    ok(!tudo.some((x) => /Orçamento enviado|Fazer orçamento sem visita|Fatura emitida|Pagamento recebido|Lembrei o pagamento/.test(x)), `${N}: sem transições de orçamento, fatura ou pagamento (barra, botões e menu «Mais»)`, tudo);
    const proib = t.barra ? t.barra.passos.filter((p) => p.botao && ((e.k === 'por_faturar' && p.k === 'faturado') || (e.k === 'orcamento_por_fazer' && p.k === 'espera_cliente' && false))) : [];
    ok(proib.length === 0, `${N}: não se carrega em «Faturado» a partir de «Por faturar»`, proib);
    // O técnico tem um cartão a mais («Pedir orçamento», decisão do dono de 06/12/2026): 9 no pior estado (eram 13).
    ok(t.botoes.length <= 9, `${N}: no máximo 9 botões à vista ao abrir (${t.botoes.length})`, t.botoes);
  }
  // O que é do técnico continua a ser do técnico: o passo da visita grava.
  await poe(ESTADOS[2]); await abrePedido(T.page);
  await T.page.keyboard.press('Enter');
  await T.page.waitForSelector('#sheetBody .tform #t-ok', { timeout: 3000 }).catch(() => {});
  await espera(150);
  await T.page.keyboard.press('Enter');
  ok(await ateQue(async () => (await dadosDe(P1)).dados.estado === 'orcamento_por_fazer', 5000), '7 técnico: «Visita feita: fazer orçamento» grava pelo teclado (Enter, Enter)', (await dadosDe(P1)).dados.estado);
  // R3. Técnico em «Orçamento por fazer» (o passo é do escritório): nenhum «Passar já» solto, o foco não fica num botão
  // que muda o estado, e um Enter não manda o pedido para trás.
  await poe(ESTADOS[3]); await abrePedido(T.page);
  const focoT = await T.page.evaluate(() => { const a = document.activeElement; return { ja: !!(a && a.hasAttribute && a.hasAttribute('data-ja')), mais: !!(a && a.closest && a.closest('#sheetAcoes')) }; });
  ok(!(await T.page.$('#sheetBody .passo-bar [data-ja]')) && !focoT.ja && focoT.mais, 'R3 técnico, Orçamento por fazer: sem «Passar já» solto ao lado de «Com o escritório»; o foco fica no menu «Mais»', focoT);
  const vT = (await dadosDe(P1)).versao;
  await T.page.keyboard.press('Enter'); await espera(600);
  ok((await dadosDe(P1)).dados.estado === 'orcamento_por_fazer' && (await dadosDe(P1)).versao === vT, 'R3 técnico: um Enter ao abrir a ficha não muda o estado do pedido', [(await dadosDe(P1)).dados.estado, (await dadosDe(P1)).versao - vT]);
  ok((await T.page.$$eval('.pop [role=menuitem]', (xs) => xs.map((x) => x.innerText.trim()))).includes('Precisa de ir ao local'), 'R3 técnico: «Precisa de ir ao local» continua no menu «Mais» (com o formulário de sempre)');
  await T.page.keyboard.press('Escape'); await espera(100);
  // R15 técnico: em execução sem obra marcada, «Marcar a instalação»; sem euros.
  await poe({ k: 'em_execucao', extra: ORC }); await abrePedido(T.page);
  const tx = await mede(T.page);
  ok(!!tx.principal && tx.principal.txt === 'Marcar a instalação' && tx.cheios.length === 1 && !/€/.test(tx.texto), 'R15 técnico: em execução sem obra marcada, o botão principal é «Marcar a instalação», sem euros', [tx.principal, tx.cheios]);
  ok(T.ctx.erros.length === 0, 'técnico: sem erros de JavaScript', T.ctx.erros);
  await T.ctx.close();

  // ---------- Tablet (1024x768, dedo) e telemóvel (390x844) ----------
  for (const [nome, disp] of [['tablet', { largura: 1024, altura: 768, tatil: true }], ['telemóvel', { largura: 390, altura: 844, tatil: true }]]) {
    const A = await entrar(CONTAS.escritorio, disp);
    for (const e of ESTADOS) {
      await poe(e); await abrePedido(A.page);
      const a = await mede(A.page);
      if (CAPTURAS && ['novo', 'orcamento_por_fazer', 'espera_cliente', 'faturado'].includes(e.k)) await A.page.screenshot({ path: `${CAPTURAS}/${nome === 'tablet' ? 'tablet' : 'telemovel'}-${e.k}.png` });
      const N = `${nome}, ${e.l}`;
      ok(!!a.barra && a.barra.vis && !a.barra.transborda && a.pagina <= a.janela[0], `${N}: a barra de estados está à vista e cabe, sem deslizar para o lado`, a.barra && [a.barra.y, a.barra.alt, a.pagina]);
      // No telemóvel e no tablet deitado (a ficha é um painel estreito ao lado da lista) a barra encolhe.
      const n = PERCURSO.indexOf(e.k === 'espera_fornecedor' ? 'Em execução' : e.l) + 1;
      ok(!!a.barra && a.barra.curta.includes(e.k === 'espera_fornecedor' ? 'Em execução' : e.l) && a.barra.curta.includes(`passo ${n} de ${PERCURSO.length}`) && a.barra.alt <= 64, `${N}: a barra encolhe para o estado atual e «passo ${n} de ${PERCURSO.length}»`, a.barra && [a.barra.curta, a.barra.alt]);
      if (e.principal) ok(!!a.principal && a.principal.vis && a.principal.cheio && a.principal.alt >= 44 && a.cheios.length === 1, `${N}: o botão principal («${e.principal}») é o único cheio, está dentro da janela e tem 44 px ou mais`, [a.principal, a.cheios, a.janela]);
      else ok(!a.principal && a.cheios.length === 0 && !!a.falta && e.espera.test(a.falta.txt), `${N}: sem botão cheio; lê-se de quem se espera`, [a.principal, a.cheios, a.falta]);
      ok(!!a.falta && a.falta.vis, `${N}: a linha do que falta está à vista`, a.falta);
    }
    // O menu «Mais» abre com o dedo e o passo grava-se como sempre.
    await poe(ESTADOS[2]); await abrePedido(A.page);
    const alvo = await A.page.$eval('#sheetAcoes .mais-b', (x) => { const q = x.getBoundingClientRect(); return Math.min(q.width, q.height); }).catch(() => 0);
    ok(alvo >= 44, `${nome}: o menu «Mais» tem um alvo de toque de 44 px`, alvo);
    await A.page.tap('#btnPrincipal').catch(() => {});
    await A.page.waitForSelector('#sheetBody .tform', { timeout: 3000 }).catch(() => {});
    await espera(200);
    await A.page.evaluate(() => { const b = [...document.querySelectorAll('#sheetBody .tform button')].filter((x) => x.offsetParent !== null).find((x) => /^Confirmar$/.test(x.textContent.trim())); if (b) b.click(); });
    ok(await ateQue(async () => (await dadosDe(P1)).dados.estado === 'orcamento_por_fazer', 5000), `${nome}: tocar no botão principal e em «Confirmar» grava o passo`, (await dadosDe(P1)).dados.estado);
    ok(A.ctx.erros.length === 0, `${nome}: sem erros de JavaScript`, A.ctx.erros);
    await A.ctx.close();
  }
  // R11. Telemóvel deitado (844x390): o cabeçalho da ficha não fica colado (sobrava um terço do ecrã para o conteúdo).
  {
    const A = await entrar(CONTAS.escritorio, { largura: 844, altura: 390, tatil: true });
    await poe(ESTADOS[0]); await abrePedido(A.page);
    const d = await A.page.evaluate(() => { const s = document.getElementById('sheet'); s.scrollTop = 300; const q = s.getBoundingClientRect(), cab = s.querySelector('.sheet-h').getBoundingClientRect(), t = s.querySelector('.ficha-topo').getBoundingClientRect();
      return { disp: document.documentElement.getAttribute('data-disp'), livre: Math.round(Math.min(q.bottom, window.innerHeight) - Math.max(cab.bottom, Math.min(t.bottom, q.bottom))), topo: [Math.round(t.top), Math.round(t.bottom)], cab: Math.round(cab.bottom), desliza: s.scrollTop }; });
    ok(d.desliza >= 250 && d.livre >= 240, `R11 telemóvel deitado: com a ficha deslizada sobram ${d.livre} px para o conteúdo (240 ou mais)`, d);
    const a0 = await (async () => { await A.page.evaluate(() => { document.getElementById('sheet').scrollTop = 0; }); await espera(100); return mede(A.page); })();
    ok(!!a0.barra && a0.barra.vis && !!a0.principal && a0.principal.alt >= 44, 'R11 telemóvel deitado: ao abrir, a barra e o botão principal estão lá (44 px)', [a0.barra && a0.barra.y, a0.principal]);
    ok(A.ctx.erros.length === 0, 'telemóvel deitado: sem erros de JavaScript', A.ctx.erros);
    await A.ctx.close();
  }
  // R12. Tablet ao alto (768x1024): a barra fica inteira e os estados que se carregam têm 44 px de altura.
  {
    const A = await entrar(CONTAS.tecnico, { largura: 768, altura: 1024, tatil: true });
    await poe(ESTADOS[2]); await abrePedido(A.page);
    const alt = await A.page.$$eval('.est-barra button.est-p', (xs) => xs.filter((x) => x.offsetParent !== null).map((x) => Math.round(x.getBoundingClientRect().height)));
    ok(alt.length >= 3 && alt.every((x) => x >= 44), 'R12 tablet ao alto: os estados da barra que se carregam têm 44 px ou mais de altura', alt);
    const a = await mede(A.page);
    ok(!!a.barra && a.barra.vis && !a.barra.transborda && a.pagina <= a.janela[0] && !!a.principal && a.principal.vis, 'R12 tablet ao alto: a barra cabe e o botão principal está dentro da janela', [a.barra && a.barra.alt, a.principal]);
    ok(A.ctx.erros.length === 0, 'tablet ao alto: sem erros de JavaScript', A.ctx.erros);
    await A.ctx.close();
  }
  if (CAPTURAS) fs.writeFileSync(`${CAPTURAS}/medidas.json`, JSON.stringify(Object.fromEntries(Object.entries(medidas).map(([k, v]) => [k, { botoes: v.botoes, ligacoes: v.ligacoes, principal: v.principal, falta: v.falta }])), null, 1));
  await fim();
} catch (e) { await rebentou(e); }
