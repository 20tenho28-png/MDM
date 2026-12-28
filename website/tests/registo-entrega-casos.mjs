/* A entrega do técnico, a fila sem rede e os caminhos de volta: os casos que ficavam presos (revisão de 28/12/2026).
   Só dados inventados. A primeira parte fala com o gatilho (fluxo.sql) em SQL, com o papel de cada conta; a segunda usa a
   página no browser. O relógio da página está parado num dia fixo: nada depende do dia nem da hora.
   A. Gatilho: a conferência, a fatura, o pagamento e os fechos sem fatura que chegam juntos entram quando o resultado é
      válido; o que é inválido continua a ser recusado; o técnico nunca confere, fatura nem fecha; o regresso ao trabalho
      apaga a entrega; o fecho feito numa página antiga (sem entrega nem assinatura) entra por conferir.
   B. Fila sem rede: conferir, faturar e receber sem rede entra tudo; uma recusa definitiva da base passa para «não
      entrou», com a razão, e o resto segue; a falha de rede e a sessão acabada deixam tudo na fila.
   C. Devolver ao técnico, a assinatura do cliente depois da entrega e o regresso por uma pausa.
   D. Garantia reaberta, contrato e garantia sem fatura, orçamento por aceitar.
   E. A página nova com a base sem o fluxo.sql, e um fecho da página antiga visto na página nova.
   Uso: node website/tests/registo-entrega-casos.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, esperaPronto, espera, ateQue, maisDaFicha, formularioPronto, CONTAS, PED, ANO, ok, bd, stub, fim, rebentou } from './registo/comum.mjs';

const DIA = '2028-03-06', AGORA = new Date(DIA + 'T11:00:00Z'), EM = DIA + 'T10:00:00.000Z', EM2 = DIA + 'T10:30:00.000Z', CONF = DIA + 'T10:15:00.000Z';
const ASS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const ASS2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const ri = (id, extra = {}) => ({
  id, grupo: id, num: '', numProv: false, pag: '1', de: '1', dataInicio: DIA, tecResp: 'Técnico Teste', outrosTec: '', outrosTec2: '',
  cliente: 'Cliente Fictício', morada: 'Rua Inventada 4', contacto: '900 000 004', tipo: {}, tipoOutro: '',
  linhas: Array.from({ length: 10 }, (_, i) => i === 0 ? { desc: 'Montagem', tec: 'Técnico Teste', data: '06/03', ini: '09:00', fim: '11:00' } : { desc: '', tec: '', data: '', ini: '', fim: '' }),
  horasNormais: '2:00', horasExtras: '0:00', horasMao: false,
  materiais: Array.from({ length: 12 }, () => ({ desc: '', adq: false, stk: false, cli: false, qtd: '', vun: '', vtot: '' })),
  orcSim: false, orcNao: false, orcNum: '', obs: ['Aparelho montado e testado', '', '', '', '', ''], taxaSim: true, taxaNao: false, mat1: '', mat2: '', mat3: '', tempo: '', km: '',
  concluidaNao: false, concluidaSim: true, assTec: ASS, cliNome: '', assCli: '', cliObs: ['', '', ''], descricao: 'Montagem', equip: [], guardadoEm: EM, totalMin: 120, ...extra,
});
const folha = (extra = {}) => ({ num: '161/' + ANO, emissao: DIA, estado: 'aberta', cliente: 'Cliente Fictício', trabalhos: '', tipo: '', taxaDeslocacao: null,
  linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 2, custo: 25, venda: 40 }], totalCustos: 50, totalDebito: 80, guardadaEm: CONF, ...extra });
const ler = async (id) => (await bd.json(`select versao, dados from public.pedidos where id = '${id}'`))[0];
const dados = async (id) => (await ler(id)).dados;
const junta = (id, obj) => bd.sql(`update public.pedidos set dados = dados || $j$${JSON.stringify(obj)}$j$::jsonb where id = '${id}'`);
// Um pedido inteiro posto à mão, sem passar pelas regras (o ponto de partida de cada caso).
const poe = async (id, obj) => { await bd.sql(`alter table public.pedidos disable trigger registo_confere_entrega; delete from public.pedidos where id = '${id}';
  insert into public.pedidos (id, dados, versao, atualizado) values ('${id}', $j$${JSON.stringify(obj)}$j$::jsonb, 1, now()); alter table public.pedidos enable trigger registo_confere_entrega;`); };
const como = (papel, stmt) => bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email: CONTAS[papel].email })}'; ${stmt}; commit;`);
// Grava como a página: guardar_pedido, com a versão. Devolve '' se entrou, ou a razão da recusa.
async function guarda(papel, id, muda) {
  const x = await ler(id), novo = { ...x.dados, ...muda };
  Object.keys(novo).forEach((k) => { if (novo[k] === undefined) delete novo[k]; });
  try { await como(papel, `select public.guardar_pedido('${id}', $j$${JSON.stringify(novo)}$j$::jsonb, ${x.versao}, 'teste')`); return ''; }
  catch (e) { return `${e.code} ${e.message}`; }
}
const base = (extra = {}) => ({ cliente: 'Cliente Fictício', contacto: '900 000 004', localidade: 'Rua Inventada 4, 1000-004 Lisboa', tipo: 'reparacao', origem: 'telefone', canal: 'whatsapp', prioridade: 'P3', prioridadeEntrada: 'P3',
  descricao: 'Pedido inventado', dataPedido: DIA, estado: 'em_execucao', entrouNoEstado: DIA + 'T08:00:00.000Z', criado: DIA + 'T08:00:00.000Z', dono: 'Escritório Teste', proximaAcao: 'Seguir o trabalho', dataProximaAcao: DIA,
  acumuladoH: 0, seguimentos: 0, escalado: false, porConfirmar: false, num: null, valor: null, historico: [{ em: DIA + 'T08:00:00.000Z', texto: 'Pedido inventado' }], ...extra });
const entregue = (extra = {}) => base({ estado: 'por_faturar', entrouNoEstado: EM, ris: [ri('riA')], entregaTecnica: { ri: 'riA', em: EM }, ...extra });
const conferida = { ri: 'riA', em: EM, conferidaEm: CONF, por: 'Escritório Teste' };
const FAT = { estado: 'faturado', fatura: 'FT 1/1', dataFatura: DIA, valorFatura: 80 };
const SEMFLUXO = `drop trigger if exists registo_confere_entrega on public.pedidos; drop function if exists public.registo_valida_entrega();
  drop policy if exists "fluxo inserir" on public.config; drop policy if exists "fluxo atualizar" on public.config; drop policy if exists "fluxo apagar" on public.config;`;

/* ---------- A. O gatilho, em SQL ---------- */
async function gatilho() {
  const P = PED(50), limpo = async (o) => poe(P, o);
  // A1. O que chega junto entra.
  await limpo(entregue());
  ok(await guarda('escritorio', P, { folha: folha(), entregaTecnica: conferida, ...FAT }) === '', 'A1: conferir e faturar num só documento entra');
  await limpo(entregue());
  let r = await guarda('escritorio', P, { folha: folha(), entregaTecnica: conferida, ...FAT, estado: 'resolvido', dataPagamento: DIA, dataFecho: DIA });
  ok(r === '', 'A1: conferir, faturar e receber num só documento entra', r);
  await limpo(entregue());
  r = await guarda('escritorio', P, { folha: folha({ garantiaSemCobranca: true, totalDebito: 0 }), entregaTecnica: conferida, estado: 'resolvido', garantiaSemCobranca: true, dataFecho: DIA });
  ok(r === '', 'A1: conferir e fechar em garantia num só documento entra', r);
  await limpo(entregue());
  r = await guarda('escritorio', P, { folha: folha(), entregaTecnica: conferida, estado: 'resolvido', semFatura: 'contrato', motivo: 'Sem fatura (contrato)', dataFecho: DIA });
  ok(r === '', 'A1: conferir e fechar um contrato sem fatura num só documento entra', r);
  await limpo(entregue({ folha: folha(), entregaTecnica: conferida }));
  r = await guarda('escritorio', P, { ...FAT, estado: 'resolvido', dataPagamento: DIA, dataFecho: DIA });
  ok(r === '', 'A1: faturar e receber num só documento entra', r);
  await limpo(base({ ris: [ri('riA')] }));
  r = await guarda('escritorio', P, { entregaTecnica: conferida, folha: folha(), ...FAT });
  ok(r === '', 'A1: o relatório assinado que o escritório manda conferir, confere e fatura sem rede entra', r);

  // A2. O que não é válido continua a ser recusado, com uma razão que se percebe.
  const recusa = async (papel, partida, muda, re, msg) => { await limpo(partida); const x = await guarda(papel, P, muda); ok(re.test(x), msg, x || 'ACEITE'); };
  await recusa('escritorio', entregue(), FAT, /Confere o relatório e guarda a folha de obra primeiro/, 'A2: faturar sem conferir é recusado');
  await recusa('escritorio', entregue(), { ...FAT, folha: folha() }, /Confere o relatório/, 'A2: a folha sem a conferência não chega para faturar');
  await recusa('escritorio', entregue(), { entregaTecnica: conferida }, /folha de obra/, 'A2: conferir sem folha é recusado');
  await recusa('escritorio', entregue(), { entregaTecnica: conferida, folha: folha(), estado: 'faturado' }, /número da fatura/, 'A2: faturar sem o número da fatura é recusado');
  await recusa('escritorio', entregue(), { entregaTecnica: conferida, folha: folha(), ...FAT, estado: 'resolvido' }, /pagamento/, 'A2: fechar sem a data do pagamento é recusado');
  await recusa('escritorio', entregue(), { entregaTecnica: conferida, folha: folha(), estado: 'resolvido', garantiaSemCobranca: true, fatura: 'FT 1/1' }, /sem fatura/i, 'A2: uma garantia com fatura é recusada');
  await recusa('escritorio', entregue(), { estado: 'resolvido', garantiaSemCobranca: true }, /Confere o relatório/, 'A2: uma garantia por conferir é recusada');
  await recusa('escritorio', entregue({ folha: folha(), entregaTecnica: conferida, ...FAT }), { estado: 'resolvido', garantiaSemCobranca: true, fatura: '' }, /sem fatura/i, 'A2: o que já foi faturado não fecha em garantia');
  await recusa('escritorio', entregue(), { entregaTecnica: conferida, folha: folha(), ...FAT, ris: [ri('riA', { assTec: ASS2 })] }, /assinatura/, 'A2: mudar a assinatura do técnico é recusado');
  await recusa('escritorio', entregue(), { entregaTecnica: { ...conferida, ri: 'riB' }, folha: folha(), ...FAT, ris: [ri('riA'), ri('riB')] }, /referência da entrega/, 'A2: trocar o relatório entregue é recusado');
  await recusa('escritorio', entregue(), { entregaTecnica: undefined, ...FAT }, /referência da entrega/, 'A2: faturar apagando a entrega é recusado');
  await recusa('escritorio', entregue({ folha: folha(), entregaTecnica: conferida }), { entregaTecnica: { ...conferida, conferidaEm: EM2 } }, /referência da entrega/, 'A2: a conferência feita não se muda');
  await recusa('tecnico', base({ ris: [ri('riA', { assTec: '' })] }), { estado: 'por_faturar', entregaTecnica: { ri: 'riA', em: EM } }, /Falta a assinatura do técnico/, 'A2: a entrega de um relatório por assinar é recusada');

  // A3. O técnico nunca confere, fatura nem fecha, com ou sem entrega, junto ou separado.
  await recusa('tecnico', entregue(), { entregaTecnica: conferida, folha: folha() }, /escritório/, 'A3: o técnico não confere');
  await recusa('tecnico', base({ ris: [ri('riA')] }), { estado: 'por_faturar', entregaTecnica: conferida, folha: folha() }, /escritório/, 'A3: o técnico não entrega e confere de uma vez');
  await recusa('tecnico', entregue(), { entregaTecnica: conferida, folha: folha(), ...FAT }, /escritório/, 'A3: o técnico não confere e fatura de uma vez');
  await recusa('tecnico', entregue({ folha: folha(), entregaTecnica: conferida }), FAT, /escritório/, 'A3: o técnico não fatura o que já foi conferido');
  await recusa('tecnico', entregue({ folha: folha(), entregaTecnica: conferida }), { estado: 'resolvido', garantiaSemCobranca: true }, /escritório/, 'A3: o técnico não fecha em garantia');
  await recusa('tecnico', base({ ris: [ri('riA')] }), FAT, /escritório/, 'A3: o técnico não fatura um pedido sem entrega');
  await recusa('tecnico', base({ estado: 'por_faturar' }), { estado: 'resolvido', dataPagamento: DIA, fatura: 'FT 1/1' }, /escritório/, 'A3: o técnico não fecha um pedido sem entrega');

  // A4. De volta ao trabalho, a entrega acaba; a conferência antiga não serve para a entrega nova.
  await limpo(entregue({ folha: folha(), entregaTecnica: conferida }));
  r = await guarda('escritorio', P, { estado: 'em_execucao', entrouNoEstado: EM2 });
  let d = await dados(P);
  ok(r === '' && !d.entregaTecnica && d.folha && d.ris[0].assTec === ASS, 'A4: de volta a «Em execução», a entrega sai e o resto fica', [r, d.entregaTecnica]);
  ok(await guarda('escritorio', P, FAT) === '', 'A4: um pedido sem entrega segue o caminho normal do escritório');
  await limpo(entregue({ folha: folha(), entregaTecnica: conferida }));
  r = await guarda('escritorio', P, { estado: 'espera_fornecedor', esperaDe: 'por_faturar', esperaMotivo: 'pausa', entrouNoEstado: EM2 });
  ok(r === '' && (await dados(P)).entregaTecnica.conferidaEm === CONF, 'A4: uma pausa de «Por faturar» guarda a entrega', r);
  r = await guarda('escritorio', P, { estado: 'em_execucao', esperaDe: null, esperaMotivo: null });
  ok(r === '' && !(await dados(P)).entregaTecnica, 'A4: da pausa de volta ao trabalho, a entrega sai', r);
  r = await guarda('tecnico', P, { estado: 'por_faturar', entrouNoEstado: EM2, entregaTecnica: { ri: 'riA', em: EM2 }, ris: [ri('riA', { assTec: ASS2, obs: ['Corrigido', '', '', '', '', ''] })] });
  ok(r === '' && (await dados(P)).entregaTecnica.em === EM2 && !(await dados(P)).entregaTecnica.conferidaEm, 'A4: a entrega nova entra, por conferir', r);
  ok(/Confere o relatório/.test(await guarda('escritorio', P, FAT)), 'A4: e a conferência antiga não a deixa faturar');
  await recusa('escritorio', entregue({ folha: folha(), entregaTecnica: conferida }), { entregaTecnica: { ...conferida, em: EM2 } }, /conferência/, 'A4: a conferência antiga colada a uma entrega nova é recusada');
  await limpo(entregue());
  r = await guarda('tecnico', P, { entregaTecnica: { ri: 'riA', em: EM2 }, entrouNoEstado: EM2, ris: [ri('riA', { assTec: ASS2 })] });
  ok(r === '', 'A4: o técnico que desfez e voltou a entregar sem rede entra, por conferir', r);

  // A5. O fecho de uma página antiga: sem entrega e sem a assinatura do técnico.
  const semAss = [ri('r0', { concluidaSim: false, concluidaNao: true, assTec: '' }), ri('riA', { assTec: '' })];
  await limpo(base({ ris: semAss }));
  r = await guarda('tecnico', P, { estado: 'por_faturar', entrouNoEstado: EM, proximaAcao: 'Emitir a fatura e registar o número' });
  d = await dados(P);
  ok(r === '' && d.estado === 'por_faturar', 'A5: o fecho sem entrega nem assinatura entra', r);
  ok(d.entregaTecnica?.ri === 'riA' && d.entregaTecnica.em === EM && d.entregaTecnica.semAssinatura === true && !d.entregaTecnica.conferidaEm, 'A5: fica por conferir e diz que falta a assinatura', d.entregaTecnica);
  ok(/assin/.test(d.proximaAcao), 'A5: a próxima ação diz que falta a assinatura', d.proximaAcao);
  ok(/Confere o relatório/.test(await guarda('escritorio', P, FAT)), 'A5: não se fatura sem conferir');
  r = await guarda('tecnico', P, { entregaTecnica: undefined, ris: semAss.slice(0, 1).concat([ri('riA', { assTec: '', assCli: ASS, cliNome: 'Contacto' })]) });
  d = await dados(P);
  ok(r === '' && d.entregaTecnica?.semAssinatura && d.ris[1].assCli === ASS, 'A5: a assinatura do cliente gravada a seguir pela página antiga entra e a entrega fica', r);
  r = await guarda('tecnico', P, { ris: semAss.slice(0, 1).concat([ri('riA', { assCli: ASS, cliNome: 'Contacto' })]) });
  d = await dados(P);
  ok(r === '' && d.entregaTecnica && !d.entregaTecnica.semAssinatura, 'A5: quando o técnico assina, deixa de faltar a assinatura', [r, d.entregaTecnica]);
  await limpo(base({ ris: semAss }));
  await guarda('tecnico', P, { estado: 'por_faturar', entrouNoEstado: EM });
  d = await dados(P);
  r = await guarda('escritorio', P, { folha: folha(), entregaTecnica: { ...d.entregaTecnica, conferidaEm: CONF, por: 'Escritório Teste' }, ...FAT });
  ok(r === '', 'A5: o escritório pode conferir sem a assinatura e faturar', r);
  await limpo(base({ ris: [ri('riA')] }));
  r = await guarda('tecnico', P, { estado: 'por_faturar', entrouNoEstado: EM });
  d = await dados(P);
  ok(r === '' && d.entregaTecnica?.ri === 'riA' && !d.entregaTecnica.semAssinatura, 'A5: com o relatório assinado, a entrega fica completa', [r, d.entregaTecnica]);
  await limpo(base({ ris: undefined }));
  r = await guarda('tecnico', P, { estado: 'por_faturar', entrouNoEstado: EM });
  ok(r === '' && (await dados(P)).entregaTecnica?.semAssinatura === true, 'A5: um fecho sem relatório também entra e fica por conferir', r);
  // Uma entrega antiga que ficou no pedido (voltou ao trabalho antes desta regra) não conta como entrega nova.
  await limpo(base({ ris: [ri('riA')], entregaTecnica: conferida, folha: folha() }));
  r = await guarda('escritorio', P, { estado: 'por_faturar', entrouNoEstado: EM2 });
  ok(r === '' && !(await dados(P)).entregaTecnica, 'A5: a entrega que ficou de antes não passa por conferida', r);

  // A6. O que não é entrega continua a passar: pedidos antigos, o motor, e desfazer.
  await limpo(base({ estado: 'por_faturar' }));
  ok(await guarda('escritorio', P, FAT) === '' && await guarda('escritorio', P, { estado: 'resolvido', dataPagamento: DIA }) === '', 'A6: um pedido antigo sem entrega fatura-se e fecha-se como sempre');
  await limpo(entregue({ ...FAT, estado: 'resolvido', folha: folha(), entregaTecnica: conferida, dataPagamento: DIA, dataFecho: DIA }));
  ok(await guarda('escritorio', P, { estado: 'faturado', dataPagamento: null, dataFecho: null }) === '', 'A6: desfazer o pagamento entra');
  ok(await guarda('escritorio', P, { estado: 'por_faturar', fatura: null, dataFatura: null }) === '', 'A6: desfazer a fatura entra');
  ok(await guarda('escritorio', P, { estado: 'em_execucao', entregaTecnica: undefined, ris: [ri('riA', { assTec: '' })] }) === ''
    && await guarda('escritorio', P, { estado: 'por_faturar', entregaTecnica: conferida, ris: [ri('riA')] }) === '', 'A6: devolver e desfazer a devolução entra');

  // Um pedido pago, reaberto, com o trabalho novo em garantia: a fatura antiga, já paga, fica e não impede o fecho.
  const pagoAntes = { fatura: 'FT 1/0', dataFatura: '2028-01-10', valorFatura: 50, dataPagamento: '2028-01-20' };
  await limpo(entregue({ ...pagoAntes, reaberturas: 1, folha: folha(), entregaTecnica: conferida }));
  r = await guarda('escritorio', P, { estado: 'resolvido', garantiaSemCobranca: true, dataFecho: DIA });
  ok(r === '' && (await dados(P)).fatura === 'FT 1/0', 'A6: um pedido pago e reaberto fecha em garantia, e a fatura antiga fica', r);
  await recusa('escritorio', entregue({ ...pagoAntes, folha: folha(), entregaTecnica: conferida }), { estado: 'resolvido', garantiaSemCobranca: true, fatura: 'FT 1/9' }, /sem fatura/i, 'A6: mas não com uma fatura nova');

  // A7. O ficheiro corre outra vez sem mudar nada.
  const como1 = async () => bd.json(`select p.oid::regprocedure::text as f, md5(p.prosrc) as h, (select count(*)::int from pg_trigger g where g.tgname = 'registo_confere_entrega') as gatilhos, (select count(*)::int from pg_policies where policyname like 'fluxo %') as regras from pg_proc p where p.proname = 'registo_valida_entrega'`);
  const antes = JSON.stringify(await como1()), fluxo = bd.SQL_PRODUCAO.find((f) => /fluxo\.sql$/.test(f));
  bd.sqlFicheiro(fluxo, 'registo'); bd.sqlFicheiro(fluxo, 'registo');
  ok(JSON.stringify(await como1()) === antes && /"gatilhos":1,"regras":3/.test(antes), 'A7: o fluxo.sql corre duas vezes seguidas e fica igual', antes);
  await bd.sql(`delete from public.pedidos where id = '${P}'`);
}

