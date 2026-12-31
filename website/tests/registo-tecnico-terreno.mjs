/* Registo: o técnico no terreno (Bloco 4). Postgres local com os SQL de produção e dados inventados
   (website/tests/registo/), stub do Supabase, Chromium com o relógio parado numa segunda-feira às 10:00 de Lisboa.
   Corre no tablet deitado (1180x820), no tablet ao alto (768x1024) e no telemóvel (390x844), com o papel técnico, e no
   fim como chefe, para provar que nada mudou para ele sem querer.
   1. «Entregar ao escritório» num toque junto à assinatura: quando o cliente assina o relatório de intervenção (RI), a
      faixa de entrega aparece no fundo do ecrã, à vista sem deslizar, e um toque guarda o RI e entrega o trabalho (o passo
      «Fechar o trabalho» como concluído, que já existia), com «Desfazer». Se falta alguma coisa, a faixa diz o quê.
      Sem rede a entrega fica na fila do aparelho e não duplica quando a rede volta.
   2. O nome de quem assina vem preenchido com o contacto do pedido (ou o cliente), editável, e nunca se escreve por cima
      do que o técnico escreveu.
   3. As colunas de valores vazias não aparecem: no RI (ecrã, impressão e PDF) e na folha de obra que o técnico lê; o
      escritório chega a todas com «Mostrar valores». O técnico continua sem ver euros.
   4. «O meu dia» começa pelo trabalho de agora (ou o próximo), com um só botão cheio; os números ficam por baixo. Sem
      trabalhos hoje, diz-se isso e mostra-se o próximo dia com trabalho.
   5. Alvos de toque de 44 px ou mais no que este bloco toca e nada transborda em 768 de largura.
   Depois, as correções da revisão do bloco: «Desfazer» e o dia que se vê sem rede (a marcação reposta quando a rede
   volta), entregar antes da hora marcada, a marcação provisória, o foco do teclado, o outro aparelho que muda o estado,
   a faixa quando falta alguma coisa («limpar» ou «Desbloquear»), o técnico que assina depois do cliente, «Obra
   concluída: Não» com «Fechar o trabalho» na faixa, quem é o trabalho de agora, o dia já todo feito, o telemóvel
   deitado e o «Valor Total» calculado no relatório do escritório.
   A medição de antes (commit d4d6e99, o mesmo percurso, com MDM_REGISTO_DIR a apontar para a cópia antiga): 8 toques,
   4 campos escritos (90 teclas), 2 assinaturas e 4 deslizes no tablet (8 no telemóvel) desde abrir a app até entregar.
   Uso: node website/tests/registo-tecnico-terreno.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED, REGISTO, listasDeHoje } from './registo/comum.mjs';

const APARELHOS = [
  { nome: 'deitado', largura: 1180, altura: 820, tatil: true, tablet: true },
  { nome: 'alto', largura: 768, altura: 1024, tatil: true, tablet: true },
  { nome: 'telemovel', largura: 390, altura: 844, tatil: true, tablet: false },
];
const ANTES = { toques: 8, campos: 4, deslizes: { deitado: 4, alto: 4, telemovel: 8 } };
// Uma segunda-feira de trabalho, às 10:00 de Lisboa (hora de inverno, igual a UTC).
const HOJE = '2028-03-06', AGORA = new Date('2028-03-06T10:00:00Z'), QUINTA = '2028-03-09';
const HA = (dia, hh) => `public.ag_hora('${dia}', '${hh}')`;
const pedido = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];
const marcEstado = async (id) => (await bd.sql(`select estado from public.marcacoes where id = ${id}`)).trim();
const CAP = process.env.B4_CAPTURAS || '';
const captura = async (page, nome) => { if (CAP) await page.screenshot({ path: path.join(CAP, nome + '.png') }); };

async function entrar(conta, ap, quando) {
  const ctx = await aparelho({ largura: ap.largura, altura: ap.altura, tatil: !!ap.tatil });
  await ctx.clock.setFixedTime(quando || AGORA);
  const page = await abre(ctx);
  page.__dialogos = [];
  page.on('dialog', (d) => { page.__dialogos.push(d.message()); d.accept().catch(() => {}); });
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  await espera(400);
  return { ctx, page };
}
// Contar como uma pessoa: cada toque, cada campo escrito e cada vez que é preciso deslizar para chegar ao que se toca.
function zera(page) { page.__m = { toques: 0, campos: 0, teclas: 0, deslizes: 0, gestos: 0 }; }
async function aVista(page, loc) {
  const fora = await loc.evaluate((e) => { const r = e.getBoundingClientRect(); return r.bottom > window.innerHeight || r.top < 0 || r.right > window.innerWidth || r.left < 0; });
  if (fora) { page.__m.deslizes++; await loc.scrollIntoViewIfNeeded(); await espera(120); }
}
async function toca(page, sel) { const l = page.locator(sel).locator('visible=true').first(); await aVista(page, l); await l.click(); page.__m.toques++; }
async function escreve(page, sel, txt) { const l = page.locator(sel).locator('visible=true').first(); await aVista(page, l); await l.fill(txt); page.__m.campos++; page.__m.teclas += txt.length; }
async function assina(page, sel) {
  await page.evaluate(() => { document.getElementById('toast').hidden = true; });
  const l = page.locator(sel).first(); await aVista(page, l);
  const b = await l.boundingBox();
  await page.mouse.move(b.x + 10, b.y + b.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 6, { steps: 4 }); await page.mouse.move(b.x + b.width - 10, b.y + b.height - 6, { steps: 4 }); await page.mouse.up();
  page.__m.gestos++; await espera(200);
}
const reler = async (page) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await espera(900); };
const semTravessao = (t) => !/[\u2013\u2014]/.test(t || '');
// O que está no ecrã, dentro da janela, sem deslizar.
const naJanela = (page, sel) => page.evaluate((s) => {
  const e = [...document.querySelectorAll(s)].find((x) => x.offsetParent !== null || x.getClientRects().length);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { dentro: r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight + 0.5 && r.right <= window.innerWidth + 0.5, top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), alt: window.innerHeight };
}, sel);
// Os cabeçalhos à vista de uma tabela.
const cabecalhos = (page, sel) => page.$$eval(sel + ' thead th', (ths) => ths.filter((t) => getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().width > 0).map((t) => t.textContent.trim()));
// «O meu dia»: o que se vê ao entrar.
const dia = (page) => page.evaluate(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const topo = (e) => (vis(e) ? Math.round(e.getBoundingClientRect().top) : null);
  const cs = [...document.querySelectorAll('#hjFila .td-hoje .td-c')];
  const a = document.querySelector('#hjFila .td-c.td-agora');
  const cheios = (raiz) => [...raiz.querySelectorAll('button.btn, a.btn')].filter((b) => vis(b) && !b.classList.contains('btn-ghost'));
  const bt = a ? cheios(a)[0] : null, rb = bt ? bt.getBoundingClientRect() : null;
  const alvos = a ? [...a.querySelectorAll('button, a')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; }) : [];
  return {
    ordemDom: cs.map((c) => c.dataset.marc), ordemEcra: cs.slice().sort((x, y) => x.getBoundingClientRect().top - y.getBoundingClientRect().top).map((c) => c.dataset.marc),
    agora: a ? { marc: a.dataset.marc, txt: a.innerText.replace(/\s+/g, ' '), topo: topo(a), mapa: (a.querySelector('a.td-mapa') || {}).href || '', quando: (a.querySelector('.td-quando') || {}).textContent || '',
      cheios: cheios(a).map((b) => b.textContent.trim()), botaoFundo: rb ? Math.round(rb.bottom) : null,
      // À vista a sério: dentro da janela e sem nada por cima (a barra de baixo, por exemplo).
      botaoLivre: !!rb && rb.top >= 0 && rb.bottom <= window.innerHeight && bt.contains(document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2)) } : null,
    cheiosFila: cheios(document.getElementById('hjFila')).map((b) => b.textContent.trim()),
    kpis: topo(document.getElementById('hjKpis')), fila: topo(document.querySelector('#v-hoje .hj-fila')), filaFundo: vis(document.querySelector('#v-hoje .hj-fila')) ? Math.round(document.querySelector('#v-hoje .hj-fila').getBoundingClientRect().bottom) : null,
    alvos, alt: window.innerHeight, largura: document.documentElement.scrollWidth, janela: window.innerWidth, hash: location.hash,
    texto: document.getElementById('v-hoje').innerText, chip: ([...document.querySelectorAll('#hjFilaChips .chip')].find((c) => c.getAttribute('aria-pressed') === 'true') || {}).textContent || '',
    vazio: (document.querySelector('#hjFila .td-vazio') || {}).textContent || '',
    proximo: document.querySelector('#hjFila .td-proximo') ? { txt: document.querySelector('#hjFila .td-proximo').innerText.replace(/\s+/g, ' '), topo: topo(document.querySelector('#hjFila .td-proximo')), n: document.querySelectorAll('#hjFila .td-proximo .td-c').length, mapa: (document.querySelector('#hjFila .td-proximo a.td-mapa') || {}).href || '' } : null,
  };
});
// A faixa de entrega no RI.
const faixa = (page) => page.evaluate(() => {
  const f = document.getElementById('riEntrega'), b = document.getElementById('riEntregar');
  const vis = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const r = vis(f) ? f.getBoundingClientRect() : null, rb = vis(b) ? b.getBoundingClientRect() : null;
  const palco = document.querySelector('#riWrap .folha-palco');
  return { visivel: vis(f), txt: vis(f) ? f.innerText.replace(/\s+/g, ' ') : '', dentro: !!r && r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.left >= 0 && r.right <= window.innerWidth + 0.5,
    botao: rb ? { t: b.textContent.trim(), w: Math.round(rb.width), h: Math.round(rb.height), dentro: rb.top >= 0 && rb.bottom <= window.innerHeight + 0.5 && rb.right <= window.innerWidth + 0.5, cheio: !b.classList.contains('btn-ghost'), desligado: b.disabled } : null,
    transborda: document.documentElement.scrollWidth > window.innerWidth, palcoTransborda: palco ? palco.scrollWidth > palco.clientWidth + 1 : null };
});
// Um cartão de «O meu dia»: as classes, o estado escrito e os botões (os cheios à parte).
const cartao = (page, id) => page.evaluate((m) => {
  const c = document.querySelector(`#hjFila .td-c[data-marc="${m}"]`);
  if (!c) return null;
  const bts = [...c.querySelectorAll('.td-b button')].filter((b) => b.getClientRects().length);
  return { feita: c.classList.contains('feita'), agora: c.classList.contains('td-agora'), est: (c.querySelector('.td-est') || {}).textContent || '', quando: (c.querySelector('.td-quando') || {}).textContent || '',
    botoes: bts.map((b) => b.textContent.trim()), cheios: bts.filter((b) => !b.classList.contains('btn-ghost')).map((b) => b.textContent.trim()), txt: c.innerText.replace(/\s+/g, ' ') };
}, id);
const aviso = (page) => page.$eval('#toast', (x) => (x.hidden ? { txt: '', bts: [] } : { txt: x.textContent, bts: [...x.querySelectorAll('button')].map((b) => b.textContent.trim()) }));
const foco = (page) => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'BODY' : (a.id ? '#' + a.id : a.tagName + '.' + String(a.className).split(' ').slice(0, 2).join('.')); });
// Um relatório de intervenção completo (o modelo de riVazio), para pôr num pedido sem passar pelo ecrã.
const vazias = (n, o) => Array.from({ length: n }, () => ({ ...o }));
const ASS = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const riDe = (id, extra) => ({ id, grupo: id, num: '', numProv: false, pag: '1', de: '1', dataInicio: '2028-03-06', tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '',
  cliente: 'Cliente Fictício', morada: 'Rua Inventada', contacto: '900 000 000', tipo: {}, tipoOutro: '',
  linhas: vazias(10, { desc: '', tec: '', data: '', ini: '', fim: '' }), horasNormais: '', horasExtras: '',
  materiais: vazias(12, { desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' }),
  orcSim: false, orcNao: false, orcNum: '', obs: ['Trabalho feito (dados inventados)', '', '', '', '', ''], taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
  concluidaNao: false, concluidaSim: false, assTec: '', cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: '', equip: [], guardadoEm: new Date().toISOString(), ...extra });
const assinado = (extra) => ({ assTec: ASS, assCli: ASS, assinadoEm: '2028-03-06T09:55:00.000Z', concluidaSim: true, cliNome: 'Sr. Fictício', ...extra });
const tecValores = (page) => page.evaluate(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const corpo = document.getElementById('riWrap').cloneNode(true); corpo.querySelectorAll('.ri-pfoot').forEach((x) => x.remove());
  return { vun: [...document.querySelectorAll('#riPg input[aria-label="Valor unitário"]')].filter(vis).length, vtot: [...document.querySelectorAll('#riPg input[aria-label="Valor total"]')].filter(vis).length,
    total: vis(document.getElementById('riMatTotal')), euro: corpo.textContent.includes('€'), botao: vis(document.getElementById('riValBt')) };
});

try {
  await prepara('registo-tecnico-terreno');
  // O relógio da página está em 2028: a sessão do stub tem de valer até lá (senão a biblioteca do Supabase recusa-a).
  stub.validade = 3 * 366 * 86400;
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  const marca = async (p, tipo, ini, fimM, estado = 'marcada') => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${p}', '${tipo}', array['${TEC}']::uuid[], ${ini}, ${fimM}, '${estado}', 'escritorio') returning id`)).trim().split('\n')[0]);
  const poe = (p, extra) => bd.sql(`update public.pedidos set dados = dados || $j$${JSON.stringify(extra)}$j$::jsonb where id = '${p}'`);
  const P1 = PED(1), P5 = PED(5);
  // O trabalho de agora de cada aparelho: um pedido diferente, com contacto no pedido (deitado e telemóvel) ou sem ele (alto).
  const DO_APARELHO = { deitado: { p: PED(2), cliente: 'Cliente Fictício Beta', contacto: 'D. Marta Fictícia', rua: 'Rua Inventada 2' },
    alto: { p: PED(3), cliente: 'Cliente Fictício Gama', contacto: null, rua: 'Rua Inventada 3' },
    telemovel: { p: PED(6), cliente: 'Cliente Fictício Zeta', contacto: 'Sr. Zeferino Fictício', rua: 'Rua Inventada 6' } };
  for (const k of Object.keys(DO_APARELHO)) {
    const x = DO_APARELHO[k];
    await poe(x.p, { estado: 'visita_marcada', tipo: 'reparacao', contactoNome: x.contacto, descricao: 'Ar condicionado da sala não arrefece (dados inventados)' });
  }
  await poe(P1, { estado: 'visita_marcada' }); await poe(P5, { estado: 'visita_marcada' });

  for (const ap of APARELHOS) {
    const N = ap.nome, X = DO_APARELHO[N], P = X.p;
    // O dia do técnico: uma manutenção já feita às 08:00, o trabalho de agora (09:30 a 11:00) e uma visita às 14:00.
    await bd.sql('delete from public.marcacoes');
    const mFeita = await marca(P5, 'manutencao', HA(HOJE, '08:00'), HA(HOJE, '08:45'), 'feita');
    const mAgora = await marca(P, 'reparacao', HA(HOJE, '09:30'), HA(HOJE, '11:00'));
    const mDepois = await marca(P1, 'visita', HA(HOJE, '14:00'), HA(HOJE, '15:00'));
    const T = await entrar(CONTAS.tecnico, ap);
    const pg = T.page;
    await pg.waitForSelector('#hjFila .td-hoje .td-c', { timeout: 10000 });
    await espera(300);
    zera(pg);
    await captura(pg, `depois-${N}-1-dia`);

    // ---------- 4. «O meu dia» começa pelo trabalho ----------
    const d = await dia(pg);
    ok(d.hash === '#hoje' && /O meu dia/.test(d.chip), `${N} 4: o técnico entra em «O meu dia» sem tocar em nada`, [d.hash, d.chip]);
    ok(d.agora && Number(d.agora.marc) === mAgora, `${N} 4: o trabalho de agora (09:30 a 11:00, às 10:00) é o que está em destaque`, d.agora && d.agora.marc);
    ok(d.agora && d.ordemEcra[0] === String(mAgora), `${N} 4: e é o primeiro cartão no ecrã, à frente do que já está feito`, d.ordemEcra);
    ok(d.ordemDom.join(',') === [mFeita, mAgora, mDepois].join(','), `${N} 4: a lista do dia continua completa e por ordem de hora`, d.ordemDom);
    ok(d.agora && /Agora/.test(d.agora.quando), `${N} 4: o cartão diz que é o trabalho de agora`, d.agora && d.agora.quando);
    ok(d.agora && d.agora.txt.includes(X.cliente) && /09:30/.test(d.agora.txt) && /Reparação/.test(d.agora.txt) && /Ar condicionado da sala não arrefece/.test(d.agora.txt),
      `${N} 4: com o cliente, a hora e o que é para fazer`, d.agora && d.agora.txt);
    ok(d.agora && /google\.com\/maps/.test(d.agora.mapa) && d.agora.mapa.includes(encodeURIComponent(X.rua)) && d.agora.txt.includes(X.rua), `${N} 4: e a morada com ligação para o mapa`, d.agora && d.agora.mapa);
    ok(d.agora && d.agora.cheios.length === 1 && d.agora.cheios[0] === 'Cheguei', `${N} 4: um só botão cheio no cartão, o passo seguinte (antes de chegar é «Cheguei», 28/12/2026)`, d.agora && d.agora.cheios);
    ok(d.cheiosFila.length === 1, `${N} 4: e nenhum outro botão cheio nos cartões do dia`, d.cheiosFila);
    ok(d.agora && d.agora.botaoLivre, `${N} 4: o botão do passo seguinte vê-se ao entrar, sem deslizar e sem nada por cima`, d.agora && [d.agora.botaoFundo, d.alt]);
    ok(d.agora && d.kpis === null && !/Para enviar|Atrasados|Alertas/i.test(d.texto.replace('Atrasados ou para hoje', '')), `${N} 4: os números do escritório não aparecem ao técnico (28/12/2026; antes ficavam por baixo do dia)`, [d.agora && d.agora.topo, d.filaFundo, d.kpis]);
    ok(d.alvos.length >= 4 && d.alvos.every((a) => a.h >= 44 && a.w >= 44), `${N} 5: no cartão de agora, todos os alvos têm 44 px ou mais`, d.alvos.filter((a) => a.h < 44 || a.w < 44));
    ok(d.largura <= d.janela, `${N} 5: «O meu dia» não transborda para o lado`, [d.largura, d.janela]);
    ok(!d.texto.includes('€') && semTravessao(d.texto), `${N} 4: sem euros nem travessões no ecrã do técnico`);

    // ---------- O percurso: começar, preencher, assinar ----------
    await toca(pg, '#hjFila .td-agora .td-b .btn:has-text("Começar")');
    // No telemóvel abre o registo rápido (28/12/2026); este percurso é o do relatório completo.
    if (N === 'telemovel') { await pg.waitForSelector('#tmFeito'); await espera(500); await toca(pg, '#tmModo'); }
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
    await espera(600);
    // 2. O nome de quem assina já vem.
    const nome0 = await pg.$eval('#riPg input[aria-label="Nome do cliente"]', (e) => ({ v: e.value, ro: e.readOnly, h: Math.round(e.getBoundingClientRect().height) }));
    ok(nome0.v === (X.contacto || X.cliente), `${N} 2: o nome de quem assina vem com ${X.contacto ? 'o contacto do pedido' : 'o nome do cliente (o pedido não tem contacto)'}`, nome0);
    ok(nome0.ro === false, `${N} 2: e o campo edita-se`, nome0);
    ok(nome0.h >= 44, `${N} 5: o campo do nome de quem assina tem 44 px ou mais de altura (também no telemóvel)`, nome0.h);
    const alvosVal = await pg.evaluate(() => [...document.querySelectorAll('#riPg .ri-vald input.rf, #riPg .ri-limpar[data-campo="assCli"]')].filter((e) => e.getClientRects().length).map((e) => ({ t: e.getAttribute('aria-label') || e.textContent.trim(), h: Math.round(e.getBoundingClientRect().height), w: Math.round(e.getBoundingClientRect().width) })));
    ok(alvosVal.length === 5 && alvosVal.every((a) => a.h >= 44 && a.w >= 44), `${N} 5: na validação pelo cliente, o nome, as observações e o «limpar» têm 44 px ou mais`, alvosVal);
    const folhaRi = await pg.evaluate(() => { const s = document.querySelector('#riPg .ri-sheet'), f = document.querySelector('#riPg .ri-pfoot').getBoundingClientRect(), p = document.getElementById('riPg').getBoundingClientRect(); return { cabe: f.bottom <= p.bottom + 1, sobra: s.scrollHeight - s.clientHeight }; });
    ok(folhaRi.cabe && folhaRi.sobra <= 1, `${N} 5: e a folha do relatório continua inteira (o rodapé cabe)`, folhaRi);
    const riGrav = await ateQue(async () => { const x = (await pedido(P)).dados; return (x.ris || []).length ? x.ris[0] : null; }, 8000);
    ok(riGrav && riGrav.cliNome === (X.contacto || X.cliente), `${N} 2: o nome fica gravado no relatório`, riGrav && riGrav.cliNome);
    // 3. O técnico não vê colunas de valores.
    const v0 = await tecValores(pg);
    const cab0 = await cabecalhos(pg, '#riPg .ri-wrap-mat');
    ok(!cab0.includes('Val. Unit.') && !cab0.includes('Valor Total') && cab0.includes('Quant.') && cab0[0] === 'Materiais Utilizados - Designação', `${N} 3: no RI do técnico, a tabela de materiais não tem as colunas de valores`, cab0);
    ok(v0.vun === 0 && v0.vtot === 0 && !v0.total && !v0.euro && !v0.botao, `${N} 3: nem campos de valor, nem total, nem euros, nem maneira de os mostrar`, v0);
    // As horas não pedem mais nenhum toque: as de «Das» e «às» contam ao assinar (28/12/2026).
    await toca(pg, '#riPg .ri-tipo input[type=checkbox]');
    await escreve(pg, '#riPg input[aria-label="Material"]', 'Condensador 35 uF');
    await toca(pg, '#riPg input[aria-label="Stock"]');
    await escreve(pg, '#riPg input[aria-label="Quantidade"]', '1');
    await escreve(pg, '#riPg input[aria-label="Observações 1"]', 'Substituído o condensador da unidade exterior e testado.');
    const f0 = await faixa(pg);
    // No próprio dia o fim fica por preencher (28/12/2026, terceira revisão): a faixa pede-o com a assinatura.
    ok(f0.visivel && f0.dentro && /falta a hora a que acabaste e assinar/i.test(f0.txt) && !f0.botao, `${N} 1: antes de assinar, a faixa diz o que falta (28/12/2026: diz sempre) e não oferece a entrega`, f0);

    await T.ctx.clock.setFixedTime(new Date(`${HOJE}T11:00:00Z`)); // o trabalho demorou uma hora
    if (N === 'alto') {
      // Falta «Obra concluída: Sim»: a faixa diz o que falta, ali mesmo, e não entrega. Este desvio não entra na medida
      // do percurso (só a assinatura do técnico, que se faria na mesma).
      const m0 = { ...pg.__m };
      await assina(pg, 'canvas[aria-label="Assinatura do técnico"]');
      const mTec = { ...pg.__m };
      await assina(pg, 'canvas[aria-label="Assinatura do cliente"]');
      const ff = await faixa(pg);
      ok(ff.visivel && ff.dentro && /falta/i.test(ff.txt) && /Obra concluída: Sim/.test(ff.txt), 'alto 1: assinado sem «Obra concluída: Sim», a faixa diz o que falta, à vista', ff);
      ok(!ff.botao, 'alto 1: e não oferece a entrega', ff.botao);
      ok((await pedido(P)).dados.estado === 'visita_marcada', 'alto 1: nada foi entregue');
      // Corrigir: limpar a assinatura do cliente, marcar «Sim» e assinar outra vez.
      await pg.locator('#riPg .ri-limpar[data-campo="assCli"]').scrollIntoViewIfNeeded();
      await pg.click('#riPg .ri-limpar[data-campo="assCli"]');
      await espera(200);
      const fl = await faixa(pg);
      ok(!fl.botao && /ficou concluída/.test(fl.txt) && /hora a que acabaste/.test(fl.txt), 'alto 1: limpar a assinatura do cliente continua sem oferecer a entrega, e a faixa pede a hora e se a obra ficou concluída', fl);
      pg.__m = { ...m0, gestos: mTec.gestos, deslizes: mTec.deslizes };
      await toca(pg, '#riAgoraFicou'); await espera(200);
      await assina(pg, 'canvas[aria-label="Assinatura do cliente"]');
    } else {
      // A hora a que acabou põe-se na faixa: com «Sim» já marcado na folha, ou num só toque com ele.
      if (N === 'deitado') await toca(pg, '#riPg input[aria-label="Obra concluída: sim"]');
      await assina(pg, 'canvas[aria-label="Assinatura do técnico"]');
      await toca(pg, N === 'deitado' ? '#riAgoraFim' : '#riAgoraFicou'); await espera(200);
      if (N === 'deitado') {
        // O técnico corrige o nome de quem assina (assina outra pessoa): fica o que ele escreveu.
        await pg.fill('#riPg input[aria-label="Nome do cliente"]', 'Sr. Outro Fictício');
      }
      await assina(pg, 'canvas[aria-label="Assinatura do cliente"]');
    }
    await captura(pg, `depois-${N}-3-assinado`);

    // ---------- 1. A entrega junto à assinatura ----------
    const f1 = await faixa(pg);
    ok(f1.visivel && f1.dentro, `${N} 1: o cliente assinou: a faixa de entrega está à vista, sem deslizar nem voltar atrás`, f1);
    ok(f1.botao && f1.botao.t === 'Entregar ao escritório' && f1.botao.dentro && f1.botao.cheio && !f1.botao.desligado, `${N} 1: com o botão cheio «Entregar ao escritório»`, f1.botao);
    ok(f1.botao && f1.botao.h >= 44 && f1.botao.w >= 44, `${N} 5: o botão de entregar tem 44 px ou mais`, f1.botao);
    ok(!f1.transborda, `${N} 5: a faixa não faz a página transbordar para o lado`, f1);
    if (N === 'alto') ok(f1.palcoTransborda === false, 'alto 5: em 768 de largura, o relatório não transborda para o lado', f1);
    ok(/Assinado/.test(f1.txt) && semTravessao(f1.txt), `${N} 1: a faixa diz que está assinado`, f1.txt);
    const sig = await pg.evaluate(() => { const c = document.querySelector('canvas[aria-label="Assinatura do cliente"]').getBoundingClientRect(), f = document.getElementById('riEntrega').getBoundingClientRect(), p = document.querySelector('#riWrap .folha-palco').getBoundingClientRect();
      return { topo: Math.round(c.top), fundo: Math.round(c.bottom), faixa: Math.round(f.top), palco: Math.round(p.top) }; });
    ok(sig.fundo <= sig.faixa + 1 && sig.topo >= sig.palco - 1, `${N} 1: e a assinatura que o cliente acabou de fazer continua à vista, por cima da faixa`, sig);
    const versaoAntes = (await pedido(P)).versao;

    if (N === 'alto') {
      // Sem rede: a entrega fica na fila do aparelho e não duplica quando a rede volta.
      await T.ctx.setOffline(true);
      await toca(pg, '#riEntregar');
      await espera(900);
      const t = await pg.$eval('#toast', (x) => (x.hidden ? '' : x.textContent));
      ok(/Sem rede/.test(t), 'alto 1: sem rede, a página diz que fica guardado no aparelho', t);
      ok(await pg.$eval('#riWrap', (e) => e.hidden), 'alto 1: e o relatório fecha, de volta a «O meu dia»');
      const semRede = await pedido(P);
      ok(semRede.dados.estado === 'visita_marcada' && semRede.versao === versaoAntes, 'alto 1: nada chegou ainda à base de dados', [semRede.dados.estado, semRede.versao]);
      const filaLocal = await pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)); return k ? JSON.parse(localStorage.getItem(k)).length : 0; });
      ok(filaLocal >= 1, 'alto 1: a entrega está na fila do aparelho', filaLocal);
      await T.ctx.setOffline(false);
      await reler(pg);
      const dep = await ateQue(async () => { const x = await pedido(P); return x.dados.estado === 'por_faturar' ? x : null; }, 15000);
      ok(!!dep, 'alto 1: com a rede de volta, o trabalho chega ao escritório («Por faturar»)', (await pedido(P)).dados.estado);
      const fechos = ((dep || {}).dados || { historico: [] }).historico.filter((h) => /^Trabalho fechado por /.test(h.texto)).length;
      ok(dep && dep.dados.ris.length === 1 && !!dep.dados.ris[0].assCli && dep.dados.ris[0].concluidaSim === true && fechos === 1, 'alto 1: um só relatório, assinado, e uma só entrega no histórico', dep && [dep.dados.ris.length, fechos]);
      ok(await ateQue(async () => (await marcEstado(mAgora)) === 'feita', 10000), 'alto 1: e a marcação fica feita', await marcEstado(mAgora));
      const v1 = (await pedido(P)).versao;
      await reler(pg); await reler(pg);
      const fim2 = await pedido(P);
      ok(fim2.versao === v1 && fim2.dados.ris.length === 1 && fim2.dados.historico.filter((h) => /^Trabalho fechado por /.test(h.texto)).length === 1, 'alto 1: voltar a ler não duplica nada', [v1, fim2.versao]);
      const filaDepois = await pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)); return k ? JSON.parse(localStorage.getItem(k)).length : 0; });
      ok(filaDepois === 0, 'alto 1: a fila do aparelho fica vazia', filaDepois);
    } else {
      if (N === 'telemovel') {
        // Dois toques seguidos (o dedo nervoso) entregam uma só vez.
        await pg.locator('#riEntregar').dblclick();
        pg.__m.toques++;
      } else await toca(pg, '#riEntregar');
      const dep = await ateQue(async () => { const x = await pedido(P); return x.dados.estado === 'por_faturar' ? x : null; }, 8000);
      ok(!!dep, `${N} 1: um toque entrega o trabalho ao escritório («Por faturar», o passo que já existia)`, (await pedido(P)).dados.estado);
      const ri = dep && dep.dados.ris[0];
      ok(dep && dep.dados.ris.length === 1 && !!ri.assCli && ri.concluidaSim === true && ri.obs[0] === 'Substituído o condensador da unidade exterior e testado.' && ri.materiais[0].desc === 'Condensador 35 uF',
        `${N} 1: o mesmo toque guardou o relatório assinado, com o que o técnico escreveu`, ri && [ri.obs[0], ri.materiais[0]]);
      ok(dep && dep.dados.historico.filter((h) => /^Trabalho fechado por /.test(h.texto)).length === 1, `${N} 1: uma só entrega no histórico`, dep && dep.dados.historico.slice(-3).map((h) => h.texto));
      // Começou-se às 10:00 sem «Cheguei»: é a hora de início (28/12/2026), também no tablet; e acabou-se às 11:00.
      const hs = ['10:00-11:00', 60];
      ok(ri && ri.linhas.filter((l) => l.ini).map((l) => `${l.ini}-${l.fim}`).join() === hs[0] && ri.totalMin === hs[1], `${N} 1: com a hora a que começou e a hora a que acabou, sem «Preencher horas»`, ri && [ri.totalMin, ri.linhas[0]]);
      ok(ri && ri.cliNome === (N === 'deitado' ? 'Sr. Outro Fictício' : X.contacto), `${N} 2: o nome de quem assinou é o que estava no campo${N === 'deitado' ? ' (o que o técnico escreveu, não o do pedido)' : ''}`, ri && ri.cliNome);
      ok(await ateQue(async () => (await marcEstado(mAgora)) === 'feita', 8000), `${N} 1: a marcação fica feita`, await marcEstado(mAgora));
      await espera(400);
      const t = await pg.$eval('#toast', (x) => (x.hidden ? null : { txt: x.textContent, bts: [...x.querySelectorAll('button')].map((b) => ({ t: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width) })) }));
      ok(t && /Entregue ao escritório/.test(t.txt) && t.bts.some((b) => b.t === 'Desfazer'), `${N} 1: o aviso diz «Entregue ao escritório» e tem «Desfazer»`, t);
      ok(t && t.bts.every((b) => b.h >= 44 && b.w >= 44), `${N} 5: «Desfazer» tem 44 px ou mais`, t && t.bts);
      ok(await pg.$eval('#riWrap', (e) => e.hidden), `${N} 1: o relatório fecha sozinho: o técnico volta a «O meu dia»`);
    }
    await captura(pg, `depois-${N}-4-entregue`);
    // A medida do percurso, desde abrir a app até entregar.
    const m = pg.__m;
    ok(m.toques <= 6 && m.toques < ANTES.toques, `${N}: do abrir a app até entregar, ${m.toques} toques (antes ${ANTES.toques}; limite 6)`, m);
    ok(m.campos <= 3 && m.campos < ANTES.campos, `${N}: ${m.campos} campos escritos (antes ${ANTES.campos}: o nome de quem assina já vem)`, m);
    ok(m.deslizes < ANTES.deslizes[N], `${N}: ${m.deslizes} deslizes (antes ${ANTES.deslizes[N]}: já não se volta ao cimo para entregar)`, m);
    ok(pg.__dialogos.length === 0, `${N}: sem diálogos do browser`, pg.__dialogos);
    console.log(`MEDIDA ${N}: ${JSON.stringify(m)}`);

    if (N === 'deitado') {
      // «Desfazer»: o pedido volta ao estado de antes, o relatório continua assinado e a marcação deixa de estar feita.
      await pg.click('#toast button:has-text("Desfazer")');
      const volta = await ateQue(async () => { const x = await pedido(P); return x.dados.estado === 'visita_marcada' ? x : null; }, 8000);
      ok(!!volta, 'deitado 1: «Desfazer» repõe o pedido em «Visita marcada»', (await pedido(P)).dados.estado);
      ok(volta && volta.dados.ris.length === 1 && !!volta.dados.ris[0].assCli, 'deitado 1: o relatório assinado fica como estava');
      ok(await ateQue(async () => (await marcEstado(mAgora)) !== 'feita', 8000), 'deitado 1: e a marcação deixa de estar feita', await marcEstado(mAgora));
      // No cartão de agora, o passo seguinte passa a ser a entrega: um toque, e continua a haver um só botão cheio.
      await ateQue(async () => /Entregar ao escritório/.test((await dia(pg)).agora ? (await dia(pg)).agora.cheios.join() : ''), 8000);
      const d2 = await dia(pg);
      ok(d2.agora && Number(d2.agora.marc) === mAgora && d2.agora.cheios.join() === 'Entregar ao escritório' && d2.cheiosFila.length === 1, 'deitado 4: depois de desfazer, o botão cheio do cartão de agora é «Entregar ao escritório»', d2.agora && d2.agora.cheios);
      await pg.evaluate(() => { document.getElementById('toast').hidden = true; });
      await pg.click('#hjFila .td-agora .td-b .btn:not(.btn-ghost)');
      ok(await ateQue(async () => (await pedido(P)).dados.estado === 'por_faturar', 8000), 'deitado 1: e esse toque entrega outra vez', (await pedido(P)).dados.estado);
      const outra = await pedido(P);
      ok(outra.dados.ris.length === 1, 'deitado 1: sempre com o mesmo relatório', outra.dados.ris.length);
      // O nome escrito pelo técnico nunca é reposto: abrir outra vez o relatório mostra o que ele escreveu.
      await ateQue(async () => (await marcEstado(mAgora)) === 'feita', 8000);
      await espera(500);
      await pg.evaluate(() => { document.getElementById('toast').hidden = true; });
      await pg.click(`#hjFila .td-c[data-marc="${mAgora}"] .td-b button:has-text("Continuar")`);
      await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
      await espera(300);
      ok((await pg.$eval('#riPg input[aria-label="Nome do cliente"]', (e) => e.value)) === 'Sr. Outro Fictício', 'deitado 2: ao abrir outra vez, o nome é o que o técnico escreveu');
      ok(!(await faixa(pg)).visivel, 'deitado 1: num trabalho já entregue, a faixa de entrega não aparece');
      // O PDF que o técnico guarda também não leva colunas de valores vazias.
      stub.limpa();
      await pg.click('#riPdf');
      const up = await ateQue(async () => stub.registo.find((r) => /^\/storage\/v1\/object\/relatorios\//.test(r.caminho) && r.metodo === 'POST' && r.status === 200) || null, 10000);
      const cam = await ateQue(async () => { const x = (await pedido(P)).dados.ris[0]; return x.pdf && x.pdf.caminho ? x.pdf.caminho : null; }, 8000);
      const fich = cam ? path.join(stub.pasta || '', 'relatorios', cam) : '';
      const txt = fich && fs.existsSync(fich) ? fs.readFileSync(fich).toString('latin1') : '';
      ok(!!up && txt.startsWith('%PDF-1.'), 'deitado 3: o técnico guarda o PDF do relatório', [!!up, cam]);
      ok(txt.includes('Condensador 35 uF') && txt.includes('Quant.') && !txt.includes('Val. Unit.') && !txt.includes('Valor Total') && !txt.includes('Total / Total a Transportar'),
        'deitado 3: o PDF leva o material e a quantidade, sem as colunas de valores vazias nem o total', txt.length);
      await pg.evaluate(() => document.getElementById('riFechar').click());
      await espera(300);
      // A folha de obra que o técnico lê: sem linhas, só a coluna que tem alguma coisa.
      await pg.click(`#hjFila .td-c[data-marc="${mDepois}"] .td-b button:has-text("Folha de obra")`);
      await pg.waitForSelector('#folhaWrap:not([hidden]) #folha');
      await espera(300);
      const cabF = await cabecalhos(pg, '#folha .f-tab');
      const folhaTxt = await pg.$eval('#folhaWrap', (e) => e.textContent);
      ok(cabF.join('|') === 'Designação', 'deitado 3: a folha de obra sem linhas mostra ao técnico só a coluna «Designação»', cabF);
      ok(!folhaTxt.includes('€') && !/Preço/.test(cabF.join()), 'deitado 3: e continua sem preços nem euros');
      await pg.evaluate(() => document.getElementById('folhaFechar').click());
      await espera(200);
      // Com linhas preparadas pelo escritório (referência e quantidade), as colunas aparecem.
      await poe(P1, { folha: { num: '901/2028', cliente: 'Cliente Fictício Alfa', morada: 'Rua Inventada 1', trabalhos: 'Substituir o filtro', observacoes: '', executante: 'Técnico Teste', emissao: HOJE, estado: 'aberta',
        linhas: [{ g: 'mat', ref: 'FILTRO-01', desc: 'Filtro de teste', qtd: 2, custo: 12.5, venda: 20 }], guardadaEm: new Date().toISOString(), totalCustos: 25, totalDebito: 40 } });
      await reler(pg);
      await pg.click(`#hjFila .td-c[data-marc="${mDepois}"] .td-b button:has-text("Folha de obra")`);
      await pg.waitForSelector('#folhaWrap:not([hidden]) #folha');
      await espera(300);
      const cabF2 = await cabecalhos(pg, '#folha .f-tab');
      const folha2 = await pg.$eval('#folhaWrap', (e) => ({ txt: e.textContent, vals: [...e.querySelectorAll('#folha input')].map((i) => i.value).join('|') }));
      ok(cabF2.join('|') === 'Referência|Designação|Quantidade', 'deitado 3: com uma linha com referência e quantidade, as três colunas aparecem', cabF2);
      ok(/FILTRO-01/.test(folha2.vals) && /Filtro de teste/.test(folha2.vals) && !folha2.txt.includes('€') && !/12,5|20,00|40,00|25,00/.test(folha2.vals + folha2.txt), 'deitado 3: com a referência e a quantidade, sem preços', folha2.vals);
      await pg.evaluate(() => document.getElementById('folhaFechar').click());
    }
    ok(T.ctx.erros.length === 0, `${N}: nenhum erro de JavaScript`, T.ctx.erros);
    await T.ctx.close();
  }

  // ---------- 4. Sem trabalhos hoje: diz-se isso e mostra-se o próximo dia com trabalho ----------
  await bd.sql('delete from public.marcacoes');
  await poe(PED(4), { estado: 'em_execucao' });
  const mQuinta = await marca(PED(4), 'instalacao', HA(QUINTA, '09:00'), HA(QUINTA, '12:00'));
  for (const ap of [APARELHOS[1], APARELHOS[2]]) {
    const N = ap.nome, T = await entrar(CONTAS.tecnico, ap);
    await T.page.waitForSelector('#hjFila .td-vazio, #hjFila .td-hoje', { timeout: 10000 });
    await espera(300);
    await captura(T.page, `depois-${N}-6-sem-trabalhos`);
    const d = await dia(T.page);
    ok(/Hoje não tens trabalhos marcados/.test(d.vazio), `${N} 4: sem trabalhos hoje, a página diz isso`, d.vazio);
    ok(d.proximo && /Próximo dia com trabalho/.test(d.proximo.txt) && /qui/i.test(d.proximo.txt) && /09\/03/.test(d.proximo.txt), `${N} 4: e mostra o próximo dia com trabalho (quinta, 09/03), que não é amanhã`, d.proximo && d.proximo.txt.slice(0, 80));
    ok(d.proximo && d.proximo.n === 1 && /Condomínio Fictício Delta/.test(d.proximo.txt) && /09:00/.test(d.proximo.txt) && /google\.com\/maps/.test(d.proximo.mapa), `${N} 4: com o cliente, a hora e a morada com mapa desse trabalho, à vista (sem abrir nada)`, d.proximo);
    ok(d.proximo && d.kpis === null, `${N} 4: sem os números do escritório`, [d.proximo && d.proximo.topo, d.kpis]);
    ok(!d.agora && d.cheiosFila.length === 0, `${N} 4: sem trabalho de hoje não há botão cheio de começar`, d.cheiosFila);
    ok(d.largura <= d.janela && semTravessao(d.texto) && !d.texto.includes('€'), `${N} 5: sem transbordar, sem travessões, sem euros`);
    ok(T.ctx.erros.length === 0, `${N} 4: nenhum erro de JavaScript`, T.ctx.erros);
    await T.ctx.close();
  }

  // ==================== Correções da revisão do Bloco 4 ====================
  const DEITADO = APARELHOS[0], ALTO = APARELHOS[1];
  const limpaPed = (p, extra) => poe(p, { estado: 'visita_marcada', tipo: 'reparacao', ris: [], chegadas: {}, ...extra });
  const filaAparelho = (page) => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)); return k ? JSON.parse(localStorage.getItem(k)).length : 0; });
  const fechos = (x) => x.dados.historico.filter((h) => /^Trabalho fechado por /.test(h.texto)).length;
  // Cada cenário corre por si: se um rebenta (um botão que não aparece), conta como falha e os seguintes correm na mesma.
  const cenario = async (nome, fn) => { try { await fn(); } catch (e) { ok(false, `${nome}: o cenário rebentou`, String((e && e.message) || e).slice(0, 300)); } };

  // ---------- Sem rede: «Desfazer», o dia que se vê e a marcação reposta quando a rede volta ----------
  await cenario('sem rede', async () => {
    await bd.sql('delete from public.marcacoes');
    const PA = PED(2), PB = PED(1);
    const mA = await marca(PA, 'reparacao', HA(HOJE, '09:30'), HA(HOJE, '11:00'), 'confirmada');
    const mB = await marca(PB, 'visita', HA(HOJE, '14:00'), HA(HOJE, '15:00'));
    await limpaPed(PA, { ris: [riDe('riRede', assinado({ marcacao: mA }))] }); await limpaPed(PB);
    const T = await entrar(CONTAS.tecnico, ALTO), pg = T.page;
    await pg.waitForSelector('#hjFila .td-agora', { timeout: 10000 });
    await espera(300);
    let d = await dia(pg);
    ok(d.agora && Number(d.agora.marc) === mA && d.agora.cheios.join() === 'Entregar ao escritório', 'rede: o trabalho de agora, já assinado, tem «Entregar ao escritório» como botão cheio', d.agora && d.agora.cheios);
    const v0 = (await pedido(PA)).versao;
    await T.ctx.setOffline(true);
    await pg.click('#hjFila .td-agora .td-b .btn:not(.btn-ghost)');
    await espera(800);
    let t = await aviso(pg);
    ok(/Sem rede/.test(t.txt) && t.bts.includes('Desfazer'), 'rede: entregar sem rede também tem «Desfazer» no aviso', t);
    let cA = await cartao(pg, mA), cB = await cartao(pg, mB);
    ok(cA && cA.feita && !cA.agora && /Feita/.test(cA.est) && cA.cheios.length === 0, 'rede: sem rede, o trabalho entregue fica logo como feito em «O meu dia» (já não é o de agora nem está «Em curso»)', cA);
    ok(cB && cB.agora && cB.cheios.join() === 'Cheguei' && /A seguir/i.test(cB.quando), 'rede: e o destaque, com o botão cheio, passa para o trabalho seguinte', cB);
    ok((await filaAparelho(pg)) === 1 && (await pedido(PA)).versao === v0, 'rede: a entrega está na fila do aparelho e nada chegou à base de dados');
    // «Desfazer» sem rede: volta tudo ao que era, no aparelho.
    if (t.bts.includes('Desfazer')) await pg.click('#toast button:has-text("Desfazer")');
    await espera(800);
    cA = await cartao(pg, mA);
    ok(cA && cA.agora && !cA.feita && cA.cheios.join() === 'Entregar ao escritório', 'rede: «Desfazer» sem rede repõe o trabalho como o de agora, por entregar', cA);
    await T.ctx.setOffline(false);
    await reler(pg);
    await ateQue(async () => (await filaAparelho(pg)) === 0, 15000);
    await espera(600);
    let x = await pedido(PA);
    ok(x.dados.estado === 'visita_marcada' && (await marcEstado(mA)) === 'confirmada', 'rede: com a rede de volta, o pedido continua em «Visita marcada» e a marcação confirmada', [x.dados.estado, await marcEstado(mA)]);
    // Entregar com rede e desfazer sem ela: quando a rede volta, a marcação deixa de estar feita.
    await ateQue(async () => { const c = await cartao(pg, mA); return c && c.cheios.join() === 'Entregar ao escritório'; }, 8000);
    await pg.evaluate(() => { document.getElementById('toast').hidden = true; });
    await pg.click(`#hjFila .td-c[data-marc="${mA}"] .td-b button:has-text("Entregar ao escritório")`);
    ok(await ateQue(async () => (await pedido(PA)).dados.estado === 'por_faturar', 8000) && await ateQue(async () => (await marcEstado(mA)) === 'feita', 8000), 'rede: com rede, a entrega passa o pedido a «Por faturar» e a marcação a feita', [(await pedido(PA)).dados.estado, await marcEstado(mA)]);
    await T.ctx.setOffline(true);
    t = await aviso(pg);
    ok(t.bts.includes('Desfazer'), 'rede: o aviso da entrega ainda tem «Desfazer»', t);
    if (t.bts.includes('Desfazer')) await pg.click('#toast button:has-text("Desfazer")');
    await espera(700);
    ok(/Sem rede/.test((await aviso(pg)).txt), 'rede: desfazer sem rede fica guardado no aparelho', await aviso(pg));
    await T.ctx.setOffline(false);
    await reler(pg);
    ok(await ateQue(async () => (await pedido(PA)).dados.estado === 'visita_marcada', 15000), 'rede: com a rede de volta, o pedido volta a «Visita marcada»', (await pedido(PA)).dados.estado);
    ok(await ateQue(async () => (await marcEstado(mA)) === 'confirmada', 10000), 'rede: e a marcação deixa de estar feita (volta a confirmada), em vez de ficar «Feita» para sempre', await marcEstado(mA));
    await reler(pg);
    cA = await cartao(pg, mA);
    ok(cA && cA.agora && !cA.feita && cA.cheios.join() === 'Entregar ao escritório', 'rede: em «O meu dia» o trabalho volta a ser o de agora, com «Entregar ao escritório»', cA);
    x = await pedido(PA);
    ok(x.dados.ris.length === 1 && !!x.dados.ris[0].assCli, 'rede: sempre com o mesmo relatório assinado', x.dados.ris.length);
    ok(T.ctx.erros.length === 0, 'rede: nenhum erro de JavaScript', T.ctx.erros);
    await T.ctx.close();
  });

  // ---------- Entregar antes da hora, a marcação provisória, o foco e o outro aparelho ----------
  await cenario('foco, provisória, cedo e outro aparelho', async () => {
    await bd.sql('delete from public.marcacoes');
    const PD = PED(6), PC = PED(3), PE = PED(5);
    const mD = await marca(PD, 'reparacao', HA(HOJE, '09:30'), HA(HOJE, '11:00'), 'proposta');
    const mC = await marca(PC, 'reparacao', HA(HOJE, '14:00'), HA(HOJE, '15:00'));
    const mE = await marca(PE, 'manutencao', HA(HOJE, '16:00'), HA(HOJE, '17:00'));
    await limpaPed(PD, { ris: [riDe('riProv', assinado({ marcacao: mD }))] });
    await limpaPed(PC, { ris: [riDe('riCedo', assinado({ marcacao: mC }))] });
    await limpaPed(PE, { tipo: 'manutencao', ris: [riDe('riOutro', assinado({ marcacao: mE }))] });
    const T = await entrar(CONTAS.tecnico, DEITADO), pg = T.page;
    await pg.waitForSelector('#hjFila .td-agora', { timeout: 10000 });
    await espera(300);
    // Com o teclado: o foco no botão cheio e Enter.
    await pg.focus('#hjFila .td-agora .td-b .btn:not(.btn-ghost)');
    await pg.keyboard.press('Enter');
    ok(await ateQue(async () => (await pedido(PD)).dados.estado === 'por_faturar', 8000) && await ateQue(async () => (await marcEstado(mD)) === 'feita', 8000), 'foco: Enter no botão cheio entrega o trabalho (marcação provisória das 09:30)', [(await pedido(PD)).dados.estado, await marcEstado(mD)]);
    await espera(400);
    let f = await foco(pg);
    ok(f !== 'BODY', 'foco: depois de entregar, o foco do teclado não fica perdido no corpo da página', f);
    ok(await pg.evaluate(() => { const a = document.activeElement; return !!a && (a.classList.contains('td-agora') || a.id === 'h-hj-fila' || !!a.closest('#hjFila')); }), 'foco: fica no cartão em destaque de «O meu dia» (ou no título do dia)', f);
    // «Desfazer»: a marcação provisória volta a provisória, não a marcada.
    await pg.click('#toast button:has-text("Desfazer")');
    ok(await ateQue(async () => (await pedido(PD)).dados.estado === 'visita_marcada', 8000), 'provisória: «Desfazer» repõe o pedido', (await pedido(PD)).dados.estado);
    ok(await ateQue(async () => (await marcEstado(mD)) === 'proposta', 8000), 'provisória: e a marcação volta a provisória (por confirmar), não a «marcada»', await marcEstado(mD));
    await espera(400);
    f = await foco(pg);
    ok(f !== 'BODY', 'foco: depois de «Desfazer», o foco também não fica perdido', f);
    // O trabalho das 14:00 entregue às 10:00: a marcação fica feita e o cartão deixa de estar «Em curso».
    await ateQue(async () => { const c = await cartao(pg, mC); return c && c.botoes.includes('Entregar ao escritório'); }, 8000);
    await pg.evaluate(() => { document.getElementById('toast').hidden = true; });
    await pg.click(`#hjFila .td-c[data-marc="${mC}"] .td-b button:has-text("Entregar ao escritório")`);
    ok(await ateQue(async () => (await pedido(PC)).dados.estado === 'por_faturar', 8000), 'cedo: o trabalho das 14:00 entrega-se às 10:00', (await pedido(PC)).dados.estado);
    ok(await ateQue(async () => (await marcEstado(mC)) === 'feita', 8000), 'cedo: e a marcação fica feita, mesmo antes da hora marcada', await marcEstado(mC));
    await reler(pg);
    const cC = await cartao(pg, mC);
    ok(cC && cC.feita && !cC.agora && /Feita/.test(cC.est) && !cC.botoes.includes('Cheguei') && !/cancelar ou repor/.test(cC.txt), 'cedo: em «O meu dia» o cartão fica «Feita», sem «Em curso», «Cheguei» nem avisos', cC);
    // Outro aparelho passa o pedido a «Por faturar» com o relatório aberto: o toque em «Entregar» não entrega e diz porquê.
    await pg.evaluate(() => { document.getElementById('toast').hidden = true; });
    await pg.click(`#hjFila .td-c[data-marc="${mE}"] .td-b button:has-text("Continuar")`);
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
    await espera(400);
    ok(((await faixa(pg)).botao || {}).t === 'Entregar ao escritório', 'outro aparelho: o relatório assinado tem a faixa com «Entregar ao escritório»', await faixa(pg));
    await bd.sql(`update public.pedidos set dados = dados || '{"estado":"por_faturar"}'::jsonb, versao = versao + 1 where id = '${PE}'`);
    const vE = (await pedido(PE)).versao;
    await pg.click('#riEntregar');
    await ateQue(async () => !(await faixa(pg)).visivel, 8000);
    const fE = await faixa(pg), tE = await aviso(pg), xE = await pedido(PE);
    ok(!fE.visivel, 'outro aparelho: a faixa desaparece assim que a página sabe que o pedido já não está em visita', fE);
    ok(/nada para entregar/.test(tE.txt) && /Por faturar/.test(tE.txt), 'outro aparelho: e o aviso diz porquê (o pedido já está em «Por faturar»)', tE);
    ok(xE.versao === vE && fechos(xE) === 0 && xE.dados.ris.length === 1, 'outro aparelho: nada se gravou por cima (sem segunda entrega nem relatório a mais)', [vE, xE.versao]);
    await pg.evaluate(() => document.getElementById('riFechar').click());
    ok(T.ctx.erros.length === 0, 'foco, provisória, cedo e outro aparelho: nenhum erro de JavaScript', T.ctx.erros);
    await T.ctx.close();
  });

  // ---------- A faixa quando falta alguma coisa, a assinatura do técnico depois da do cliente, «Obra concluída: Não» ----------
  await cenario('faixa e fechos', async () => {
    await bd.sql('delete from public.marcacoes');
    const PA = PED(2), PN = PED(1), PF = PED(6);
    const mA = await marca(PA, 'reparacao', HA(HOJE, '09:30'), HA(HOJE, '11:00'));
    const mN = await marca(PN, 'reparacao', HA(HOJE, '14:00'), HA(HOJE, '15:00'));
    const mF = await marca(PF, 'reparacao', HA(HOJE, '16:00'), HA(HOJE, '17:00'));
    await limpaPed(PA); await limpaPed(PF);
    await limpaPed(PN, { ris: [riDe('riNao', { marcacao: mN, assTec: ASS, concluidaNao: true, cliNome: 'Contacto 1' })] });
    const T = await entrar(CONTAS.tecnico, ALTO), pg = T.page;
    await pg.waitForSelector('#hjFila .td-agora', { timeout: 10000 });
    await espera(300);
    zera(pg);
    await pg.click(`#hjFila .td-c[data-marc="${mA}"] .td-b button:has-text("Começar")`);
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
    await espera(600);
    await pg.fill('#riPg input[aria-label="Observações 1"]', 'Verificada a unidade (dados inventados).');
    // O cliente assina primeiro, sem «Obra concluída» marcada.
    await assina(pg, 'canvas[aria-label="Assinatura do cliente"]');
    let ff = await faixa(pg);
    ok(ff.visivel && /falta/i.test(ff.txt) && /«limpar»/.test(ff.txt) && !/Desbloquear/.test(ff.txt) && !ff.botao, 'faixa: acabado de assinar sem «Obra concluída», a faixa diz o que falta e que se muda com «limpar»', ff.txt);
    // O técnico ainda consegue assinar (em dois traços) depois do cliente.
    await assina(pg, 'canvas[aria-label="Assinatura do técnico"]');
    await assina(pg, 'canvas[aria-label="Assinatura do técnico"]');
    await pg.locator('#riGuardar').click();
    const g1 = await ateQue(async () => { const r0 = ((await pedido(PA)).dados.ris || [])[0]; return r0 && r0.assCli ? r0 : null; }, 8000);
    ok(g1 && /^data:image\/jpeg/.test(g1.assTec || ''), 'técnico: quando o cliente assina primeiro, o técnico ainda consegue assinar, e a assinatura dele fica gravada', g1 && String(g1.assTec).slice(0, 24));
    await espera(500);
    ff = await faixa(pg);
    const limpar = await pg.$eval('#riPg .ri-limpar[data-campo="assCli"]', (e) => e.hidden || !e.getClientRects().length);
    ok(ff.visivel && /Desbloquear/.test(ff.txt) && !/«limpar»/.test(ff.txt), 'faixa: com o relatório guardado (fechado), a faixa manda «Desbloquear», não um «limpar» que já não faz nada', ff.txt);
    ok(limpar, 'faixa: e o «limpar» da assinatura do cliente deixa de estar à vista depois de guardar');
    ok(semTravessao(ff.txt) && ff.dentro && !ff.transborda, 'faixa: o texto cabe na faixa, à vista, sem travessões', ff);
    await pg.evaluate(() => document.getElementById('riFechar').click());
    await espera(300);
    // Fechar e abrir outra vez: a mesma faixa, com o mesmo conselho que funciona.
    await pg.click(`#hjFila .td-c[data-marc="${mA}"] .td-b button:has-text("Continuar")`);
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
    await espera(400);
    ff = await faixa(pg);
    ok(ff.visivel && /Desbloquear/.test(ff.txt) && !/«limpar»/.test(ff.txt) && (await pg.$$eval('#riAjuda button', (bs) => bs.some((b) => b.textContent.trim() === 'Desbloquear'))), 'faixa: ao abrir outra vez, continua a mandar «Desbloquear», que está no cimo do relatório', ff.txt);
    await pg.evaluate(() => document.getElementById('riFechar').click());
    await espera(300);

    // «Obra concluída: Não», assinado pelo cliente: «Fechar o trabalho» ali mesmo, e no fim volta-se a «O meu dia».
    await pg.click(`#hjFila .td-c[data-marc="${mN}"] .td-b button:has-text("Continuar")`);
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
    await espera(400);
    zera(pg);
    await assina(pg, 'canvas[aria-label="Assinatura do cliente"]');
    ff = await faixa(pg);
    const btN = await pg.evaluate(() => { const b = document.getElementById('riFecharT'); if (!b || !b.getClientRects().length) return null; const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), h: Math.round(r.height), w: Math.round(r.width), dentro: r.top >= 0 && r.bottom <= window.innerHeight + 0.5, cheio: !b.classList.contains('btn-ghost') }; });
    ok(ff.visivel && /não ficou concluída/.test(ff.txt) && !/falta marcar/.test(ff.txt) && !ff.botao, 'não concluída: com «Não» marcado de propósito, a faixa não diz que falta marcar «Sim» nem oferece a entrega como concluído', ff.txt);
    ok(btN && btN.t === 'Fechar o trabalho' && btN.cheio && btN.dentro && btN.h >= 44 && btN.w >= 44, 'não concluída: a faixa tem «Fechar o trabalho», cheio, à vista, com 44 px ou mais', btN);
    if (btN) {
      await toca(pg, '#riFecharT');
      await pg.waitForSelector('#fcForm', { timeout: 6000 });
      ok(await pg.$eval('#riWrap', (e) => e.hidden), 'não concluída: um toque guarda o relatório assinado, fecha-o e abre «Fechar o trabalho»');
      ok(!(await pg.$('#fc-feito')), 'não concluída: sem pedir outra vez o que foi feito (o relatório já o diz)');
      await toca(pg, 'input[name="fc-estado"][value="falta"]');
      await escreve(pg, '#fc-falta', 'Placa eletrónica (dados inventados)');
      await toca(pg, '#fcForm button:has-text("Guardar")');
      const xN = await ateQue(async () => { const x = await pedido(PN); return x.dados.estado !== 'visita_marcada' ? x : null; }, 8000);
      ok(xN && fechos(xN) === 1 && xN.dados.ris.length === 1 && !!xN.dados.ris[0].assCli && xN.dados.ris[0].concluidaNao === true && /Placa eletrónica/.test(xN.dados.proximaAcao || ''), 'não concluída: o trabalho fica fechado com o relatório assinado e o que falta', xN && [xN.dados.estado, xN.dados.proximaAcao]);
      ok(await ateQue(async () => (await marcEstado(mN)) === 'feita', 8000), 'não concluída: a marcação (das 14:00, fechada às 10:00) fica feita', await marcEstado(mN));
      await espera(500);
      ok(await pg.$eval('#sheetWrap', (e) => e.hidden), 'não concluída: no fim volta-se a «O meu dia», sem a ficha do pedido aberta por cima');
      const mN2 = pg.__m;
      ok(mN2.toques <= 3 && mN2.campos === 1 && mN2.gestos === 1, `não concluída: da assinatura do cliente até de volta a «O meu dia», ${mN2.toques} toques e ${mN2.campos} campo (antes: Guardar, Fechar, o cartão, Fechar o trabalho, o estado, Guardar e Voltar)`, mN2);
    }

    // «Fechar o trabalho» sem assinatura: o nome de quem assina não fica gravado sem ninguém ter assinado.
    await pg.evaluate(() => { document.getElementById('toast').hidden = true; });
    await pg.click(`#hjFila .td-c[data-marc="${mF}"] .td-b button:has-text("Cheguei")`);
    await ateQue(async () => !!((await pedido(PF)).dados.chegadas || {})[mF], 8000);
    await ateQue(async () => { const c = await cartao(pg, mF); return c && c.botoes.includes('Fechar o trabalho'); }, 8000);
    await pg.evaluate(() => { document.getElementById('toast').hidden = true; });
    await pg.click(`#hjFila .td-c[data-marc="${mF}"] .td-b button:has-text("Fechar o trabalho")`);
    await pg.waitForSelector('#fcForm #fc-feito', { timeout: 6000 });
    await pg.fill('#fc-feito', 'Verificado o quadro (dados inventados)');
    await pg.click('input[name="fc-estado"][value="voltar"]');
    await pg.fill('#fc-porque', 'Sem acesso à cobertura');
    await pg.locator('#fcForm button:has-text("Guardar")').locator('visible=true').first().click();
    const xF = await ateQue(async () => { const x = await pedido(PF); return (x.dados.ris || []).length ? x : null; }, 8000);
    ok(xF && !xF.dados.ris[0].assCli && xF.dados.ris[0].cliNome === '', 'fecho sem assinatura: o relatório por assinar não leva o nome de quem assina já escrito', xF && xF.dados.ris[0].cliNome);
    await pg.waitForSelector('#btnPedirAss', { timeout: 6000 });
    await pg.click('#btnPedirAss');
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
    await espera(400);
    ok((await pg.$eval('#riPg input[aria-label="Nome do cliente"]', (e) => e.value)) === 'Sr. Zeferino Fictício', 'fecho sem assinatura: ao pedir a assinatura, o nome de quem assina aparece preenchido (o contacto do pedido)', await pg.$eval('#riPg input[aria-label="Nome do cliente"]', (e) => e.value));
    await pg.evaluate(() => document.getElementById('riFechar').click());
    // «Cheguei» às 10:00 na visita das 16:00 pergunta se é mesmo esse cliente (28/12/2026); mais nenhuma pergunta.
    ok(pg.__dialogos.length === 1 && /16:00.*10:00.*este cliente/.test(pg.__dialogos[0]), 'faixa e fechos: sem diálogos do browser, além da pergunta de chegar seis horas antes', pg.__dialogos);
    ok(T.ctx.erros.length === 0, 'faixa e fechos: nenhum erro de JavaScript', T.ctx.erros);
    await T.ctx.close();

    // O escritório abre o relatório assinado sem «Sim» (o das 09:30): não vê a faixa (não é ele que está a fazer o trabalho).
    const C0 = await entrar(CONTAS.chefe, { largura: 1366, altura: 800, tatil: false }), c0 = C0.page;
    await c0.evaluate(() => { location.hash = '#agenda'; });
    await c0.waitForSelector(`#agSemana .ag-c[data-id="${mA}"]`, { timeout: 10000 });
    await espera(400);
    await c0.click(`#agSemana .ag-c[data-id="${mA}"] .ag-cb`);
    await c0.waitForSelector('#agDet .ag-det', { timeout: 5000 });
    await c0.click('#agDet .sg-b .mais-b');
    await c0.click('[role="menuitem"]:has-text("Continuar o relatório")');
    await c0.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
    await espera(400);
    ok(!(await faixa(c0)).visivel, 'faixa: o chefe que abre um relatório assinado sem «Sim» não vê a faixa de entrega', (await faixa(c0)).txt);
    await C0.ctx.close();
  });

  // ---------- «O meu dia»: quem é o trabalho de agora, e o dia já todo feito ----------
  await cenario('agora e dia feito', async () => {
    await bd.sql('delete from public.marcacoes');
    const PA = PED(2), PB = PED(1), PO = PED(4), PR = PED(3), PQ = PED(5);
    const mA = await marca(PA, 'reparacao', HA(HOJE, '08:30'), HA(HOJE, '09:30'));
    const mB = await marca(PB, 'visita', HA(HOJE, '10:00'), HA(HOJE, '11:00'));
    const mO = await marca(PO, 'instalacao', HA('2028-03-03', '08:00'), HA('2028-03-08', '18:00'));
    const mR = await marca(PR, 'reparacao', HA(HOJE, '16:00'), HA(HOJE, '17:00'));
    await limpaPed(PA, { ris: [riDe('riAtraso', { marcacao: mA })] }); await limpaPed(PB); await limpaPed(PR);
    await poe(PO, { estado: 'em_execucao', ris: [], chegadas: {} });
    const AS_1005 = new Date('2028-03-06T10:05:00Z'), AS_1605 = new Date('2028-03-06T16:05:00Z');
    const T = await entrar(CONTAS.tecnico, DEITADO, AS_1005), pg = T.page;
    await pg.waitForSelector('#hjFila .td-agora', { timeout: 10000 });
    await espera(300);
    let d = await dia(pg);
    const risB = ((await pedido(PB)).dados.ris || []).length;
    ok(d.agora && Number(d.agora.marc) === mA && d.agora.cheios.join() === 'Continuar' && /Agora/i.test(d.agora.quando), 'agora: às 10:05, o trabalho das 08:30 já começado e por acabar continua a ser o de agora, com «Continuar»', d.agora && [d.agora.marc, d.agora.cheios]);
    ok(d.cheiosFila.length === 1 && risB === 0, 'agora: o trabalho das 10:00 não ganha o botão cheio (um toque não abre um relatório no cliente seguinte)', d.cheiosFila);
    // Telemóvel deitado: o botão cheio vê-se ao entrar, sem deslizar.
    const TD = await entrar(CONTAS.tecnico, { largura: 844, altura: 390, tatil: true }, AS_1005);
    await TD.page.waitForSelector('#hjFila .td-agora', { timeout: 10000 });
    await espera(500);
    const dd = await dia(TD.page);
    ok(dd.agora && dd.agora.botaoLivre, 'telemóvel deitado (844x390): o botão cheio do passo seguinte vê-se ao entrar, sem deslizar', dd.agora && [dd.agora.topo, dd.agora.botaoFundo, dd.alt]);
    ok(TD.ctx.erros.length === 0, 'telemóvel deitado: nenhum erro de JavaScript', TD.ctx.erros);
    await TD.ctx.close();
    // Às 16:05, com o das 08:30 feito: a reparação das 16:00 é a de agora, não a obra de vários dias ainda por começar.
    await bd.sql(`update public.marcacoes set estado = 'feita' where id = ${mA}`);
    await T.ctx.clock.setFixedTime(AS_1605);
    await reler(pg);
    await ateQue(async () => { const x = await dia(pg); return x.agora && Number(x.agora.marc) !== mA; }, 8000);
    d = await dia(pg);
    ok(d.agora && Number(d.agora.marc) === mR && d.agora.cheios.join() === 'Cheguei' && d.ordemEcra[0] === String(mR), 'agora: às 16:05, a reparação das 16:00 é a de agora e vem primeiro, à frente da obra de vários dias por começar', d.agora && [d.agora.marc, mR, mO, d.ordemEcra]);
    // Tudo feito hoje: diz-se isso e o próximo dia com trabalho aparece aberto, por cima dos feitos.
    await bd.sql(`update public.marcacoes set estado = 'feita'`);
    await poe(PQ, { estado: 'visita_marcada', tipo: 'reparacao' });
    await marca(PQ, 'reparacao', HA(QUINTA, '09:00'), HA(QUINTA, '10:00'));
    await reler(pg);
    await ateQue(async () => !(await dia(pg)).agora, 8000);
    await espera(300);
    d = await dia(pg);
    const topoFeitos = await pg.evaluate(() => { const c = document.querySelector('#hjFila .td-hoje .td-c'); return c ? Math.round(c.getBoundingClientRect().top) : null; });
    ok(!d.agora && /Os trabalhos de hoje estão feitos/.test(d.vazio), 'dia feito: com tudo feito hoje, a página diz que os trabalhos de hoje estão feitos', d.vazio);
    ok(d.proximo && /Próximo dia com trabalho/.test(d.proximo.txt) && /09\/03/.test(d.proximo.txt) && d.proximo.n === 1 && /09:00/.test(d.proximo.txt), 'dia feito: e mostra, aberto, o próximo dia com trabalho (quinta, 09/03)', d.proximo && d.proximo.txt.slice(0, 90));
    ok(d.proximo && topoFeitos != null && d.proximo.topo < topoFeitos && d.proximo.topo < d.alt && d.ordemDom.length === 4, 'dia feito: por cima dos trabalhos já feitos (que continuam na lista), à vista ao entrar', [d.proximo && d.proximo.topo, topoFeitos, d.ordemDom.length]);
    ok(d.cheiosFila.length === 0 && d.largura <= d.janela && semTravessao(d.texto) && !d.texto.includes('€'), 'dia feito: sem botão cheio, sem transbordar, sem travessões, sem euros');
    ok(T.ctx.erros.length === 0, 'agora e dia feito: nenhum erro de JavaScript', T.ctx.erros);
    await T.ctx.close();
  });

  // ---------- O chefe: nada mudou para ele sem querer ----------
  await bd.sql('delete from public.marcacoes');
  const PC = PED(4);
  const mChefe = await marca(PC, 'instalacao', HA(HOJE, '09:00'), HA(HOJE, '17:00'));
  await poe(PC, { ris: [], chegadas: {} });
  // Um relatório do escritório com o valor unitário escrito e a quantidade por escrever (amanhã, noutro pedido).
  const PV = PED(5), mVal = await marca(PV, 'instalacao', HA('2028-03-07', '09:00'), HA('2028-03-07', '12:00'));
  await poe(PV, { estado: 'em_execucao', tipo: 'instalacao', chegadas: {}, ris: [riDe('riVal', { marcacao: mVal, dataInicio: '2028-03-07',
    materiais: [{ desc: 'Tubo de cobre (dados inventados)', adq: false, stk: true, cli: false, qtd: '', vun: '10,00', vtot: '' }].concat(vazias(11, { desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })) })] });
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":300,"ultimaFolhaAno":2028}') on conflict (chave) do update set valor = excluded.valor`);
  const C = await entrar(CONTAS.chefe, { largura: 1366, altura: 800, tatil: false });
  const cp = C.page;
  await cp.evaluate(() => { location.hash = '#hoje'; });
  await cp.waitForSelector('#hsTr .hj-l, #hsTr .hs-feito', { timeout: 10000 }); await listasDeHoje(cp);
  await cp.waitForSelector('#hjKpis .kpi', { timeout: 10000 });
  await espera(400);
  await captura(cp, 'depois-chefe-1-hoje');
  const hc = await cp.evaluate(() => {
    const vis = (e) => !!e && e.getClientRects().length > 0;
    const k = document.getElementById('hjKpis');
    return { kpis: vis(k), ordem: [...document.getElementById('v-hoje').children].map((e) => e.id || e.className.split(' ')[0]), foco: [...document.getElementById('hjFoco').children].map((e) => e.id || e.className || e.getAttribute('aria-labelledby')),
      agora: !!document.querySelector('.td-agora'), rotulos: [...document.querySelectorAll('#hjKpis .k-l')].map((x) => x.textContent.trim()) };
  });
  // Desde 31/12/2026 (pedido do dono: o ecrã era «supercomplexo»), o modo simples começa por «Para tratar» e as visitas; o aviso das cópias vem a
  // seguir, e o que lá estava fica atrás de «Ver todas as listas e números», pela ordem de sempre.
  ok(hc.kpis && hc.ordem.join(' ') === 'hjOla hjFoco hjCopia hjCopiaSem hjTudoBt hjLeads hjSimples hjKpis hjDono hj-fila hj-grid', 'chefe: em «Hoje», as secções continuam pela ordem de sempre (os números antes da fila e das listas)', hc.ordem);
  ok(hc.foco.join(' ') === 'hs-lista h-hj-vis hsAnt', 'chefe: por cima, o que há para tratar, as visitas de hoje e os antigos por arrumar', hc.foco);
  ok(!hc.agora && hc.rotulos.join('|') === 'Para enviar|Visitas hoje|Atrasados|Por marcar', 'chefe: os mesmos quatro números, sem cartão de técnico', hc);
  // A folha de obra do escritório: as cinco colunas e os totais, como sempre (também sem linhas com preço).
  await cp.goto(cp.url().replace(/#.*$/, '') + '#p/' + PC);
  await cp.waitForSelector('#sheetWrap .acao');
  await espera(300);
  await cp.evaluate((id) => { location.hash = '#agenda'; }, PC);
  await cp.waitForSelector('#agSemana .ag-grid', { timeout: 8000 });
  await espera(400);
  await cp.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); });
  await cp.click(`#agSemana .ag-c[data-id="${mChefe}"] .ag-cb`);
  await cp.waitForSelector('#agDet .ag-det', { timeout: 5000 });
  await cp.click('#agDet .sg-b > button.btn:has-text("Folha de obra")');
  await cp.waitForSelector('#folhaWrap:not([hidden]) #folha input', { timeout: 6000 });
  await espera(300);
  const fc = await cp.evaluate(() => ({ modos: [...document.querySelectorAll('#folhaModos button')].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()), tots: !!document.getElementById('fto-total'), guardar: !document.getElementById('folhaGuardar').hidden }));
  const cabFC = await cabecalhos(cp, '#folha .f-tab');
  ok(cabFC.length === 5 && cabFC[0] === 'Referência' && cabFC[1] === 'Designação' && cabFC[2] === 'Quantidade' && /^Preço Unitário/.test(cabFC[3]) && cabFC[4] === 'Preço total' && fc.tots && fc.guardar,
    'chefe: a folha de obra do escritório tem as cinco colunas, os totais e «Guardar», como antes', [cabFC, fc]);
  await cp.evaluate(() => document.getElementById('folhaFechar').click());
  await espera(300);
  // O relatório pelo escritório («⋯ › Começar o relatório»): o nome vem preenchido e as colunas de valores, vazias, não
  // aparecem; «Mostrar valores» chega a elas, e com um valor passam a aparecer sempre (ecrã, impressão e PDF).
  await cp.click('#agDet .sg-b .mais-b');
  await cp.click('[role="menuitem"]:has-text("Começar o relatório")');
  await cp.waitForSelector('#agDet .ag-conf-ri', { timeout: 4000 });
  await cp.click('#agDet .ag-conf-ri button:has-text("Começar")');
  await cp.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  await espera(500);
  ok((await cp.$eval('#riPg input[aria-label="Nome do cliente"]', (e) => e.value)) === 'Contacto 4', 'chefe 2: no relatório novo, o nome de quem assina vem com o contacto do pedido', await cp.$eval('#riPg input[aria-label="Nome do cliente"]', (e) => e.value));
  let cabC = await cabecalhos(cp, '#riPg .ri-wrap-mat');
  let vc = await tecValores(cp);
  ok(!cabC.includes('Val. Unit.') && !cabC.includes('Valor Total') && vc.vun === 0 && !vc.total, 'chefe 3: sem nenhum valor escrito, as colunas de valores não aparecem', cabC);
  ok(vc.botao && (await cp.$eval('#riValBt', (b) => b.textContent.trim())) === 'Mostrar valores', 'chefe 3: e há «Mostrar valores» para chegar a elas', vc);
  // Imprimir assim: as colunas vazias não vão para o papel.
  await cp.evaluate(() => { window.__imp = []; window.print = () => { const t = document.querySelector('#riPg .ri-wrap-mat table'); window.__imp.push([...t.querySelectorAll('thead th')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.textContent.trim())); }; });
  await cp.click('#riValBt');
  await espera(200);
  cabC = await cabecalhos(cp, '#riPg .ri-wrap-mat');
  ok(cabC.join('|') === 'Materiais Utilizados - Designação|Adq|Stk|Cli|Quant.|Val. Unit.|Valor Total' && (await tecValores(cp)).total, 'chefe 3: «Mostrar valores» mostra as sete colunas e o total', cabC);
  await cp.fill('input[aria-label="Folha de obra"]', '77');
  await cp.click('#riImprimir');
  await ateQue(async () => cp.evaluate(() => window.__imp.length > 0), 8000);
  const imp1 = await cp.evaluate(() => window.__imp[0]);
  ok(imp1 && !imp1.includes('Val. Unit.') && !imp1.includes('Valor Total') && imp1.includes('Quant.'), 'chefe 3: ao imprimir sem valores, o papel não leva as colunas de valores (mesmo depois de «Mostrar valores»)', imp1);
  await espera(1300);
  // Preencher um valor: a coluna aparece e fica.
  if (!(await tecValores(cp)).vun) await cp.click('#riValBt');
  const mat0 = cp.locator('.ri-wrap-mat tbody tr').first();
  await mat0.locator('input[aria-label="Material"]').fill('Filtro novo');
  await mat0.locator('input[aria-label="Quantidade"]').fill('2');
  await mat0.locator('input[aria-label="Valor unitário"]').fill('10,50');
  ok((await mat0.locator('input[aria-label="Valor total"]').inputValue()) === '21,00' && (await cp.$eval('#riMatTotal', (e) => e.value)) === '21,00', 'chefe 3: o escritório preenche os valores como sempre (2 x 10,50 = 21,00)');
  await cp.evaluate(() => { window.__imp = []; });
  await cp.click('#riImprimir');
  await ateQue(async () => cp.evaluate(() => window.__imp.length > 0), 8000);
  const imp2 = await cp.evaluate(() => window.__imp[0]);
  ok(imp2 && imp2.includes('Val. Unit.') && imp2.includes('Valor Total'), 'chefe 3: com valores, o papel leva as colunas de valores', imp2);
  await espera(1300);
  await cp.evaluate(() => document.getElementById('riFechar').click());
  await espera(300);
  await cp.click('#agDet .sg-b .mais-b');
  await cp.click('[role="menuitem"]:has-text("Continuar o relatório")');
  await cp.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  await espera(400);
  cabC = await cabecalhos(cp, '#riPg .ri-wrap-mat');
  vc = await tecValores(cp);
  ok(cabC.includes('Val. Unit.') && cabC.includes('Valor Total') && vc.total && !vc.botao, 'chefe 3: ao abrir outra vez, as colunas com valor aparecem sem tocar em nada', [cabC, vc]);
  ok((await cp.$eval('#riMatTotal', (e) => e.value)) === '21,00', 'chefe: o escritório continua a ver o total dos materiais');
  await cp.evaluate(() => document.getElementById('riFechar').click());
  await espera(300);
  // Um valor calculado («Quant.» x «Val. Unit.») faz aparecer a coluna «Valor Total» e o total, no ecrã e no papel.
  await cp.click(`#agSemana .ag-c[data-id="${mVal}"] .ag-cb`);
  await cp.waitForSelector('#agDet .ag-det', { timeout: 5000 });
  await cp.click('#agDet .sg-b .mais-b');
  await cp.click('[role="menuitem"]:has-text("Continuar o relatório")');
  await cp.waitForSelector('#riWrap:not([hidden]) #riPg input', { timeout: 6000 });
  await espera(400);
  cabC = await cabecalhos(cp, '#riPg .ri-wrap-mat');
  ok(cabC.includes('Val. Unit.') && !cabC.includes('Valor Total'), 'chefe 3: com o valor unitário escrito e sem total, vê-se «Val. Unit.» e ainda não «Valor Total»', cabC);
  const matV = cp.locator('.ri-wrap-mat tbody tr').first();
  await matV.locator('input[aria-label="Quantidade"]').fill('2');
  await espera(200);
  cabC = await cabecalhos(cp, '#riPg .ri-wrap-mat');
  vc = await tecValores(cp);
  ok((await matV.locator('input[aria-label="Valor total"]').inputValue()) === '20,00' && cabC.includes('Valor Total') && vc.vtot > 0 && vc.total && (await cp.$eval('#riMatTotal', (e) => e.value)) === '20,00',
    'chefe 3: escrever a quantidade calcula o total (2 x 10,00 = 20,00) e a coluna «Valor Total» e o total aparecem logo', [cabC, vc]);
  ok(!vc.botao, 'chefe 3: com as duas colunas à vista, «Mostrar valores» já não é preciso', vc);
  await cp.evaluate(() => { window.__imp = []; });
  await cp.click('#riImprimir');
  await ateQue(async () => cp.evaluate(() => window.__imp.length > 0), 8000);
  const imp3 = await cp.evaluate(() => window.__imp[0]);
  ok(imp3 && imp3.includes('Val. Unit.') && imp3.includes('Valor Total'), 'chefe 3: e o papel leva o valor total calculado', imp3);
  await espera(1300);
  // Apagar o valor para o corrigir não esconde o campo onde se está a escrever.
  await matV.locator('input[aria-label="Valor unitário"]').fill('');
  await matV.locator('input[aria-label="Valor total"]').fill('');
  await espera(200);
  cabC = await cabecalhos(cp, '#riPg .ri-wrap-mat');
  ok(cabC.includes('Val. Unit.') && cabC.includes('Valor Total'), 'chefe 3: apagar os valores com o relatório aberto não esconde as colunas onde se está a escrever', cabC);
  await matV.locator('input[aria-label="Valor unitário"]').fill('10,00');
  await cp.click('#riGuardar');
  await ateQue(async () => ((await pedido(PV)).dados.ris[0].materiais[0] || {}).qtd === '2', 8000);
  // O técnico abre este mesmo relatório: os valores do escritório não aparecem nem se perdem.
  await cp.evaluate(() => document.getElementById('riFechar').click());
  const T2 = await entrar(CONTAS.tecnico, APARELHOS[1]);
  await T2.page.waitForSelector('#hjFila .td-agora', { timeout: 10000 });
  await T2.page.click('#hjFila .td-agora .td-b .btn:not(.btn-ghost)');
  await T2.page.waitForSelector('#riWrap:not([hidden]) #riPg input');
  await espera(400);
  const v2 = await tecValores(T2.page), cab2 = await cabecalhos(T2.page, '#riPg .ri-wrap-mat');
  ok(!cab2.includes('Val. Unit.') && !cab2.includes('Valor Total') && v2.vun === 0 && v2.vtot === 0 && !v2.total && !v2.euro && !v2.botao, 'alto 3: num relatório com valores do escritório, o técnico continua sem ver colunas de valores nem euros', [cab2, v2]);
  await T2.page.fill('#riPg input[aria-label="Observações 1"]', 'Nota do técnico');
  await T2.page.click('#riGuardar');
  const dv = await ateQue(async () => { const x = (await pedido(PC)).dados.ris[0]; return x.obs[0] === 'Nota do técnico' ? x : null; }, 8000);
  ok(dv && dv.materiais[0].vun === '10,50' && dv.materiais[0].vtot === '21,00', 'alto 3: e o que o escritório lá escreveu não se perde quando o técnico guarda', dv && dv.materiais[0]);
  ok(T2.ctx.erros.length === 0 && C.ctx.erros.length === 0, 'chefe e técnico: nenhum erro de JavaScript', [C.ctx.erros, T2.ctx.erros]);
  await T2.ctx.close();
  await C.ctx.close();

  // Sem travessões no código da página.
  ok(semTravessao(fs.readFileSync(path.join(REGISTO, 'index.html'), 'utf8')), 'sem travessões no index.html');
  await fim();
} catch (e) { await rebentou(e); }
