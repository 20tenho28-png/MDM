/* Registo: segurança e perda de dados (revisão de 28/12/2026). Só dados inventados. Postgres local com os SQL de produção e, onde a
   falha era da página, duas pessoas em dois aparelhos.
   1. O número de um pedido apagado: a base não deixa gravar por cima do pedido que ficou com o número, a página trata-o como
      apagado e repõe o trabalho com um número novo, e um número não volta a servir (página, site, WhatsApp e contratos).
   2. Uma escolha por fazer não desaparece quando chega outra: do conflito antigo só sai o que o novo repete, e nenhuma lista deste
      aparelho (conflitos, fila) se escreve por cima do que entretanto lá entrou.
   3. O técnico não tira um pedido de faturado nem de resolvido: a base recusa-o, a página junta o trabalho dele sem lhe oferecer essa
      escolha, e nada do que ele fez fica preso.
   4. O que o técnico entregou já não muda por gravação dele (só entra a assinatura que falta); um pedido novo dele nasce sem fatura
      e por conferir; o autor das linhas do histórico é o da sessão; a equipa da agenda só a mudam o Admin e o escritório, e o
      técnico não lê o código do calendário dos outros.
   5. O fluxo.sql corre outra vez sem mudar nada, o bloco «VOLTAR» dele tira as regras sem tocar nos pedidos, e uma página de antes dele,
      aberta no escritório, responde «Recarrega e repete».
   6. Um contacto registado pelo técnico nunca mexe na cobrança, também quando o registou sem rede e a fatura saiu entretanto.
   7. O preço que o escritório pôs num material não passa para outro nem fica numa linha vazia quando o técnico mexe nas linhas.
   8. A data da próxima ação de cobrança não chega ao técnico (dava a data da fatura), nem o motivo e a data do fecho de um pedido pago
      que foi reaberto. O que ele grava não lhes mexe, e a página não diz que falta uma data.
   9. «Sem contrato», escolhido pelo técnico na ficha do cliente, fica gravado, com e sem rede.
   10. A página nova com a base de antes de valores.sql: o telemóvel do técnico confere sozinho se o pedido ainda é o mesmo.
   Uso: node website/tests/registo-seguranca.mjs [caso ...] (ou website/tests/registo/correr.sh). MDM_CAPTURAS=pasta guarda ecrãs. */
import { readFileSync } from 'node:fs';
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
async function acao(p, id, texto) { await vai(p, id); await maisDaFicha(p, 'Mudar a próxima ação'); await formularioPronto(p, '#t-acao'); await p.fill('#t-acao', texto); await p.click('#t-ok'); await espera(350); }
const campos = async (p) => (await local(p, 'conflitos')).filter((x) => x.erro === 'campos').map((x) => x.campos.map((c) => [c.k, Object.keys(c.minha)]));
const marca = async (id, a, b) => { await bd.sql('delete from public.marcacoes'); return Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) select '${id}', 'reparacao', array[t.id], '${DIA} ${a}+00', '${DIA} ${b}+00', 'confirmada', 'escritorio' from public.tecnicos t where nome = 'Técnico Teste' returning id`)).trim().split('\n')[0]); };
async function risca(p, sel) {
  const b = await p.locator(sel).boundingBox();
  await p.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.4); await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.75, { steps: 4 }); await p.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.3, { steps: 4 }); await p.mouse.up();
  await espera(150);
}
// Chegada, relatório, assinatura e entrega, pelo registo rápido do telemóvel.
async function trabalha(T, M, feito = 'Placa trocada e testada.') {
  const { p } = T, card = `#hjFila .td-c[data-marc="${M}"]`;
  await p.waitForSelector(card, { timeout: 20000 });
  await p.click(card + ' .tm-chegar'); await p.waitForSelector(card + ' .td-cheg');
  await p.click(card + ' button:has-text("Começar relatório")'); await p.waitForSelector('#tmFeito'); await espera(350);
  await T.as('09:40');
  await p.fill('#tmFim-texto', '0940'); await p.fill('#tmFeito', feito);
  await p.click('#tmAssinar'); await risca(p, '#assinaturaTela'); await p.click('#assinaturaAplicar'); await p.waitForSelector('#riEntregar');
  await T.as('09:45');
  await p.click('#riEntregar'); await espera(500);
}
const ri = (id, extra = {}) => ({ id, grupo: id, num: '', pag: '1', de: '1', dataInicio: DIA, tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '', cliente: 'Cliente Fictício', morada: 'Rua Inventada 60', contacto: '900 000 060', tipo: {}, tipoOutro: '',
  linhas: Array.from({ length: 10 }, (_, i) => (i ? { desc: '', tec: '', data: '', ini: '', fim: '' } : { desc: 'Montagem', tec: 'Técnico Teste', data: '06/03', ini: '09:00', fim: '11:00' })), horasNormais: '2:00', horasExtras: '0:00', horasMao: false,
  materiais: Array.from({ length: 12 }, () => ({ desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })), obs: ['Aparelho montado', '', '', '', '', ''], concluidaSim: true, concluidaNao: false, assTec: ASS, cliNome: '', assCli: '', cliObs: ['', '', ''],
  descricao: 'Montagem', equip: [], guardadoEm: iso('08:30'), totalMin: 120, ...extra });
const folha = () => ({ num: '160/2028', estado: 'aberta', cliente: 'Cliente Fictício', linhas: [], totalCustos: 0, totalDebito: 0, guardadaEm: iso('09:10') });
const FAT = { estado: 'faturado', entrouNoEstado: iso('09:51'), fatura: 'FT TESTE/9001', dataFatura: DIA, valorFatura: 7002.02, proximaAcao: 'Aguardar o pagamento', dataProximaAcao: '2028-04-05' };
const PAGO = { ...FAT, estado: 'resolvido', entrouNoEstado: iso('09:52'), dataPagamento: DIA, motivo: 'Pago', dataFecho: DIA, proximaAcao: null, dataProximaAcao: null };
const entregue = (extra = {}) => ({ estado: 'por_faturar', entrouNoEstado: iso('08:40'), ris: [ri('riA')], entregaTecnica: { ri: 'riA', em: iso('08:40') }, proximaAcao: 'Conferir o relatório e preparar a folha de obra', ...extra });
const conferido = (extra = {}) => entregue({ folha: folha(), entregaTecnica: { ri: 'riA', em: iso('08:40'), conferidaEm: iso('09:10'), por: 'Escritório Teste' }, ...extra });
// O técnico grava o que leu com uma mudança. faz: muda o documento que ele leu.
async function mudaTec(id, faz) { const x = await doTec(id), d = copia(x.dados); faz(d); return guarda('tecnico', id, d, x.versao); }
const abreLista = async (p) => { await sai(p); await p.click('#offVer'); await p.waitForSelector('.pop.conflitos'); await espera(150); return p.innerText('.pop.conflitos'); };

const CASOS = {};

