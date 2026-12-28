/* Registo: segurança e perda de dados (revisão de 28/12/2026). Só dados inventados. Postgres local com os SQL de produção e, onde a
   falha era da página, duas pessoas em dois aparelhos.
   1. O número de um pedido apagado: a base não deixa gravar por cima do pedido que ficou com o número, a página trata-o como
      apagado e repõe o trabalho com um número novo, e um número não volta a servir (página, site, WhatsApp e contratos).
   Uso: node website/tests/registo-seguranca.mjs [caso ...] (ou website/tests/registo/correr.sh). MDM_CAPTURAS=pasta guarda ecrãs. */
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, maisDaFicha, formularioPronto, stub, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const DIA = '2028-03-06', hora = (v) => new Date(`${DIA}T${v}:00Z`), iso = (v) => hora(v).toISOString(); // hora de inverno: Lisboa é UTC
const CAP = process.env.MDM_CAPTURAS || '', foto = async (p, nome) => { if (CAP) await p.screenshot({ path: path.join(CAP, nome + '.png') }); };
const ASS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const copia = (o) => JSON.parse(JSON.stringify(o));
const ord = (v) => (Array.isArray(v) ? v.map(ord) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = ord(v[k]); return o; }, {}) : v);
const igual = (a, b) => JSON.stringify(ord(a)) === JSON.stringify(ord(b));

