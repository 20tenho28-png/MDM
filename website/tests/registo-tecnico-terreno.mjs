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
   A medição de antes (commit d4d6e99, o mesmo percurso, com MDM_REGISTO_DIR a apontar para a cópia antiga): 8 toques,
   4 campos escritos (90 teclas), 2 assinaturas e 4 deslizes no tablet (8 no telemóvel) desde abrir a app até entregar.
   Uso: node website/tests/registo-tecnico-terreno.mjs (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, CONTAS, PED, REGISTO } from './registo/comum.mjs';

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

async function entrar(conta, ap) {
  const ctx = await aparelho({ largura: ap.largura, altura: ap.altura, tatil: !!ap.tatil });
  await ctx.clock.setFixedTime(AGORA);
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
    ok(d.agora && d.agora.cheios.length === 1 && d.agora.cheios[0] === 'Começar', `${N} 4: um só botão cheio no cartão, o passo seguinte («Começar» abre o relatório)`, d.agora && d.agora.cheios);
    ok(d.cheiosFila.length === 1, `${N} 4: e nenhum outro botão cheio nos cartões do dia`, d.cheiosFila);
    ok(d.agora && d.agora.botaoLivre, `${N} 4: o botão do passo seguinte vê-se ao entrar, sem deslizar e sem nada por cima`, d.agora && [d.agora.botaoFundo, d.alt]);
    ok(d.agora && d.kpis != null && d.agora.topo < d.kpis && d.filaFundo <= d.kpis, `${N} 4: os números ficam por baixo do dia`, [d.agora && d.agora.topo, d.filaFundo, d.kpis]);
    ok(d.alvos.length >= 4 && d.alvos.every((a) => a.h >= 44 && a.w >= 44), `${N} 5: no cartão de agora, todos os alvos têm 44 px ou mais`, d.alvos.filter((a) => a.h < 44 || a.w < 44));
    ok(d.largura <= d.janela, `${N} 5: «O meu dia» não transborda para o lado`, [d.largura, d.janela]);
    ok(!d.texto.includes('€') && semTravessao(d.texto), `${N} 4: sem euros nem travessões no ecrã do técnico`);

    // ---------- O percurso: começar, preencher, assinar ----------
    await toca(pg, '#hjFila .td-agora .td-b .btn:not(.btn-ghost)');
    await pg.waitForSelector('#riWrap:not([hidden]) #riPg input');
    await espera(600);
    // 2. O nome de quem assina já vem.
    const nome0 = await pg.$eval('#riPg input[aria-label="Nome do cliente"]', (e) => ({ v: e.value, ro: e.readOnly, h: Math.round(e.getBoundingClientRect().height) }));
    ok(nome0.v === (X.contacto || X.cliente), `${N} 2: o nome de quem assina vem com ${X.contacto ? 'o contacto do pedido' : 'o nome do cliente (o pedido não tem contacto)'}`, nome0);
    ok(nome0.ro === false, `${N} 2: e o campo edita-se`, nome0);
    if (ap.tablet) ok(nome0.h >= 44, `${N} 5: no tablet, o campo do nome tem 44 px ou mais de altura`, nome0.h);
    const riGrav = await ateQue(async () => { const x = (await pedido(P)).dados; return (x.ris || []).length ? x.ris[0] : null; }, 8000);
    ok(riGrav && riGrav.cliNome === (X.contacto || X.cliente), `${N} 2: o nome fica gravado no relatório`, riGrav && riGrav.cliNome);
    // 3. O técnico não vê colunas de valores.
    const v0 = await tecValores(pg);
    const cab0 = await cabecalhos(pg, '#riPg .ri-wrap-mat');
    ok(!cab0.includes('Val. Unit.') && !cab0.includes('Valor Total') && cab0.includes('Quant.') && cab0[0] === 'Materiais Utilizados - Designação', `${N} 3: no RI do técnico, a tabela de materiais não tem as colunas de valores`, cab0);
    ok(v0.vun === 0 && v0.vtot === 0 && !v0.total && !v0.euro && !v0.botao, `${N} 3: nem campos de valor, nem total, nem euros, nem maneira de os mostrar`, v0);
    await toca(pg, '#riAjuda button:has-text("Preencher horas")');
    await espera(300);
    await toca(pg, '#riPg .ri-tipo input[type=checkbox]');
    await escreve(pg, '#riPg input[aria-label="Material"]', 'Condensador 35 uF');
    await toca(pg, '#riPg input[aria-label="Stock"]');
    await escreve(pg, '#riPg input[aria-label="Quantidade"]', '1');
    await escreve(pg, '#riPg input[aria-label="Observações 1"]', 'Substituído o condensador da unidade exterior e testado.');
    ok(!(await faixa(pg)).visivel, `${N} 1: antes de o cliente assinar, a faixa de entrega não aparece`);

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
      ok(!(await faixa(pg)).visivel, 'alto 1: limpar a assinatura do cliente tira a faixa');
      pg.__m = { ...m0, gestos: mTec.gestos, deslizes: mTec.deslizes };
      await toca(pg, '#riPg input[aria-label="Obra concluída: sim"]');
      await assina(pg, 'canvas[aria-label="Assinatura do cliente"]');
    } else {
      await toca(pg, '#riPg input[aria-label="Obra concluída: sim"]');
      await assina(pg, 'canvas[aria-label="Assinatura do técnico"]');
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
    ok(d.proximo && d.kpis != null && d.proximo.topo < d.kpis, `${N} 4: por cima dos números`, [d.proximo && d.proximo.topo, d.kpis]);
    ok(!d.agora && d.cheiosFila.length === 0, `${N} 4: sem trabalho de hoje não há botão cheio de começar`, d.cheiosFila);
    ok(d.largura <= d.janela && semTravessao(d.texto) && !d.texto.includes('€'), `${N} 5: sem transbordar, sem travessões, sem euros`);
    ok(T.ctx.erros.length === 0, `${N} 4: nenhum erro de JavaScript`, T.ctx.erros);
    await T.ctx.close();
  }

  // ---------- O chefe: nada mudou para ele sem querer ----------
  await bd.sql('delete from public.marcacoes');
  const PC = PED(4);
  const mChefe = await marca(PC, 'instalacao', HA(HOJE, '09:00'), HA(HOJE, '17:00'));
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":300,"ultimaFolhaAno":2028}') on conflict (chave) do update set valor = excluded.valor`);
  const C = await entrar(CONTAS.chefe, { largura: 1366, altura: 800, tatil: false });
  const cp = C.page;
  await cp.evaluate(() => { location.hash = '#hoje'; });
  await cp.waitForSelector('#hjKpis .kpi', { timeout: 10000 });
  await espera(400);
  await captura(cp, 'depois-chefe-1-hoje');
  const hc = await cp.evaluate(() => {
    const vis = (e) => !!e && e.getClientRects().length > 0;
    const k = document.getElementById('hjKpis');
    return { kpis: vis(k), ordem: [...document.getElementById('v-hoje').children].map((e) => e.id || e.className.split(' ')[0]),
      agora: !!document.querySelector('.td-agora'), rotulos: [...document.querySelectorAll('#hjKpis .k-l')].map((x) => x.textContent.trim()) };
  });
  ok(hc.kpis && hc.ordem.join(' ') === 'hjOla hjLeads hjSimples hjKpis hjDono hj-fila hj-grid', 'chefe: em «Hoje», as secções continuam pela ordem de sempre (os números antes da fila e das listas)', hc.ordem);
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