/* ---------- O browser ---------- */
const abertos = [];
async function sessao(conta, { hash = '', largura = 1366, altura = 850, tatil = false, antes } = {}) {
  const ctx = await aparelho({ largura, altura, tatil, antes });
  await ctx.clock.setFixedTime(AGORA);
  const page = await abre(ctx, hash);
  page.setDefaultTimeout(9000);
  page.dialogos = [];
  page.on('dialog', (d) => { page.dialogos.push(d.message()); d.accept().catch(() => {}); });
  await entra(page, CONTAS[conta]); await esperaPronto(page); await espera(400);
  abertos.push(ctx);
  return { ctx, page };
}
const tecnico = (o = {}) => sessao('tecnico', { largura: 390, altura: 844, tatil: true, ...o });
const vai = async (page, id) => { await page.evaluate(() => { location.hash = '#agenda'; }); await espera(200); await page.evaluate((x) => { location.hash = '#p/' + x; }, id); await page.waitForSelector('#sheetBody .ficha-topo'); await espera(400); };
const local = (page, chave) => page.evaluate((k) => { const n = Object.keys(localStorage).find((x) => x.startsWith('registo-' + k + ':')); return n ? JSON.parse(localStorage.getItem(n)) : []; }, chave);
const poeLocal = (page, conta, chave, v) => page.evaluate(([k, x]) => localStorage.setItem(k, JSON.stringify(x)), [`registo-${chave}:${CONTAS[conta].email}`, v]);
const barra = (page) => page.$eval('#offBar', (x) => (x.hidden ? '' : x.innerText.trim()));
const aviso = (page) => page.evaluate(() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.innerText.trim() : ''; });
const ficha = (page) => page.innerText('#sheetBody');
const menuDe = async (page) => { await page.click('#sheetAcoes .mais-b'); await page.waitForSelector('.pop [role="menuitem"]'); const t = await page.locator('.pop [role="menuitem"]').allInnerTexts(); await page.keyboard.press('Escape'); await espera(150); return t.map((x) => x.trim()); };
const foto = async (page, nome) => { if (process.env.MDM_CAPTURAS) await page.screenshot({ path: `${process.env.MDM_CAPTURAS}/${nome}.png` }); };
async function desenha(page, sel) {
  const el = page.locator(sel); await el.scrollIntoViewIfNeeded(); await espera(250);
  const b = await el.boundingBox();
  await page.mouse.move(b.x + 10, b.y + 8); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.7, { steps: 5 });
  await page.mouse.move(b.x + b.width * 0.8, b.y + 8, { steps: 5 }); await page.mouse.up(); await espera(250);
}
// O escritório confere o relatório entregue e guarda a folha. saida: o botão que se carrega na folha.
let nFolha = 300;
async function confere(page, saida = '#folhaGuardar') {
  await page.locator('#sheetBody button', { hasText: 'Conferir relatório' }).first().click();
  await page.waitForSelector('#riPrepararFolha', { state: 'visible' }); await page.click('#riPrepararFolha');
  await page.waitForSelector('#folhaWrap', { state: 'visible' }); await espera(300);
  const num = page.locator('#folha input[aria-label="Número da folha"]');
  if (!(await num.inputValue())) await num.fill(`${++nFolha}/${ANO}`);
  await page.click(saida); await espera(500);
  if (await page.isVisible('#folhaSemPrecoOk')) { await page.click('#folhaSemPrecoOk'); await espera(500); }
}
const fatura = async (page, n) => { await formularioPronto(page, '#t-fat-n'); await page.fill('#t-fat-n', n); await page.fill('#t-fat-v', '100'); await page.click('#t-ok'); await espera(500); };
const versao = async (id) => (await ler(id)).versao;