/* ---------- A base de dados, com a sessão de cada um ---------- */
const j = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const como = (quem, q) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email: CONTAS[quem].email })}'; ${q}; commit;`);
const tenta = async (quem, q) => { try { return { v: (await como(quem, q)).trim() }; } catch (e) { return { erro: e.code, msg: e.message, dica: e.hint }; } };
const guarda = (quem, id, d, versao, ev) => tenta(quem, `select public.guardar_pedido('${id}', ${j(d)}, ${versao}, ${ev ? `'${ev}'` : 'null'})`);
const linhaBd = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];
const ler = async (id) => (await linhaBd(id))?.dados;
const doTec = async (id) => JSON.parse((await como('tecnico', `select coalesce(json_agg(t), '[]'::json) from (select dados, versao from public.v_pedidos where id = '${id}') t`)).trim())[0];
const textos = (d) => (d.historico || []).map((x) => x.texto);
let nPed = 60;
async function cria(extra = {}, id = PED(nPed++)) {
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values ('${id}', ${j({ cliente: 'Cliente Fictício ' + id.slice(3, 7), contacto: '900 000 060', localidade: 'Rua Inventada 60, 1000-060 Lisboa',
    tipo: 'reparacao', origem: 'telefone', canal: 'whatsapp', prioridade: 'P3', prioridadeEntrada: 'P3', descricao: 'O quarto não arrefece', dataPedido: DIA, estado: 'em_execucao', entrouNoEstado: iso('08:00'), criado: iso('08:00'), dono: 'Chefe Teste',
    proximaAcao: 'Fazer o trabalho', dataProximaAcao: DIA, acumuladoH: 0, seguimentos: 0, escalado: false, porConfirmar: false, valor: 321.5, historico: [{ em: iso('08:00'), texto: 'Pedido registado', por: 'Chefe Teste' }], ...extra })}, 1, now(), 'chefe@registo-teste.invalid')`);
  return id;
}
// O que outra pessoa grava noutro aparelho, pelas regras da base de dados. undefined tira o campo.
async function outro(id, muda, { quem = 'escritorio', as = '09:30', diz = 'Mudado pelo escritório' } = {}) {
  const x = await linhaBd(id), c = CONTAS[quem], d = { ...x.dados, ...muda, atualizado: iso(as), atualizadoPor: c.email, historico: x.dados.historico.concat(diz ? [{ em: iso(as), texto: diz, por: c.nome }] : []) };
  const r = await guarda(quem, id, d, x.versao); if (r.erro) throw new Error(r.msg); return r;
}

/* ---------- O browser ---------- */
const local = (p, chave) => p.evaluate((k) => { const n = Object.keys(localStorage).find((x) => x.startsWith('registo-' + k + ':')); return n ? JSON.parse(localStorage.getItem(n)) : []; }, chave);
const barra = (p) => p.$eval('#offBar', (x) => (x.hidden ? '' : x.innerText.trim()));
const aviso = (p) => p.evaluate(() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.innerText.trim() : ''; });
async function sessao(conta, h = '09:00', o = {}) {
  const ctx = await aparelho(o.largura ? o : { largura: 1366, altura: 850 });
  // O relógio da página está noutro dia: a sessão dura até lá, senão o tempo real recusa-a a meio (como em registo-redes).
  stub.validade = Math.max(3600, Math.ceil((hora(h) - Date.now()) / 1000) + 10 * 86400);
  await ctx.clock.setFixedTime(hora(h));
  const p = await abre(ctx); p.setDefaultTimeout(9000); p.dlg = [];
  p.on('dialog', (d) => { p.dlg.push(d.message()); d.accept().catch(() => {}); });
  await entra(p, CONTAS[conta]);
  await p.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS[conta].nome);
  await p.waitForFunction(() => ['base', 'agenda'].every((k) => Object.keys(localStorage).some((x) => x.startsWith('registo-cache-' + k + ':'))), null, { timeout: 20000 });
  await p.waitForLoadState('networkidle'); await espera(250);
  return { ctx, p, as: (v) => ctx.clock.setFixedTime(hora(v)), rede: async (sim) => { await ctx.setOffline(!sim); await espera(200); },
    fecha: async (n) => { ok(ctx.erros.length === 0, `${n}: sem erros de JavaScript`, ctx.erros); await ctx.close(); } };
}
const tecnico = (h) => sessao('tecnico', h, { largura: 390, altura: 844, tatil: true });
const vai = async (p, id) => { await p.evaluate(() => { location.hash = '#agenda'; }); await espera(150); await p.evaluate((x) => { location.hash = '#p/' + x; }, id); await p.waitForSelector('#sheetBody .ficha-topo'); await espera(300); };
const sai = async (p) => { await p.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); }); await espera(150); };
// «Dados do pedido», como uma pessoa. campos: {id do campo: texto}.
async function dados(p, id, campos) {
  await vai(p, id);
  if (!(await p.$eval('#sheetWrap details.dados', (d) => d.open))) await p.click('#sheetWrap details.dados summary');
  for (const [k, v] of Object.entries(campos)) await p.fill('#' + k, v);
  await p.click('#sheetWrap button:has-text("Guardar dados")'); await espera(300); await sai(p);
}
const vazia = (p, ms = 12000) => ateQue(async () => (await local(p, 'fila')).length === 0, ms);
const abreLista = async (p) => { await sai(p); await p.click('#offVer'); await p.waitForSelector('.pop.conflitos'); await espera(150); return p.innerText('.pop.conflitos'); };

const CASOS = {};

/* ---------- 1. O número de um pedido apagado ---------- */
CASOS[1] = async () => {
  const velho = { cliente: 'Cliente Antigo', contacto: '900 000 071', estado: 'em_execucao', criado: iso('08:00'), proximaAcao: 'Fazer o trabalho', dataProximaAcao: DIA, prioridade: 'P3', historico: [{ em: iso('08:00'), texto: 'Pedido registado', por: 'Chefe Teste' }] };
  const novo = { ...velho, cliente: 'Cliente Novo Lda', contacto: '900 000 088', estado: 'novo', criado: iso('09:12'), descricao: 'Avaria urgente no servidor', historico: [{ em: iso('09:12'), texto: 'Pedido registado em Novo', por: 'Escritório Teste' }] };
  // 1.1 Na base: a mesma versão, outra versão, sem «criado» de um lado ou do outro.
  for (const quem of ['tecnico', 'escritorio', 'chefe']) {
    for (const [nome, d, v] of [['na mesma versão', velho, 1], ['com outra versão', velho, 3], ['sem «criado»', { ...velho, criado: undefined }, 1]]) {
      const P = await cria(novo), r = await guarda(quem, P, d, v, 'Dados alterados');
      ok(r.erro === 'P0001' && /foi apagado entretanto/.test(r.msg) && r.msg.includes(P) && !/conflito|Novo Lda/.test(r.msg), `1: ${quem}: gravar por cima do pedido que ficou com o número é recusado (${nome})`, r);
      ok(igual((await linhaBd(P)), { dados: copia({ ...(await ler(P)), ...novo }), versao: 1 }) && !(await bd.json(`select 1 from public.eventos where pedido_id = '${P}' and texto = 'Dados alterados'`)).length, `1: ${quem}: e o pedido novo fica como estava (${nome})`);
    }
    // Um pedido antigo, sem «criado», continua a gravar-se; e uma versão velha do mesmo pedido continua a ser um conflito.
    const Q = await cria({ criado: undefined }), x = quem === 'tecnico' ? await doTec(Q) : await linhaBd(Q);
    let r = await guarda(quem, Q, { ...x.dados, notas: 'Nota' }, 1);
    ok(r.v === '2' && (await ler(Q)).notas === 'Nota', `1: ${quem}: um pedido antigo sem «criado» grava-se como sempre`, r);
    r = await guarda(quem, Q, { ...x.dados, notas: 'Outra' }, 1);
    ok(r.erro === 'P0001' && /^conflito/.test(r.msg), `1: ${quem}: a versão velha do mesmo pedido continua a ser um conflito`, r);
  }

  // 1.2 Um número não volta a servir, venha o pedido de onde vier.
  {
    const P = await cria(velho, PED(400)), r0 = await guarda('escritorio', P, { ...(await ler(P)), notas: 'x' }, 1, 'Dados alterados');
    ok(r0.v === '2' && (await tenta('escritorio', `select public.apagar_pedido('${P}')`)).v !== undefined && !(await ler(P)), '1: o escritório apaga o último pedido', r0);
    for (const quem of ['escritorio', 'tecnico']) {
      const r = await guarda(quem, P, novo, 0, 'Pedido registado');
      ok(r.erro === '23505' && /duplicate key/.test(r.msg) && r.dica === PED(401) && !(await ler(P)), `1: ${quem}: o número do apagado é recusado, e a base diz o seguinte`, r);
    }
    await bd.sql(`insert into public.segredos (nome, hash) values ('site_entrada', encode(extensions.digest('chave-de-teste', 'sha256'), 'hex')), ('whatsapp_entrada', encode(extensions.digest('chave-de-teste', 'sha256'), 'hex')) on conflict (nome) do update set hash = excluded.hash;
      insert into public.contratos (id, cliente_id, dados) values ('CTSEG', 'cliente ficticio alfa', ${j({ inicio: `${ANO}-01-01`, visitasAno: 2, renovaAnual: true })})`);
    const visitante = async (q) => (await bd.sql(`begin; set local role anon; ${q}; commit;`)).trim();
    const doSite = await visitante(`select public.pedido_do_site('chave-de-teste', 'REF-SEG', 'orcamento', 'Cliente do Site', '900 000 091', null, 'reparacao', 'Lisboa', 'Não arrefece')`);
    ok(doSite === PED(401), '1: o pedido do site leva o número a seguir ao apagado', doSite);
    await como('escritorio', `select public.apagar_pedido('${doSite}')`);
    const wa = JSON.parse(await visitante(`select public.mensagem_whatsapp('chave-de-teste', 'msg-seg', '900 000 092', 'Cliente do WhatsApp', 'Bom dia', 'texto', now())`));
    ok(wa.pedido === PED(402), '1: e o do WhatsApp também', wa);
    await como('escritorio', `select public.apagar_pedido('${wa.pedido}')`);
    await como('escritorio', `select public.contrato_gerar('CTSEG', ${ANO}, '${ANO}-01-01')`);
    const vis = (await como('escritorio', `select public.contrato_visita_pedido((select min(id) from public.contrato_visitas where contrato_id = 'CTSEG'))`)).trim();
    ok(vis === PED(403), '1: e o da visita de um contrato', vis);
    // Um pedido que ainda existe com esse número: a recusa de sempre.
    const r = await guarda('escritorio', vis, novo, 0);
    ok(r.erro === '23505' && /duplicate key/.test(r.msg), '1: um número em uso continua a ser recusado', r);
  }

  // 1.3 Na página: o técnico mudou o pedido sem rede, o escritório apagou-o e o número passou para outro cliente.
  for (const vezes of [1, 2]) {
    const P = `PED0${vezes}50_2028`, nome = `1 (o novo já foi gravado ${vezes} ${vezes === 1 ? 'vez' : 'vezes'})`;
    await cria(velho, P);
    const T = await tecnico();
    await T.rede(false);
    await dados(T.p, P, { 'd-notas': 'Nota do técnico para o cliente antigo' });
    await bd.sql(`delete from public.pedidos where id = '${P}'`); await cria({ ...novo, localidade: 'Rua Nova 1, 1000-100 Lisboa' }, P);
    if (vezes === 2) await outro(P, { dono: 'Escritório Teste' });
    const antes = await linhaBd(P);
    await T.as('10:00'); await T.rede(true);
    ok(await vazia(T.p), `${nome}: a fila do telemóvel fica vazia`);
    await espera(600);
    ok(igual(await linhaBd(P), antes), `${nome}: o pedido do cliente novo fica como estava`, [await ler(P)]);
    const c = await local(T.p, 'conflitos');
    ok(c.length === 1 && c[0].erro === 'apagado' && c[0].doc.notas === 'Nota do técnico para o cliente antigo', `${nome}: o trabalho do técnico fica guardado, como de um pedido apagado`, c.map((x) => [x.erro, x.id]));
    ok(!/enviada/.test(await aviso(T.p)) && /não entrou/.test(await barra(T.p)), `${nome}: e a página não diz que foi enviado`, [await aviso(T.p), await barra(T.p)]);
    await ateQue(async () => /Novo Lda/.test(await T.p.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)).map((x) => localStorage.getItem(x)).join(), 'registo-cache-base:')));
    await vai(T.p, P);
    ok(/Novo Lda/.test(await T.p.innerText('#sheetTitle')) && !(await T.p.$('#fichaNaoEntrou')), `${nome}: a ficha do cliente novo não fala do trabalho do antigo`);
    const t = await abreLista(T.p); await foto(T.p, `1-apagado-${vezes}`);
    ok(/Cliente Antigo/.test(t) && /apagou o pedido antes de chegar/.test(t) && /número novo/.test(t), `${nome}: o cartão diz o que aconteceu`, t);
    await T.p.click('.pop.conflitos button:has-text("Repor o pedido")');
    const Q = `PED0${vezes}51_2028`, d = await ateQue(() => ler(Q), 6000);
    ok(d && d.cliente === 'Cliente Antigo' && d.contacto === '900 000 071' && d.notas === 'Nota do técnico para o cliente antigo' && d.criado === velho.criado, `${nome}: «Repor o pedido» cria-o com o número seguinte`, d);
    ok(d && textos(d).some((x) => x.includes(`(era o ${P})`)) && textos(d).some((x) => /^Pedido registado \(por Chefe Teste\)$/.test(x)), `${nome}: e o histórico diz qual era e quem tinha escrito cada linha`, d && d.historico);
    ok(await ateQue(async () => !(await local(T.p, 'conflitos')).length) && igual(await linhaBd(P), antes), `${nome}: reposto, sai da lista, e o do cliente novo continua igual`);
    await T.fecha(nome);
  }

  // 1.4 Com rede: o formulário aberto de um pedido que entretanto é outro não grava, e o que se escreveu fica no ecrã.
  {
    const P = await cria(velho, 'PED0350_2028'), E = await sessao('escritorio');
    await vai(E.p, P);
    if (!(await E.p.$eval('#sheetWrap details.dados', (d) => d.open))) await E.p.click('#sheetWrap details.dados summary');
    await E.p.fill('#d-notas', 'Escrito para o cliente antigo');
    await bd.sql(`delete from public.pedidos where id = '${P}'`); await cria(novo, P);
    await E.p.click('#sheetWrap button:has-text("Guardar dados")');
    const diz = await ateQue(async () => { const x = (await aviso(E.p)) + (await E.p.$eval('#t-err', (e) => (e.hidden ? '' : e.innerText)).catch(() => '')); return /apagado entretanto/.test(x) ? x : ''; }, 6000);
    ok(/apagado entretanto/.test(diz) && !(await ler(P)).notas && (await linhaBd(P)).versao === 1, '1: com rede, gravar um pedido que já é outro é recusado, e a página diz porquê', [diz, await ler(P)]);
    ok((await E.p.inputValue('#d-notas').catch(() => '')) === 'Escrito para o cliente antigo', '1: e o que estava escrito continua no ecrã');
    // Um pedido novo depois de o último ser apagado: a página não repete o número.
    await bd.sql(`insert into public.eventos (pedido_id, por, texto) values ('PED0777_2028', 'escritorio@registo-teste.invalid', 'Pedido apagado')`);
    await cria(velho, 'PED0776_2028'); await E.p.reload(); await E.p.waitForLoadState('networkidle'); await espera(500);
    await E.p.evaluate(() => { location.hash = '#gerir'; }); await E.p.click('#btnNovoTab'); await formularioPronto(E.p, '#d-cliente');
    ok((await E.p.innerText('#sheetSub')).trim() === 'PED0777_2028', '1: a página propõe o número seguinte ao que vê', await E.p.innerText('#sheetSub'));
    await E.p.fill('#d-cliente', 'Cliente Depois do Apagado'); await E.p.fill('#d-contacto', '900 000 089'); await E.p.fill('#d-localidade', 'Rua Inventada 9, 1000-009 Lisboa'); await E.p.selectOption('#d-tipo', 'reparacao'); await E.p.fill('#d-desc', 'Não arrefece');
    await E.p.click('#t-ok');
    const n = await ateQue(() => ler('PED0778_2028'), 8000);
    ok(n && n.cliente === 'Cliente Depois do Apagado' && !(await ler('PED0777_2028')), '1: a base recusa-o por já ter servido e o pedido fica com o seguinte', [n && n.cliente, await aviso(E.p), await E.p.$eval('#t-err', (e) => e.innerText).catch(() => '')]);
    await E.fecha('1.4');
  }
};

try {
  await prepara('registo-seguranca');
  const quais = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CASOS);
  for (const n of quais) await CASOS[n]();
} catch (e) { await rebentou(e); }
await fim();
