/* Registo: a folha de obra e o relatório começam na visita, e o ecrã «Hoje» do técnico (tarefa 4.2).
   Postgres local com os SQL de produção e dados inventados (website/tests/registo/), stub do Supabase, Chromium.
   - Hoje do técnico (iPhone e iPad): só as marcações dele de hoje, por ordem de hora, em cartões grandes com a hora, o
     cliente, a morada (ligação para o mapa), o telefone (ligação para ligar), o tipo e o estado; amanhã numa secção dobrada;
     as marcações de outro técnico não aparecem; alvos de 44 px ou mais e texto com contraste alto.
   - «Começar» abre o documento certo já preenchido e ligado à marcação: ao técnico, sempre o relatório de intervenção
     (cliente, morada, técnico, dia e a hora da marcação em «Das»), também numa instalação, e «Folha de obra» abre a folha
     só para ler (decisão do dono de 06/12/2026); fica gravado no pedido com a marcação. Ao escritório, «Folha de obra»
     abre a folha (cliente, morada, executante, data de execução e a marcação nas observações), gravada ao «Guardar».
   - A segunda vez o botão diz «Continuar» e abre o mesmo documento (não cria outro); a marcação mostra «Em curso».
   - «Cheguei» escreve a hora de chegada no histórico do pedido e a marcação passa a «Em curso».
   - «Fechar o trabalho» (só no cartão já «Em curso») abre o fluxo que já existia e, ao guardar, a marcação fica «Feita».
   - Sem rede: «Começar» abre o relatório preenchido, fica na fila do aparelho e grava quando a rede volta.
   - Na agenda: o detalhe da marcação e a lista do dia têm «Começar» ou «Continuar» (o técnico); o escritório tem a folha
     de obra como ação principal e começa o relatório de uma visita de outro técnico em «⋯», com esse técnico.
   - Chegada depois do fim da marcação: «às» é «Das» mais a duração da marcação (até às 23:59) e «Preencher horas» aceita.
   - Sem travessões, sem erros de JavaScript.
   Uso: node website/tests/registo-hoje-tecnico.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const IPHONE = { largura: 390, altura: 844, tatil: true };
const IPAD = { largura: 820, altura: 1180, tatil: true };
const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const segunda = (iso) => soma(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7));
const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const pedido = async (id) => (await bd.json(`select dados from public.pedidos where id = '${id}'`))[0].dados;
const marcEstado = async (id) => (await bd.sql(`select estado from public.marcacoes where id = ${id}`)).trim();
const HA = (dia, hh) => `public.ag_hora('${dia}', '${hh}')`;

async function entrar(conta, disp = {}) {
  const ctx = await aparelho({ ...disp, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  const page = await abre(ctx);
  page.on('dialog', (d) => d.accept());
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
const cartoes = (page) => page.$$eval('#hjFila .td-hoje .td-c', (cs) => cs.map((c) => ({
  id: c.dataset.marc, t: c.innerText.replace(/\s+/g, ' '), hora: (c.querySelector('.td-hora') || {}).textContent || '',
  est: (c.querySelector('.td-est') || {}).textContent || '', bts: [...c.querySelectorAll('.td-b button, .td-b a')].map((b) => b.textContent.trim()),
})));
const cartao = (page, cliente) => page.locator('#hjFila .td-hoje .td-c', { hasText: cliente });
async function hoje(page) {
  await page.evaluate(() => { location.hash = '#hoje'; });
  await page.waitForSelector('#hjFila .td-hoje .td-c', { timeout: 10000 });
  await espera(300);
}
const reler = async (page) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await espera(900); };
const fechaRI = async (page) => { await page.evaluate(() => { if (!document.getElementById('riWrap').hidden) document.getElementById('riFechar').click(); }); await espera(250); };
const fechaFolha = async (page) => { await page.evaluate(() => { if (!document.getElementById('folhaWrap').hidden) document.getElementById('folhaFechar').click(); }); await espera(250); };

// Alvos de toque e contraste de tudo o que se lê ou toca nos cartões.
const medir = (page) => page.evaluate(() => {
  const rgb = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const p = m[1].split(',').map((x) => parseFloat(x)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const fundo = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c && c.a > 0.5) return c; } return { r: 255, g: 255, b: 255 }; };
  const contraste = (el) => { const a = lum(rgb(getComputedStyle(el).color)), b = lum(fundo(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const cs = [...document.querySelectorAll('#hjFila .td-hoje .td-c')];
  const alvos = [], textos = [];
  cs.forEach((c) => {
    c.querySelectorAll('button, a').forEach((b) => { const r = b.getBoundingClientRect(); if (r.width) alvos.push({ t: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) }); });
    c.querySelectorAll('*').forEach((e) => { if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) textos.push({ t: e.textContent.trim().slice(0, 30), k: Math.round(contraste(e) * 10) / 10, px: parseFloat(getComputedStyle(e).fontSize) }); });
  });
  const cli = cs.map((c) => { const e = c.querySelector('.td-cli'); return e ? { k: contraste(e), px: parseFloat(getComputedStyle(e).fontSize) } : null; });
  return { alvos, textos, cli, largura: document.documentElement.scrollWidth, janela: window.innerWidth };
});

try {
  await prepara('registo-hoje-tecnico');
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":159,"ultimaFolhaAno":${ANO}}')`);
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  const OUTRO = (await bd.sql(`insert into public.tecnicos (nome, cor, telefone, email, zonas) values ('Técnico Outro Fictício', '#9C5224', '900 000 019', 'outro-tecnico@registo-teste.invalid', '{}') returning id`)).trim().split('\n')[0];
  const HOJE = hojeLx(), DM = HOJE.slice(8, 10) + '/' + HOJE.slice(5, 7);
  // «Amanhã» é o dia útil seguinte (a sexta mostra a segunda), pela mesma regra da agenda (ag_util), seja que dia for hoje.
  const AMANHA = (await bd.sql(`select to_char(d, 'YYYY-MM-DD') from generate_series('${HOJE}'::date + 1, '${HOJE}'::date + 20, interval '1 day') d
    where public.ag_util(d::date, public.ag_cfg()) order by d limit 1`)).trim();
  const poeEstado = (p, estado, extra = {}) => bd.sql(`update public.pedidos set dados = dados || '${JSON.stringify({ estado, ...extra })}'::jsonb where id = '${p}'`);
  const marca = async (p, tipo, tecs, ini, fimM) => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${p}', '${tipo}', array[${tecs.map((t) => `'${t}'`).join(',')}]::uuid[], ${ini}, ${fimM}, 'marcada', 'escritorio') returning id`)).trim().split('\n')[0]);
  const P1 = PED(1), P2 = PED(2), P3 = PED(3), P4 = PED(4), P5 = PED(5);
  await poeEstado(P1, 'visita_marcada', { dataVisita: HOJE, horaVisita: '09:00' });
  await poeEstado(P2, 'visita_marcada', { dataVisita: HOJE, horaVisita: '15:00' });
  await poeEstado(P3, 'visita_marcada', { dataVisita: HOJE, horaVisita: '11:00' });
  // Fora de ordem de propósito: a lista ordena pela hora.
  const mRep = await marca(P2, 'reparacao', [TEC], HA(HOJE, '15:00'), HA(HOJE, '16:30'));
  const mObra = await marca(P4, 'instalacao', [TEC], HA(HOJE, '08:00'), HA(HOJE, '17:00'));
  const mVis = await marca(P1, 'visita', [TEC], HA(HOJE, '09:00'), HA(HOJE, '10:00'));
  const mOutro = await marca(P3, 'visita', [OUTRO], HA(HOJE, '11:00'), HA(HOJE, '12:00'));
  const mAmanha = await marca(P5, 'manutencao', [TEC], HA(AMANHA, '10:00'), HA(AMANHA, '11:00'));
  // Para o escritório na agenda (secção 9): uma visita do outro técnico num dia útil, que a semana da grelha mostra.
  const mOutro2 = await marca(P3, 'visita', [OUTRO], HA(AMANHA, '14:00'), HA(AMANHA, '15:00'));
  // Para o escritório na agenda (secção 9): uma instalação do outro técnico, que começa pela folha de obra.
  const mObraE = await marca(PED(6), 'instalacao', [OUTRO], HA(AMANHA, '16:00'), HA(AMANHA, '17:00'));

  // ---------- 1. Hoje do técnico, no iPhone ----------
  const T = await entrar(CONTAS.tecnico, IPHONE);
  await hoje(T.page);
  let cs = await cartoes(T.page);
  ok(cs.length === 3, '1: o técnico vê as suas três marcações de hoje (nem a do outro técnico, nem a de amanhã)', cs.map((c) => c.t));
  ok(cs.map((c) => c.id).join(',') === [mObra, mVis, mRep].join(','), '1: por ordem de hora (08:00, 09:00, 15:00)', cs.map((c) => c.hora));
  ok(!cs.some((c) => /Gama/.test(c.t)), '1: a visita do outro técnico não aparece');
  ok(/09:00/.test(cs[1].hora) && /15:00/.test(cs[2].hora), '1: cada cartão diz a hora', cs.map((c) => c.hora));
  ok(/Cliente Fictício Beta/.test(cs[2].t) && /Reparação/.test(cs[2].t) && /Marcada/.test(cs[2].est), '1: o cartão tem o cliente, o tipo e o estado', cs[2]);
  ok(/Instalação|Obra/.test(cs[0].t) && /Condomínio Fictício Delta/.test(cs[0].t), '1: a obra também aparece, com o cliente', cs[0]);
  const lig = await cartao(T.page, 'Cliente Fictício Beta').evaluate((c) => ({
    mapa: (c.querySelector('a.td-mapa') || {}).href || '', tel: (c.querySelector('a.td-tel') || {}).href || '',
    mapaTxt: (c.querySelector('a.td-mapa') || {}).textContent || '', telTxt: (c.querySelector('a.td-tel') || {}).textContent || '' }));
  ok(/google\.com\/maps/.test(lig.mapa) && /Rua%20Inventada%202/.test(lig.mapa) && /Rua Inventada 2/.test(lig.mapaTxt), '1: a morada é uma ligação para o mapa', lig);
  ok(lig.tel === 'tel:+351900000002' && /900 000 002/.test(lig.telTxt), '1: o telefone é uma ligação para ligar', lig);
  ok(cs.every((c) => c.bts.includes('Começar') && c.bts.includes('Cheguei')), '1: cada cartão tem «Começar» e «Cheguei»', cs.map((c) => c.bts));
  // «Fechar o trabalho» só depois de o técnico chegar ou começar, ou acabada a hora da marcação (a mesma regra da ficha;
  // pedido do dono, 06/12/2026): num cartão por começar cuja hora ainda não acabou, não aparece; num «Em curso», sim.
  // O relógio é o real: a hora de fim de cada cartão compara-se com a hora de Lisboa agora.
  const agoraLx = new Date().toLocaleTimeString('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hour12: false });
  const acabou = (c) => { const m = /até (\d{2}:\d{2})/.exec(c.t); return !!m && m[1] <= agoraLx; };
  ok(cs.every((c) => (/Em curso/.test(c.est) || acabou(c)) ? c.bts.includes('Fechar o trabalho') : !c.bts.includes('Fechar o trabalho')),
    '1: e «Fechar o trabalho» só nos cartões já «Em curso» ou com a hora acabada (visita marcada ou em execução)', [agoraLx, cs.map((c) => [c.est, c.t.match(/até \d{2}:\d{2}/), c.bts])]);
  // Amanhã: dobrado.
  const am = await T.page.evaluate(() => { const d = document.querySelector('#hjFila details.td-amanha'); return d ? { aberto: d.open, t: d.innerText.replace(/\s+/g, ' '), n: d.querySelectorAll('.td-c').length } : null; });
  // A data certa, e com o ano quando já é do ano seguinte («seg 04/01/2027», visto a 31/12/2026).
  const dataAm = `${AMANHA.slice(8)}/${AMANHA.slice(5, 7)}${AMANHA.slice(0, 4) === HOJE.slice(0, 4) ? '' : '/' + AMANHA.slice(0, 4)}`;
  ok(am && !am.aberto && (AMANHA === soma(HOJE, 1) ? /^Amanhã \(1\)/ : new RegExp(`^Próximo dia útil, \\S+ ${dataAm} \\(1\\)`)).test(am.t) && am.n === 1, '1: amanhã (o dia útil seguinte) numa secção dobrada, com a marcação desse dia', am);
  if (am) {
    await T.page.click('#hjFila details.td-amanha > summary');
    const amT = await T.page.$eval('#hjFila details.td-amanha', (d) => d.open && d.innerText.replace(/\s+/g, ' '));
    ok(/Empresa Fictícia Épsilon/.test(amT || '') && /10:00/.test(amT || ''), '1: abrir «Amanhã» mostra o cliente e a hora', amT);
  }
  // Tamanhos e contraste.
  let md = await medir(T.page);
  ok(md.alvos.length >= 12 && md.alvos.every((a) => a.h >= 44 && a.w >= 44), '1: iPhone, todos os alvos dos cartões têm 44 px ou mais', md.alvos.filter((a) => a.h < 44 || a.w < 44));
  ok(md.textos.every((x) => x.k >= 4.5), '1: iPhone, todo o texto dos cartões tem contraste de 4,5:1 ou mais', md.textos.filter((x) => x.k < 4.5));
  ok(md.cli.every((c) => c && c.k >= 7 && c.px >= 18), '1: o nome do cliente é grande e com contraste de 7:1 ou mais (ao sol)', md.cli);
  ok(md.largura <= md.janela, '1: iPhone, sem barra horizontal', md);
  ok(!/[\u2014\u2013]/.test(await T.page.$eval('#hjFila', (x) => x.innerText)), '1: sem travessões');

  // ---------- 2. Começar numa reparação: o relatório de intervenção, preenchido e ligado ----------
  // No telemóvel, «Começar» abre o registo rápido mesmo sem «Cheguei» (28/12/2026): daqui passa-se ao relatório completo.
  const completo = async () => { await T.page.waitForSelector('#riWrap:not([hidden]) #tmFeito', { timeout: 6000 }); await espera(500); await T.page.click('#tmModo'); await T.page.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 }); };
  const minLx = () => { const [a, b] = new Date().toLocaleTimeString('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hour12: false }).split(':').map(Number); return a * 60 + b; };
  const comecou = minLx();
  await cartao(T.page, 'Cliente Fictício Beta').locator('.td-b button:has-text("Começar")').click();
  await completo();
  await espera(300);
  const riEcra = await T.page.evaluate(() => {
    const v = (l) => { const e = document.querySelector(`#riPg input[aria-label="${l}"]`); return e ? e.value : null; };
    return { cliente: v('Cliente'), morada: v('Morada'), das: (document.getElementById('riIni') || {}).value, as: (document.getElementById('riFim') || {}).value };
  });
  ok(riEcra.cliente === 'Cliente Fictício Beta' && /Rua Inventada 2/.test(riEcra.morada || ''), '2: «Começar» numa reparação abre o relatório com o cliente e a morada', riEcra);
  // «Das» é a hora da marcação; quem começa perto dela sem ter tocado em «Cheguei» começa à hora de agora (o relógio é o real).
  const dasMin = Number(riEcra.das.slice(0, 2)) * 60 + Number(riEcra.das.slice(3)), perto = comecou >= 780 && comecou <= 930;
  ok((riEcra.das === '15:00' && !(comecou >= 785 && comecou <= 925)) || (perto && Math.abs(dasMin - comecou) <= 6), '2: a hora da marcação (ou a de agora, perto dela) vem em «Das»', [riEcra, comecou]);
  ok(riEcra.as === '', '2: e «às» fica por preencher no próprio dia (a hora marcada ainda não é a hora a que se saiu)', riEcra);
  const d2 = await ateQue(async () => { const d = await pedido(P2); return (d.ris || []).length ? d : null; }, 8000);
  const ri2 = d2 && d2.ris[0];
  ok(ri2 && Number(ri2.marcacao) === mRep, '2: o relatório fica gravado no pedido, ligado à marcação', ri2 && ri2.marcacao);
  ok(ri2 && ri2.dataInicio === HOJE && ri2.tecResp === 'Técnico Teste' && ri2.cliente === 'Cliente Fictício Beta' && /Rua Inventada 2/.test(ri2.morada) && /Pedido de teste n\.º 2/.test(ri2.descricao),
    '2: com o dia, o técnico, o cliente, a morada e o pedido', ri2 && { d: ri2.dataInicio, t: ri2.tecResp, c: ri2.cliente, m: ri2.morada, x: ri2.descricao });
  ok(d2 && /Relatório de intervenção de .* aberto/.test(d2.historico.slice(-1)[0].texto), '2: o histórico diz que o relatório foi aberto', d2 && d2.historico.slice(-1)[0]);
  await fechaRI(T.page);
  await ateQue(async () => (await cartao(T.page, 'Cliente Fictício Beta').innerText()).includes('Continuar'), 5000);
  let tB = await cartao(T.page, 'Cliente Fictício Beta').innerText();
  ok(/Continuar/.test(tB) && !/Começar/.test(tB), '2: depois de começar, o botão diz «Continuar»', tB);
  ok(/Em curso/.test(await cartao(T.page, 'Cliente Fictício Beta').locator('.td-est').innerText()), '2: e a marcação mostra «Em curso»', tB);
  await cartao(T.page, 'Cliente Fictício Beta').locator('.td-b button:has-text("Continuar")').click();
  await T.page.waitForSelector('#riWrap:not([hidden])', { timeout: 6000 }); await espera(300);
  ok(/Guardado/.test(await T.page.$eval('#riBarEstado', (x) => x.textContent)), '2: «Continuar» abre o relatório já guardado', await T.page.$eval('#riBarEstado', (x) => x.textContent));
  await fechaRI(T.page);
  ok(((await pedido(P2)).ris || []).length === 1, '2: «Continuar» não cria outro relatório');

  // ---------- 3. Começar numa instalação: o técnico preenche o relatório; a folha de obra só para ler ----------
  // Decisão do dono de 06/12/2026: o técnico preenche só o RI. Numa instalação «Começar» abre o relatório (antes abria a
  // folha de obra, que agora o escritório prepara; ver a secção 9) e «Folha de obra» abre a folha para ler.
  const riAntes3 = ((await pedido(P4)).ris || []).length;
  await cartao(T.page, 'Condomínio Fictício Delta').locator('.td-b button:has-text("Começar")').click();
  await completo();
  const d3 = await ateQue(async () => { const d = await pedido(P4); return (d.ris || []).length > riAntes3 ? d : null; }, 8000);
  const r3 = d3 && d3.ris[d3.ris.length - 1];
  ok(r3 && Number(r3.marcacao) === mObra, '3: «Começar» numa instalação abre o relatório de intervenção, gravado e ligado à marcação', r3 && r3.marcacao);
  ok(r3 && r3.cliente === 'Condomínio Fictício Delta' && /Rua Inventada 4/.test(r3.morada || '') && r3.tecResp === 'Técnico Teste',
    '3: com o cliente, a morada e o técnico', r3 && { c: r3.cliente, m: r3.morada, t: r3.tecResp });
  ok(!d3 || !d3.folha, '3: e não cria a folha de obra', d3 && d3.folha);
  await fechaRI(T.page);
  await ateQue(async () => (await cartao(T.page, 'Condomínio Fictício Delta').innerText()).includes('Continuar'), 5000);
  ok(/Continuar/.test(await cartao(T.page, 'Condomínio Fictício Delta').innerText()), '3: a segunda vez diz «Continuar»');
  await cartao(T.page, 'Condomínio Fictício Delta').locator('.td-b button:has-text("Continuar")').click();
  await T.page.waitForSelector('#riWrap:not([hidden])', { timeout: 6000 }); await espera(300);
  const ver3 = (await bd.json(`select versao from public.pedidos where id = '${P4}'`))[0].versao;
  await fechaRI(T.page);
  await espera(400);
  ok((await bd.json(`select versao from public.pedidos where id = '${P4}'`))[0].versao === ver3 && (await pedido(P4)).ris.length === riAntes3 + 1, '3: «Continuar» abre o mesmo relatório sem gravar outro');
  await cartao(T.page, 'Condomínio Fictício Delta').locator('.td-b button:has-text("Folha de obra")').click();
  await T.page.waitForSelector('#folhaWrap:not([hidden]) #folha', { timeout: 6000 });
  await espera(300);
  const f3 = await T.page.evaluate(() => ({ editaveis: [...document.querySelectorAll('#folha input, #folha select, #folha textarea')].filter((e) => !e.disabled && !e.readOnly).length,
    guardar: !document.getElementById('folhaGuardar').hidden, txt: document.getElementById('folhaWrap').textContent }));
  ok(f3.editaveis === 0 && !f3.guardar && !f3.txt.includes('€'), '3: «Folha de obra» no cartão abre a folha só para ler, sem preços', f3.editaveis);
  await fechaFolha(T.page);
  await espera(300);
  ok(!(await pedido(P4)).folha && (await bd.json(`select versao from public.pedidos where id = '${P4}'`))[0].versao === ver3, '3: ler a folha não grava nada');

  // ---------- 4. Cheguei ----------
  const antes4 = (await pedido(P1)).historico.length;
  await cartao(T.page, 'Cliente Fictício Alfa').locator('.td-b button:has-text("Cheguei")').click();
  const d4 = await ateQue(async () => { const d = await pedido(P1); return d.historico.length > antes4 ? d : null; }, 6000);
  const n4 = d4 && d4.historico.slice(-1)[0].texto;
  ok(/^Cheguei ao cliente às \d{2}:\d{2}/.test(n4 || '') && new RegExp(`${DM} às 09:00`).test(n4 || ''), '4: «Cheguei» escreve a hora de chegada no histórico do pedido', n4);
  ok(d4 && d4.chegadas && d4.chegadas[mVis], '4: e guarda a hora no pedido, com a marcação', d4 && d4.chegadas);
  ok(d4 && d4.estado === 'visita_marcada', '4: o estado do pedido não muda', d4 && d4.estado);
  await ateQue(async () => /Chegou/.test(await cartao(T.page, 'Cliente Fictício Alfa').innerText()), 5000);
  const tA = await cartao(T.page, 'Cliente Fictício Alfa').innerText();
  ok(/Chegou às \d{2}:\d{2}/.test(tA) && /Em curso/.test(tA), '4: o cartão diz a hora de chegada e «Em curso»', tA);

  // ---------- 5. Sem rede: começar a visita ----------
  await T.ctx.setOffline(true);
  await cartao(T.page, 'Cliente Fictício Alfa').locator('.td-b button:has-text("Começar")').click();
  await T.page.waitForSelector('#riWrap:not([hidden])');
  if(await T.page.isVisible('#tmVisita')){
    ok(!!await T.page.inputValue('#tmIni-texto'),'5: a hora de chegada aparece também no registo rápido sem rede');
    await T.page.click('#tmModo');
  }
  await T.page.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  await espera(400);
  const ri5 = await T.page.evaluate(() => { const v = (l) => { const e = document.querySelector(`#riPg input[aria-label="${l}"]`); return e ? e.value : null; }; return { cliente: v('Cliente'), das: (document.getElementById('riIni') || {}).value }; });
  ok(ri5.cliente === 'Cliente Fictício Alfa', '5: sem rede, «Começar» abre o relatório preenchido', ri5);
  ok(/^\d{2}:\d{2}$/.test(ri5.das || ''), '5: com a hora em «Das»', ri5);
  await fechaRI(T.page);
  ok(/Continuar/.test(await cartao(T.page, 'Cliente Fictício Alfa').innerText()), '5: sem rede, o cartão já diz «Continuar» (fica na fila do aparelho)');
  ok(!((await pedido(P1)).ris || []).length, '5: e nada chegou ainda à base de dados');
  await T.ctx.setOffline(false);
  await reler(T.page);
  const d5 = await ateQue(async () => { const d = await pedido(P1); return (d.ris || []).length ? d : null; }, 15000);
  ok(d5 && Number(d5.ris[0].marcacao) === mVis, '5: com a rede de volta, o relatório grava-se ligado à marcação', d5 && d5.ris);

  // ---------- 6. Fechar o trabalho a partir do cartão ----------
  await hoje(T.page);
  await cartao(T.page, 'Cliente Fictício Beta').locator('.td-b button:has-text("Fechar o trabalho")').click();
  const abriu6 = await T.page.waitForSelector('#fcForm', { timeout: 6000 }).then(() => true, () => false);
  ok(abriu6, '6: «Fechar o trabalho» abre o fluxo que já existia');
  if (abriu6) {
    await formularioPronto(T.page, '#fc-feito');
    await T.page.fill('#fc-feito', 'Reparação de teste feita');
    await T.page.fill('#fc-ini', ''); await T.page.fill('#fc-fim', '');
    await T.page.check('input[name="fc-estado"][value="concluido"]');
    {
      const p = T.page;
      await p.click('#t-ok');
      ok(await p.isVisible('#fc-ass') && /assinatura do técnico/.test(await p.innerText('#t-err')), 'Fecho concluído exige assinatura do técnico');
      await p.locator('#fc-ass').scrollIntoViewIfNeeded(); await espera(200);
      const b=await p.locator('#fc-ass').boundingBox();
      await p.mouse.move(b.x+10,b.y+12); await p.mouse.down();
      await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:5}); await p.mouse.up();
    }
    await T.page.click('#t-ok');
  }
  ok(await ateQue(async () => (await marcEstado(mRep)) === 'feita', 8000), '6: guardar o fecho marca a marcação como feita', await marcEstado(mRep));
  ok(await ateQue(async () => (await pedido(P2)).estado === 'por_faturar', 6000), '6: e o pedido segue o passo de sempre («Por faturar»)');
  await fechaRI(T.page);
  await T.page.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); });
  await reler(T.page);
  await hoje(T.page);
  ok(await ateQue(async () => /Feita/.test(await cartao(T.page, 'Cliente Fictício Beta').locator('.td-est').innerText()), 8000), '6: o cartão mostra «Feita»', await cartao(T.page, 'Cliente Fictício Beta').innerText());
  ok(T.ctx.erros.length === 0, '6: nenhum erro de JavaScript no iPhone', T.ctx.erros);

  // ---------- 7. A agenda no telefone: a lista do dia tem «Começar» ou «Continuar» ----------
  await T.page.evaluate(() => { location.hash = '#agenda'; });
  await T.page.waitForSelector('#agDia .ag-l', { timeout: 8000 });
  await espera(300);
  const dia = await T.page.$$eval('#agDia .ag-l', (ls) => ls.map((l) => l.innerText.replace(/\s+/g, ' ')));
  // A lista do dia abre em hoje se for dia útil, senão no dia útil seguinte: as duas maneiras têm o botão certo.
  if ((await bd.sql(`select public.ag_util('${HOJE}'::date, public.ag_cfg())`)).trim() === 't') {
    ok(dia.some((t) => /Condomínio Fictício Delta/.test(t) && /Continuar/.test(t) && /Em curso/.test(t)), '7: a lista do dia tem «Continuar» e «Em curso» na obra começada', dia);
  } else {
    ok(dia.some((t) => /Empresa Fictícia Épsilon/.test(t) && /Começar/.test(t) && /Marcada/.test(t)), '7: a lista do dia (o dia útil seguinte) tem «Começar» na marcação por começar', dia);
  }
  await T.ctx.close();

  // ---------- 8. iPad ao alto ----------
  const TI = await entrar(CONTAS.tecnico, IPAD);
  await hoje(TI.page);
  cs = await cartoes(TI.page);
  ok(cs.length === 3 && cs.map((c) => c.id).join(',') === [mObra, mVis, mRep].join(','), '8: iPad, as mesmas três marcações por ordem de hora', cs.map((c) => c.hora));
  md = await medir(TI.page);
  ok(md.alvos.every((a) => a.h >= 44 && a.w >= 44), '8: iPad, alvos de 44 px ou mais', md.alvos.filter((a) => a.h < 44 || a.w < 44));
  ok(md.textos.every((x) => x.k >= 4.5) && md.largura <= md.janela, '8: iPad, contraste e sem barra horizontal', md.textos.filter((x) => x.k < 4.5));
  ok(TI.ctx.erros.length === 0, '8: nenhum erro de JavaScript no iPad', TI.ctx.erros);
  await TI.ctx.close();

  // ---------- 9. O escritório na agenda: a folha de obra à vista; o relatório de outro técnico começa-se no «⋯» ----------
  // Pedido do dono de 06/12/2026 (o teste da secretária cansada): quem não vai ao local abre a folha de obra num toque e
  // nunca escreve um relatório sem querer. Antes, «Começar» era a ação principal do escritório e escrevia logo o relatório
  // (ou a folha) no pedido; agora a ação principal é «Folha de obra» (não escreve nada até «Guardar») e o relatório começa
  // em «⋯ › Começar o relatório», depois de uma pergunta na página. O que se verifica é o mesmo: o relatório vem com o
  // técnico da marcação, a marcação fica «Em curso», a folha fica ligada à marcação com o cliente, a morada, o executante,
  // a data de execução, a marcação nas observações e o número, e abrir outra vez não cria outra.
  const E = await entrar(CONTAS.escritorio);
  await E.page.evaluate(() => { location.hash = '#agenda'; });
  await E.page.waitForSelector('#agSemana .ag-grid', { timeout: 8000 });
  await espera(400);
  if (segunda(AMANHA) !== segunda(HOJE)) { await E.page.click('#agNext'); await espera(400); }
  await E.page.click(`#agSemana .ag-c[data-id="${mOutro2}"] .ag-cb`);
  await E.page.waitForSelector('#agDet .ag-det', { timeout: 5000 });
  const bts9 = await E.page.$$eval('#agDet .sg-b > button.btn', (xs) => xs.map((x) => ({ t: x.textContent.trim(), cheio: !x.classList.contains('btn-ghost') })));
  ok(bts9.length && bts9[0].t === 'Folha de obra' && bts9[0].cheio, '9: o detalhe da marcação tem «Folha de obra» como ação principal do escritório', bts9);
  ok(await E.page.$(`#agSemana .ag-c[data-id="${mOutro2}"] .ag-folha`) !== null, '9: o cartão na grelha também abre a folha de obra');
  await E.page.click('#agDet .sg-b .mais-b');
  await E.page.click('[role="menuitem"]:has-text("Começar o relatório")');
  await E.page.waitForSelector('#agDet .ag-conf-ri', { timeout: 4000 });
  ok(!((await pedido(P3)).ris || []).length, '9: antes de confirmar, nada se escreve');
  await E.page.click('#agDet .ag-conf-ri button:has-text("Começar")');
  await E.page.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  const d9 = await ateQue(async () => { const d = await pedido(P3); return (d.ris || []).length ? d : null; }, 8000);
  ok(d9 && Number(d9.ris[0].marcacao) === mOutro2 && d9.ris[0].tecResp === 'Técnico Outro Fictício', '9: o relatório vem com o técnico da marcação', d9 && d9.ris[0] && d9.ris[0].tecResp);
  await fechaRI(E.page);
  await espera(400);
  const c9 = await E.page.$eval(`#agSemana .ag-c[data-id="${mOutro2}"]`, (x) => x.innerText.replace(/\s+/g, ' '));
  ok(/Em curso/.test(c9), '9: o cartão da grelha mostra «Em curso»', c9);
  await E.page.click('#agDet .sg-b .mais-b');
  const menu9 = await E.page.$eval('.pop.menu', (x) => x.innerText).catch(() => '');
  ok(/Continuar o relatório/.test(menu9), '9: e o detalhe passa a ter «Continuar o relatório»', menu9);
  await E.page.keyboard.press('Escape');
  const leg = await E.page.$eval('#agLegenda', (x) => x.innerText);
  ok(/Em curso/.test(leg), '9: a legenda tem «Em curso»', leg);
  ok(E.ctx.erros.length === 0, '9: nenhum erro de JavaScript no escritório', E.ctx.erros);
  // O escritório, numa instalação: «Folha de obra» abre a folha já ligada à marcação; «Guardar» grava-a com número.
  await E.page.click(`#agSemana .ag-c[data-id="${mObraE}"] .ag-cb`);
  await E.page.waitForSelector('#agDet .ag-det', { timeout: 5000 });
  await E.page.click('#agDet .sg-b > button.btn:has-text("Folha de obra")');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  await E.page.click('#folhaGuardar');
  const d9f = await ateQue(async () => { const d = await pedido(PED(6)); return d.folha && d.folha.guardadaEm ? d : null; }, 8000);
  const f9 = d9f && d9f.folha;
  ok(f9 && Number(f9.marcacao) === mObraE, '9: a folha de obra da instalação fica gravada e ligada à marcação', f9 && f9.marcacao);
  ok(f9 && f9.cliente === 'Cliente Fictício Zeta' && /Rua Inventada 6/.test(f9.morada) && f9.executante === 'Técnico Outro Fictício' && f9.dataExecucao === AMANHA,
    '9: com o cliente, a morada, o executante e a data de execução', f9 && { c: f9.cliente, m: f9.morada, e: f9.executante, d: f9.dataExecucao });
  ok(f9 && new RegExp(`Instalação a ${AMANHA.slice(8, 10)}\\.${AMANHA.slice(5, 7)}\\.${AMANHA.slice(0, 4)} às 16:00`).test(f9.observacoes || ''), '9: a marcação fica nas observações da folha', f9 && f9.observacoes);
  ok(f9 && /^\d+\/\d{4}$/.test(f9.num), '9: a folha tem número', f9 && f9.num);
  await fechaFolha(E.page);
  await espera(300);
  ok(/Abrir folha/.test(await E.page.$eval('#agDet', (x) => x.innerText)), '9: e o detalhe da instalação passa a dizer «Abrir folha»');
  // «Abrir folha» abre a mesma folha, sem gravar outra nem lhe dar outro número.
  const ver9 = (await bd.json(`select versao from public.pedidos where id = '${PED(6)}'`))[0].versao;
  await E.page.click('#agDet .sg-b > button.btn:has-text("Abrir folha")');
  await E.page.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  const num9 = await E.page.$eval('#folha input[aria-label="Número da folha"]', (x) => x.value);
  await fechaFolha(E.page);
  await espera(400);
  ok(num9 === (f9 && f9.num) && (await bd.json(`select versao from public.pedidos where id = '${PED(6)}'`))[0].versao === ver9 && (await pedido(PED(6))).folha.num === (f9 && f9.num),
    '9: «Abrir folha» abre a mesma folha sem gravar outra', [num9, f9 && f9.num]);
  ok((await marcEstado(mAmanha)) === 'marcada' && (await marcEstado(mOutro)) === 'marcada' && (await marcEstado(mOutro2)) === 'marcada' && (await marcEstado(mObraE)) === 'marcada', '9: começar não muda o estado das marcações na base de dados');
  await E.ctx.close();

  // ---------- 10. Chegada depois do fim da marcação: «Das» é a chegada e «às» fica por preencher no próprio dia ----------
  // (Num dia anterior «às» é «Das» mais a duração da marcação: registo-tecnico-casos, caso 4.)
  // A hora de chegada vai direta para o pedido, para o teste não depender do relógio.
  const P6 = PED(6);
  const mTarde = await marca(P6, 'reparacao', [TEC], HA(HOJE, '07:00'), HA(HOJE, '08:00'));
  const mTarde2 = await marca(P5, 'reparacao', [TEC], HA(HOJE, '06:00'), HA(HOJE, '07:30'));
  const isoDe = async (hh) => (await bd.sql(`select to_char(${HA(HOJE, hh)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.000"Z"')`)).trim();
  const poeChegada = async (p, m, hh) => bd.sql(`update public.pedidos set dados = dados || jsonb_build_object('estado', 'visita_marcada', 'chegadas', jsonb_build_object('${m}', '${await isoDe(hh)}')) where id = '${p}'`);
  await poeChegada(P6, mTarde, '21:00');
  await poeChegada(P5, mTarde2, '23:15');
  const T10 = await entrar(CONTAS.tecnico, IPAD);
  await hoje(T10.page);
  const horas10 = async (cliente, ate) => {
    await cartao(T10.page, cliente).locator('.td-b button:has-text("Começar")').click();
    await T10.page.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
    await espera(300);
    const ecra = await T10.page.evaluate(() => ({ das: document.getElementById('riIni').value, as: document.getElementById('riFim').value }));
    await T10.page.fill('#riFim-texto', ate); await T10.page.press('#riFim-texto', 'Enter');
    await T10.page.click('#riAjuda button:has-text("Preencher horas")');
    await espera(300);
    ecra.linha = await T10.page.$$eval('#riPg .ri-tp', (xs) => xs.slice(0, 2).map((x) => x.textContent));
    await fechaRI(T10.page);
    await hoje(T10.page);
    return ecra;
  };
  const e10 = await horas10('Cliente Fictício Zeta', '2200');
  ok(e10.das === '21:00' && e10.as === '', '10: chegada às 21:00 numa marcação das 07:00 às 08:00: «Das» 21:00, e «às» fica por preencher no próprio dia', e10);
  ok(e10.linha.join('-') === '21:00-22:00', '10: e «Preencher horas» aceita e preenche a linha', e10.linha);
  const e10b = await horas10('Empresa Fictícia Épsilon', '2359');
  ok(e10b.das === '23:15' && e10b.as === '', '10: chegada às 23:15 numa marcação de 1h30: «Das» 23:15, e «às» por preencher', e10b);
  ok(e10b.linha.join('-') === '23:15-23:59', '10: e «Preencher horas» aceita', e10b.linha);
  ok(T10.ctx.erros.length === 0, '10: nenhum erro de JavaScript', T10.ctx.erros);
  await T10.ctx.close();

  await fim();
} catch (e) { await rebentou(e); }