/* ---------- B. A fila sem rede (n.º 3) ---------- */
async function fila() {
  const P = PED(50), P1 = PED(51), P2 = PED(52);
  await poe(P, entregue({ cliente: 'Cliente da Fila' })); await poe(P1, base({ estado: 'novo' })); await poe(P2, base({ estado: 'novo', cliente: 'Cliente Seguinte' }));
  const E = await sessao('escritorio', { hash: '#p/' + P }), e = E.page;
  await vai(e, P);
  // B1. Conferir, faturar e receber sem rede, e depois outro pedido.
  await E.ctx.setOffline(true); await espera(300);
  await confere(e, '#mdFatura'); await fatura(e, 'FT 1/1');
  await e.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).first().click(); await formularioPronto(e, '#t-pag-texto'); await e.click('#t-ok'); await espera(400);
  await vai(e, P1); await maisDaFicha(e, 'Precisa de visita'); await formularioPronto(e, '#t-acao'); await e.click('#t-ok'); await espera(400);
  let f = await local(e, 'fila');
  ok(f.length === 2 && f[0].doc.estado === 'resolvido', 'B1: sem rede, fica tudo guardado neste aparelho', f.map((x) => [x.id, x.doc.estado]));
  await E.ctx.setOffline(false);
  await ateQue(async () => (await local(e, 'fila')).length === 0, 12000);
  let d = await dados(P);
  ok(d.estado === 'resolvido' && d.fatura === 'FT 1/1' && d.dataPagamento && d.entregaTecnica.conferidaEm, 'B1: conferir, faturar e receber sem rede entra tudo', [d.estado, d.fatura]);
  ok((await dados(P1)).estado === 'visita_por_marcar' && !(await local(e, 'conflitos')).length, 'B1: e o que se fez a seguir também');

  // B2. O que a base recusa sem remédio (uma fila de uma versão anterior, que faturava sem conferir; uma conta sem
  //     permissão para um pedido) passa para «não entrou», com a razão, e a fila segue.
  const PR = PED(53); await poe(PR, entregue({ cliente: 'Cliente Recusado' })); await e.reload(); await esperaPronto(e); await espera(300);
  await bd.sql(`create or replace function public.teste_recusa() returns trigger language plpgsql as $f$ begin if new.id = '${P1}' then raise exception 'sem permissão' using errcode = '42501'; end if; return new; end $f$;
    create trigger teste_recusa before update on public.pedidos for each row execute function public.teste_recusa();`);
  await E.ctx.setOffline(true); await espera(200);
  const x = await ler(PR), x1 = await ler(P1), quando = AGORA.toISOString();
  await poeLocal(e, 'escritorio', 'fila', [
    { id: PR, doc: { ...x.dados, ...FAT, fatura: 'FT 1/2' }, versao: x.versao, eventos: [{ texto: 'Por faturar → Faturado', em: quando }], em: quando, n: 1 },
    { id: P1, doc: { ...x1.dados, notas: 'Nota sem rede' }, versao: x1.versao, eventos: [{ texto: 'Nota sem rede', em: quando }], em: quando, n: 1 }]);
  await vai(e, P2); await maisDaFicha(e, 'Precisa de visita'); await formularioPronto(e, '#t-acao'); await e.fill('#t-acao', 'Feita atrás das recusadas'); await e.click('#t-ok'); await espera(400);
  ok((await local(e, 'fila')).length === 3, 'B2: três alterações à espera');
  await E.ctx.setOffline(false);
  await ateQue(async () => (await local(e, 'fila')).length === 0, 12000);
  ok((await local(e, 'fila')).length === 0 && (await dados(P2)).proximaAcao === 'Feita atrás das recusadas', 'B2: a recusa não prende o que vem atrás', (await local(e, 'fila')).map((y) => y.id));
  let c = await local(e, 'conflitos');
  ok(c.length === 2 && c.every((y) => y.erro === 'recusado') && c[0].doc.fatura === 'FT 1/2', 'B2: as duas recusadas ficam guardadas em «não entrou», inteiras', c.map((y) => [y.id, y.erro]));
  ok(/2 alterações não entraram/.test(await barra(e)) && !/a enviar/.test(await barra(e)), 'B2: a barra diz que não entraram e deixa de dizer «a enviar»', await barra(e));
  await e.click('#btnClose').catch(() => {}); await espera(300);
  await e.click('#offVer'); await e.waitForSelector('.pop.conflitos');
  const pop = await e.innerText('.pop.conflitos');
  ok(/Confere o relatório e guarda a folha de obra primeiro/.test(pop) && /não tem autorização/.test(pop) && !/P0001|42501|row-level|sem permissão/.test(pop), 'B2: cada uma diz a razão em palavras simples', pop);
  await e.locator('.pop.conflitos summary').first().click();
  ok(/Por faturar → Faturado/.test(await e.innerText('.pop.conflitos')), 'B2: vê-se o que a pessoa fez');
  await foto(e, 'b2-nao-entrou');
  await e.keyboard.press('Escape'); await vai(e, PR);
  ok(/não entrou/.test(await e.innerText('#fichaNaoEntrou')) && /Confere o relatório/.test(await e.innerText('#fichaNaoEntrou')), 'B2: a ficha do pedido também o diz'); await foto(e, 'b2-ficha');
  await e.click('#btnClose'); await espera(300); await e.click('#offVer'); await e.waitForSelector('.pop.conflitos');
  // Tentar outra vez: ainda recusada, fica; resolvida a causa, entra tal como foi feita.
  await e.locator('.pop.conflitos .cf').first().locator('button', { hasText: 'Tentar outra vez' }).click(); await espera(700);
  ok((await local(e, 'conflitos')).length === 2 && /Confere o relatório/.test(await aviso(e)), 'B2: «Tentar outra vez» ainda recusada não perde nada e diz porquê', await aviso(e));
  await bd.sql('drop trigger teste_recusa on public.pedidos; drop function public.teste_recusa();');
  await e.click('#offVer'); await e.waitForSelector('.pop.conflitos');
  await e.locator('.pop.conflitos .cf').nth(1).locator('button', { hasText: 'Tentar outra vez' }).click(); await espera(900);
  c = await local(e, 'conflitos');
  ok(c.length === 1 && c[0].id === PR && (await dados(P1)).notas === 'Nota sem rede', 'B2: resolvida a causa, «Tentar outra vez» grava-a', c.map((y) => y.id));
  // O pedido mudou entretanto: pergunta antes de gravar por cima; e uma segunda recusa do mesmo pedido não apaga a primeira.
  await guarda('escritorio', PR, { folha: folha(), entregaTecnica: conferida });
  e.dialogos.length = 0;
  await e.click('#offVer'); await e.waitForSelector('.pop.conflitos');
  await e.locator('.pop.conflitos button', { hasText: 'Tentar outra vez' }).click(); await espera(900);
  ok(e.dialogos.some((t) => /mudou depois da tua alteração/.test(t)), 'B2: com o pedido mudado, pergunta antes de gravar por cima', e.dialogos);
  ok((await local(e, 'conflitos')).length === 1 && /referência da entrega/.test(await aviso(e)) && (await dados(PR)).entregaTecnica.conferidaEm, 'B2: por cima da conferência a base recusa, e nada se perde', await aviso(e));
  await poeLocal(e, 'escritorio', 'conflitos', []);

  // B3. As fichas dos clientes e o «Sim, enviei» têm a mesma regra.
  await bd.sql(`create or replace function public.teste_ficha() returns trigger language plpgsql as $f$ begin if new.id = 'cliente ficticio alfa' then raise exception 'A ficha está fechada para acertos.'; end if; return new; end $f$;
    create trigger teste_ficha before update on public.clientes for each row execute function public.teste_ficha();
    insert into public.clientes (id, dados) values ('cliente ficticio beta', '{"nome": "Cliente Fictício Beta"}') on conflict do nothing;
    create or replace function public.seg_enviar(p_id bigint, p_texto text default null, p_assunto text default null, p_canal text default null, p_resultado text default null) returns jsonb language plpgsql security definer as $f$
      begin if p_id = 1 then raise exception 'sem permissão' using errcode = '42501'; end if; insert into public.eventos (pedido_id, texto) values ('${P2}', 'enviado ' || p_id); return '{}'::jsonb; end $f$;`);
  await E.ctx.setOffline(true); await espera(200);
  await poeLocal(e, 'escritorio', 'fila-clientes', [
    { k: 'cliente ficticio alfa', patch: { notas: 'Nota alfa' }, vistos: {}, linhas: [{ texto: 'Notas mudadas', em: quando }], em: quando, n: 1 },
    { k: 'cliente ficticio beta', patch: { notas: 'Nota beta' }, vistos: {}, linhas: [{ texto: 'Notas mudadas', em: quando }], em: quando, n: 1 }]);
  await poeLocal(e, 'escritorio', 'envios', [{ id: 1, passo: 'Seguimento 1/3', pedido: P1, em: quando }, { id: 2, passo: 'Seguimento 2/3', pedido: P2, em: quando }]);
  await E.ctx.setOffline(false);
  await ateQue(async () => !(await local(e, 'fila-clientes')).length && !(await local(e, 'envios')).length, 12000);
  c = await local(e, 'conflitos');
  ok((await bd.json(`select dados->>'notas' as n from public.clientes where id = 'cliente ficticio beta'`))[0].n === 'Nota beta', 'B3: uma ficha recusada não prende a seguinte');
  ok((await bd.json(`select 1 from public.eventos where texto = 'enviado 2'`)).length === 1, 'B3: um «Sim, enviei» recusado não prende o seguinte');
  ok(c.length === 2 && c.some((y) => y.tipo === 'ficha' && y.razao === 'A ficha está fechada para acertos.' && y.patch.notas === 'Nota alfa') && c.some((y) => y.tipo === 'envio' && /autorização/.test(y.razao)), 'B3: ficam os dois em «não entrou», com a razão', c.map((y) => [y.tipo, y.razao]));
  await e.click('#offVer'); await e.waitForSelector('.pop.conflitos'); await foto(e, 'b3-ficha-e-envio');
  ok(/Ficha de Cliente Fictício Alfa/.test(await e.innerText('.pop.conflitos')) && /«Sim, enviei»/.test(await e.innerText('.pop.conflitos')), 'B3: e a lista diz de quem é cada um');
  await e.keyboard.press('Escape');
  await bd.sql('drop trigger teste_ficha on public.clientes; drop function public.teste_ficha();');
  await poeLocal(e, 'escritorio', 'conflitos', []);

  // B4. Sem rede, com a rede a falhar a meio e com a sessão acabada, fica tudo na fila.
  await E.ctx.setOffline(true); await espera(200);
  const y = await ler(P2);
  await poeLocal(e, 'escritorio', 'fila', [{ id: P2, doc: { ...y.dados, notas: 'À espera' }, versao: y.versao, eventos: [{ texto: 'À espera', em: quando }], em: quando, n: 1 }]);
  stub.cortado = true; await E.ctx.setOffline(false); await espera(2500);
  ok((await local(e, 'fila')).length === 1 && !(await local(e, 'conflitos')).length && await versao(P2) === y.versao, 'B4: com a rede a falhar, fica na fila');
  // A sessão expirou no servidor: a resposta é 401, e a alteração fica na fila até a conta voltar a valer.
  stub.limpa(); stub.semSessao = true; stub.cortado = false; await e.evaluate(() => { window.dispatchEvent(new Event('online')); });
  await ateQue(async () => stub.registo.some((r) => /guardar_pedido/.test(r.caminho) && r.status === 401), 6000); await espera(500);
  ok(stub.registo.some((r) => /guardar_pedido/.test(r.caminho) && r.status === 401) && (await local(e, 'fila')).length === 1 && !(await local(e, 'conflitos')).length, 'B4: com a sessão acabada, fica na fila',
    stub.registo.filter((r) => /guardar_pedido/.test(r.caminho)).map((r) => [r.status, r.erro]));
  stub.semSessao = false;
  await e.evaluate(() => { window.dispatchEvent(new Event('online')); });
  ok(await ateQue(async () => (await dados(P2)).notas === 'À espera', 12000), 'B4: e grava-se quando tudo volta');
  ok(!E.ctx.erros.length, 'B: sem erros do navegador', E.ctx.erros);
  await E.ctx.close();
}

