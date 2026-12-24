/* Registo: agenda só com o que está marcado, e «Por marcar» em bolhas por baixo da grelha (pedido do dono, 07/12/2026).
   - A grelha da agenda só tem marcações (com dia e hora): um pedido por marcar não aparece lá.
   - Por baixo da grelha, uma faixa de bolhas com os pedidos que precisam de visita ou obra e ainda não têm data (Novo,
     Visita por marcar, obra em execução sem data de instalação): cliente, localidade, tipo, prioridade e o estado do pedido
     (em texto, com ícone e a cor do estado).
   - Arrastar uma bolha para uma vaga de um técnico (rato e dedo) marca, depois de uma confirmação na página; tocar na
     bolha e depois na vaga também. Ausências e feriados continuam a não aceitar.
   - Data por confirmar: a confirmação oferece «Marcar» ou «Marcar como provisória (confirmar com o cliente)». A provisória
     (estado «proposta» da tabela marcacoes, agenda-provisoria.sql) aparece na grelha a tracejado e com «?», e numa lista
     «Por confirmar» por cima das bolhas; «Confirmar data» passa-a a firme (com «Desfazer»); arrastá-la de volta para a
     faixa das bolhas desmarca (o pedido volta a «Visita por marcar») e «Desfazer» repõe-na como estava.
   - O técnico vê a grelha e as marcações dele, mas não as bolhas, nem as provisórias de outros técnicos, e não arrasta.
   - Sem rede nada se grava nem se perde.
   - A base de dados: agenda_estado aceita «proposta», recusa um estado que não existe, escreve a ação «Confirmar a data com o
     cliente» no pedido e repõe a da visita ao confirmar; correr o SQL outra vez não estraga nada.
   Uso: node website/tests/registo-agenda-bolhas.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED, W } from './registo/comum.mjs';

const hojeLx = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const soma = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const segunda = (iso) => { const [y, m, d] = iso.split('-').map(Number); const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return soma(iso, -((wd + 6) % 7)); };
const semanasAte = (de, ate) => Math.round((Date.parse(segunda(ate)) - Date.parse(segunda(de))) / (7 * 864e5));
const dm = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
const diaIso = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
const hm = (iso) => new Date(iso).toLocaleTimeString('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' });

try {
  await prepara('registo-agenda-bolhas');
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  const P1 = PED(1), P2 = PED(2), P3 = PED(3), P4 = PED(4);
  const poeEstado = (pedido, estado, extra = {}) => bd.sql(`update public.pedidos set dados = dados || '${JSON.stringify({ estado, ...extra })}'::jsonb where id = '${pedido}'`);
  const dadosDe = async (id) => (await bd.json(`select dados from public.pedidos where id = '${id}'`))[0].dados;
  const marcDe = (pedido, todas = false) => bd.json(`select id, estado, tecnicos::text[] as tecs, extract(epoch from inicio)::bigint as i, extract(epoch from (fim - inicio))::int / 60 as dur
    from public.marcacoes where pedido_id = '${pedido}' ${todas ? '' : `and estado <> 'cancelada'`} order by id`);
  const SQL_PROV = path.join(W, 'registo/supabase/agenda-provisoria.sql');

  // ---------- A. A base de dados: agenda_estado e a provisória ----------
  const EQ = ['authenticated', { role: 'authenticated', email: CONTAS.escritorio.email }];
  const como = (papel, claims, q) => bd.sql(`begin; set local role ${papel}; set local request.jwt.claims to '${JSON.stringify(claims)}'; ${q}; commit;`);
  const falha = async (quem, q) => { try { await como(...quem, q); return null; } catch (e) { return e; } };
  await bd.sql(`delete from public.marcacoes`);
  await poeEstado(P2, 'visita_marcada');
  const DBD = (await bd.sql(`select to_char((now() at time zone 'Europe/Lisbon')::date + 3, 'YYYY-MM-DD')`)).trim();
  const mDb = Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${P2}', 'visita', array['${TEC}']::uuid[], public.ag_hora('${DBD}', '10:00'), public.ag_hora('${DBD}', '11:00'), 'marcada', 'escritorio') returning id`)).trim().split('\n')[0]);
  await como(...EQ, `select public.agenda_estado(${mDb}, 'proposta')`);
  let est = (await bd.json(`select estado from public.marcacoes where id = ${mDb}`))[0].estado;
  let d2 = await dadosDe(P2);
  ok(est === 'proposta', 'A: agenda_estado aceita «proposta»', est);
  ok(d2.proximaAcao === 'Confirmar a data com o cliente' && d2.dataProximaAcao === hojeLx() && (d2.historico || []).some((x) => /provisória/.test(x.texto)), 'A: o pedido fica com a ação «Confirmar a data com o cliente» para hoje e uma nota no histórico', [d2.proximaAcao, d2.dataProximaAcao]);
  const e1 = await falha(EQ, `select public.agenda_estado(${mDb}, 'xpto')`);
  ok(e1 && /estado inválido/.test(String(e1.stderr || e1.message)), 'A: um estado que não existe é recusado', e1 && e1.message);
  await como(...EQ, `select public.agenda_estado(${mDb}, 'confirmada')`);
  d2 = await dadosDe(P2);
  ok((await bd.json(`select estado from public.marcacoes where id = ${mDb}`))[0].estado === 'confirmada' && /^Fazer a visita/.test(d2.proximaAcao) && d2.dataProximaAcao === DBD, 'A: confirmar repõe a ação da visita, no dia dela', [d2.proximaAcao, d2.dataProximaAcao]);
  const hist = (d2.historico || []).length;
  await como(...EQ, `select public.agenda_estado(${mDb}, 'confirmada')`);
  ok(((await dadosDe(P2)).historico || []).length === hist, 'A: repetir o mesmo estado não escreve outra vez no histórico');
  const eAnon = await falha(['anon', { role: 'anon' }], `select public.agenda_estado(${mDb}, 'proposta')`);
  ok(eAnon && eAnon.code === '42501', 'A: sem sessão agenda_estado é recusada (42501)', eAnon && eAnon.code);
  await bd.sql(fs.readFileSync(SQL_PROV, 'utf8'));
  await bd.sql(fs.readFileSync(SQL_PROV, 'utf8'));
  ok((await bd.json(`select count(*)::int as n from pg_proc where proname = 'agenda_estado'`))[0].n === 1, 'A: correr o SQL outra vez não duplica a função');
  ok((await bd.json(`select estado from public.marcacoes where id = ${mDb}`))[0].estado === 'confirmada', 'A: nem mexe nos dados');
  await bd.sql(`delete from public.marcacoes`);
  await poeEstado(P2, 'visita_por_marcar');

  // ---------- B. O browser ----------
  bd.repoe();
  await poeEstado(P1, 'visita_por_marcar'); await poeEstado(P2, 'visita_por_marcar'); await poeEstado(P3, 'novo', { esperaDe: null, esperaMotivo: null });
  const reler = async (page) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await espera(900); };
  async function entrar(conta, disp = {}) {
    const ctx = await aparelho({ ...disp, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
    const page = await abre(ctx);
    await entra(page, conta);
    await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
    await page.waitForLoadState('networkidle');
    return { ctx, page };
  }
  async function agenda(page, dia) {
    await page.evaluate(() => { location.hash = '#agenda'; });
    await page.waitForSelector('#agSemana .ag-grid', { state: 'visible', timeout: 6000 });
    await espera(300);
    await page.click('#agHoje');
    const k = semanasAte(hojeLx(), dia);
    for (let i = 0; i < Math.abs(k); i++) await page.click(k > 0 ? '#agNext' : '#agPrev');
    await espera(300);
  }
  // O dia de trabalho da suite: o primeiro dia com vagas de uma semana que ainda não começou e em que o dia seguinte também
  // tem vagas. Antes era a primeira vaga sugerida (hoje ou amanhã) e a suite dependia do dia e da hora em que corria: à
  // quinta à tarde ou à sexta a semana dessa vaga só tinha um dia por diante, a visita do ponto 2 ocupava-o e já não havia
  // «Dia inteiro» para a obra do ponto 3 nem vaga para o ponto 4. Numa semana inteira por diante há sempre dias para os três.
  const proxSegunda = soma(segunda(hojeLx()), 7);
  const diasComVagas = [...new Set((await bd.json(`select to_char(inicio at time zone 'Europe/Lisbon', 'YYYY-MM-DD') as dia
    from public.agenda_sugerir('${P1}', 60, 'visita', null, '${proxSegunda}') order by inicio`)).map((x) => x.dia))];
  const D = diasComVagas.find((d) => diasComVagas.includes(soma(d, 1)) && segunda(soma(d, 1)) === segunda(d));
  ok(!!D && D >= proxSegunda, 'B: há um dia com vagas numa semana por diante, com outro dia de vagas a seguir', diasComVagas);
  const vagaSel = (ini) => `#agSemana .ag-vaga[data-tec="${TEC}"][data-ini="${ini}"]`;
  const centro = async (page, sel) => {
    for (let i = 0; i < 20; i++) {
      const b = await page.$eval(sel, (x) => { x.scrollIntoView({ block: 'center', inline: 'center' }); const r = x.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }).catch(() => null);
      if (b && b.width) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      await espera(150);
    }
    throw new Error('sem posição para ' + sel);
  };
  async function arrastaRato(page, de, alvoFn) {
    const a = await centro(page, de);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(a.x + 14, a.y + 10, { steps: 4 });
    const vagas = await page.waitForSelector('#agSemana .ag-vaga', { timeout: 5000 }).then(() => true, () => false);
    const alvo = vagas ? await alvoFn() : null;
    if (alvo) { const b = await centro(page, alvo); await page.mouse.move(b.x, b.y, { steps: 10 }); }
    await page.mouse.up();
    return vagas && !!alvo;
  }
  async function arrastaToque(page, de, alvoFn) {
    const cdp = await page.context().newCDPSession(page);
    const a = await centro(page, de);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
    for (let i = 1; i <= 4; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + i * 4, y: a.y + i * 3 }] });
    const vagas = await page.waitForSelector('#agSemana .ag-vaga', { timeout: 5000 }).then(() => true, () => false);
    const alvo = vagas ? await alvoFn() : null;
    let b = { x: a.x + 16, y: a.y + 12 };
    if (alvo) {
      b = await centro(page, alvo);
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }] });
    }
    for (let i = 0; i < 2; i++) { await espera(150); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x, y: b.y }] }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    return vagas && !!alvo;
  }
  const vagaLivre = (page, menos = []) => page.evaluate(([fora, tec]) => {
    const v = [...document.querySelectorAll(`#agSemana .ag-vaga[data-tec="${tec}"]:not(.indisp):not(.ocupada)`)].find((x) => fora.indexOf(x.getAttribute('data-ini')) < 0);
    return v ? v.getAttribute('data-ini') : null;
  }, [menos, TEC]);
  const confirma = (page) => page.waitForSelector('#agConfirma', { state: 'visible', timeout: 4000 }).then(() => page.$eval('#agConfirma', (x) => x.innerText), () => null);
  const bolha = (nome) => `#agPor .ag-bolha:has-text("${nome}")`;
  const pegaDe = (nome) => `${bolha(nome)} .ag-pega`;
  const nMarc = async () => (await bd.json(`select count(*)::int as n from public.marcacoes where estado <> 'cancelada'`))[0].n;
  const toastTxt = (page) => page.$eval('#toast', (x) => (x.hidden ? '' : x.innerText)).catch(() => '');

  const E = await entrar(CONTAS.escritorio);
  await agenda(E.page, D);
  await E.page.waitForSelector(bolha('Cliente Fictício Alfa'), { timeout: 6000 });

  // ---------- 1. A grelha só tem marcações; as bolhas estão por baixo ----------
  const grelha = await E.page.$eval('#agSemana', (x) => x.innerText);
  ok(!/Cliente Fictício (Alfa|Beta|Gama)|Condomínio Fictício Delta/.test(grelha), '1: a grelha não mostra nenhum pedido por marcar', grelha.slice(0, 200));
  ok((await E.page.$$('#agSemana .ag-c')).length === 0, '1: sem marcações, a grelha não tem cartões');
  const bol = await E.page.$$eval('#agPor .ag-bolha', (xs) => xs.map((x) => ({ t: x.innerText.replace(/\s+/g, ' '), larg: Math.round(x.getBoundingClientRect().width), top: Math.round(x.getBoundingClientRect().top) })));
  ok(['Cliente Fictício Alfa', 'Cliente Fictício Beta', 'Cliente Fictício Gama', 'Condomínio Fictício Delta'].every((n) => bol.some((b) => b.t.includes(n))), '1: há uma bolha por cada pedido por marcar (Visita por marcar, Novo e obra em execução)', bol);
  ok(!bol.some((b) => /Épsilon|Zeta/.test(b.t)), '1: os pedidos que já seguiram caminho (faturado, resolvido) não têm bolha', bol);
  const alfa = bol.find((b) => b.t.includes('Alfa')), beta = bol.find((b) => b.t.includes('Beta')), delta = bol.find((b) => b.t.includes('Delta')), gama = bol.find((b) => b.t.includes('Gama'));
  ok(/Lisboa/.test(alfa.t) && /Visita/.test(alfa.t) && /P2/.test(alfa.t) && /Visita por marcar/.test(alfa.t), '1: a bolha diz o cliente, a localidade, o tipo, a prioridade e o estado', alfa);
  ok(/P1/.test(beta.t) && /Reparação/.test(beta.t), '1: a do Beta é uma reparação P1', beta);
  ok(/Obra por marcar/.test(delta.t) && /Novo/.test(gama.t), '1: a obra em execução diz «Obra por marcar» e o pedido novo diz «Novo»', [delta, gama]);
  ok(bol.every((b) => b.larg <= 300), '1: as bolhas são pequenas (300 px ou menos)', bol.map((b) => b.larg));
  const abaixo = await E.page.evaluate(() => ({ g: document.getElementById('agSemana').getBoundingClientRect().bottom, p: document.getElementById('agPor').getBoundingClientRect().top,
    larg: document.documentElement.scrollWidth, janela: window.innerWidth }));
  ok(abaixo.p >= abaixo.g - 1 && abaixo.larg <= abaixo.janela, '1: a faixa está por baixo da grelha, sem barra horizontal', abaixo);
  const cores = await E.page.$$eval('#agPor .ag-bolha', (xs) => xs.map((x) => getComputedStyle(x, '::before').backgroundColor));
  ok(new Set(cores).size >= 3, '1: a cor da bolha acompanha o estado (Novo, Visita por marcar e Obra por marcar são diferentes)', cores);
  const pegas = await E.page.$$eval('#agPor .ag-pega', (xs) => xs.map((x) => { const b = x.getBoundingClientRect(); return Math.min(b.width, b.height); }));
  ok(pegas.length === 4 && pegas.every((v) => v >= 44), '1: cada bolha tem a pega de arrastar com 44 px ou mais', pegas);
  ok(await E.page.$eval('#agProvSec', (x) => x.hidden), '1: sem provisórias a lista «Por confirmar» não aparece');

  // ---------- 2. Arrastar uma bolha com o rato: marca (firme) depois de confirmar ----------
  const n0 = await nMarc();
  let ini1 = null;
  await arrastaRato(E.page, pegaDe('Cliente Fictício Alfa'), async () => { ini1 = await vagaLivre(E.page); return ini1 ? vagaSel(ini1) : null; });
  const txt1 = await confirma(E.page);
  ok(txt1 && /Marcar a visita\?/.test(txt1) && /Cliente Fictício Alfa/.test(txt1) && txt1.includes(dm(diaIso(ini1 || 0))) && txt1.includes(hm(ini1 || 0)), '2: largar a bolha abre a confirmação, com o dia e a hora da vaga', txt1);
  const botoes = await E.page.$$eval('#agConfirma button', (xs) => xs.map((x) => x.textContent.trim()));
  ok(botoes.join('|') === 'Marcar|Marcar como provisória (confirmar com o cliente)|Cancelar', '2: a confirmação deixa escolher «Marcar» ou «Marcar como provisória (confirmar com o cliente)»', botoes);
  await E.page.click('#agc-nao');
  await espera(300);
  ok(await nMarc() === n0 && (await dadosDe(P1)).estado === 'visita_por_marcar', '2: cancelar a confirmação não grava nada');
  ok(await E.page.$(bolha('Cliente Fictício Alfa')) !== null, '2: e a bolha continua em «Por marcar»');
  await arrastaRato(E.page, pegaDe('Cliente Fictício Alfa'), async () => { ini1 = await vagaLivre(E.page); return ini1 ? vagaSel(ini1) : null; });
  if (await confirma(E.page)) await E.page.click('#agc-ok');
  const m1 = await ateQue(async () => { const r = await marcDe(P1); return r.length ? r : null; }, 6000);
  ok(m1 && m1.length === 1 && m1[0].estado === 'marcada' && m1[0].tecs.join() === TEC && m1[0].i === Date.parse(ini1) / 1000, '2: «Marcar» grava uma marcação firme no técnico e na hora da vaga', m1);
  ok(await ateQue(async () => (await dadosDe(P1)).estado === 'visita_marcada', 5000), '2: o pedido passa a «Visita marcada»');
  ok(await ateQue(() => E.page.$eval('#agPor', (x) => !/Cliente Fictício Alfa/.test(x.innerText)), 6000), '2: a bolha sai de «Por marcar»');
  const cartao1 = `#agSemana .ag-c[data-id="${m1 ? m1[0].id : 0}"]`;
  ok(await ateQue(() => E.page.$(cartao1).then((x) => !!x), 6000), '2: a marcação aparece na grelha');
  // A grelha redesenha-se logo a seguir a gravar: procura-se e lê-se o cartão no mesmo passo, até vir um que está mesmo na página.
  const leCartao = (sel, f) => ateQue(() => E.page.evaluate(([s, fn]) => { const x = document.querySelector(s); if (!x || !x.isConnected) return null; const borda = getComputedStyle(x).borderTopStyle; return borda ? Object.assign({ borda }, new Function('x', 'return (' + fn + ')(x)')(x)) : null; }, [sel, String(f)]).catch(() => null), 6000);
  const c1 = (await leCartao(cartao1, (x) => ({ prov: x.classList.contains('prov'), q: !!x.querySelector('.ag-q') }))) || {};
  ok(c1.borda === 'solid' && !c1.prov && !c1.q, '2: a marcação firme não é tracejada nem tem «?»', c1);
  ok(await E.page.$eval('#agProvSec', (x) => x.hidden), '2: e não entra em «Por confirmar»');

  // ---------- 3. Tocar na bolha e depois na vaga ----------
  await E.page.click(`${bolha('Condomínio Fictício Delta')} .sg-meta`);
  ok(await E.page.waitForSelector('#agSemana .ag-vaga', { timeout: 5000 }).then(() => true, () => false), '3: tocar na bolha acende as vagas da grelha');
  ok(/A marcar: Condomínio Fictício Delta/.test(await E.page.$eval('#agEscolha', (x) => x.innerText)), '3: a faixa da escolha diz o que se está a marcar');
  const vagaObra = await E.page.evaluate((tec) => { const v = [...document.querySelectorAll(`#agSemana .ag-vaga[data-tec="${tec}"]:not(.indisp):not(.ocupada)`)].find((x) => /Dia inteiro/.test(x.innerText)); return v ? v.getAttribute('data-ini') : null; }, TEC);
  ok(!!vagaObra, '3: uma obra tem vagas de «Dia inteiro»');
  await E.page.click(vagaSel(vagaObra));
  const txt3 = await confirma(E.page);
  ok(txt3 && /Marcar a obra\?/.test(txt3), '3: tocar na vaga abre a confirmação da obra', txt3);
  await E.page.click('#agc-ok');
  const m3 = await ateQue(async () => { const r = await marcDe(P4); return r.length ? r : null; }, 6000);
  ok(m3 && m3.length === 1 && m3[0].estado === 'marcada' && m3[0].tecs.join() === TEC, '3: tocar-tocar marca a obra no técnico', m3);
  ok(await ateQue(() => E.page.$eval('#agPor', (x) => !/Condomínio Fictício Delta/.test(x.innerText)), 6000), '3: e a bolha sai da faixa');

  // ---------- 4. A provisória: «Marcar como provisória (confirmar com o cliente)» ----------
  let ini2 = null;
  await arrastaRato(E.page, pegaDe('Cliente Fictício Beta'), async () => { ini2 = await vagaLivre(E.page, [ini1]); return ini2 ? vagaSel(ini2) : null; });
  const txt2 = await confirma(E.page);
  ok(txt2 && /Cliente Fictício Beta/.test(txt2), '4: largar o Beta abre a confirmação', txt2);
  await E.page.click('#agc-prov');
  const m2 = await ateQue(async () => { const r = await marcDe(P2); return r.length && r[0].estado === 'proposta' ? r : null; }, 6000);
  ok(m2 && m2.length === 1 && m2[0].tecs.join() === TEC && m2[0].i === Date.parse(ini2) / 1000, '4: a marcação fica no técnico e na hora da vaga, no estado «proposta»', m2 || await marcDe(P2));
  const p2 = await ateQue(async () => { const d = await dadosDe(P2); return d.estado === 'visita_marcada' ? d : null; }, 5000);
  ok(p2 && p2.proximaAcao === 'Confirmar a data com o cliente', '4: o pedido fica em «Visita marcada» com a ação «Confirmar a data com o cliente»', p2 && [p2.estado, p2.proximaAcao]);
  ok(await ateQue(() => E.page.$eval('#toast', (x) => !x.hidden && /provisório/.test(x.innerText) && /Desfazer/.test(x.innerText)), 5000), '4: o aviso diz que é provisório e tem «Desfazer»', await toastTxt(E.page));
  const cartao2 = `#agSemana .ag-c[data-id="${m2 ? m2[0].id : 0}"]`;
  ok(await ateQue(() => E.page.$(cartao2).then((x) => !!x), 6000), '4: a provisória aparece na grelha');
  const c2 = (await leCartao(cartao2, (x) => ({ prov: x.classList.contains('prov'), q: (x.querySelector('.ag-q') || {}).textContent, t: x.innerText.replace(/\s+/g, ' '), svg: !!x.querySelector('.ag-ce svg') }))) || {};
  ok(c2.borda === 'dashed' && c2.prov && c2.q === '?' && /Por confirmar/.test(c2.t) && c2.svg, '4: a provisória é tracejada, tem «?» e diz «Por confirmar» (texto e ícone)', c2);
  ok(await E.page.$eval('#agProvSec', (x) => !x.hidden) && /Cliente Fictício Beta/.test(await E.page.$eval('#agProv', (x) => x.innerText)), '4: a lista «Por confirmar» mostra o Beta');
  ok(await E.page.$eval('#agProvSec', (x) => x.getBoundingClientRect().bottom <= document.getElementById('agPorSec').getBoundingClientRect().top + 1), '4: e fica por cima das bolhas');
  ok(await E.page.$eval('#agPor', (x) => !/Cliente Fictício Beta/.test(x.innerText)), '4: o Beta já não tem bolha');
  const lg = await E.page.$eval('#agLegenda', (x) => x.innerText);
  ok(/Por confirmar \(tracejada/.test(lg), '4: a legenda tem o estado «Por confirmar»', lg);

  // ---------- 5. Confirmar data: passa a firme, com «Desfazer» ----------
  await E.page.click('#agProv .sg[data-prov] button:has-text("Confirmar data")');
  ok(await ateQue(async () => { const r = await marcDe(P2); return r.length && r[0].estado === 'confirmada'; }, 6000), '5: «Confirmar data» passa a marcação a «confirmada»');
  ok(await ateQue(async () => /^Fazer a visita/.test((await dadosDe(P2)).proximaAcao), 5000), '5: e o pedido volta à ação da visita', (await dadosDe(P2)).proximaAcao);
  ok(await ateQue(() => E.page.$eval('#agProvSec', (x) => x.hidden), 6000), '5: a lista «Por confirmar» esvazia-se');
  // A grelha pode estar a redesenhar-se quando se lê o cartão (um cartão já fora da página não tem estilo): lê-se outra vez
  // até vir um cartão que está mesmo na página.
  // Procurar e ler no mesmo passo dentro da página: entre o $eval encontrar o cartão e lê-lo, a grelha podia trocá-lo por outro.
  const leC2b = () => E.page.evaluate((sel) => { const x = document.querySelector(sel); return x ? { naPagina: x.isConnected, borda: getComputedStyle(x).borderTopStyle, q: !!x.querySelector('.ag-q'), t: x.innerText.replace(/\s+/g, ' ') } : null; }, cartao2).catch(() => null);
  const c2b = (await ateQue(async () => { const c = await leC2b(); return c && c.naPagina && c.borda !== '' ? c : null; }, 6000)) || (await leC2b()) || {};
  ok(c2b.borda === 'solid' && !c2b.q && /Confirmada/.test(c2b.t), '5: o cartão deixa de ser tracejado e diz «Confirmada»', c2b);
  ok(await E.page.$eval('#toast', (x) => !x.hidden && /Data confirmada/.test(x.innerText) && /Desfazer/.test(x.innerText)), '5: o aviso tem «Desfazer»');
  await E.page.click('#toast button:has-text("Desfazer")');
  ok(await ateQue(async () => { const r = await marcDe(P2); return r.length && r[0].estado === 'proposta'; }, 6000), '5: «Desfazer» volta a pô-la por confirmar');
  ok(await ateQue(() => E.page.$eval('#agProvSec', (x) => !x.hidden), 6000), '5: e ela volta à lista «Por confirmar»');

  // ---------- 6. Arrastar a provisória de volta para a faixa: desmarca (com «Desfazer») ----------
  const nAntes = await nMarc();
  await arrastaRato(E.page, cartao2, async () => '#agPor');
  ok(await ateQue(async () => (await marcDe(P2)).length === 0, 6000), '6: arrastar a provisória para a faixa das bolhas cancela a marcação', await marcDe(P2));
  ok(await nMarc() === nAntes - 1, '6: e só essa');
  ok(await ateQue(async () => (await dadosDe(P2)).estado === 'visita_por_marcar', 6000), '6: o pedido volta a «Visita por marcar»', (await dadosDe(P2)).estado);
  ok(await ateQue(() => E.page.$(bolha('Cliente Fictício Beta')).then((x) => !!x), 6000), '6: a bolha do Beta volta à faixa');
  ok(await E.page.$eval('#agProvSec', (x) => x.hidden) && await E.page.$(cartao2) === null, '6: e a provisória sai da grelha e da lista');
  ok(await E.page.$eval('#toast', (x) => !x.hidden && /Desmarcado/.test(x.innerText) && /Desfazer/.test(x.innerText)), '6: o aviso tem «Desfazer»', await toastTxt(E.page));
  await E.page.click('#toast button:has-text("Desfazer")');
  const m2b = await ateQue(async () => { const r = await marcDe(P2); return r.length ? r : null; }, 6000);
  ok(m2b && m2b.length === 1 && m2b[0].estado === 'proposta' && m2b[0].i === Date.parse(ini2) / 1000 && m2b[0].tecs.join() === TEC, '6: «Desfazer» repõe a provisória na mesma vaga, ainda por confirmar', m2b);
  ok(await ateQue(async () => (await dadosDe(P2)).estado === 'visita_marcada', 6000), '6: e o pedido volta a «Visita marcada»');
  ok(await ateQue(() => E.page.$eval('#agPor', (x) => !/Cliente Fictício Beta/.test(x.innerText)), 6000), '6: sem bolha outra vez');

  // ---------- 7. Tocar para desmarcar (sem arrastar) ----------
  await E.page.click(`#agProv .sg[data-prov] .mais-b`);
  await E.page.click('.pop button:has-text("Desmarcar")');
  ok(await ateQue(async () => (await marcDe(P2)).length === 0 && (await dadosDe(P2)).estado === 'visita_por_marcar', 6000), '7: «Desmarcar» no menu da provisória faz o mesmo, sem arrastar');
  await E.page.waitForSelector(bolha('Cliente Fictício Beta'), { timeout: 6000 });

  // ---------- 8. Vagas indisponíveis não aceitam; sem rede nada se perde ----------
  const diaA = diaIso(ini1);
  await bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'ferias', public.ag_hora('${diaA}', '00:00'), public.ag_hora('${soma(diaA, 1)}', '00:00'))`);
  await reler(E.page);
  const nAus = await nMarc();
  await arrastaRato(E.page, pegaDe('Cliente Fictício Beta'), async () => `#agSemana .ag-vaga.indisp[data-tec="${TEC}"][data-dia="${diaA}"]`);
  ok(await E.page.$('#agConfirma') === null && await nMarc() === nAus, '8: largar numa vaga de ausência não abre a confirmação nem grava');
  await bd.sql(`delete from public.ausencias`);
  await reler(E.page);
  await E.ctx.setOffline(true);
  const nRede = await nMarc();
  let ini3 = null;
  await arrastaRato(E.page, pegaDe('Cliente Fictício Beta'), async () => { ini3 = await vagaLivre(E.page, [ini1, ini2]); return ini3 ? vagaSel(ini3) : null; });
  await espera(500);
  ok(await E.page.$('#agConfirma') === null, '8: sem rede a confirmação nem abre', await toastTxt(E.page));
  ok(/Sem rede/.test(await toastTxt(E.page)), '8: sem rede diz porquê', await toastTxt(E.page));
  await E.ctx.setOffline(false);
  await espera(400);
  ok(await nMarc() === nRede && (await dadosDe(P2)).estado === 'visita_por_marcar', '8: sem rede nada se grava');
  ok(await E.page.$(bolha('Cliente Fictício Beta')) !== null, '8: e a bolha continua em «Por marcar»');

  // ---------- 9. O técnico: grelha e as marcações dele, sem bolhas, sem provisórias de outros, sem arrastar ----------
  await bd.sql(`insert into public.tecnicos (nome, cor, email, zonas) values ('Outro Técnico', '#aa3355', 'outro@registo-teste.invalid', '{}')`);
  const OUTRO = (await bd.json(`select id from public.tecnicos where nome = 'Outro Técnico'`))[0].id;
  const diaP = soma(D, 1);
  await poeEstado(P3, 'visita_marcada');
  await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) values
    ('${P3}', 'visita', array['${OUTRO}']::uuid[], public.ag_hora('${diaP}', '15:00'), public.ag_hora('${diaP}', '16:00'), 'proposta', 'escritorio'),
    ('${P2}', 'visita', array['${TEC}']::uuid[], public.ag_hora('${diaP}', '10:00'), public.ag_hora('${diaP}', '11:00'), 'proposta', 'escritorio')`);
  await poeEstado(P2, 'visita_marcada');
  await reler(E.page);
  ok(await E.page.$eval('#agProvSec', (x) => !x.hidden) && (await E.page.$$('#agProv .sg[data-prov]')).length === 2, '9: o escritório vê as duas provisórias em «Por confirmar»');
  const T = await entrar(CONTAS.tecnico);
  await agenda(T.page, D);
  const cartoesT = await ateQue(async () => { const r = await T.page.$$eval('#agSemana .ag-c.ag-m', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' '))); return r.length ? r : null; }, 6000);
  ok(cartoesT && cartoesT.some((t) => /Beta/.test(t) && /Por confirmar/.test(t)), '9: o técnico vê a provisória dele (cartão tracejado)', cartoesT);
  ok(cartoesT && !cartoesT.some((t) => /Gama/.test(t)), '9: mas não vê a provisória de outro técnico', cartoesT);
  ok(cartoesT && cartoesT.some((t) => /Alfa/.test(t)), '9: vê as marcações firmes, também as de outros');
  ok(await T.page.$eval('#agPorSec', (x) => x.hidden || x.offsetParent === null) && (await T.page.$$('#agPor .ag-bolha')).length === 0, '9: o técnico não vê a faixa «Por marcar» nem bolhas');
  ok(await T.page.$eval('#agProvSec', (x) => x.hidden || x.offsetParent === null), '9: nem a lista «Por confirmar»');
  ok((await T.page.$$('.ag-pega')).length === 0, '9: nem pegas de arrastar');
  const cT = await centro(T.page, '#agSemana .ag-c.ag-m');
  await T.page.mouse.move(cT.x, cT.y); await T.page.mouse.down(); await T.page.mouse.move(cT.x + 40, cT.y + 30, { steps: 6 });
  ok((await T.page.$$('#agSemana .ag-vaga')).length === 0, '9: arrastar como técnico não mostra vagas');
  await T.page.mouse.up();
  ok(await T.page.$('#agConfirma') === null, '9: nem abre confirmações');
  ok(T.ctx.erros.length === 0, '9: o técnico sem erros de JavaScript', T.ctx.erros);
  await T.ctx.close();
  await bd.sql(`delete from public.marcacoes where pedido_id in ('${P2}', '${P3}'); update public.pedidos set dados = dados || '{"estado":"visita_por_marcar"}'::jsonb where id = '${P2}'`);

  // ---------- 10. Com o dedo (iPad): arrastar a bolha para a vaga, e a provisória ----------
  const I = await entrar(CONTAS.escritorio, { largura: 1024, altura: 768, tatil: true });
  await agenda(I.page, D);
  await I.page.waitForSelector(bolha('Cliente Fictício Beta'), { timeout: 6000 });
  const ptAlvos = await I.page.$$eval('#agPor .ag-pega, #agPor .ag-bolha .btn, #agPor .ag-bolha .mais-b', (xs) => xs.map((x) => { const b = x.getBoundingClientRect(); return Math.min(b.width, b.height); }));
  ok(ptAlvos.length >= 3 && ptAlvos.every((v) => v >= 44), '10: no iPad a pega e os botões das bolhas têm alvos de toque de 44 px', ptAlvos);
  let ini4 = null;
  await arrastaToque(I.page, pegaDe('Cliente Fictício Beta'), async () => { ini4 = await vagaLivre(I.page, [ini1]); return ini4 ? vagaSel(ini4) : null; });
  const txtI = await confirma(I.page);
  ok(txtI && /Cliente Fictício Beta/.test(txtI), '10: arrastar com o dedo abre a confirmação', txtI);
  if (txtI) await I.page.tap('#agc-prov');
  const mI = await ateQue(async () => { const r = await marcDe(P2); return r.length && r[0].estado === 'proposta' ? r : null; }, 6000);
  ok(mI && mI[0].i === Date.parse(ini4) / 1000, '10: e marca a provisória na vaga do dedo', mI);
  ok(I.ctx.erros.length === 0, '10: iPad sem erros de JavaScript', I.ctx.erros);
  await I.ctx.close();

  // ---------- 11. Da Tabela às bolhas: «Marcar a visita» leva à agenda com o pedido escolhido (pedido do dono, 07/12/2026) ----------
  // Medição: antes, o menu da Tabela abria a ficha com a agenda lá dentro (pill, item, ficha, vaga, confirmar: 5 toques, e
  // ficava-se na ficha). Agora: a pill, o item, a vaga e «Marcar»: 4 toques, e o pedido muda de estado sozinho.
  await bd.sql(`delete from public.marcacoes where pedido_id = '${P3}'`);
  await poeEstado(P3, 'novo', { esperaDe: null, esperaMotivo: null });
  await reler(E.page);
  await E.page.evaluate(() => { location.hash = '#gerir'; });
  await E.page.waitForSelector(`#tabela .tb-r[data-id="${P3}"] .tb-estado`, { state: 'visible', timeout: 8000 });
  let toques11 = 0;
  const toque11 = async (sel) => { await E.page.locator(sel).locator('visible=true').first().click(); toques11++; };
  await toque11(`#tabela .tb-r[data-id="${P3}"] .tb-estado .tb-pill`);
  await E.page.waitForSelector('.pop button:has-text("Marcar a visita (agenda)")', { timeout: 4000 });
  await toque11('.pop button:has-text("Marcar a visita (agenda)")');
  ok(await E.page.waitForSelector('#agEscolha', { state: 'visible', timeout: 5000 }).then(() => true, () => false), '11: o item leva à agenda, com a faixa da escolha');
  ok(/A marcar: Cliente Fictício Gama/.test(await E.page.$eval('#agEscolha', (x) => x.innerText)), '11: com o pedido já escolhido');
  ok(await E.page.$eval('#sheetWrap', (x) => x.hidden), '11: sem abrir a ficha pelo caminho');
  const vaga11 = await vagaLivre(E.page);
  ok(!!vaga11, '11: há uma vaga livre');
  await toque11(vagaSel(vaga11));
  ok(!!(await confirma(E.page)), '11: a vaga abre a confirmação');
  await toque11('#agc-ok');
  ok(await ateQue(async () => (await dadosDe(P3)).estado === 'visita_marcada', 6000), '11: largar na vaga muda o estado para «Visita marcada» sozinho', (await dadosDe(P3)).estado);
  ok(toques11 === 4, '11: da Tabela à visita marcada: 4 toques (eram 5)', toques11);

  const erros = E.ctx.erros, consola = E.ctx.consola.filter((m) => !/net::ERR_(INTERNET_DISCONNECTED|BLOCKED_BY_CLIENT|FAILED)|Failed to load resource/.test(m));
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  ok(consola.length === 0, 'sem erros na consola além dos que se provocaram', consola);
  await fim();
} catch (e) { await rebentou(e); }
