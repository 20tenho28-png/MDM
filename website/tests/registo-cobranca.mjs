/* A cobrança e os lembretes por enviar acompanham o pedido (terceira revisão do escritório, 28/12/2026). Só dados inventados.
   7. «Desfazer» deixa os lembretes como estavam. Reabrir e faturar outra vez começa uma cobrança nova, com o aviso ao Admin.
   O relógio da página e o do motor estão fixos em 28/12/2026.
   Uso: node website/tests/registo-cobranca.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, maisDaFicha, CONTAS, ok, bd, fim, rebentou, stub } from './registo/comum.mjs';

const QUANDO = '2026-12-28T10:00:00Z', HOJE = '2026-12-28';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const js = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const dados = async (id) => (await bd.json(`select dados from pedidos where id = '${id}'`))[0].dados;
const limpo = (t) => String(t == null ? '' : t).replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const foto = async (p, n) => { if (process.env.MDM_CAPTURAS) await p.screenshot({ path: `${process.env.MDM_CAPTURAS}/${n}.png` }); };
// A hora do motor na base de dados (seg_agora), sempre um pouco antes da da página.
const relogioBd = (ts) => bd.sql(`alter database registo set mdm.agora = '${ts}'`);
const motor = async (dia) => { await relogioBd(dia + 'T09:30:00Z'); await bd.sql(`select public.seg_diario('${dia}')`); };
const segs = (id, seq) => bd.json(`select id, sequencia, ciclo, numero, estado, rascunho, assunto, resultado, fecho, devido_em, ancora, fechado_em is null as aberto from seguimentos where pedido_id = '${id}'${seq ? ` and sequencia = '${seq}'` : ''} order by id`);
const porEnviar = async (id) => (await segs(id)).filter((x) => x.estado === 'pendente' && x.aberto);
const muda = (id, o) => bd.sql(`update public.pedidos set dados = dados || ${js(o)}, versao = versao + 1, atualizado = now(), atualizado_por = '${CONTAS.chefe.email}' where id = '${id}'`);
// Como uma pessoa com sessão, pela mesma função que a página chama.
const comoConta = (conta, q) => bd.sql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"email":"${conta.email}","role":"authenticated"}', true); ${q}; commit;`);

let nn = 800;
async function poe(nome, extra) {
  const id = `PED0${nn--}_2026`;
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) select '${id}', dados || ${js({ cliente: nome, contacto: '912 000 009', esperaDe: null, esperaMotivo: null, contactoNome: null, canal: 'whatsapp', ...extra })}, 1, now(), atualizado_por from public.pedidos where id like 'PED0002_%'`);
  return id;
}
const fatura = (n, extra) => ({ estado: 'faturado', fatura: 'FT 2600/' + n, dataFatura: '2026-11-27', entrouNoEstado: '2026-11-27T12:00:00.000Z', valorFatura: 1000, faturaIva: 23, faturaTotal: 1230, ...extra });
const orcamento = (n, extra) => ({ estado: 'espera_cliente', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao', num: `ORC00${n}_2026`, seq: n, ano: 2026, valor: 1500, dataEnvio: '2026-12-23', enviadoPorOnde: 'whatsapp', enviadoPor: 'Escritório Teste', entrouNoEstado: '2026-12-23T12:00:00.000Z', ...extra });
const relatorio = (id, dia) => ({ id, grupo: id, num: '', pag: '1', de: '1', dataInicio: dia, tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '', cliente: 'Cliente Fictício', morada: 'Rua Inventada 9', contacto: '900 000 009', tipo: {}, tipoOutro: '',
  linhas: [{ desc: 'Trabalho de teste', tec: 'Técnico Teste', data: dia, ini: '09:00', fim: '11:00' }], horasNormais: '', horasExtras: '', materiais: [], obs: ['Trabalho de teste feito'], taxaSim: true, taxaNao: false, concluidaSim: true, concluidaNao: false,
  assTec: PNG, assCli: PNG, cliNome: 'Contacto', cliObs: [''], descricao: '', equip: [], guardadoEm: dia + 'T10:00:00.000Z' });

async function sessao(conta = CONTAS.escritorio, ecra = { largura: 1366, altura: 768 }) {
  const ctx = await aparelho(ecra);
  await ctx.clock.setFixedTime(new Date(QUANDO));
  await ctx.addInitScript(() => { window.__abriu = []; window.open = (u) => { window.__abriu.push(u); return { opener: null }; }; });
  const p = await abre(ctx);
  p.setDefaultTimeout(8000);
  p.on('dialog', (d) => { d.accept().catch(() => {}); });
  await entra(p, conta); await esperaPronto(p); await espera(300);
  return p;
}
const fecha = async (p) => { for (const b of ['#folhaFechar', '#riFechar']) if (await p.isVisible(b)) { await p.click(b); await espera(150); } for (let i = 0; i < 4 && await p.isVisible('#sheetWrap'); i++) { await p.click('#btnClose'); await espera(150); } };
const rele = async (p) => { const antes = stub.registo.length; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await ateQue(() => stub.registo.slice(antes).some((r) => r.caminho.startsWith('/rest/v1/v_dias_pagamento')), 4000); await espera(300); };
const vai = async (p, id) => { await fecha(p); await rele(p); await p.evaluate((x) => { location.hash = '#p/' + x; }, id); await p.waitForFunction((x) => document.getElementById('sheetSub').textContent.includes(x) && !!document.querySelector('#sheetBody .ficha-topo'), id); await espera(250); };
const toast = async (p) => limpo(await p.innerText('#toast').catch(() => ''));
const ficha = async (p) => limpo(await p.innerText('#sheetBody'));
const abreDados = async (p, sel) => { if (!await p.isVisible(sel)) await p.click('#sheetBody details.dados > summary'); await p.waitForSelector(sel, { state: 'visible' }); await espera(200); };
const guardaDados = async (p) => { await p.locator('#sheetBody button', { hasText: 'Guardar dados' }).click(); };
const desfaz = async (p) => { await p.locator('#toast button', { hasText: 'Desfazer' }).click(); };
const mensagem = async (p) => limpo(decodeURIComponent(await p.evaluate(() => window.__abriu.pop() || '')));
const estado = (id, e) => ateQue(async () => (await dados(id)).estado === e, 5000);
const hoje = async (p) => { await fecha(p); await p.evaluate(() => { location.hash = '#hoje'; }); await espera(500); };
const linhaHoje = (p, nome) => p.locator('#hjEnv .hj-l', { hasText: nome });

// Cada parte corre até ao fim mesmo que outra pare a meio.
const parte = async (nome, fn) => { try { await fn(); } catch (e) { ok(false, `${nome}: parou a meio`, String(e && e.stack || e).split('\n').filter((l) => /Error|exceeded|waiting|registo-cobranca/.test(l)).slice(0, 4)); } };

try {
  await prepara('registo-cobranca');
  stub.validade = 6 * 366 * 86400;
  await relogioBd(HOJE + 'T09:30:00Z');
  await bd.sql(`update public.config set valor = valor || '{"chefe":"Chefe Teste"}' where chave = 'seguimentos'`);

  const p = await sessao();
  let d, r;



  // ---------- 7. Desfazer deixa os lembretes como estavam; reabrir começa outra cobrança ----------
  await parte('7', async () => {
  const engano = await poe('Cliente Fictício Engano', fatura(61, { dataFatura: '2026-12-10', entrouNoEstado: '2026-12-10T12:00:00.000Z' })), recusa = await poe('Cliente Fictício Recusou', orcamento(70)), perde = await poe('Cliente Fictício Perdido', orcamento(71));
  await motor(HOJE);
  const estava = {}; for (const i of [engano, recusa, perde]) estava[i] = JSON.stringify(await segs(i));
  await vai(p, engano); await p.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).first().click(); await p.waitForSelector('#t-pag-texto'); await espera(200); await p.click('#t-ok'); await estado(engano, 'resolvido'); await espera(300);
  await desfaz(p); await estado(engano, 'faturado'); await espera(500);
  ok(JSON.stringify(await segs(engano)) === estava[engano], '7: desfeito o pagamento, os lembretes estão como estavam', await segs(engano));
  for (const [i, botao, motivo] of [[recusa, 'Recusou', 'Preço'], [perde, 'Perdido', 'Sem resposta']]) {
    await vai(p, i); const b = p.locator('#sheetBody .passo-bar button', { hasText: botao }).first(); if (await b.count() && await b.isVisible()) await b.click(); else await maisDaFicha(p, botao);
    await p.waitForSelector('#t-motivo'); await espera(200); await p.selectOption('#t-motivo', motivo); await p.click('#t-ok'); await estado(i, 'perdido'); await espera(300);
    ok((await porEnviar(i)).length === 0, `7: com «${botao}» não fica nada por enviar`);
    await desfaz(p); await estado(i, 'espera_cliente'); await espera(500);
    ok(JSON.stringify(await segs(i)) === estava[i], `7: desfeito o «${botao}», os lembretes estão como estavam`, await segs(i));
  }
  await motor('2027-01-11');
  ok((await porEnviar(engano)).length === 1 && (await porEnviar(engano))[0].numero === 1, '7: e a cobrança desfeita segue o seu caminho aos 30 dias', await porEnviar(engano));
  await relogioBd(HOJE + 'T09:30:00Z');
  // Uma resposta do cliente continua a acabar os lembretes, mesmo que depois se desfaça outro passo.
  const falou = await poe('Cliente Fictício Falou', orcamento(72)); await muda(falou, { contactoCliente: '2026-12-28T09:00:00.000Z' });
  const voltaA = await dados(falou); await muda(falou, { estado: 'perdido', motivo: 'Preço', entrouNoEstado: '2026-12-28T09:31:00.000Z' }); await muda(falou, { estado: voltaA.estado, motivo: null, entrouNoEstado: voltaA.entrouNoEstado });
  ok((await segs(falou)).every((x) => !x.aberto) && (await segs(falou)).every((x) => x.fecho === 'respondeu'), '7: o que já tinha acabado por resposta do cliente não volta', await segs(falou));
  // O técnico também pode desfazer um passo num pedido com lembretes do escritório: eles voltam, e ele continua sem lhes mexer.
  const doTec = await poe('Cliente Fictício Técnico', orcamento(74)); await motor(HOJE); const antesTec = JSON.stringify(await segs(doTec));
  const gravaTec = (o) => comoConta(CONTAS.tecnico, `select public.guardar_pedido('${doTec}', (select dados from public.v_pedidos where id = '${doTec}') || ${js(o)}, (select versao from public.v_pedidos where id = '${doTec}'), null)`);
  await gravaTec({ estado: 'perdido', motivo: 'Preço', dataFecho: HOJE, entrouNoEstado: '2026-12-28T09:31:00.000Z' }); ok((await porEnviar(doTec)).length === 0, '7: o técnico dá o orçamento por recusado e os lembretes param');
  await gravaTec({ estado: 'espera_cliente', motivo: null, dataFecho: null, entrouNoEstado: '2026-12-23T12:00:00.000Z' }); ok(JSON.stringify(await segs(doTec)) === antesTec, '7: desfaz, e estão como estavam', await segs(doTec));
  // O que o motor deu por perdido por silêncio também não volta sozinho: esse reabre-se em «Reabrir», como sempre.
  const calado = await poe('Cliente Fictício Calado', orcamento(73)); await bd.sql(`update seguimentos set fechado_em = '${HOJE}T09:30:00Z', fecho = 'perdido' where pedido_id = '${calado}'`);
  await muda(calado, { estado: 'perdido', motivo: 'sem resposta (orçamento)', perdidoSilencio: { sequencia: 'C', ciclo: 1, em: HOJE } }); await muda(calado, { estado: 'espera_cliente', motivo: null });
  ok((await segs(calado)).every((x) => !x.aberto && x.fecho === 'perdido'), '7: nem o que se perdeu por silêncio', await segs(calado));

  });
  await parte('7, reabrir', async () => {
  // Uma cobrança que passou ao Admin, paga; o pedido reabre e fatura-se outra vez.
  await bd.sql(`insert into public.config (chave, valor) values ('tarifas', '{"ultimaFolha":200,"ultimaFolhaAno":2026}') on conflict (chave) do update set valor = excluded.valor`);
  const atrasado = await poe('Cliente Fictício Atrasado', fatura(5, { dataFatura: '2026-10-20', entrouNoEstado: '2026-10-20T10:00:00.000Z', valorFatura: 300, faturaTotal: 369, prioridade: 'P3' }));
  await motor(HOJE); d = await dados(atrasado); ok(d.cobrancaEscalada === HOJE && d.prioridade === 'P1' && d.dono === 'Chefe Teste', '7: a primeira cobrança passou ao Admin', [d.cobrancaEscalada, d.prioridade, d.dono]);
  await vai(p, atrasado); await p.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).first().click(); await p.waitForSelector('#t-pag-texto'); await espera(200); await p.click('#t-ok'); await estado(atrasado, 'resolvido'); await espera(300);
  await maisDaFicha(p, 'Reabrir: marcar visita'); await p.waitForSelector('#t-ok'); await espera(200); await p.click('#t-ok'); await estado(atrasado, 'visita_por_marcar'); await espera(300); d = await dados(atrasado);
  ok(!d.cobrancaEscalada && d.prioridade === 'P3', '7: reaberto, a cobrança antiga e a prioridade dela ficam para trás', [d.cobrancaEscalada, d.prioridade]);
  await muda(atrasado, { estado: 'por_faturar', ris: [relatorio('riZ', HOJE)], entregaTecnica: { ri: 'riZ', em: HOJE + 'T10:30:00.000Z' } });
  await vai(p, atrasado); await p.click('#btnPrincipal'); await p.waitForSelector('#riPrepararFolha:visible'); await p.click('#riPrepararFolha'); await p.waitForSelector('#folhaWrap:not([hidden]) #folha input'); await espera(200);
  await p.click('#mdFatura'); await p.waitForSelector('#t-fat-v'); await espera(300); await p.fill('#t-fat-n', 'FT 2600/60'); await p.fill('#t-fat-v', '200'); await p.click('#t-ok'); await estado(atrasado, 'faturado'); await espera(600);
  await vai(p, atrasado); ok(!/Cobrança em atraso/.test(await ficha(p)), '7: a fatura nova não nasce em atraso'); await foto(p, 'cobranca-7-fatura-nova');
  const novas = async () => (await segs(atrasado, 'D')).filter((x) => x.ciclo === 2);
  ok((await novas()).length === 1 && (await novas())[0].ancora === HOJE, '7: a cobrança nova conta da fatura nova', await novas());
  for (const [dia, n] of [['2027-01-27', 1], ['2027-02-11', 2], ['2027-02-26', 3]]) {
    await motor(dia); const x = (await porEnviar(atrasado))[0]; ok(x && x.ciclo === 2 && x.numero === n && /FT 2600\/60/.test(x.rascunho), `7: o ${n}.º lembrete da fatura nova sai a ${dia}`, x);
    if (x) await bd.sql(`update seguimentos set estado = 'enviado', enviado_em = '${dia}T10:00:00Z', resultado = 'enviado' where id = ${x.id}`);
  }
  await motor('2027-03-08'); d = await dados(atrasado);
  ok(d.cobrancaEscalada === '2027-03-08' && d.prioridade === 'P1' && /^Cobrança em atraso: fatura FT 2600\/60/.test(d.proximaAcao), '7: e aos 60 dias passa também ao Admin', [d.cobrancaEscalada, d.prioridade, d.proximaAcao]);
  });
  await relogioBd(HOJE + 'T09:30:00Z');

  ok(p.context().erros.length === 0, 'sem erros de JavaScript', p.context().erros);
} catch (e) { rebentou(e); } finally { await fim(); }