/* ---------- C. Devolver, assinar depois, regressar por uma pausa (n.º 4) ---------- */
async function devolver() {
  const P = PED(60);
  await poe(P, entregue({ cliente: 'Cliente Devolvido', ris: [ri('riA', { dataInicio: '2028-03-03', assCli: ASS, cliNome: 'Contacto', assinadoEm: EM })] }));
  const E = await sessao('escritorio', { hash: '#p/' + P }), e = E.page;
  await vai(e, P);
  ok((await menuDe(e)).includes('Devolver ao técnico'), 'C1: por conferir, o escritório tem «Devolver ao técnico» em «Mais»');
  await e.locator('#sheetBody button', { hasText: 'Conferir relatório' }).first().click(); await e.waitForSelector('#riPrepararFolha', { state: 'visible' });
  ok(await e.isVisible('#riDevolver'), 'C1: e também no relatório que está a conferir');
  await foto(e, 'c1-relatorio-por-conferir');
  await e.click('#riDevolver'); await formularioPronto(e, '#t-dev'); await foto(e, 'c1-devolver');
  await e.click('#t-ok');
  ok((await dados(P)).estado === 'por_faturar' && /corrigir/.test(await e.innerText('#t-err')), 'C1: sem motivo não devolve e diz o que falta', await e.innerText('#t-err'));
  await e.fill('#t-dev', 'A hora de fim está errada.'); await e.click('#t-ok');
  await ateQue(async () => (await dados(P)).estado === 'em_execucao');
  let d = await dados(P);
  ok(d.estado === 'em_execucao' && !d.entregaTecnica && d.ris[0].assTec === '', 'C1: volta a «Em execução», sem a entrega e sem a assinatura do técnico', [d.estado, d.entregaTecnica]);
  ok(d.ris[0].assCli === ASS && d.ris[0].obs[0] === 'Aparelho montado e testado' && d.ris[0].concluidaSim && d.ris.length === 1, 'C1: não se apaga mais nada do relatório');
  ok(d.proximaAcao === 'Corrigir o relatório: A hora de fim está errada' && d.historico.some((h) => /devolvido ao técnico: A hora de fim está errada/.test(h.texto) && h.por === CONTAS.escritorio.nome), 'C1: a próxima ação e o histórico levam o motivo', d.proximaAcao);
  await espera(400); await foto(e, 'c1-ficha-devolvida');
  ok(/Com o técnico/.test(await ficha(e)) && !(await e.locator('#btnPrincipal, #btnPassoSec').count()), 'C1: o escritório vê que está com o técnico, sem um passo que passe por cima');
  // O técnico vê o motivo no cartão, mesmo com a visita noutro dia, corrige, assina e entrega outra vez.
  let T = await tecnico(), t = T.page;
  await t.waitForSelector('#hjFila .td-dev'); await foto(t, 'c1-cartao-tecnico');
  ok(/Relatório para corrigir/.test(await t.innerText('#hjFila .td-dev')) && /A hora de fim está errada/.test(await t.innerText('#hjFila .td-dev')), 'C1: o técnico vê o motivo no cartão');
  await t.locator('#hjFila .td-dev button', { hasText: 'Corrigir o relatório' }).click(); await t.waitForSelector('#riPg canvas'); await espera(500);
  ok(await t.locator('#riPg input[aria-label="Observações 1"]').evaluate((x) => x.readOnly), 'C1: o que o cliente assinou continua fechado até se desbloquear');
  await t.locator('#riAjuda button', { hasText: 'Desbloquear' }).click(); await espera(300);
  await t.locator('#riPg input[aria-label="Observações 1"]').fill('Montado, testado e com a hora certa');
  await desenha(t, '#riPg canvas[aria-label="Assinatura do técnico"]');
  await t.waitForSelector('#riEntregar'); await foto(t, 'c1-tecnico-entrega'); await t.click('#riEntregar');
  await ateQue(async () => (await dados(P)).estado === 'por_faturar'); await espera(400);
  d = await dados(P);
  ok(d.estado === 'por_faturar' && d.entregaTecnica?.ri === 'riA' && !d.entregaTecnica.conferidaEm && d.ris.length === 1 && d.ris[0].obs[0] === 'Montado, testado e com a hora certa' && d.ris[0].assTec && !d.relatorioDevolvido, 'C1: corrige, assina e entrega o mesmo relatório outra vez', [d.estado, d.entregaTecnica, d.ris.length]);
  ok(!(await t.locator('#hjFila .td-dev').count()), 'C1: e o cartão sai');
  ok(!(await (async () => { await vai(t, P); return menuDe(t); })()).includes('Devolver ao técnico'), 'C1: o técnico não tem «Devolver ao técnico»');

  // C2. Depois de conferido, enquanto não há fatura; com fatura já não.
  await vai(e, P); await e.reload(); await esperaPronto(e); await vai(e, P);
  await confere(e); await e.click('#folhaFechar'); await espera(400);
  ok((await dados(P)).entregaTecnica.conferidaEm, 'C2: conferido');
  const numFolha = (await dados(P)).folha.num;
  const A = await sessao('chefe', { hash: '#p/' + P }); await vai(A.page, P);
  ok((await menuDe(A.page)).includes('Devolver ao técnico'), 'C2: o Admin também tem «Devolver ao técnico»'); await A.ctx.close();
  await maisDaFicha(e, 'Devolver ao técnico'); await formularioPronto(e, '#t-dev');
  ok(/folha de obra fica guardada/.test(await ficha(e)), 'C2: diz que a folha fica e se confere outra vez');
  await e.fill('#t-dev', 'Falta o material'); await e.click('#t-ok'); await ateQue(async () => (await dados(P)).estado === 'em_execucao');
  d = await dados(P);
  ok(d.estado === 'em_execucao' && !d.entregaTecnica && d.folha.num === numFolha, 'C2: depois de conferido também volta, e a folha fica');
  // Desfazer repõe a entrega e a conferência.
  await e.locator('#toast button', { hasText: 'Desfazer' }).click(); await ateQue(async () => (await dados(P)).estado === 'por_faturar');
  d = await dados(P);
  ok(d.estado === 'por_faturar' && d.entregaTecnica?.conferidaEm && d.ris[0].assTec, 'C2: «Desfazer» repõe tudo', [d.estado, d.entregaTecnica]);
  await espera(400); await vai(e, P);
  await e.locator('#sheetBody .passo-bar button', { hasText: 'Fatura emitida' }).click(); await fatura(e, 'FT 1/3'); await ateQue(async () => (await dados(P)).estado === 'faturado');
  await espera(300);
  ok(!(await menuDe(e)).includes('Devolver ao técnico'), 'C2: com a fatura registada já não se devolve');

  ok(!E.ctx.erros.length && !T.ctx.erros.length, 'C: sem erros do navegador', [E.ctx.erros, T.ctx.erros]);
  await E.ctx.close(); await T.ctx.close();
}
async function regressar() {
  const P = PED(61); let d;
  await poe(P, entregue({ cliente: 'Cliente Devolvido' }));
  const E = await sessao('escritorio', { hash: '#p/' + P }), e = E.page, T = await tecnico(), t = T.page;
  // C3. De volta ao trabalho por uma pausa: a entrega antiga deixa de trancar o relatório.
  await poe(P, entregue({ cliente: 'Cliente Devolvido' }));
  await e.reload(); await esperaPronto(e); await vai(e, P);
  await maisDaFicha(e, 'Falta peça ou cotação'); await formularioPronto(e, '#t-acao'); await e.click('#t-ok'); await ateQue(async () => (await dados(P)).estado === 'espera_fornecedor');
  ok((await dados(P)).entregaTecnica?.ri === 'riA', 'C3: em pausa, o relatório continua entregue');
  await espera(400); await vai(e, P);
  await maisDaFicha(e, 'Chegou: continuar o trabalho'); await formularioPronto(e, '#t-acao'); await e.click('#t-ok'); await ateQue(async () => (await dados(P)).estado === 'em_execucao');
  ok(!(await dados(P)).entregaTecnica, 'C3: ao continuar o trabalho, a entrega acaba');
  await t.reload(); await esperaPronto(t); await vai(t, P);
  await t.locator('#sheetBody button', { hasText: /^Abrir$/ }).first().click(); await t.waitForSelector('#riPg canvas'); await espera(400);
  ok(!(await t.locator('#riPg input[aria-label="Observações 1"]').evaluate((x) => x.readOnly)) && await t.isVisible('#riGuardar'), 'C3: e o técnico volta a poder mudar o relatório');
  await t.click('#riFechar'); await espera(200);

  // C4. O cliente assina depois da entrega: só a assinatura dele, uma vez, sem mexer no resto.
  await poe(P, entregue({ cliente: 'Cliente Devolvido' }));
  await t.reload(); await esperaPronto(t); await vai(t, P);
  await t.locator('#sheetBody button', { hasText: /^Abrir$/ }).first().click(); await t.waitForSelector('#riPg canvas'); await espera(400);
  ok(/O cliente ainda pode assinar/.test(await t.innerText('#riAjuda')) && await t.locator('#riPg input[aria-label="Observações 1"]').evaluate((x) => x.readOnly), 'C4: entregue, o conteúdo está fechado e o cliente ainda pode assinar', await t.innerText('#riAjuda'));
  await t.locator('#riPg input[aria-label="Nome do cliente"]').fill('Contacto da Obra');
  await desenha(t, '#riPg canvas[aria-label="Assinatura do cliente"]'); await foto(t, 'c4-cliente-assina');
  await t.click('#riGuardar'); await ateQue(async () => (await dados(P)).ris[0].assCli);
  d = await dados(P);
  ok(d.ris[0].assCli && d.ris[0].cliNome === 'Contacto da Obra' && d.ris[0].assTec === ASS && d.entregaTecnica.em === EM && d.estado === 'por_faturar' && d.ris[0].obs[0] === 'Aparelho montado e testado', 'C4: a assinatura do cliente fica, e a entrega e a do técnico não mudam', [d.estado, d.entregaTecnica]);
  await t.click('#riFechar'); await espera(300); await t.locator('#sheetBody button', { hasText: /^Abrir$/ }).first().click(); await t.waitForSelector('#riPg canvas'); await espera(400);
  ok(!(await t.isVisible('#riGuardar')) && !(await t.isVisible('#riTelaCli')), 'C4: assinado pelos dois, fica só para ler');
  ok(!E.ctx.erros.length && !T.ctx.erros.length, 'C: sem erros do navegador', [E.ctx.erros, T.ctx.erros]);
  await E.ctx.close(); await T.ctx.close();
}