/* ---------- 13. Um pedido novo feito sem rede, com um número que entretanto é de outro ---------- */
CASOS['13'] = async () => {
  const E = await sessao('escritorio'), p = E.p;
  const cli = async (nome) => (await bd.json(`select id, dados, versao from public.pedidos where dados->>'cliente' = '${nome}'`));
  const titulo = () => p.evaluate(() => [document.querySelector('#sheet h2').innerText.trim(), document.getElementById('sheetSub').innerText.trim(), location.hash]);
  const regista = async (nome, desc) => { await sai(p); await p.click('#btnNovoTab'); await p.waitForSelector('#d-cliente'); await espera(150); await p.fill('#d-cliente', nome); await p.fill('#d-contacto', '900 000 0' + (10 + nome.length)); await p.fill('#d-localidade', 'Rua Inventada 7, Lisboa'); await p.fill('#d-desc', desc); await p.click('#t-ok'); await espera(600); return (await titulo())[1].slice(0, 12); };
  const deOutro = async (id, nome) => { await cria({ cliente: nome, criado: iso('09:01'), estado: 'novo', proximaAcao: 'Marcar a visita' }, id); };
  // 13.1 A ficha da chamada está aberta quando a rede volta, e o número já é de um pedido do site.
  await E.rede(false);
  const n1 = await regista('Cliente Fictício da Chamada', 'Pinga água'); ok(/^PED\d{4}_\d{4}$/.test(n1), '13: a chamada regista-se sem rede', n1);
  await deOutro(n1, 'Cliente Fictício do Site');
  await E.rede(true); await vazia(p);
  const c1 = await ateQue(async () => { const l = await cli('Cliente Fictício da Chamada'); return l.length ? l : null; }) || []; await espera(400);
  ok(c1.length === 1 && c1[0].id !== n1 && (await ler(n1)).cliente === 'Cliente Fictício do Site', '13: a chamada entra com outro número e o pedido do site fica como estava', [c1.map((x) => x.id), n1]);
  const t1 = await titulo();
  ok(/da Chamada/.test(t1[0]) && t1[1].startsWith(c1[0]?.id) && t1[2] === '#p/' + c1[0]?.id, '13: a ficha aberta continua a ser a da chamada, já com o número novo', t1);
  ok((await aviso(p)).includes(c1[0]?.id) && (await aviso(p)).includes(n1) && /da Chamada/.test(await aviso(p)), '13: e o aviso diz que número ficou', await aviso(p));
  ok(!(await local(p, 'conflitos')).length && !(await p.isVisible('#offVer')), '13: sem nada para a pessoa resolver', await barra(p));
  ok(textos(c1[0].dados).some((x) => x.includes(n1)), '13: o histórico diz o número que tinha', textos(c1[0].dados));
  // O que se faz a seguir nessa ficha fica nela.
  await acao(p, c1[0].id, 'Ligar de manhã'); await ateQue(async () => (await ler(c1[0].id)).proximaAcao === 'Ligar de manhã');
  ok((await ler(c1[0].id)).proximaAcao === 'Ligar de manhã' && (await ler(n1)).proximaAcao === 'Marcar a visita', '13: o que se faz a seguir fica no cliente certo', [(await ler(c1[0].id)).proximaAcao, (await ler(n1)).proximaAcao]);
  // 13.2 Um formulário a meio, quando a rede volta.
  await E.rede(false);
  const n2 = await regista('Cliente Fictício a Meio', 'Não liga'); await deOutro(n2, 'Cliente Fictício do Colega');
  if (!(await p.$eval('#sheetWrap details.dados', (d) => d.open))) await p.click('#sheetWrap details.dados summary');
  await p.fill('#d-notas', 'Tem cão');
  await E.rede(true); const c2 = await ateQue(async () => { const l = await cli('Cliente Fictício a Meio'); return l.length ? l : null; }) || []; await espera(400);
  ok(c2.length === 1 && c2[0].id !== n2 && await p.inputValue('#d-notas') === 'Tem cão', '13: com um formulário a meio, o que se estava a escrever fica', [c2.map((x) => x.id), await p.inputValue('#d-notas').catch(() => null)]);
  await p.click('#sheetWrap button:has-text("Guardar dados")'); await ateQue(async () => (await ler(c2[0].id)).notas === 'Tem cão');
  ok((await ler(c2[0].id)).notas === 'Tem cão' && !(await ler(n2)).notas, '13: e grava-se no cliente certo', [(await ler(c2[0].id)).notas, (await ler(n2)).notas]);
  // 13.3 Dois pedidos novos seguidos, com os dois números já ocupados, e a rede a cair a meio.
  await E.rede(false);
  const n3 = await regista('Cliente Fictício Terceiro', 'Barulho'), n4 = await regista('Cliente Fictício Quarto Lda', 'Cheiro');
  await deOutro(n3, 'Cliente Fictício do Site B'); await deOutro(n4, 'Cliente Fictício do Site C');
  let perdidas = 0; stub.perdeResposta = (r) => /rpc\/guardar_pedido/.test(r.caminho) && r.status === 200 && ++perdidas === 1;
  // Espera-se que a resposta se perca mesmo: com a máquina carregada, 1,5 s certos não chegavam para a pedir (31/12/2026).
  await E.rede(true); await ateQue(async () => perdidas >= 1, 10000); await espera(1500); stub.perdeResposta = null; await p.evaluate(() => window.dispatchEvent(new Event('online'))); await vazia(p); await espera(400);
  const c3 = await cli('Cliente Fictício Terceiro'), c4 = await cli('Cliente Fictício Quarto Lda');
  ok(c3.length === 1 && c4.length === 1 && new Set([n3, n4, c3[0]?.id, c4[0]?.id]).size === 4 && perdidas >= 1, '13: dois seguidos ficam cada um com o seu número, uma só vez, mesmo com uma resposta perdida', [n3, n4, c3.map((x) => x.id), c4.map((x) => x.id), perdidas]);
  ok((await ler(n3)).cliente === 'Cliente Fictício do Site B' && (await ler(n4)).cliente === 'Cliente Fictício do Site C', '13: e os dos outros ficam como estavam');
  ok(!(await local(p, 'conflitos')).length && !(await local(p, 'fila')).length, '13: sem nada por resolver', await local(p, 'conflitos'));
  await foto(p, '13-numeros');
  await E.fecha('13');
};