/* ---------- D. Garantia reaberta, fechos sem fatura e orçamento por aceitar (n.º 5, 14 e 15) ---------- */
async function garantia() {
  const P = PED(70);
  // D1. Fecha em garantia, reabre e faz um trabalho a cobrar.
  await poe(P, entregue({ cliente: 'Cliente em Garantia', folha: folha({ num: '261/' + ANO }), entregaTecnica: conferida }));
  const E = await sessao('escritorio', { hash: '#p/' + P }), e = E.page;
  await vai(e, P);
  await maisDaFicha(e, 'Fechar em garantia sem cobrança'); await espera(300); await e.click('#t-ok'); await ateQue(async () => (await dados(P)).estado === 'resolvido');
  let d = await dados(P);
  ok(d.garantiaSemCobranca && d.folha.garantiaSemCobranca && d.folha.totalDebito === 0 && d.folha.estado === 'concluida', 'D1: fechado em garantia, com o débito a zero');
  await espera(400); await vai(e, P);
  await maisDaFicha(e, 'Reabrir: marcar visita'); await formularioPronto(e, '#t-acao'); await e.click('#t-ok'); await ateQue(async () => (await dados(P)).estado === 'visita_por_marcar');
  d = await dados(P);
  // O trabalho que era grátis fica guardado com a sua folha (decisão de 28/12/2026): não volta a debitar-se no trabalho novo.
  const antes = d.fechosAnteriores?.[0] || {};
  ok(!d.garantiaSemCobranca && !d.folha && !d.entregaTecnica && antes.garantiaSemCobranca && antes.folha?.garantiaSemCobranca && antes.folha.estado === 'concluida', 'D1: reaberto, o pedido perde a marca de garantia e a conferência antiga, e a folha dela fica à parte', antes);
  ok(antes.folha?.linhas[0].venda === 40 && antes.folha.totalDebito === 0, 'D1: os preços de venda ficam os de antes, com o débito a zero', antes.folha);
  // O trabalho novo, entregue pelo técnico.
  await poe(P, { ...d, estado: 'por_faturar', entrouNoEstado: EM2, ris: d.ris.concat([ri('riB')]), entregaTecnica: { ri: 'riB', em: EM2 } });
  await e.reload(); await esperaPronto(e); await vai(e, P);
  ok(await e.locator('#btnPrincipal', { hasText: 'Conferir relatório' }).count() === 1, 'D1: o trabalho novo pede a sua conferência');
  await e.locator('#btnPrincipal').click(); await e.waitForSelector('#riPrepararFolha', { state: 'visible' }); await e.click('#riPrepararFolha'); await e.waitForSelector('#folhaWrap', { state: 'visible' }); await espera(300);
  ok(await e.isVisible('#folhaGuardar') && await e.locator('#folha input[aria-label="Preço unitário"]').first().isEnabled(), 'D1: a folha volta a escrever-se'); await foto(e, 'd1-folha-reaberta');
  await e.click('#mdFatura'); await espera(500); if (await e.isVisible('#folhaSemPrecoOk')) { await e.click('#folhaSemPrecoOk'); await espera(500); }
  await fatura(e, 'FT 1/4'); await ateQue(async () => (await dados(P)).estado === 'faturado'); await espera(300);
  await e.locator('#sheetBody .passo-bar button', { hasText: 'Pagamento recebido' }).click(); await formularioPronto(e, '#t-pag-texto'); await e.click('#t-ok');
  ok(await ateQue(async () => (await dados(P)).estado === 'resolvido') && (await dados(P)).fatura === 'FT 1/4' && !(await dados(P)).garantiaSemCobranca, 'D1: fatura-se e fecha-se com o pagamento, como outro qualquer');
  // Uma folha fechada por uma versão que punha os preços a zero: esses zeros não passam para o trabalho novo.
  await poe(P, entregue({ cliente: 'Cliente em Garantia', estado: 'resolvido', garantiaSemCobranca: true, dataFecho: DIA, motivo: 'Garantia sem cobrança', entregaTecnica: conferida,
    folha: folha({ garantiaSemCobranca: true, estado: 'concluida', totalDebito: 0, linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 2, custo: 25, venda: '0' }] }) }));
  await e.reload(); await esperaPronto(e); await vai(e, P);
  await maisDaFicha(e, 'Reabrir: marcar visita'); await formularioPronto(e, '#t-acao'); await e.click('#t-ok'); await ateQue(async () => (await dados(P)).estado === 'visita_por_marcar');
  ok(!(await dados(P)).folha && (await dados(P)).fechosAnteriores[0].folha.linhas[0].venda === '0', 'D1: uma folha com os preços a zero fica guardada como estava, e o trabalho novo começa sem ela', (await dados(P)).folha);

  // Um pedido pago e reaberto: a garantia fecha-se com a fatura antiga lá, e uma fatura nova fica por pagar.
  const pago = { fatura: 'FT 1/0', dataFatura: '2028-01-10', valorFatura: 50, dataPagamento: '2028-01-20', reaberturas: 1, cliente: 'Cliente que Voltou' };
  await poe(P, entregue({ ...pago, folha: folha({ num: '262/' + ANO }), entregaTecnica: conferida })); await e.reload(); await esperaPronto(e); await vai(e, P);
  ok(await (async () => { const m = await menuDe(e); return m.includes('Fechar em garantia sem cobrança') && m.includes('Devolver ao técnico'); })(), 'D1: com a fatura antiga já paga, há garantia e devolução');
  await e.locator('#sheetBody .passo-bar button', { hasText: 'Fatura emitida' }).click(); await formularioPronto(e, '#t-fat-n');
  ok(await e.inputValue('#t-fat-n') === '' && await e.inputValue('#t-fat-v') === '80', 'D1: a fatura nova não vem com o número nem o valor da antiga', [await e.inputValue('#t-fat-n'), await e.inputValue('#t-fat-v')]);
  await fatura(e, 'FT 1/8'); await ateQue(async () => (await dados(P)).estado === 'faturado');
  ok((await dados(P)).fatura === 'FT 1/8' && !(await dados(P)).dataPagamento, 'D1: e fica por pagar', (await dados(P)).dataPagamento);

  ok(!E.ctx.erros.length, 'D1: sem erros do navegador', E.ctx.erros);
  await E.ctx.close();
}
async function semFatura() {
  const P2 = PED(71), P3 = PED(72); let d;
  const E = await sessao('escritorio'), e = E.page;
  // D2. Uma visita de contrato sem a assinatura do técnico fecha como contrato, e conta como feita.
  await bd.sql(`insert into public.clientes (id, dados) values ('cliente do contrato', '{"nome":"Cliente do Contrato"}') on conflict do nothing;
    insert into public.contratos (id, cliente_id, dados) values ('CTTESTE', 'cliente do contrato', '{"inicio":"2028-03-01","visitasAno":1,"tipo":"manutencao"}');
    insert into public.contrato_visitas (contrato_id, ano, n, data_alvo, janela_fim) values ('CTTESTE', 2028, 1, '2028-03-01', '2028-03-31');`);
  const visita = (await bd.json(`select id from public.contrato_visitas where contrato_id = 'CTTESTE'`))[0].id;
  const doContrato = { cliente: 'Cliente do Contrato', tipo: 'manutencao', origem: 'contrato', contrato: { id: 'CTTESTE', visita, ano: 2028, n: 1 } };
  const semAss = [ri('riC', { assTec: '', assCli: ASS, cliNome: 'Contacto' })];
  await poe(P2, base({ ...doContrato, ris: semAss })); await bd.sql(`update public.contrato_visitas set pedido_id = '${P2}' where id = ${visita}`);
  const feita = async () => (await bd.json(`select estado_visita from public.v_contrato_visitas where id = ${visita}`))[0].estado_visita;
  ok(await feita() !== 'feita', 'D2: a visita ainda não conta como feita', await feita());
  await e.reload(); await esperaPronto(e); await vai(e, P2);
  await maisDaFicha(e, 'Fechar sem fatura'); await espera(400); await foto(e, 'd2-contrato');
  ok(/não assinou/.test(await ficha(e)) && /visita do contrato fica como feita/.test(await ficha(e)) && await e.inputValue('#t-motivo') === 'Sem fatura (contrato)', 'D2: sem assinatura, abre a saída do contrato e diz o que falta', (await ficha(e)).slice(0, 400));
  await e.click('#t-ok'); await ateQue(async () => (await dados(P2)).estado === 'resolvido');
  d = await dados(P2);
  ok(d.estado === 'resolvido' && d.motivo === 'Sem fatura (contrato)' && !d.garantiaSemCobranca && d.dataFecho && !d.fatura, 'D2: fica resolvido com o motivo «Sem fatura (contrato)» e sem o rótulo de garantia', [d.estado, d.motivo, d.garantiaSemCobranca]);
  ok(await feita() === 'feita', 'D2: e a visita do contrato conta como feita', await feita());
  await espera(300); await foto(e, 'd2-contrato-fechado');
  ok(/Contrato, sem fatura/.test(await ficha(e)) && !/Garantia/.test(await e.innerText('.md-fecho')), 'D2: a ficha diz que foi por contrato');
  // Entregue pelo técnico: primeiro confere-se, e a mensagem di-lo; depois fecha como contrato, a partir da folha.
  await poe(P2, entregue({ ...doContrato })); await bd.sql(`update public.contrato_visitas set pedido_id = '${P2}' where id = ${visita}`); await e.reload(); await esperaPronto(e); await vai(e, P2);
  await maisDaFicha(e, 'Fechar sem fatura (contrato)'); await e.waitForSelector('#riPrepararFolha', { state: 'visible' });
  ok(/Primeiro confere o relatório/.test(await aviso(e)), 'D2: por conferir, diz o que fazer primeiro e abre o relatório', await aviso(e));
  await e.click('#riPrepararFolha'); await e.waitForSelector('#folhaWrap', { state: 'visible' }); await espera(300);
  ok(await e.innerText('#mdGarantia') === 'Conferir para contrato', 'D2: a folha de uma visita de contrato confere-se para contrato'); await foto(e, 'd2-folha-contrato');
  const num = e.locator('#folha input[aria-label="Número da folha"]'); if (!(await num.inputValue())) await num.fill('170/' + ANO);
  await e.click('#mdGarantia'); await espera(700); await e.click('#t-ok'); await ateQue(async () => (await dados(P2)).estado === 'resolvido');
  d = await dados(P2);
  ok(d.motivo === 'Sem fatura (contrato)' && d.folha.semFatura === 'contrato' && d.folha.totalDebito === 0 && !d.folha.garantiaSemCobranca && await feita() === 'feita', 'D2: conferido, fecha como contrato e a visita conta', [d.motivo, d.folha.totalDebito]);

  // D3. Uma garantia sem assinatura: a pessoa escolhe a razão; com o relatório assinado, vai primeiro à conferência.
  await poe(P3, base({ ris: semAss, cliente: 'Cliente sem Assinatura' })); await e.reload(); await esperaPronto(e); await vai(e, P3);
  await maisDaFicha(e, 'Fechar sem fatura'); await formularioPronto(e, '#t-semfat'); await foto(e, 'd3-garantia');
  await e.click('#t-ok'); ok(/contrato ou garantia/.test(await e.innerText('#t-err')), 'D3: pede a razão');
  await e.selectOption('#t-semfat', 'garantia'); await e.click('#t-ok'); await ateQue(async () => (await dados(P3)).estado === 'resolvido');
  d = await dados(P3);
  ok(d.estado === 'resolvido' && d.motivo === 'Sem fatura (garantia)' && d.garantiaSemCobranca, 'D3: a garantia sem assinatura fecha sem passar por «Perdido»', [d.estado, d.motivo]);
  await poe(P3, base({ ris: [ri('riD')], cliente: 'Cliente sem Assinatura' })); await e.reload(); await esperaPronto(e); await vai(e, P3);
  e.dialogos.length = 0;
  await maisDaFicha(e, 'Fechar sem fatura'); await ateQue(async () => (await dados(P3)).estado === 'por_faturar');
  ok((await dados(P3)).entregaTecnica?.ri === 'riD' && e.dialogos.some((t) => /primeiro confere-se a folha de obra/.test(t)), 'D3: com o relatório assinado, explica e manda-o conferir', e.dialogos);
  await poe(P3, base({ estado: 'por_faturar', ris: semAss, cliente: 'Cliente sem Assinatura' })); await e.reload(); await esperaPronto(e); await vai(e, P3);
  await maisDaFicha(e, 'Fechar sem fatura (contrato)'); await espera(300); await e.click('#t-ok');
  ok(await ateQue(async () => (await dados(P3)).estado === 'resolvido') && (await dados(P3)).motivo === 'Sem fatura (contrato)', 'D3: em «Por faturar» sem entrega, o contrato também fecha');

  // O técnico abre a folha de um pedido fechado sem fatura e não vê valores.
  const V = await tecnico({ hash: '#p/' + P2 }), v = V.page; await vai(v, P2);
  await v.locator('#sheetBody .folha-bloco button').click(); await v.waitForSelector('#folhaWrap', { state: 'visible' }); await espera(300);
  ok(!/€/.test(await v.innerText('#folhaWrap')) && !(await v.isVisible('#folhaGuardar')), 'D3: ao técnico, a folha de um fecho sem fatura não mostra valores', (await v.innerText('#folhaWrap')).match(/.{0,40}€/));
  ok(!E.ctx.erros.length && !V.ctx.erros.length, 'D3: sem erros do navegador', [E.ctx.erros, V.ctx.erros]);
  await E.ctx.close(); await V.ctx.close();
}
async function aceite() {
  const P4 = PED(73); let d;
  const E = await sessao('escritorio'), e = E.page;
  // D4. O técnico fecha um trabalho com o orçamento emitido e sem aceite registado (n.º 15).
  const orcC = { num: `ORC0090_${ANO}`, rev: 1, titulo: 'Orçamento de teste', cliente: { nome: 'Cliente do Orçamento', tipo: 'particular' }, recomendada: 'A', comuns: [], divisoes: [],
    opcoes: [{ k: 'A', titulo: 'Opção inventada um', marca: '', linhas: [{ desc: 'Aparelho inventado um', qtd: 1, preco: 1000, iva: 23 }] }, { k: 'B', titulo: 'Opção inventada dois', marca: '', linhas: [{ desc: 'Aparelho inventado dois', qtd: 1, preco: 1200, iva: 23 }] }] };
  await poe(P4, base({ cliente: 'Cliente do Orçamento', orcamento: { ...orcC, emitidoEm: EM, ultimoPdf: { rev: 1, conteudo: orcC } }, ris: [ri('riE', { assTec: '' })] }));
  const T = await tecnico({ hash: '#p/' + P4 }), t = T.page; await vai(t, P4);
  await t.locator('#sheetBody button', { hasText: 'Fechar o trabalho' }).first().click(); await formularioPronto(t, 'input[name="fc-estado"]');
  await t.check('input[name="fc-estado"][value="concluido"]'); await desenha(t, '#fc-ass'); await t.click('#t-ok');
  await ateQue(async () => (await dados(P4)).estado === 'por_faturar');
  d = await dados(P4);
  ok(d.estado === 'por_faturar' && d.entregaTecnica?.ri === 'riE' && !d.orcamento.aceite, 'D4: sem aceite registado, o trabalho fica entregue e por conferir', [d.estado, d.entregaTecnica]);
  ok(/O trabalho está entregue/.test(await aviso(t)) && /escritório confirma o orçamento aceite/.test(await aviso(t)) && !/€/.test(await aviso(t)), 'D4: e a mensagem diz ao técnico que o escritório confirma o aceite', await aviso(t));
  await foto(t, 'd4-tecnico');
  ok(!d.historico.some((h) => /passar a «Por faturar»/.test(h.texto)), 'D4: o histórico não pede um passo que já está dado', d.historico.map((h) => h.texto));
  await e.evaluate(() => { location.hash = '#agenda'; }); await e.reload(); await esperaPronto(e); await espera(400);
  ok(await e.locator('#mdRever button, #agEntregas button, #agConferir').count() > 0 && /Cliente do Orçamento/.test(await e.locator('#v-agenda').innerText() + await e.locator('#agEntregas').textContent()), 'D4: o escritório vê-o em «por conferir»');
  await vai(e, P4);
  ok(/confirmar o orçamento aceite/.test(await ficha(e)), 'D4: e a próxima ação lembra-lhe o aceite');
  await confere(e, '#mdFatura'); await formularioPronto(e, '#t-fat-n'); await foto(e, 'd4-fatura-aceite');
  ok(await e.locator('#t-opcao').count() === 1, 'D4: ao registar a fatura, escolhe a opção que o cliente aceitou');
  await e.selectOption('#t-opcao', 'B'); await fatura(e, 'FT 1/5'); await ateQue(async () => (await dados(P4)).estado === 'faturado');
  d = await dados(P4);
  ok(d.orcamento.aceite?.k === 'B' && d.valor === 1200 && d.num === orcC.num, 'D4: e o aceite fica registado', [d.orcamento.aceite?.k, d.valor, d.num]);
  ok(!E.ctx.erros.length && !T.ctx.erros.length, 'D: sem erros do navegador', [E.ctx.erros, T.ctx.erros]);
  await E.ctx.close(); await T.ctx.close();
}