/* ---------- 1. O número de um pedido apagado ---------- */
CASOS['1'] = async () => {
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

/* ---------- 2. O que está por escolher não desaparece ---------- */
CASOS['2'] = async () => {
  // O escritório regista a fatura sem rede; o Admin põe o pedido em pausa. Antes de se escolher, os dois mudam a próxima ação.
  {
    const P = await cria({ estado: 'por_faturar', proximaAcao: 'Emitir a fatura' }), E = await sessao('escritorio'), p = E.p;
    await E.rede(false); await vai(p, P);
    await p.locator('#sheetWrap button:has-text("Fatura emitida")').first().click(); await formularioPronto(p, '#t-fat-n');
    await p.fill('#t-fat-n', 'FT TESTE/4321'); await p.fill('#t-fat-v', '1234,56'); await p.click('#t-ok'); await espera(500); await sai(p);
    await outro(P, { estado: 'espera_cliente', esperaDe: 'por_faturar', esperaMotivo: 'pausa', falta: ['NIF'], entrouNoEstado: iso('09:20'), proximaAcao: 'Pedir o NIF ao cliente', dataProximaAcao: '2028-03-07' }, { quem: 'chefe', as: '09:20', diz: 'Por faturar → À espera do cliente' });
    await E.as('09:30'); await E.rede(true); await vazia(p);
    ok((await ateQue(async () => { const c = await campos(p); return c.length && c; }))?.[0].some(([k, ps]) => k === 'estado' && ps.includes('fatura')), '2: o estado e a fatura ficam por escolher', await campos(p));
    await E.rede(false); await E.as('10:00'); await acao(p, P, 'Ligar ao cliente por causa do NIF'); await sai(p);
    await outro(P, { proximaAcao: 'Esperar pelo NIF até sexta', dataProximaAcao: '2028-03-10' }, { as: '10:05', diz: 'Próxima ação: Esperar pelo NIF até sexta' });
    await E.as('10:10'); await E.rede(true); await vazia(p);
    const c = await ateQue(async () => { const x = await campos(p); return x[0]?.length === 2 && x; }) || await campos(p);
    ok(c.length === 1 && c[0].length === 2 && c[0].some(([k, ps]) => k === 'estado' && ps.includes('fatura') && ps.includes('valorFatura') && !ps.includes('proximaAcao')) && c[0].some(([k]) => k === 'proximaAcao'), '2: chegou outro conflito do mesmo pedido: do antigo só saiu a próxima ação, que o novo repete', c);
    const t = await abreLista(p); await foto(p, '2-dois-conflitos');
    ok(/FT TESTE\/4321/.test(t) && /1\s?518,51\s€ com IVA/.test(t) && /«Ligar ao cliente por causa do NIF»/.test(t) && !/undefined|null|\[object/.test(t), '2: o cartão mostra a fatura que falta escolher e a próxima ação', t);
    ok(/A de Chefe Teste/.test(await p.innerText('.cf-campo[data-k="estado"]')), '2: cada campo diz de quem é a outra', await p.innerText('.cf-campo[data-k="estado"]'));
    await p.click('.cf-campo[data-k="estado"] .cf-op[data-lado="minha"]'); await p.click('.cf-campo[data-k="proximaAcao"] .cf-op[data-lado="dele"]');
    await p.click('.pop.conflitos button:has-text("Guardar as escolhas")');
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'faturado' && x; }, 6000) || await ler(P);
    ok(d.estado === 'faturado' && d.fatura === 'FT TESTE/4321' && d.valorFatura === 1234.56 && d.proximaAcao === 'Esperar pelo NIF até sexta', '2: escolhida, a fatura entra no pedido', [d.estado, d.fatura, d.valorFatura, d.proximaAcao]);
    ok(await ateQue(async () => !(await local(p, 'conflitos')).length), '2: e a lista fica vazia', await local(p, 'conflitos'));

    await E.fecha('2');
  }
};
CASOS['2b'] = async () => {
  // Com o cartão aberto entra mais um campo na mesma escolha: escolher o que se vê não o leva.
  {
    const Q = await cria({ estado: 'em_execucao' }), E = await sessao('escritorio'), p = E.p;
    await E.rede(false); await dados(p, Q, { 'd-notas': 'A minha nota' }); await outro(Q, { notas: 'A do outro' }, { quem: 'chefe' }); await E.rede(true); await vazia(p);
    await ateQue(async () => (await campos(p)).length === 1); await abreLista(p);
    await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('registo-conflitos:')), l = JSON.parse(localStorage.getItem(k)); l[0].campos.push({ k: 'descricao', minha: { descricao: 'Chegou depois' }, dele: { descricao: 'x' } }); localStorage.setItem(k, JSON.stringify(l)); });
    await p.click('.pop.conflitos button:has-text("Ficar com a minha")');
    ok(await ateQue(async () => (await ler(Q)).notas === 'A minha nota', 6000) && igual(await ateQue(async () => { const x = await campos(p); return x[0]?.length === 1 && x; }), [[['descricao', ['descricao']]]]), '2: escolher o que se vê não leva o que entrou entretanto', await campos(p));
    await E.fecha('2b');
  }
  // Um pedido e várias fichas a dar conflito ao mesmo tempo: as duas filas enviam-se juntas e nenhuma apaga a lista da outra.
  {
    const nomes = ['Cliente Ficha Um', 'Cliente Ficha Dois', 'Cliente Ficha Tres', 'Cliente Ficha Quatro', 'Cliente Ficha Cinco', 'Cliente Ficha Seis'], P = await cria();
    for (const n of nomes) await bd.sql(`insert into public.clientes (id, dados) values ('${n.toLowerCase()}', '${JSON.stringify({ nome: n, notas: 'antes' })}')`);
    const E = await sessao('escritorio'), p = E.p;
    await E.rede(false); await dados(p, P, { 'd-notas': 'A minha nota' });
    await p.evaluate(([email, ks]) => localStorage.setItem('registo-fila-clientes:' + email, JSON.stringify(ks.map((k, i) => ({ k, patch: { notas: 'minha ' + i }, vistos: { notas: 'antes' }, linhas: [], em: new Date(Date.now() + i).toISOString(), n: 1 })))), [CONTAS.escritorio.email, nomes.map((n) => n.toLowerCase())]);
    await outro(P, { notas: 'A do Admin' }, { quem: 'chefe' });
    for (const n of nomes) await bd.sql(`update public.clientes set versao = versao + 1, dados = dados || '{"notas": "do outro"}' where id = '${n.toLowerCase()}'`);
    await E.rede(true); await vazia(p); await ateQue(async () => !(await local(p, 'fila-clientes')).length, 15000); await espera(500);
    const ids = (await local(p, 'conflitos')).map((x) => x.id).sort();
    ok(igual(ids, [P, ...nomes.map((n) => 'cli:' + n.toLowerCase())].sort()), '2: ficam por escolher o pedido e as seis fichas', ids);
    await E.fecha('2b (fichas)');
  }
};
CASOS['2c'] = async () => {
  // Duas janelas da mesma conta, sem rede, mudam o mesmo pedido: a fila leva as duas mudanças.
  {
    const P = await cria(), T = await sessao('escritorio'), b = await T.ctx.newPage(); b.setDefaultTimeout(9000);
    await b.goto(T.p.url().replace(/#.*/, '')); await b.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome); await b.waitForLoadState('networkidle'); await espera(300);
    await T.rede(false);
    await dados(T.p, P, { 'd-notas': 'Da primeira janela', 'd-contacto': '900 000 061' }); await dados(b, P, { 'd-desc': 'Da segunda janela', 'd-contacto': '900 000 062' });
    const f = await local(b, 'fila');
    ok(f.length === 1 && f[0].doc.notas === 'Da primeira janela' && f[0].doc.descricao === 'Da segunda janela' && f[0].doc.contacto === '900 000 062', '2: na fila ficam as mudanças das duas janelas (no mesmo campo, a última)', f.map((x) => [x.doc.notas, x.doc.descricao, x.doc.contacto]));
    await T.rede(true); await vazia(b);
    const d = await ler(P);
    ok(d.notas === 'Da primeira janela' && d.descricao === 'Da segunda janela' && d.contacto === '900 000 062', '2: e entram as duas', [d.notas, d.descricao, d.contacto]);
    await T.fecha('2c');
  }
};

/* ---------- 3. O técnico e um pedido já faturado ou fechado ---------- */
CASOS['3'] = async () => {
  const recusa = /já faturou ou fechou este pedido/;
  for (const [nome, base] of [['faturado', FAT], ['pago e resolvido', PAGO]]) for (const para of ['em_execucao', 'por_faturar', 'visita_por_marcar', 'perdido', 'espera_cliente']) {
    const P = await cria(conferido({ ...base })), antes = await ler(P);
    const r = await mudaTec(P, (d) => { Object.assign(d, { estado: para, entrouNoEstado: iso('10:00') }, para === 'espera_cliente' ? { esperaDe: d.estado, esperaMotivo: 'pausa' } : {}); });
    ok(r.erro === 'P0001' && recusa.test(r.msg) && igual(await ler(P), antes), `3: o técnico não passa um pedido ${nome} a «${para}»`, r);
  }
  // O resto da gravação normal dele continua a entrar, e a pausa que o escritório fez retoma-se para «Faturado».
  let P = await cria(conferido(FAT)), r = await mudaTec(P, (d) => { d.notas = 'Chave na portaria'; d.chegadas = { 9: iso('09:55') }; });
  ok(r.v === '2' && (await ler(P)).notas === 'Chave na portaria' && (await ler(P)).estado === 'faturado', '3: num pedido faturado, o resto que o técnico grava entra', r);
  P = await cria(conferido({ ...FAT, estado: 'espera_cliente', esperaDe: 'faturado', esperaMotivo: 'pausa' }));
  ok(recusa.test((await mudaTec(P, (d) => { d.estado = 'em_execucao'; d.esperaDe = null; })).msg), '3: nem de uma pausa que vinha de faturado');
  ok((await mudaTec(P, (d) => { d.estado = 'faturado'; d.esperaDe = null; })).v === '2', '3: mas a pausa retoma-se');
  // O escritório continua a poder reabrir, e desfazer o que fez.
  P = await cria(conferido(PAGO));
  ok(!(await outro(P, { estado: 'visita_por_marcar', motivo: null, dataFecho: null, entregaTecnica: undefined, reaberturas: 1 })).erro && (await ler(P)).estado === 'visita_por_marcar', '3: o escritório reabre um pedido pago');
  // «Desfazer» do próprio técnico (um pedido dado por perdido ao telefone) continua a funcionar.
  P = await cria({ estado: 'novo' });
  await mudaTec(P, (d) => { Object.assign(d, { estado: 'perdido', motivo: 'Resolvido ao telefone (sem fatura)', dataFecho: DIA }); });
  ok((await mudaTec(P, (d) => { Object.assign(d, { estado: 'novo', motivo: null, dataFecho: null }); })).v === '3', '3: o técnico desfaz o fecho que ele próprio fez');
};
CASOS['3b'] = async () => {
  // O técnico entrega sem rede; entretanto o escritório levou o pedido à mão, faturou e recebeu.
  for (const ate of ['resolvido', 'faturado']) {
    const P = await cria({ estado: 'visita_marcada', dataVisita: DIA, proximaAcao: 'Fazer a visita' }), M = await marca(P, '09:00', '10:00'), T = await tecnico();
    await T.p.waitForSelector(`#hjFila .td-c[data-marc="${M}"]`, { timeout: 20000 });
    await T.rede(false); await trabalha(T, M);
    await outro(P, { estado: 'por_faturar', entrouNoEstado: iso('09:50'), proximaAcao: 'Emitir a fatura', dataProximaAcao: DIA }, { as: '09:50', diz: 'Visita marcada → Por faturar' });
    await outro(P, FAT, { as: '09:51', diz: 'Por faturar → Faturado, à espera do pagamento' });
    if (ate === 'resolvido') await outro(P, PAGO, { as: '09:52', diz: 'Faturado, à espera do pagamento → Resolvido (Pago)' });
    await T.as('10:30'); await T.rede(true);
    ok(await vazia(T.p), `3 (${ate}): a fila do telemóvel fica vazia`); await espera(500);
    const d = await ler(P);
    ok(!(await local(T.p, 'conflitos')).length && await barra(T.p) === '', `3 (${ate}): sem perguntas e sem nada preso`, [await local(T.p, 'conflitos'), await barra(T.p)]);
    ok(d.estado === ate && d.fatura === FAT.fatura && (ate !== 'resolvido' || (d.dataPagamento === DIA && d.motivo === 'Pago' && d.dataFecho === DIA)) && !d.entregaTecnica, `3 (${ate}): o pedido fica como o escritório o deixou`, [d.estado, d.fatura, d.motivo]);
    ok(d.ris?.length === 1 && d.ris[0].assTec.length > 200 && /Placa trocada/.test(d.ris[0].obs.join(' ')) && !!d.chegadas?.[M], `3 (${ate}): e o relatório assinado do técnico está guardado`, d.ris?.length);
    ok(textos(d).some((x) => /tinha passado o pedido a «Por faturar»\. Fica «/.test(x)), `3 (${ate}): o histórico diz o que se passou`, textos(d));
    ok(/o teu trabalho ficou guardado/.test(await aviso(T.p)), `3 (${ate}): e a página também`, await aviso(T.p)); await foto(T.p, '3-' + ate);
    // Uma escolha do estado que ficou de antes (feita antes de o escritório faturar): já não se oferece a do técnico.
    if (ate === 'faturado') {
      await T.p.evaluate(([k, x]) => localStorage.setItem(k, JSON.stringify([x])), ['registo-conflitos:' + CONTAS.tecnico.email, { id: P, erro: 'campos', em: iso('09:45'), cliente: d.cliente, criado: d.criado, quem: { nome: 'Escritório Teste', de: 'de Escritório Teste' },
        campos: [{ k: 'estado', minha: { estado: { estado: 'por_faturar', entrouNoEstado: iso('09:45') }, proximaAcao: { proximaAcao: 'Conferir o relatório' }, ['ris.' + d.ris[0].id]: { ...d.ris[0], obs: ['Outro texto', '', '', '', '', ''] } }, dele: { estado: 'x', proximaAcao: 'x', ['ris.' + d.ris[0].id]: 'x' } }, { k: 'notas', minha: { notas: 'A minha nota' }, dele: { notas: 'x' } }] }]);
      await T.p.reload(); await T.p.waitForLoadState('networkidle'); await espera(500);
      const t = await abreLista(T.p); await foto(T.p, '3-cartao');
      ok(!(await T.p.$('.cf-campo[data-k="estado"] input')) && /só ele lhe muda o estado/.test(t) && (await T.p.$$('.cf-campo[data-k="notas"] input')).length === 2 && (await T.p.$$(`.cf-campo[data-k="ris.${d.ris[0].id}"] input`)).length === 2, '3: num pedido faturado, o cartão não oferece ao técnico o estado dele, só o resto', t);
      await T.p.click('.pop.conflitos button:has-text("Ficar com as minhas")');
      const e = await ateQue(async () => { const x = await ler(P); return x.notas === 'A minha nota' && x; }, 6000) || await ler(P);
      ok(e.estado === 'faturado' && e.notas === 'A minha nota' && e.ris[0].obs[0] === 'Outro texto' && e.proximaAcao === FAT.proximaAcao && await ateQue(async () => !(await local(T.p, 'conflitos')).length), '3: e «Ficar com as minhas» grava o resto', [e.estado, e.notas, e.ris[0].obs[0], await aviso(T.p)]);
    }
    await T.fecha(`3 (${ate})`);
  }
  // Uma alteração de uma página de antes, sem a partida: «Gravar a minha por cima» também não mexe no estado.
  {
    const P = await cria(conferido(FAT)), T = await tecnico(), x = await doTec(P);
    await T.p.evaluate(([k, y]) => localStorage.setItem(k, JSON.stringify([y])), ['registo-conflitos:' + CONTAS.tecnico.email, { id: P, versao: 0, erro: 'conflito', em: iso('08:50'), n: 1, eventos: [], doc: { ...x.dados, estado: 'em_execucao', notas: 'Da página antiga', entregaTecnica: undefined } }]);
    await T.p.reload(); await T.p.waitForLoadState('networkidle'); await espera(500);
    await abreLista(T.p); await T.p.click('.pop.conflitos button:has-text("Gravar a minha por cima")');
    const d = await ateQue(async () => { const y = await ler(P); return y.notas === 'Da página antiga' && y; }, 6000) || await ler(P);
    ok(d.estado === 'faturado' && d.notas === 'Da página antiga' && d.fatura === FAT.fatura, '3: «Gravar a minha por cima» grava o resto e deixa o pedido faturado', [d.estado, d.notas, await aviso(T.p)]);
    await T.fecha('3 (por cima)');
  }
};

/* ---------- 4. O que o técnico entregou, e em nome de quem escreve ---------- */
CASOS['4'] = async () => {
  const fixo = /já foi entregue ao escritório e já não muda/;
  const MUDANCAS = [['as horas', (x) => { x.linhas[0].fim = '19:00'; }], ['o texto', (x) => { x.obs[0] = 'Reescrito'; }], ['um material', (x) => { x.materiais[0] = { ...x.materiais[0], desc: 'Placa', qtd: '12' }; }], ['a conclusão', (x) => { x.concluidaSim = false; x.concluidaNao = true; }],
    ['a data', (x) => { x.dataInicio = '2028-03-05'; }], ['a morada', (x) => { x.morada = 'Outra'; }]];
  for (const [nome, base] of [['entregue', entregue()], ['conferido', conferido()], ['faturado', conferido(FAT)]]) {
    for (const [o, faz] of MUDANCAS) {
      const P = await cria(copia(base)), antes = await ler(P), r = await mudaTec(P, (d) => faz(d.ris[0]));
      ok(r.erro === 'P0001' && fixo.test(r.msg) && igual(await ler(P), antes), `4: num relatório ${nome}, o técnico já não muda ${o}`, r);
    }
    let P = await cria(copia(base)), r = await mudaTec(P, (d) => { d.ris = []; });
    ok(r.erro === 'P0001', `4: nem apaga um relatório ${nome}`, r);
    // A assinatura do cliente, que falta, entra; e o que a página escreve sozinha não prende nada.
    r = await mudaTec(P, (d) => { Object.assign(d.ris[0], { assCli: ASS, cliNome: 'Dona Teste', assinadoEm: iso('10:00'), cliObs: ['Tudo bem', '', ''], guardadoEm: iso('10:00'), totalMin: 121, pdf: { caminho: 'x.pdf', em: iso('10:00'), por: 'Técnico Teste', de: iso('10:00') } }); d.notas = 'Ok'; });
    ok(r.v === '2' && (await ler(P)).ris[0].assCli === ASS && (await ler(P)).ris[0].cliNome === 'Dona Teste' && (await ler(P)).notas === 'Ok', `4: num relatório ${nome}, a assinatura do cliente ainda se junta`, r);
    r = await mudaTec(P, (d) => { d.ris[0].cliNome = 'Outra pessoa'; });
    ok(fixo.test(r.msg || '') && fixo.test((await mudaTec(P, (d) => { d.ris[0].assCli = 'data:image/png;base64,OUTRA'; })).msg || '') && fixo.test((await mudaTec(P, (d) => { d.ris[0].assCli = ''; })).msg || ''), `4: mas depois de assinado (${nome}) já não se troca nem se tira`, r);
    r = await mudaTec(P, (d) => { d.ris.push(ri('riB', { assTec: '' })); d.notas = 'Outra visita'; });
    ok(r.v === '3' && (await ler(P)).ris.length === 2, `4: e um relatório de outra visita entra (${nome})`, r);
  }
  // Devolvido, o relatório volta a poder mudar; e quem desfez a entrega antes de ser conferida entrega-a corrigida.
  {
    const P = await cria(conferido()); await outro(P, { estado: 'em_execucao', entregaTecnica: undefined, relatorioDevolvido: { ri: 'riA', motivo: 'Faltam horas', em: iso('09:30'), por: 'Escritório Teste' } });
    ok(!(await mudaTec(P, (d) => { d.ris[0].linhas[0].fim = '12:00'; })).erro && (await ler(P)).ris[0].linhas[0].fim === '12:00', '4: devolvido ao técnico, o relatório volta a poder mudar');
    const Q = await cria(entregue()), nova = (d) => { d.ris[0].obs[0] = 'Corrigido'; d.entregaTecnica = { ri: 'riA', em: iso('10:00') }; d.entrouNoEstado = iso('10:00'); };
    ok(!(await mudaTec(Q, nova)).erro && !(await ler(Q)).entregaTecnica.conferidaEm, '4: desfeita e entregue outra vez sem rede, a entrega nova entra corrigida e por conferir');
    const R = await cria(conferido()); ok(fixo.test((await mudaTec(R, nova)).msg || ''), '4: mas não por cima de um relatório já conferido');
  }
  // Conferir em nome de outro, e fechar sem fatura.
  {
    const P = await cria(conferido()); await mudaTec(P, (d) => { d.entregaTecnica.por = 'Inventado'; d.semFatura = 'contrato'; d.notas = 'x'; });
    const d = await ler(P);
    ok(d.entregaTecnica.por === 'Escritório Teste' && !('semFatura' in d) && d.notas === 'x', '4: a marca «sem fatura» e quem conferiu não são do técnico: o resto entra', [d.entregaTecnica, d.semFatura]);
    const Q = await cria({ semFatura: 'contrato', estado: 'por_faturar' }); await mudaTec(Q, (e) => { delete e.semFatura; });
    ok((await ler(Q)).semFatura === 'contrato', '4: nem a tira de um pedido por faturar');
  }
  // Um pedido novo do técnico.
  {
    const P = PED(nPed++), h0 = [{ em: iso('08:00'), texto: 'Pedido registado', por: 'Escritório Teste' }];
    let r = await guarda('tecnico', P, { ...conferido({ semFatura: 'contrato', fatura: 'FT INVENTADA/1', dataPagamento: DIA, garantiaSemCobranca: true }), cliente: 'Cliente Novo', criado: iso('08:00'), historico: h0 }, 0, 'Pedido registado');
    const d = await ler(P);
    ok(r.v === '1' && d.estado === 'por_faturar' && d.entregaTecnica.ri === 'riA' && !d.entregaTecnica.conferidaEm && !d.entregaTecnica.por && !d.semFatura && !d.fatura && !d.dataPagamento && !d.garantiaSemCobranca && !d.folha, '4: um pedido criado pelo técnico já entregue nasce por conferir, sem fatura e sem «sem fatura»', [r, d && d.entregaTecnica]);
    ok(/Confere o relatório/.test((await outro(P, { ...FAT, folha: folha() }).catch((e) => ({ msg: e.message }))).msg || ''), '4: e o escritório não o fatura sem o conferir');
    r = await guarda('tecnico', PED(nPed++), { cliente: 'x', estado: 'resolvido', criado: iso('08:00') }, 0);
    ok(r.erro === 'P0001' && /Só o escritório/.test(r.msg), '4: nem nasce fechado', r);
    // Sem valores.sql (a base entre os dois ficheiros), a mesma regra vale na tabela.
    await bd.sql(`insert into public.pedidos (id, dados) values ('${PED(nPed)}', ${j(conferido(PAGO))})`); nPed++;
    ok((await ler(PED(nPed - 1))).entregaTecnica.conferidaEm, '4: o que o escritório, o motor ou uma cópia reposta criam entra como vem');
  }
  // O autor das linhas do histórico.
  {
    const P = await cria({ historico: [{ em: iso('08:00'), texto: 'Pedido registado', por: 'Chefe Teste' }, { em: iso('08:10'), texto: 'Sem autor' }, { em: iso('08:20'), texto: 'Lembrete', por: 'motor' }] }), antes = (await ler(P)).historico;
    await mudaTec(P, (d) => { d.historico[0].texto = 'Pedido registado, com desconto prometido'; d.historico.push({ em: iso('10:00'), texto: 'Relatório conferido e folha de obra preparada', por: 'Escritório Teste' }, { em: iso('10:01'), texto: 'Cheguei', por: 'Técnico Teste' }, { em: iso('10:02'), texto: 'Sem dizer quem' }); });
    const h = (await ler(P)).historico;
    ok(igual(h.slice(0, 3), antes), '4: as linhas antigas do histórico não mudam', h);
    ok(h.length > 5 && h.slice(3).every((x) => x.por === 'Técnico Teste'), '4: as que o técnico junta ficam em nome dele, diga ele o que disser', h.slice(3));
    await tenta('tecnico', `select public.guardar_cliente('cliente ficticio alfa', (select dados from public.v_clientes where id = 'cliente ficticio alfa') || '{"notas": "n", "historico": [{"em": "a", "texto": "Ficha", "por": "chefe@registo-teste.invalid"}]}', (select versao from public.v_clientes where id = 'cliente ficticio alfa'))`);
    const f = (await bd.json(`select dados from public.clientes where id = 'cliente ficticio alfa'`))[0].dados;
    ok(f.notas === 'n' && f.historico.at(-1).por === CONTAS.tecnico.email, '4: e na ficha do cliente também', f.historico);
  }
  // O motor, a correr com a sessão do técnico, continua a assinar como motor.
  {
    const P = await cria({ estado: 'faturado', fatura: 'FT TESTE/9009', dataFatura: '2020-01-01', valorFatura: 10, entrouNoEstado: '2020-01-01T09:00:00.000Z' });
    await bd.sql(`update public.seguimentos set estado = 'enviado', numero = 3, enviado_em = '2020-03-01' where pedido_id = '${P}' and sequencia = 'D'`);
    await como('tecnico', 'select public.seg_correr()'); const d = await ler(P);
    ok(d.estado === 'faturado' && !d.historico.some((x) => x.por === 'Técnico Teste'), '4: a tarefa do dia corrida pela página do técnico não assina com o nome dele', d.historico);
  }
  // A equipa da agenda.
  {
    await bd.sql(`insert into public.tecnicos (nome, email) values ('Outro Técnico', 'outro@registo-teste.invalid')`);
    const ver = () => bd.json('select nome, email, ical_token from public.tecnicos order by nome'), antes = await ver(), tok = antes.find((x) => x.nome === 'Outro Técnico').ical_token;
    for (const q of [`update public.tecnicos set email = 'x@x.invalid', ical_token = 'escolhido' where true`, `delete from public.tecnicos where true`, `insert into public.tecnicos (nome) values ('Inventado')`, `select public.agenda_novo_token((select id from public.v_tecnicos where nome = 'Outro Técnico'))`]) await tenta('tecnico', q);
    ok(igual(await ver(), antes), '4: o técnico não muda a equipa da agenda nem os códigos dos calendários', await ver());
    const lido = await como('tecnico', `select coalesce(json_agg(t), '[]'::json) from (select * from public.tecnicos) t`), vista = JSON.parse((await como('tecnico', `select coalesce(json_agg(t), '[]'::json) from (select * from public.v_tecnicos) t`)).trim());
    ok(!lido.includes(tok) && !JSON.stringify(vista).includes(tok), '4: nem lê o código do calendário de outro técnico');
    ok(vista.length === 2 && vista.every((x) => x.nome && x.cor && x.horario) && !!vista.find((x) => x.nome === 'Técnico Teste').ical_token, '4: mas lê a equipa, e o código dele', vista.map((x) => [x.nome, !!x.ical_token]));
    const esc = await como('escritorio', `select coalesce(json_agg(t), '[]'::json) from (select * from public.tecnicos) t`);
    ok(esc.includes(tok) && !(await tenta('escritorio', `update public.tecnicos set cor = '#112233' where nome = 'Outro Técnico'`)).erro && !(await tenta('chefe', `select public.agenda_novo_token((select id from public.tecnicos where nome = 'Outro Técnico'))`)).erro && (await ver())[0].ical_token !== tok, '4: o escritório e o Admin continuam a ler e a mudar');
    // A agenda do técnico continua a dizer quem vai, também quando é outro.
    const P = await cria(); await marca(P, '09:00', '10:00'); await bd.sql(`update public.marcacoes set tecnicos = array(select id from public.tecnicos order by nome)`);
    ok((await como('tecnico', `select nomes::text from public.v_agenda where pedido_id = '${P}'`)).includes('Outro Técnico'), '4: a agenda do técnico continua a mostrar os colegas');
    ok(igual(await como('tecnico', 'select json_agg(c order by marcacao_id, tipo, nome) from public.v_agenda_conflitos c'), await como('escritorio', 'select json_agg(c order by marcacao_id, tipo, nome) from public.v_agenda_conflitos c')), '4: com os mesmos avisos que o escritório vê');
    await bd.sql(`delete from public.marcacoes; delete from public.tecnicos where nome = 'Outro Técnico'`);
  }
};
CASOS['4b'] = async () => {
  // Na página: o técnico entrega, e a assinatura do cliente a seguir entra na mesma. A equipa vê-se na agenda dele.
  await bd.sql(`insert into public.tecnicos (nome, email) values ('Outro Técnico', 'outro@registo-teste.invalid')`);
  const P = await cria({ estado: 'visita_marcada', dataVisita: DIA }), M = await marca(P, '09:00', '10:00'), T = await tecnico(), p = T.p;
  await trabalha(T, M);
  ok(await ateQue(async () => (await ler(P)).estado === 'por_faturar', 8000), '4: o técnico entrega pela página', await aviso(p));
  await vai(p, P); await p.locator('#sheetWrap .acao', { hasText: 'Relatório de intervenção' }).locator('button').first().click(); await espera(500);
  if (!(await p.isVisible('#riWrap'))) { await p.locator('#sheetWrap .ri-lst button').first().click(); await espera(400); }
  await p.waitForSelector('#riPg canvas[aria-label="Assinatura do cliente"]'); await p.click('#riTelaCli'); await risca(p, '#assinaturaTela'); await p.click('#assinaturaAplicar'); await espera(300);
  await p.click('#riGuardar');
  const d = await ateQue(async () => { const x = await ler(P); return x.ris[0].assCli && x; }, 8000) || await ler(P);
  ok(d.ris[0].assCli?.length > 200 && d.entregaTecnica?.ri === d.ris[0].id && /Placa trocada/.test(d.ris[0].obs.join(' ')), '4: o cliente assina depois da entrega e fica guardado', [!!d.ris[0].assCli, await aviso(p)]);
  ok(d.historico.slice(1).every((x) => x.por === 'Técnico Teste'), '4: as linhas do histórico ficam em nome dele', d.historico);
  const cache = await p.evaluate(() => Object.keys(localStorage).filter((k) => /^registo-cache-agenda/.test(k)).map((k) => localStorage.getItem(k)).join()), tok = (await bd.json(`select ical_token as t from public.tecnicos where nome = 'Outro Técnico'`))[0].t;
  ok(cache.includes('Outro Técnico') && !cache.includes(tok), '4: no aparelho fica a equipa, sem o código do calendário do colega');
  await T.fecha('4 (página)');
};

/* ---------- 5. O fluxo.sql: correr outra vez, voltar atrás e a página de antes ---------- */
CASOS['5'] = async () => {
  const FLUXO = bd.SQL_PRODUCAO.find((f) => /fluxo\.sql$/.test(f)), texto = readFileSync(FLUXO, 'utf8');
  // Tudo o que o ficheiro põe na base: funções (e quem as corre), gatilhos e regras.
  const foto0 = async () => JSON.stringify([await bd.json(`select oid::regprocedure::text as f, md5(pg_get_functiondef(oid)) as h, proacl::text as a from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f' order by 1`),
    await bd.json(`select tgrelid::regclass::text as tabela, tgname, pg_get_triggerdef(oid) as d from pg_trigger where not tgisinternal order by 1, 2`), await bd.json(`select tablename, policyname, permissive, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2`)]);
  const deles = (t) => ['registo_valida_entrega', 'registo_ri_fixo', 'registo_confere_entrega', 'fluxo inserir', 'fluxo atualizar', 'fluxo apagar'].filter((x) => t.includes(x));
  const P = await cria(entregue()), Q = await cria(conferido(FAT)), linhas = () => bd.json('select id, dados, versao from public.pedidos order by id'), antes = await foto0(), pedidos = await linhas();
  ok(deles(antes).length === 6, '5: o fluxo.sql está na base', deles(antes));
  bd.sqlFicheiro(FLUXO, 'registo'); bd.sqlFicheiro(FLUXO, 'registo');
  ok(await foto0() === antes, '5: correr duas vezes por cima fica igual');

  // A página de antes deste ficheiro, aberta no escritório: não conhece a entrega e regista a fatura.
  const x = await linhaBd(P), r = await guarda('escritorio', P, { ...x.dados, ...FAT }, x.versao);
  ok(r.erro === 'P0001' && /^Confere o relatório e guarda a folha de obra primeiro\./.test(r.msg) && /recarrega-a/.test(r.msg), '5: a recusa diz o que fazer, também a quem tem a página antiga', r);
  // O que essa página faz com a mensagem (gravar, de antes desta regra): a palavra «conflito» é que a leva a dizer «Recarrega e repete».
  ok(r.msg.includes('conflito') && !/^conflito/.test(r.msg), '5: e leva-a a dizer «Recarrega e repete», sem a página de agora a tomar por um conflito', r.msg);
  ok(/TODOS os aparelhos, os do escritório/.test(texto.slice(0, 1200)), '5: o ficheiro avisa, em cima, que a página nova tem de estar aberta em todos os aparelhos');

  // Voltar atrás.
  const m = /-- VOLTAR \(início\)\n([\s\S]*?)-- VOLTAR \(fim\)/.exec(texto);
  ok(!!m, '5: o ficheiro tem o bloco «VOLTAR»');
  await bd.sql(m[1]); await bd.sql(m[1]);
  const depois = await foto0();
  ok(deles(depois).length === 0, '5: o bloco tira tudo o que o ficheiro pôs (e corre duas vezes)', deles(depois));
  const semDeles = (t) => { const [f, g, p] = JSON.parse(t); return [f.filter((y) => !/registo_valida_entrega|registo_ri_fixo/.test(y.f)), g.filter((y) => y.tgname !== 'registo_confere_entrega'), p.filter((y) => !/^fluxo /.test(y.policyname))]; };
  ok(igual(semDeles(antes), semDeles(depois)) && igual(await linhas(), pedidos), '5: e mais nada: as outras regras e os pedidos ficam como estavam');
  ok(!(await guarda('escritorio', P, { ...(await ler(P)), ...FAT }, (await linhaBd(P)).versao)).erro && (await ler(Q)).entregaTecnica.conferidaEm, '5: sem as regras, o escritório fatura como antes delas');
  bd.sqlFicheiro(FLUXO, 'registo');
  ok(await foto0() === antes, '5: e correr outra vez o ficheiro volta a pô-las');
};

/* ---------- 6. O contacto do técnico e a cobrança ---------- */
CASOS['6'] = async () => {
  const seg = (P, q = 'D') => bd.json(`select numero, estado, fecho from public.seguimentos where pedido_id = '${P}' and sequencia = '${q}' order by ciclo, numero`), aberta = async (P) => { const x = await seg(P); return x.length > 0 && x.every((y) => !y.fecho); };
  // Na base, por cada caminho.
  const P = await cria({ estado: 'por_faturar' }); await outro(P, { ...FAT, dataFatura: DIA });
  ok(await aberta(P), '6: a fatura abre a cobrança', await seg(P));
  await mudaTec(P, (d) => { d.contactoCliente = iso('10:00'); d.ultimoContacto = iso('10:00'); });
  ok(await aberta(P) && (await ler(P)).contactoCliente === iso('10:00'), '6: o contacto do técnico fica no pedido e a cobrança continua', await seg(P));
  const antes = await ler(P), r = await tenta('tecnico', `select public.seg_respondeu('${P}', 'disse que paga')`);
  ok(!!r.erro && await aberta(P) && igual(await ler(P), antes), '6: «O cliente respondeu», pedido pela API, também não lhe toca', r);
  await outro(P, { contactoCliente: iso('11:00') });
  ok(!(await aberta(P)), '6: um contacto do escritório continua a parar os lembretes');
  // O primeiro contacto (A) continua a parar com o contacto do técnico.
  const Q = await cria({ estado: 'novo', entrouNoEstado: iso('08:00') });
  ok((await seg(Q, 'A')).some((x) => !x.fecho), '6: um pedido novo abre o primeiro contacto');
  await mudaTec(Q, (d) => { d.contactoCliente = iso('10:00'); });
  ok((await seg(Q, 'A')).every((x) => x.fecho === 'respondeu'), '6: e o contacto do técnico fecha-o, como sempre', await seg(Q, 'A'));

  // Na página: o contacto registado sem rede, com a fatura a sair pelo meio.
  const R = await cria({ estado: 'por_faturar', proximaAcao: 'Emitir a fatura' }), T = await tecnico();
  await T.rede(false); await vai(T.p, R); await maisDaFicha(T.p, 'Registar contacto'); await espera(400); await sai(T.p);
  ok((await local(T.p, 'fila')).length === 1, '6: o contacto fica na fila do telemóvel');
  await outro(R, { ...FAT, proximaAcao: 'Aguardar o pagamento; a seguir Pagamento 1/3 a 05/04' }, { as: '09:20', diz: 'Por faturar → Faturado, à espera do pagamento' });
  await T.as('10:00'); await T.rede(true); await vazia(T.p); await espera(500);
  const d = await ler(R);
  ok(textos(d).includes('Contacto com o cliente') && d.estado === 'faturado' && d.proximaAcao === 'Aguardar o pagamento; a seguir Pagamento 1/3 a 05/04' && await aberta(R), '6: o contacto entra, e a cobrança e a próxima ação ficam', [d.estado, d.proximaAcao, await seg(R)]);
  await bd.sql('select public.seg_diario(public.seg_hoje() + 40)');
  ok((await seg(R)).some((x) => x.numero === 1 && x.estado === 'pendente'), '6: e passados os dias o lembrete aparece', await seg(R));
  await T.fecha('6');
};

/* ---------- 7. Os preços dos materiais ---------- */
CASOS['7'] = async () => {
  const m = (desc, preco) => ({ desc, adq: false, stk: false, cli: false, qtd: desc ? '1' : '', vun: preco || '', vtot: preco || '' }), sem = (l) => l.map((x) => ({ ...x, vun: '', vtot: '' })), le = (l) => l.map((x) => `${x.desc || '(vazia)'}=${x.vun || '-'}`).join(' | ');
  const casos = [
    ['tira o primeiro e o segundo sobe', [m('Placa', '310,00'), m('Fita', '2,00'), m('')], [m('Fita'), m(''), m('')], 'Fita=2,00 | Placa=310,00 | (vazia)=-'],
    ['tira o primeiro e os outros sobem', [m('A', '10'), m('B', '20'), m('C', '30')], [m('B'), m('C'), m('')], 'B=20 | C=30 | A=10'],
    ['tira o primeiro, numa lista mais curta', [m('A', '10'), m('B', '20'), m('C', '30')], [m('B'), m('C')], 'B=20 | C=30 | A=10'],
    ['tira o primeiro e junta outro no fim', [m('A', '10'), m('B', '20')], [m('B'), m('Novo')], 'B=20 | Novo=- | A=10'],
    ['troca a ordem', [m('A', '10'), m('B', '20')], [m('B'), m('A')], 'B=20 | A=10'],
    ['mete um novo em primeiro', [m('A', '10'), m('B', '20'), m('')], [m('Novo'), m('A'), m('B')], 'Novo=- | A=10 | B=20'],
    ['limpa a primeira linha', [m('A', '10'), m('B', '20')], [m(''), m('B')], 'A=10 | B=20'],
    ['um sem preço sobe para a linha de um com preço', [m('A', '10'), m('C'), m('')], [m('C'), m(''), m('')], 'C=- | A=10 | (vazia)=-'],
    ['muda o nome na mesma linha', [m('Cabo', '10'), m('B', '20')], [m('Cabo mais grosso'), m('B')], 'Cabo mais grosso=10 | B=20'],
    ['dois com o mesmo nome', [m('A', '10'), m('A', '20')], [m('A'), m('')], 'A=10 | A=20'],
    ['não mexe em nada', [m('A', '10'), m(''), m('B', '20')], [m('A'), m(''), m('B')], 'A=10 | (vazia)=- | B=20'],
  ];
  for (const [nome, g, p, fica] of casos) { const r = (await bd.json(`select public.val_repoe_materiais(${j(g)}, ${j(sem(p))}) as r`))[0].r; ok(le(r) === fica, `7: ${nome}`, [le(r), fica]); }
  // Ao acaso (sempre os mesmos casos): nenhum preço muda de material, nenhum se perde e nenhum fica numa linha vazia.
  let sorte = 7; const rnd = (n) => { sorte = (sorte * 1103515245 + 12345) % 2147483648; return Math.floor((sorte / 2147483648) * n); };
  const N = 400, gs = [], ps = [];
  for (let i = 0; i < N; i++) {
    const g = Array.from({ length: 5 }, (_, k) => (rnd(4) ? m('M' + rnd(6), rnd(4) ? String(100 * (k + 1) + rnd(90)) : '') : m('')));
    let p = sem(copia(g)); for (let k = rnd(4); k >= 0; k--) { const a = rnd(5), b = rnd(5); if (rnd(3) === 0) [p[a], p[b]] = [p[b], p[a]]; else if (rnd(2)) p[a] = m(''); else p[a] = m('N' + rnd(3)); }
    gs.push(g); ps.push(p);
  }
  const rs = await bd.json(`select public.val_repoe_materiais(g, p) as r from jsonb_array_elements(${j(gs)}) with ordinality a(g, n) join jsonb_array_elements(${j(ps)}) with ordinality b(p, n) using (n) order by n`), mal = [];
  rs.forEach(({ r }, i) => {
    const precos = (l) => l.map((x) => x.vun).filter(Boolean).sort().join(), nomes = new Set(gs[i].map((x) => x.desc));
    if (precos(r) !== precos(gs[i])) mal.push(['perdeu ou repetiu um preço', le(gs[i]), le(ps[i]), le(r)]);
    if (r.some((x) => x.vun && !x.desc && !gs[i].some((y) => !y.desc && y.vun))) mal.push(['preço numa linha vazia', le(gs[i]), le(ps[i]), le(r)]);
    if (r.some((x) => x.vun && nomes.has(x.desc) && !gs[i].some((y) => y.desc === x.desc && y.vun === x.vun))) mal.push(['preço de outro material', le(gs[i]), le(ps[i]), le(r)]);
  });
  ok(rs.length === N && !mal.length, `7: ${N} casos ao acaso`, mal.slice(0, 3));

  // Na página: a placa afinal não foi usada; o técnico passa a fita para a primeira linha e limpa a segunda.
  const r0 = ri('riA', { assTec: '', concluidaSim: false }); Object.assign(r0.materiais[0], m('Placa eletrónica', '310,00')); Object.assign(r0.materiais[1], m('Fita isoladora', '2,00'));
  const P = await cria({ ris: [r0] }), abreRI = async (p) => {
    await vai(p, P); await p.locator('#sheetWrap .acao', { hasText: 'Relatório de intervenção' }).locator('button').first().click(); await espera(500);
    if (!(await p.isVisible('#riWrap'))) { await p.locator('#sheetWrap .ri-lst button').first().click(); await espera(400); } await p.waitForSelector('#riWrap:not([hidden]) #riPg'); };
  const T = await sessao('tecnico', '09:00', { largura: 1180, altura: 820, tatil: true }); await abreRI(T.p);
  const l = (n) => T.p.locator('.ri-wrap-mat tbody tr').nth(n);
  await l(0).locator('input[aria-label="Material"]').fill('Fita isoladora'); await l(1).locator('input[aria-label="Material"]').fill(''); await l(1).locator('input[aria-label="Quantidade"]').fill('');
  await T.p.click('#riGuardar'); await ateQue(async () => (await linhaBd(P)).versao === 2);
  const g = (await ler(P)).ris[0].materiais.slice(0, 3);
  ok(le(g) === 'Fita isoladora=2,00 | Placa eletrónica=310,00 | (vazia)=-', '7: na página, a fita fica com o preço dela e a placa não perde o seu', le(g));
  const E = await sessao('escritorio', '09:30'); await abreRI(E.p);
  ok(/^312,00$/.test(await E.p.$eval('#riMatTotal', (x) => x.value.trim())), '7: e o total que o escritório vê é o dos materiais que lá estão', await E.p.$eval('#riMatTotal', (x) => x.value)); if (CAP) await E.p.locator('.ri-wrap-mat').screenshot({ path: path.join(CAP, '7-materiais.png') });
  await T.fecha('7 (técnico)'); await E.fecha('7 (escritório)');
};

/* ---------- 8. A data da cobrança ---------- */
CASOS['8'] = async () => {
  const ACOES = ['Aguardar o pagamento', 'Aguardar o pagamento; passa à gerência a 05/04', 'Enviar Pagamento 1/3 por WhatsApp', 'Aguardar resposta; a seguir Pagamento 2/3 a 05/04', 'Cobrança em atraso: fatura FT TESTE/9001 com 70 dias'];
  for (const acao0 of ACOES) {
    const P = await cria(conferido({ ...FAT, proximaAcao: acao0, dataProximaAcao: '2028-04-05' })), antes = await ler(P), v = await doTec(P);
    ok(v.dados.proximaAcao === 'Com o escritório' && !v.dados.dataProximaAcao && !/2028-04-05/.test(JSON.stringify(v)), `8: o técnico não lê a data de «${acao0}»`, [v.dados.proximaAcao, v.dados.dataProximaAcao]);
    const leve = await como('tecnico', `select dados::text from public.v_pedidos_leve where id = '${P}'`);
    ok(leve.includes('Com o escritório') && !leve.includes('2028-04-05'), `8: nem pela vista da agenda («${acao0}»)`);
    await mudaTec(P, (d) => { d.notas = 'x'; }); let d = await ler(P);
    ok(d.dataProximaAcao === '2028-04-05' && d.proximaAcao === acao0 && igual({ ...d, notas: 0 }, { ...antes, notas: 0 }), `8: e o que ele grava não lhe mexe («${acao0}»)`, [d.proximaAcao, d.dataProximaAcao]);
  }
  // Uma ação dele, com data, continua a entrar; e uma ação que não é da cobrança lê-se com a data.
  const P = await cria(conferido(FAT)); await mudaTec(P, (d) => { d.proximaAcao = 'Ligar ao cliente'; d.dataProximaAcao = '2028-03-08'; });
  ok((await ler(P)).proximaAcao === 'Ligar ao cliente' && (await ler(P)).dataProximaAcao === '2028-03-08' && (await doTec(P)).dados.dataProximaAcao === '2028-03-08', '8: uma ação nova do técnico entra com a data, e lê-se');
  ok((await bd.json(`select 1 from public.v_violacoes where pedido_id = '${P}' and tipo = 'sem_data'`)).length === 0, '8: o escritório não vê uma falta que não há');
  // Um pedido pago que o escritório reabriu: o motivo («Pago») e a data do fecho antigos ficam escondidos.
  const Q = await cria(conferido(PAGO)); await outro(Q, { estado: 'em_execucao', entregaTecnica: undefined });
  const q = (await doTec(Q)).dados;
  ok(!q.motivo && !q.dataFecho && !/Pago/.test(JSON.stringify(q)), '8: num pedido pago e reaberto, o técnico não lê o motivo nem a data do fecho', [q.motivo, q.dataFecho]);
  await mudaTec(Q, (d) => { d.notas = 'x'; }); ok((await ler(Q)).motivo === 'Pago' && (await ler(Q)).dataFecho === DIA, '8: e gravar não os apaga');
  await mudaTec(Q, (d) => { Object.assign(d, { estado: 'perdido', motivo: 'Desistiu', dataFecho: DIA }); }); ok((await ler(Q)).motivo === 'Desistiu', '8: mas um fecho dele leva o motivo dele');

  // Na página do técnico.
  const R = await cria(conferido({ ...FAT, dono: 'Técnico Teste' })), T = await tecnico();
  await vai(T.p, R); const falta = await T.p.innerText('#fichaFalta'); await foto(T.p, '8-ficha');
  ok(/Com o escritório/.test(falta) && !/05\/04|sem data|Sem data/.test(falta), '8: a ficha diz «Com o escritório», sem data e sem dizer que falta', falta);
  await maisDaFicha(T.p, 'Mudar a próxima ação'); await formularioPronto(T.p, '#t-acao');
  ok(!(await T.p.inputValue('#t-data')) && (await T.p.inputValue('#t-acao')) === 'Com o escritório', '8: «Mudar a próxima ação» não propõe uma data por cima da que ele não vê', [await T.p.inputValue('#t-data'), await T.p.inputValue('#t-acao')]);
  await T.p.fill('#t-dono', 'Escritório Teste'); await T.p.click('#t-ok');
  const d = await ateQue(async () => { const x = await ler(R); return x.dono === 'Escritório Teste' && x; }, 6000) || await ler(R);
  ok(d.dono === 'Escritório Teste' && d.dataProximaAcao === '2028-04-05' && d.proximaAcao === FAT.proximaAcao, '8: mudar só o dono deixa a data e a ação da cobrança', [d.dono, d.dataProximaAcao, d.proximaAcao, await aviso(T.p)]);
  ok(/^Próxima ação: Aguardar o pagamento \(Escritório Teste\)$/.test(d.historico.at(-1).texto), '8: e a linha do histórico lê-se bem no escritório', d.historico.at(-1));
  await T.p.evaluate(() => { location.hash = '#gerir'; }); await espera(400);
  const seg = await T.p.evaluate((id) => [...document.querySelectorAll('[data-id="' + id + '"]')].map((x) => x.innerText).join(' '), R);
  ok(!/05\/04|Falta dono/.test(seg), '8: na lista também não', seg);
  await T.fecha('8');
};

/* ---------- 9. «Sem contrato» ---------- */
CASOS['9'] = async () => {
  const cli = async () => (await bd.json(`select dados from public.clientes where id = 'cliente ficticio alfa'`))[0].dados;
  const poe = () => bd.sql(`update public.clientes set versao = versao + 1, dados = dados || '{"contrato": {"tipo": "preventiva", "valor": 7050.5, "periodicidade": 6, "inicio": "2028-01-01"}}' where id = 'cliente ficticio alfa'`);
  for (const rede of [true, false]) {
    await poe(); const T = await tecnico(), p = T.p, nome = `9 (${rede ? 'com' : 'sem'} rede)`;
    const abreFicha = async () => { await p.evaluate(() => { location.hash = '#contactos'; }); await p.locator('button:has-text("Cliente Fictício Alfa")').locator('visible=true').first().click(); await p.waitForSelector('#ct-tipo'); };
    await T.rede(rede); await abreFicha();
    ok((await p.inputValue('#ct-tipo')) === 'preventiva' && !(await p.$('#ct-valor')), `${nome}: o técnico vê o contrato, sem o valor`);
    await p.selectOption('#ct-tipo', 'nenhum'); await p.click('#sheetWrap button:has-text("Guardar ficha")'); await espera(400);
    await T.rede(true);
    const c = await ateQue(async () => { const x = (await cli()).contrato; return x && x.tipo === 'nenhum' && x; }, 8000) || (await cli()).contrato;
    ok(c && c.tipo === 'nenhum' && c.valor === 7050.5, `${nome}: «Sem contrato» fica gravado, e o valor que ele não vê também`, [c, await aviso(p)]);
    ok(!(await local(p, 'conflitos')).length, `${nome}: sem nada por resolver`);
    await sai(p); await abreFicha(); ok((await p.inputValue('#ct-tipo')) === 'nenhum', `${nome}: e lê-se assim ao abrir outra vez`);
    await T.fecha(nome);
  }
};

/* ---------- 10. A página publicada antes de o SQL correr ---------- */
CASOS['10'] = async () => {
  const VALORES = bd.SQL_PRODUCAO.find((f) => /valores\.sql$/.test(f));
  await bd.sql(/-- VOLTAR \(início\)\n([\s\S]*?)-- VOLTAR \(fim\)/.exec(readFileSync(VALORES, 'utf8'))[1]);
  // A função de gravar de antes: só compara a versão.
  await bd.sql(`create or replace function public.guardar_pedido(p_id text, p_dados jsonb, p_versao integer, p_evento text default null) returns integer language plpgsql security invoker set search_path = public as $f$
    declare v integer; begin
      if p_versao = 0 then insert into public.pedidos (id, dados, versao, atualizado_por) values (p_id, p_dados, 1, auth.jwt() ->> 'email'); return 1; end if;
      update public.pedidos set dados = p_dados, versao = versao + 1, atualizado_por = auth.jwt() ->> 'email' where id = p_id and versao = p_versao returning versao into v;
      if v is null then raise exception 'conflito: o pedido % foi alterado entretanto', p_id using errcode = 'P0001'; end if; return v; end $f$;`);
  const P = await cria({ cliente: 'Cliente Antigo' }, 'PED0850_2028'), Q = await cria({ cliente: 'Cliente Que Fica' }, 'PED0849_2028'), T = await tecnico();
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Nota para o antigo' }); await dados(T.p, Q, { 'd-notas': 'Nota para o que fica' });
  await bd.sql(`delete from public.pedidos where id = '${P}'`); await cria({ cliente: 'Cliente Novo Lda', criado: iso('09:12') }, P); const antes = await linhaBd(P);
  await T.as('10:00'); await T.rede(true); await vazia(T.p); await espera(500);
  ok(igual(await linhaBd(P), antes) && igual((await local(T.p, 'conflitos')).map((x) => [x.id, x.erro]), [[P, 'apagado']]), '10: com a base de antes, o trabalho do técnico também não vai para o pedido de outro cliente', [(await ler(P)).cliente, await local(T.p, 'conflitos')]);
  ok((await ler(Q)).notas === 'Nota para o que fica', '10: e o resto da fila entra', (await ler(Q)).notas);
  await T.fecha('10');
  bd.sqlFicheiro(VALORES, 'registo');
};

try {
  await prepara('registo-seguranca');
  const quais = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CASOS);
  for (const n of quais) await CASOS[n]();
} catch (e) { await rebentou(e); }
await fim();