/* ---------- E. Página antiga e base antiga (n.º 12) ---------- */
async function versoes() {
  const P = PED(80), P1 = PED(81), P2 = PED(82), quando = AGORA.toISOString();
  // E1. Um telemóvel que fechou o trabalho sem rede na versão anterior (sem entrega nem assinatura) e entretanto se atualizou.
  await poe(P, base({ cliente: 'Cliente da Página Antiga' })); await poe(P1, base({ estado: 'novo' }));
  const T = await tecnico(), t = T.page;
  await T.ctx.setOffline(true); await espera(200);
  const x = await ler(P), x1 = await ler(P1);
  await poeLocal(t, 'tecnico', 'fila', [
    { id: P, doc: { ...x.dados, estado: 'por_faturar', entrouNoEstado: EM, proximaAcao: 'Emitir a fatura e registar o número', ris: [ri('riA', { assTec: '' })] }, versao: x.versao, eventos: [{ texto: 'Trabalho fechado', em: quando }], em: quando, n: 1 },
    { id: P1, doc: { ...x1.dados, notas: 'Atrás do fecho' }, versao: x1.versao, eventos: [{ texto: 'Atrás do fecho', em: quando }], em: quando, n: 1 }]);
  await T.ctx.setOffline(false);
  await ateQue(async () => (await local(t, 'fila')).length === 0, 12000);
  let d = await dados(P);
  ok(d.estado === 'por_faturar' && d.entregaTecnica?.semAssinatura && !(await local(t, 'conflitos')).length && (await dados(P1)).notas === 'Atrás do fecho', 'E1: o fecho antigo entra e nada fica preso no telemóvel', [d.estado, d.entregaTecnica]);
  const E = await sessao('escritorio', { hash: '#p/' + P }), e = E.page; await vai(e, P);
  ok(/sem assinar/.test(await ficha(e)) && !(await e.locator('#sheetBody .passo-bar button', { hasText: 'Fatura emitida' }).count()), 'E1: o escritório vê que falta a assinatura e não tem como faturar antes de conferir');
  await foto(e, 'e1-ficha');
  await e.evaluate(() => { location.hash = '#agenda'; }); await espera(400);
  if (await e.isVisible('#agConferir')) { await e.click('#agConferir'); await espera(200); ok(/Falta a assinatura do técnico/.test(await e.innerText('#agEntregas')), 'E1: a lista por conferir também o diz', await e.innerText('#agEntregas')); await foto(e, 'e1-por-conferir'); }
  await vai(e, P);
  e.dialogos.length = 0;
  await confere(e, '#mdFatura');
  ok(e.dialogos.some((m) => /fechou este trabalho sem assinar/.test(m)), 'E1: conferir sem a assinatura pergunta primeiro', e.dialogos);
  await fatura(e, 'FT 1/6');
  ok(await ateQue(async () => (await dados(P)).estado === 'faturado'), 'E1: conferido, segue para a fatura');
  // Ou devolve-o, para o técnico assinar.
  await poe(P, base({ cliente: 'Cliente da Página Antiga', ris: [ri('riA', { assTec: '' })] }));
  await guarda('tecnico', P, { estado: 'por_faturar', entrouNoEstado: EM });
  await e.reload(); await esperaPronto(e); await vai(e, P); await maisDaFicha(e, 'Devolver ao técnico'); await formularioPronto(e, '#t-dev'); await e.fill('#t-dev', 'Falta a tua assinatura'); await e.click('#t-ok');
  ok(await ateQue(async () => (await dados(P)).estado === 'em_execucao'), 'E1: ou devolve-o para o técnico assinar');
  await E.ctx.close();

  // E2. A página nova com a base sem o fluxo.sql (a página publica-se primeiro): tudo o que é novo funciona na mesma.
  await bd.sql(SEMFLUXO);
  const semGatilho = (id, o) => bd.sql(`delete from public.pedidos where id = '${id}'; insert into public.pedidos (id, dados, versao, atualizado) values ('${id}', $j$${JSON.stringify(o)}$j$::jsonb, 1, now());`);
  await semGatilho(P2, base({ cliente: 'Cliente sem Fluxo', ris: [ri('riA', { assTec: '' })] }));
  await t.reload(); await esperaPronto(t); await vai(t, P2);
  await t.locator('#sheetBody button', { hasText: 'Fechar o trabalho' }).first().click(); await formularioPronto(t, 'input[name="fc-estado"]');
  await t.check('input[name="fc-estado"][value="concluido"]'); await t.click('#t-ok'); await espera(300);
  ok((await dados(P2)).estado === 'em_execucao', 'E2: a página nova pede a assinatura mesmo sem a regra na base');
  await desenha(t, '#fc-ass'); await t.click('#t-ok'); await ateQue(async () => (await dados(P2)).estado === 'por_faturar');
  ok((await dados(P2)).entregaTecnica?.ri === 'riA', 'E2: o técnico assina e entrega');
  const F = await sessao('escritorio', { hash: '#p/' + P2 }), f = F.page; await vai(f, P2);
  await maisDaFicha(f, 'Devolver ao técnico'); await formularioPronto(f, '#t-dev'); await f.fill('#t-dev', 'Falta a morada'); await f.click('#t-ok'); await ateQue(async () => (await dados(P2)).estado === 'em_execucao');
  ok(!(await dados(P2)).entregaTecnica && (await dados(P2)).ris[0].assTec === '', 'E2: devolver funciona sem a regra na base');
  await semGatilho(P2, entregue({ cliente: 'Cliente sem Fluxo' })); await f.reload(); await esperaPronto(f); await vai(f, P2);
  await maisDaFicha(f, 'Falta peça ou cotação'); await formularioPronto(f, '#t-acao'); await f.click('#t-ok'); await espera(600); await vai(f, P2);
  await maisDaFicha(f, 'Chegou: continuar o trabalho'); await formularioPronto(f, '#t-acao'); await f.click('#t-ok'); await ateQue(async () => (await dados(P2)).estado === 'em_execucao');
  ok(!(await dados(P2)).entregaTecnica, 'E2: e uma pausa também acaba com a entrega antiga');
  await semGatilho(P2, entregue({ cliente: 'Cliente sem Fluxo' })); await f.reload(); await esperaPronto(f); await vai(f, P2);
  await confere(f, '#mdFatura'); await fatura(f, 'FT 1/7');
  ok(await ateQue(async () => (await dados(P2)).estado === 'faturado'), 'E2: conferir e faturar funciona sem a regra na base');
  ok(!T.ctx.erros.length && !F.ctx.erros.length && !E.ctx.erros.length, 'E: sem erros do navegador', [T.ctx.erros, E.ctx.erros, F.ctx.erros]);
}

const PARTES = { A: gatilho, B: fila, C1: devolver, C3: regressar, D1: garantia, D2: semFatura, D4: aceite, E: versoes };
try {
  await prepara('registo-entrega-casos');
  stub.validade = 5 * 366 * 86400;
  // PARTES=B,C1 corre só essas (para trabalhar numa de cada vez); sem nada, todas.
  for (const k of (process.env.PARTES || Object.keys(PARTES).join(',')).split(',')) await PARTES[k]();
  await fim();
} catch (e) { await rebentou(e); }
