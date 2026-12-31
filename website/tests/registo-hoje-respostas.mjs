/* Registo: Hoje no modo simples, o que acontece depois de se responder, e os dias que passam (31/12/2026). Postgres local com os SQL de produção e
   dados inventados (website/tests/registo/), stub do Supabase, Chromium. Quatro revisores independentes e quatro verificadores usaram o ecrã novo como o
   dono, a secretária e o técnico; cada caso daqui é um defeito que eles reproduziram na versão que ia ser publicada, com os passos que uma pessoa faz.
   O relógio da base e o do aparelho estão parados num dia certo (terça, 12 de janeiro de 2027), por isso a suite dá o mesmo em qualquer dia.
   - A: um pedido por email ou WhatsApp escrito à mão, e uma avaria urgente, entram logo na lista, com a mesma razão em todos os aparelhos.
   - B: na última chamada sem resposta diz-se que o pedido se fecha sozinho e quando; volta à lista na véspera; e «Mudar» não promete um dia que não vale.
   - C: «Sim, falei» respondido depois de o pedido andar (visita marcada, orçamento aceite, ação de um colega) regista só o contacto.
   - D: quem falou com o cliente num orçamento não o perde por falta de resposta; nos passos que são da MDM fica só o contacto; «Ligar» está no «⋯».
   - E: a rede: responder antes de os pedidos chegarem, a rede que cai a meio de «Sim, falei», e «Sim, enviei» sem rede.
   - F: «Desfazer» um contacto volta mesmo a «sem resposta», e continua assim; onde não pode voltar tudo, não se oferece.
   - G: a mensagem do WhatsApp vista e por responder; respondida, voltam a visita e a obra, no dia delas.
   - H: as frases: quem não atende, a obra com a data na ficha, o trabalho de há dias, a próxima visita, os atrasos que não o são, e a ordem de quem espera.
   - I: no telemóvel nada fica por baixo da pergunta; «Ver os outros» não salta; o «voltar» fecha a procura, e pergunta antes de deitar fora um pedido
     novo a meio; os antigos perguntam pelo trabalho.
   - J: quem tinha guardado o endereço com «#agenda» chega a Hoje; a Agenda e as outras vistas continuam a ter o seu endereço.
   - K: a agenda: uma obra aceite reserva os dias dela, a semana escolhida não foge, as vagas ficam à vista, e em Leads no telemóvel há onde tocar.
   - L: o que ia para o cliente, o que o técnico lê e o que está escrito ao lado: o «(+ IVA)», «Desfazer», a peça por encomendar e «Sair».
   Uso: node website/tests/registo-hoje-respostas.mjs [A B ...] (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, entra, ok, fim, rebentou, espera, ateQue, bd, stub, CONTAS, ANO, BASE } from './registo/comum.mjs';
import { TELEFONE, TABLET, COMPUTADOR, TRAV, soma, ID, pedido, fazPedido, semeia, ligacoes, entrar, recarrega, poeRelogio, soltaRelogio, manha, lista, ecra, linha, tocaLinha, menuLinha, escolhe, abreTodos, fecha, hoje, aviso, semErros,
  verLinha, ateLinha } from './registo/hoje.mjs';

const PARTES = process.argv.slice(2).filter((x) => /^[A-L]$/.test(x));
const corre = (l) => !PARTES.length || PARTES.includes(l);
const D = '2027-01-12', dia = (n) => soma(D, n), as = (d, h = '09:30') => `${d}T${h}:00.000Z`; // terça-feira; em janeiro a hora de Lisboa é a UTC
const base = (...x) => fazPedido(Date.parse(as(D)), D)(...x);
const MESES = ['jan', 'fev', 'mar'], curta = (d) => `${Number(d.slice(8))} ${MESES[Number(d.slice(5, 7)) - 1]}`;
const dados = async (n) => (await pedido(typeof n === 'number' ? ID(n) : n)).dados;
const segs = (n) => bd.json(`select sequencia as s, numero as n, estado as e, resultado as r, fecho as f, fechado_em is not null as fechado, devido_em::text as d, canal from public.seguimentos where pedido_id = '${typeof n === 'number' ? ID(n) : n}' order by id`);
const ultimas = (d, k = 3) => (d.historico || []).slice(-k).map((x) => x.texto);
// Um dia, como a pessoa o começa: a rotina das 07:00 já correu e a página abre em Hoje às 09:30.
async function noDia(d, { conta = CONTAS.chefe, disp = TELEFONE, completo = false, rotina = true, ...o } = {}) { if (rotina) await manha(d); else await poeRelogio(`${d} 09:30+00`); return entrar(conta, disp, completo, { quando: as(d), ...o }); }
const pergunta = (p) => p.evaluate(() => { const c = document.getElementById('enviei'); return c.hidden ? '' : c.innerText.replace(/\s+/g, ' ').trim(); });
// Responde à pergunta como uma pessoa: espera que ela apareça e que os botões respondam.
async function responde(p, qual) { const s = { sim: '#envieiSim', nao: '#envieiNao', fora: '#envieiFora' }[qual]; await p.waitForSelector(`${s}:not([disabled])`, { state: 'visible' }); await espera(450); await p.click(s); }
const relê = async (p) => { await p.evaluate(() => window.dispatchEvent(new Event('online'))); await espera(900); await p.waitForLoadState('networkidle'); await espera(250); };
// Um pedido do site que nunca teve resposta, com telefone e o canal «telefone» (é o que o site grava a quem deixa o número).
const doSite = (n, nome, dias = 0, extra = {}) => base(n, nome, 'novo', dias, { origem: 'site', canal: 'telefone', contacto: `210 000 ${String(100 + n)}`, ultimoContacto: null, criado: as(dia(dias), '09:00'), entrouNoEstado: as(dia(dias), '09:00'), dataPedido: dia(dias), ...extra });
const orc = (n, env, extra = {}) => ({ num: `ORC${String(n).padStart(4, '0')}_${ANO}`, seq: n, ano: Number(ANO), valor: 500, dataEnvio: dia(env), enviadoPorOnde: 'whatsapp', esperaDe: 'orcamento_por_fazer', esperaMotivo: 'decisao', entrouNoEstado: as(dia(env), '10:00'), ...extra });
const abrePed = async (p, n) => { await p.evaluate((x) => { location.hash = '#p/' + x; }, typeof n === 'number' ? ID(n) : n); await p.waitForSelector('#sheetBody .ficha-topo'); await espera(350); };
// Um passo da ficha, pelo botão dele: o principal, o discreto ao lado, ou a entrada do menu «Mais».
const passoDe = async (p, rot) => { const b = p.locator('#sheet button', { hasText: rot }).locator('visible=true'); if (await b.count()) return b.first().click(); await p.click('#sheetAcoes .mais-b'); await espera(300); return p.locator('.pop [role=menuitem]', { hasText: rot }).first().click(); };

try {
  await prepara('registo-hoje-respostas');

  // ---------- A: o pedido que alguém escreveu à mão ----------
  if (corre('A')) {
    // Cinco para hoje: com menos, «Depois» ainda mostrava os que faltavam.
    await semeia([1, 2, 3, 4, 5].map((n) => base(n, `Do Dia ${n} Fictício`, 'orcamento_por_fazer', 0)));
    await poeRelogio(`${D} 15:30+00`);
    const S = await entrar(CONTAS.escritorio, COMPUTADOR, false, { quando: as(D, '15:30') }), sp = S.page;
    const abreNovo = async () => { await sp.locator('#railNovo, #btnNovoTop, #btnNovoTab').locator('visible=true').first().click(); await sp.waitForSelector('#d-cliente', { state: 'visible' }); await espera(300); };
    const proposta = () => sp.inputValue('#n-data');
    await abreNovo();
    ok(await proposta() > D, 'A: de quem telefonou, sem pressa, a data proposta é a do prazo', await proposta());
    await sp.selectOption('#d-origem', 'email');
    ok(await proposta() === D && await sp.inputValue('#n-acao') === 'Responder ao cliente', 'A: ao passar a origem para Email, propõe-se responder hoje', [await proposta(), await sp.inputValue('#n-acao')]);
    ok(/Responder ao cliente até ter 12\/01/.test((await sp.innerText('#novoResumo')).replace(/\s+/g, ' ')), 'A: e o resumo do formulário di-lo', await sp.innerText('#novoResumo'));
    await sp.selectOption('#d-origem', 'telefone');
    ok(await proposta() > D, 'A: de volta a Telefone, volta o prazo', await proposta());
    await sp.evaluate((v) => { const e = document.getElementById('n-data'); e.value = v; e._atualiza?.(); e.dispatchEvent(new Event('change', { bubbles: true })); }, dia(20)); await sp.selectOption('#d-origem', 'whatsapp');
    ok(await proposta() === dia(20), 'A: uma data escolhida à mão não muda com a origem', await proposta());
    await sp.keyboard.press('Escape'); await espera(400);
    const novos = {};
    for (const [nome, origem, contacto, tipo] of [['Do Email Fictício', 'email', 'cliente@exemplo.invalid', ''], ['Do Zap Fictício', 'whatsapp', '912 000 302', ''], ['Avaria Fictícia', 'telefone', '912 000 303', 'reparacao'], ['Sem Pressa Fictício', 'telefone', '912 000 304', 'manutencao']]) {
      await abreNovo();
      if (origem !== 'telefone') await sp.selectOption('#d-origem', origem);
      await sp.fill('#d-cliente', nome); await sp.fill('#d-contacto', contacto); await sp.fill('#d-localidade', 'Rua do Teste 3, Lisboa'); if (tipo) await sp.selectOption('#d-tipo', tipo); await sp.fill('#d-desc', 'Pedido de teste'); await sp.click('#t-ok');
      const q = () => bd.json(`select id from public.pedidos where dados ->> 'cliente' = '${nome}'`);
      await ateQue(async () => (await q()).length === 1, 6000); novos[nome] = (await q())[0].id; await espera(400); await fecha(sp);
    }
    const P = await entrar(CONTAS.chefe, TELEFONE, false, { quando: as(D, '15:45') });
    const linhasDe = async (p) => { await hoje(p); await abreTodos(p); const l = await lista(p); return Object.fromEntries(Object.entries(novos).map(([k, id]) => [k, l.linhas.find((x) => x.id === id) || null])); };
    const dono = await linhasDe(P.page), sec = await linhasDe(sp);
    ok(/^Pedido novo por email, chegou hoje/.test((dono['Do Email Fictício'] || {}).porque) && dono['Do Email Fictício'].bts[0] === 'Responder', 'A: o pedido por email está na lista do dono no mesmo dia', dono);
    ok(/^Pedido novo por WhatsApp, chegou hoje/.test((dono['Do Zap Fictício'] || {}).porque) && dono['Do Zap Fictício'].bts[0] === 'Responder', 'A: e o do WhatsApp também', dono['Do Zap Fictício']);
    ok(!!dono['Avaria Fictícia'] && /Urgente/.test(dono['Avaria Fictícia'].porque), 'A: a avaria urgente de quem telefonou às 15:30 também', dono['Avaria Fictícia']);
    ok(!dono['Sem Pressa Fictício'], 'A: e quem telefonou sem pressa espera pelo dia proposto', dono['Sem Pressa Fictício']);
    for (const k of ['Do Email Fictício', 'Do Zap Fictício']) ok(!!sec[k] && sec[k].porque.replace(/ com .*$/, '') === dono[k].porque.replace(/ · com .*$/, '').replace(/ com .*$/, '') && sec[k].bts[0] === 'Responder', `A: ${k}: no computador onde se registou, a mesma razão e o mesmo botão`, [sec[k], dono[k]]);
    semErros(S.ctx, 'A, secretária'); semErros(P.ctx, 'A, dono'); await S.ctx.close(); await P.ctx.close();
  }

  // ---------- B: a última chamada ----------
  if (corre('B')) {
    // Um pedido do site só com telefone, seguido dia a dia: sempre que aparece, liga-se e ninguém atende.
    await poeRelogio('2027-01-04 09:00+00');
    const n = 11, T0 = '2027-01-04';
    await semeia([doSite(n, 'Ninguém Atende Fictícia', -8)]);
    const avisos = []; let d = T0, viu = [];
    for (; d <= '2027-01-20'; d = soma(d, 1)) {
      if ([0, 6].includes(new Date(d + 'T12:00Z').getUTCDay())) continue;
      const { ctx, page } = await noDia(d);
      const x = await dados(n), l = await verLinha(page, n);
      viu.push([d, x.estado, l && !l.depois ? 'hoje' : l ? 'depois' : '', l ? l.porque : '']);
      const ativo = (await segs(n)).some((y) => y.e === 'pendente' && !y.fechado);
      if (x.estado === 'novo' && l && !l.depois && l.bts[0] === 'Ligar' && ativo) { await tocaLinha(page, n); await responde(page, 'nao'); await ateQue(async () => /Não atendeu/.test(await aviso(page)), 8000); avisos.push([d, (await aviso(page)).replace(/\s*Desfazer$/, '')]);
        await espera(700); const y = await verLinha(page, n); viu[viu.length - 1].push(y ? `${y.depois ? 'depois' : 'hoje'}: ${y.porque}` : ''); }
      semErros(ctx, `B, ${d}`); await ctx.close();
      if (x.estado !== 'novo') break;
    }
    ok(avisos.length === 4 && avisos.slice(0, 3).every(([, t]) => /^Não atendeu\. Volta a aparecer (amanhã|na )/.test(t)), 'B: nas primeiras chamadas diz-se quando volta a aparecer', avisos);
    ok(/^Não atendeu\. Foi a última tentativa: sem resposta, fecha-se sozinho na segunda, 18 jan\.$/.test((avisos[3] || [])[1]), 'B: na última diz-se que foi a última e em que dia o pedido se fecha', avisos[3]);
    const em = (q) => viu.find((v) => v[0] === q) || [];
    ok(/^depois: .*ligaste e não atendeu.*fecha-se sozinho a 18 jan/.test(em('2027-01-11')[4]), 'B: e em «Depois» também', em('2027-01-11'));
    ok(em('2027-01-13')[2] === 'depois' && em('2027-01-15')[2] === 'hoje' && /ligaste e não atendeu.*fecha-se sozinho na segunda, 18 jan/.test(em('2027-01-15')[3]), 'B: na véspera (a sexta-feira antes) volta à lista, com o dia em que se fecha', [em('2027-01-13'), em('2027-01-15')]);
    ok(em('2027-01-18')[1] === 'perdido' && viu[viu.length - 1][0] === '2027-01-18', 'B: e só nesse dia é que o motor o fecha, como sempre', viu.slice(-2));

    // Na véspera, falar com o cliente salva-o: por telefone num pedido do site, por telefone e por escrito num orçamento.
    const vespera = async (id, seq, estado) => bd.sql(`update public.seguimentos set estado = 'enviado', enviado_em = '2027-01-06 10:00+00', enviado_por = 'Chefe Teste', resultado = '${estado}', ancora = '2027-01-01', devido_em = '2027-01-06' where pedido_id = '${id}' and numero = 0;
      insert into public.seguimentos (pedido_id, sequencia, ciclo, numero, entrada, devido_em, canal, assunto, rascunho, estado, enviado_em, enviado_por, resultado)
        select pedido_id, sequencia, ciclo, k, entrada, '2027-01-06', canal, null, 'texto', 'enviado', '2027-01-06 10:00+00', 'Chefe Teste', '${estado}' from public.seguimentos, generate_series(1, 3) k where pedido_id = '${id}' and numero = 0 and sequencia = '${seq}';
      update public.pedidos set dados = dados || (select jsonb_build_object('proximaAcao', a.acao, 'dataProximaAcao', a.data::text, 'ultimoSeguimento', '2027-01-06T10:00:00.000Z') from public.seg_acao('${id}') a) where id = '${id}'`);
    await poeRelogio(`${D} 09:30+00`);
    await semeia([doSite(12, 'Salva-se Fictício', -12), base(13, 'Orçamento Véspera Fictício', 'espera_cliente', -1, orc(13, -20, { canal: 'telefone', origem: 'telefone', contacto: '210 000 113' })), base(14, 'Orçamento Escrito Fictício', 'espera_cliente', -1, orc(14, -20, { origem: 'whatsapp' })),
      base(15, 'Com Contacto Fictício', 'novo', -1, { origem: 'site', canal: 'email', contacto: 'calado@exemplo.invalid', ultimoContacto: null, criado: as(dia(-12), '09:00') }), base(16, 'Outra Coisa Fictícia', 'orcamento_por_fazer', 0)]);
    for (const [k, s, r] of [[12, 'A', 'nao_atendeu'], [13, 'C', 'nao_atendeu'], [14, 'C', 'enviado'], [15, 'A', 'enviado']]) await vespera(ID(k), s, r);
    await bd.sql(`update public.pedidos set dados = dados || '{"ultimoContacto":"2027-01-06T10:00:00.000Z"}'::jsonb where id = '${ID(15)}'`);
    const fecham = await bd.json(`select pedido_id as id, tipo, devido::text as d from public.v_seg_proximo where pedido_id like 'PED001%' order by 1`);
    ok(fecham.length === 4 && fecham.every((x) => x.tipo === 'perdido' && x.d === '2027-01-13'), 'B: (os quatro fecham-se amanhã)', fecham);
    let V = await noDia(D, { rotina: false }), vp = V.page, l = (await lista(vp)).linhas; const de = (k) => l.find((x) => x.id === ID(k)) || { porque: 'não aparece', bts: [] };
    ok([12, 13, 14, 15].every((k) => /fecha-se sozinho amanhã/.test(de(k).porque)), 'B: os que se fecham amanhã estão todos na lista hoje', l);
    ok(/^Pedido novo do site: ligaste e não atendeu/.test(de(12).porque) && /^Orçamento enviado há 20 dias, sem resposta/.test(de(13).porque) && /^Já teve resposta e ainda não disse nada/.test(de(15).porque), 'B: cada um com a sua razão', l.map((x) => x.porque));
    ok(!(await menuLinha(vp, 13)).some((x) => /^Passar para/.test(x)), 'B: e sem «Passar para amanhã», que é o dia em que se fecham'); await vp.keyboard.press('Escape'); await espera(200);
    await tocaLinha(vp, 12); await responde(vp, 'sim'); ok(await ateLinha(vp, 12, (x) => /^Já falaste com o cliente: falta marcar a visita/.test((x || {}).porque)), 'B: «Sim, falei» na véspera', await verLinha(vp, 12)); await espera(500);
    await tocaLinha(vp, 14); await responde(vp, 'sim');
    ok(await ateQue(async () => /Registado\. Sem resposta, fecha-se sozinho amanhã\./.test(await aviso(vp)), 8000), 'B: insistir por escrito não promete voltar depois do dia do fecho', await aviso(vp)); await espera(500);
    await tocaLinha(vp, 13); await responde(vp, 'sim'); await vp.waitForSelector('#sheetBody .ficha-topo'); await fecha(vp); await hoje(vp);
    ok(await ateLinha(vp, 13, (x) => /^O cliente respondeu: falta decidir o passo seguinte$/.test((x || {}).porque)), 'B: num orçamento, falar com o cliente pede o passo seguinte', await verLinha(vp, 13));
    // «Mudar»: o dia que se escolhe não segura o pedido, e o aviso di-lo.
    await menuLinha(vp, 15); await escolhe(vp, 'Mudar o que falta'); await vp.waitForSelector('#mr-acao'); await vp.fill('#mr-acao', 'Está de férias até dia 19');
    await vp.evaluate((v) => { const e = document.getElementById('mr-data'); e.value = v; e._atualiza?.(); e.dispatchEvent(new Event('change', { bubbles: true })); }, '2027-01-19'); await vp.locator('.pop.mudar button', { hasText: 'Guardar' }).click();
    ok(await ateQue(async () => /fica para 19 jan, mas sem resposta fecha-se sozinho a 13 jan/.test(await aviso(vp)), 6000), 'B: «Mudar» para depois do fecho avisa que ele se fecha antes', await aviso(vp));
    semErros(V.ctx, 'B, véspera'); await V.ctx.close();
    await manha('2027-01-13'); const estados = {}; for (const k of [12, 13, 14, 15]) estados[k] = (await dados(k)).estado;
    ok(estados[12] === 'novo' && estados[13] === 'espera_cliente', 'B: na manhã seguinte, aqueles com quem se falou continuam abertos', estados);
    ok(estados[14] === 'perdido' && estados[15] === 'perdido', 'B: e os outros fecharam-se no dia que se disse', estados);
    // Um lembrete que ainda vem antes do dia escolhido também se diz.
    await poeRelogio(`${D} 09:30+00`); await semeia([doSite(17, 'Lembrete Antes Fictício', 0)]); V = await noDia(D, { rotina: false }); vp = V.page;
    await tocaLinha(vp, 17); await responde(vp, 'nao'); await ateLinha(vp, 17, (x) => x && x.depois); await espera(400);
    await menuLinha(vp, 17); await escolhe(vp, 'Mudar o que falta'); await vp.waitForSelector('#mr-acao'); await vp.fill('#mr-acao', 'Ligar ao porteiro, volta dia 20'); await vp.evaluate((v) => { const e = document.getElementById('mr-data'); e.value = v; e._atualiza?.(); e.dispatchEvent(new Event('change', { bubbles: true })); }, '2027-01-20'); await vp.locator('.pop.mudar button', { hasText: 'Guardar' }).click();
    ok(await ateQue(async () => /fica para 20 jan, mas o lembrete de 13 jan aparece na mesma/.test(await aviso(vp)), 6000), 'B: «Mudar» para depois do lembrete seguinte também avisa', await aviso(vp));
    semErros(V.ctx, 'B, lembrete'); await V.ctx.close();
  }

  // ---------- C: responder depois de o pedido ter andado ----------
  if (corre('C')) {
    await poeRelogio(`${D} 09:30+00`);
    await semeia([base(21, 'Marca Primeiro Fictício', 'visita_por_marcar', 0, { proximaAcao: 'Marcar a visita', contactoCliente: as(dia(-1)), ultimoContacto: as(dia(-1)) }), base(22, 'Aceita Ao Telefone Fictício', 'espera_cliente', 0, orc(22, -20, { canal: 'telefone', proximaAcao: 'Ligar ao sócio, que decide' })),
      base(23, 'Colega Escreveu Fictício', 'visita_por_marcar', 0, { dataAceite: dia(-3) }), base(24, 'Pela Manhã Fictício', 'visita_por_marcar', 0, { contactoCliente: as(dia(-1)), proximaAcao: 'Aguardar resposta; a seguir Primeiro contacto 2/3 a 13/01' })]);
    await bd.sql(`update public.seguimentos set fechado_em = now(), fecho = 'respondeu', estado = case when estado = 'pendente' then 'cancelado' else estado end where pedido_id in ('${ID(21)}', '${ID(22)}', '${ID(24)}')`);
    const { ctx, page } = await noDia(D, { rotina: false });
    // Liga-se, combina-se o dia, marca-se logo, e só depois se responde.
    await menuLinha(page, 21); await escolhe(page, /^Ligar/); await espera(500); ok(/Falaste com Marca Primeiro Fictício/.test(await pergunta(page)), 'C: a pergunta da chamada fica no ecrã', await pergunta(page));
    await tocaLinha(page, 21); await page.waitForSelector('#sheetWrap .bloco-agenda .ag-acao button'); await espera(400); await page.locator('#sheetWrap .bloco-agenda .ag-acao button').first().click();
    ok(await ateQue(async () => (await dados(21)).estado === 'visita_marcada', 8000), 'C: a visita fica marcada'); const m = await dados(21); await espera(700);
    await responde(page, 'sim'); ok(await ateQue(async () => ultimas(await dados(21), 1)[0] === 'Contacto com o cliente', 8000), 'C: «Sim, falei» depois disso regista o contacto', ultimas(await dados(21)));
    let d = await dados(21);
    ok(d.proximaAcao === m.proximaAcao && d.dataProximaAcao === m.dataVisita && d.dataVisita === m.dataVisita && !ultimas(d, 9).some((x) => /Insistiu/.test(x)), 'C: e não mexe na ação nem no dia da visita', [m.proximaAcao, m.dataProximaAcao, d.proximaAcao, d.dataProximaAcao]);
    ok(await pergunta(page) === '' && /Contacto registado/.test(await aviso(page)), 'C: com o aviso certo', await aviso(page)); await fecha(page); await hoje(page);
    // O cliente aceita ao telefone: regista-se o aceite na ficha e só depois se responde.
    await tocaLinha(page, 22); await espera(500); ok(/Falaste com Aceita/.test(await pergunta(page)), 'C: num orçamento também se pergunta', await pergunta(page));
    await abrePed(page, 22); await passoDe(page, 'Aceitou: começar o trabalho'); await page.waitForSelector('#t-ok'); await espera(300); await page.click('#t-ok');
    ok(await ateQue(async () => (await dados(22)).estado === 'em_execucao', 8000), 'C: o orçamento fica aceite'); const a = await dados(22); await espera(700); await responde(page, 'sim');
    ok(await ateQue(async () => ultimas(await dados(22), 1)[0] === 'Contacto com o cliente', 8000), 'C: e a resposta regista o contacto', ultimas(await dados(22))); d = await dados(22);
    ok(d.proximaAcao === a.proximaAcao && d.dataProximaAcao === a.dataProximaAcao && d.estado === 'em_execucao', 'C: a obra aceite continua para o dia que lhe deram', [a.dataProximaAcao, d.dataProximaAcao]); await fecha(page); await hoje(page);
    // Um colega escreve outra ação enquanto se está ao telefone.
    await menuLinha(page, 23); await escolhe(page, /^Ligar/); await espera(400);
    await bd.sql(`update public.pedidos set dados = dados || '{"proximaAcao":"Ligar à administração a confirmar o elevador","dataProximaAcao":"${dia(8)}"}'::jsonb, versao = versao + 1 where id = '${ID(23)}'`); await relê(page);
    await responde(page, 'sim'); ok(await ateQue(async () => !!(await dados(23)).contactoCliente, 8000), 'C: com a ação mudada por um colega, regista-se o contacto'); d = await dados(23);
    ok(d.proximaAcao === 'Ligar à administração a confirmar o elevador' && d.dataProximaAcao === dia(8), 'C: e a ação e o dia dele ficam', [d.proximaAcao, d.dataProximaAcao]);
    // Os textos do motor mudam sozinhos: esses não contam como outra decisão.
    await espera(500); await menuLinha(page, 24); await escolhe(page, /^Ligar/); await espera(400);
    await bd.sql(`update public.pedidos set dados = dados || '{"proximaAcao":"Ligar: Primeiro contacto 2/3"}'::jsonb, versao = versao + 1 where id = '${ID(24)}'`); await relê(page);
    await responde(page, 'sim'); ok(await ateQue(async () => (await dados(24)).proximaAcao === 'Marcar a visita', 8000), 'C: um texto que o motor trocou entretanto não impede a resposta de valer', (await dados(24)).proximaAcao);
    semErros(ctx, 'C'); await ctx.close();
  }

  // ---------- D: falar com o cliente conta ----------
  if (corre('D')) {
    // O orçamento em que alguém escreveu o que falta, com os três lembretes já gastos: fala-se com o cliente e ele não se perde.
    await poeRelogio('2027-01-06 09:30+00');
    await semeia([base(31, 'Falou-se Fictício', 'espera_cliente', 0, orc(31, -20, { canal: 'telefone', contacto: '210 000 131' })), base(32, 'Rever Medidas Fictício', 'orcamento_por_fazer', -1, { origem: 'site', canal: 'email', contacto: '912 000 132 / medidas@exemplo.invalid' }),
      base(33, 'Fatura Fictícia', 'faturado', -1, { origem: 'email', canal: 'email', contacto: '912 000 133 / fatura@exemplo.invalid', fatura: 'FT TESTE/33', dataFatura: dia(-12), valorFatura: 100, proximaAcao: 'Confirmar o pagamento' })]);
    await bd.sql(`insert into public.seguimentos (pedido_id, sequencia, ciclo, numero, entrada, devido_em, canal, rascunho, estado, enviado_em, enviado_por, resultado) select pedido_id, sequencia, ciclo, k, entrada, '2027-01-06', 'telefone', 'texto', 'enviado', '2027-01-06 09:00+00', 'Chefe Teste', 'nao_atendeu' from public.seguimentos, generate_series(1, 3) k where pedido_id = '${ID(31)}' and numero = 0;
      update public.pedidos set dados = dados || '{"proximaAcao":"Ligar ao sócio, que decide","dataProximaAcao":"2027-01-11"}'::jsonb where id = '${ID(31)}'`);
    ok((await bd.json(`select tipo, devido::text as d from public.v_seg_proximo where pedido_id = '${ID(31)}'`))[0].d === '2027-01-13', 'D: (sem resposta, o orçamento fecha-se a 13 de janeiro)');
    const { ctx, page } = await noDia('2027-01-11');
    ok(/^Ligar ao sócio, que decide/.test((await verLinha(page, 31) || {}).porque) && (await verLinha(page, 31)).bts[0] === 'Ligar', 'D: a linha diz o que alguém escreveu', await verLinha(page, 31));
    await tocaLinha(page, 31); await responde(page, 'sim'); await page.waitForSelector('#sheetBody .ficha-topo');
    ok(await ateQue(async () => (await segs(31)).every((x) => x.fechado), 8000) && /^Definir a próxima ação/.test((await dados(31)).proximaAcao), 'D: «Sim, falei» num orçamento pára os lembretes e pede o passo seguinte', [(await dados(31)).proximaAcao, await segs(31)]);
    ok(await pergunta(page) === '', 'D: e a pergunta sai do ecrã'); await fecha(page); await hoje(page);
    // «Ligar» está no «⋯» de um orçamento por fazer: é com a MDM, por isso fica só o contacto.
    const it = await menuLinha(page, 32); ok(it[0] === 'Ligar 912 000 132' && it.filter((x) => /^Ligar/.test(x)).length === 1, 'D: o «⋯» começa por «Ligar», com o número', it); await escolhe(page, /^Ligar/); await espera(400);
    ok(/^tel:\+351912000132$/.test((await ligacoes(page)).pop()) && /Falaste com Rever Medidas Fictício \(912 000 132\)\?/.test(await pergunta(page)), 'D: abre a chamada e no fim pergunta', await pergunta(page));
    const o0 = await dados(32); await responde(page, 'sim'); ok(await ateQue(async () => !!(await dados(32)).contactoCliente, 8000), 'D: fica registado o contacto'); const o1 = await dados(32);
    ok(o1.proximaAcao === o0.proximaAcao && o1.dataProximaAcao === o0.dataProximaAcao && !!(await verLinha(page, 32)), 'D: e o orçamento por fazer continua para hoje', [o0.dataProximaAcao, o1.dataProximaAcao]);
    // Numa fatura, a cobrança continua, e o que fica escrito não chega ao técnico.
    await espera(500); const f = await menuLinha(page, 33); ok(f.some((x) => /^Ligar 912 000 133$/.test(x)) && f.includes('Insistir com o cliente'), 'D: numa fatura também se pode ligar', f); await escolhe(page, /^Ligar/); await espera(400); await responde(page, 'sim');
    ok(await ateQue(async () => (await dados(33)).dataProximaAcao === '2027-01-14', 8000) && (await segs(33)).some((x) => !x.fechado), 'D: a cobrança continua, e volta daqui a três dias úteis', [(await dados(33)).dataProximaAcao, await segs(33)]);
    semErros(ctx, 'D'); await ctx.close();
    await menuDaFatura();
    // A manhã do dia em que se perdia.
    await manha('2027-01-13'); ok((await dados(31)).estado === 'espera_cliente', 'D: no dia em que se perdia por falta de resposta, continua aberto', (await dados(31)).estado);
    async function menuDaFatura() {
      const S = await noDia('2027-01-14', { conta: CONTAS.escritorio }); await menuLinha(S.page, 33); await escolhe(S.page, 'Passar para '); await ateQue(async () => (await dados(33)).dataProximaAcao === '2027-01-15', 6000); await espera(300); await S.page.click('#toast button');
      ok(await ateQue(async () => (await dados(33)).dataProximaAcao === '2027-01-14', 6000), 'D: adiar uma fatura desfaz-se'); await S.ctx.close();
      const T = await noDia('2027-01-14', { conta: CONTAS.tecnico, rotina: false }); await abrePed(T.page, 33);
      const h = await T.page.evaluate(() => document.getElementById('sheetBody').textContent); ok(!/Insistiu com o cliente/.test(h) && !/voltou a \d/.test(h), 'D: o técnico não lê que se insistiu no pagamento, nem uma data que dê a da fatura', (h.match(/.{60}(Insistiu|voltou a).{60}/g) || []));
      semErros(T.ctx, 'D, técnico'); await T.ctx.close();
    }
  }

  // ---------- E: a rede ----------
  if (corre('E')) {
    await poeRelogio(`${D} 09:30+00`);
    await semeia([doSite(41, 'Recarregou Fictício', -1), base(42, 'Rede Caiu Fictício', 'espera_cliente', -1, orc(42, -4, { canal: 'telefone', contacto: '210 000 142' })), doSite(43, 'Escreve Sem Rede Fictício', -1, { canal: 'email', contacto: 'semrede@exemplo.invalid' }), doSite(44, 'Caiu No Fim Fictício', -1), doSite(45, 'Caiu E Leu Fictício', -1)]);
    let { ctx, page } = await noDia(D);
    // O telemóvel deita fora a página durante a chamada: a pergunta aparece antes dos pedidos.
    await tocaLinha(page, 41); await espera(400); const v0 = (await pedido(ID(41))).versao;
    await page.route(/\/rest\/v1\/(pedidos|v_pedidos|rpc\/)/, async (r) => { await espera(2500); return r.fallback(); });
    await page.reload(); await page.waitForSelector('#enviei:not([hidden])', { timeout: 15000 }); await espera(300); await page.click('#envieiSim'); await espera(700);
    ok(await page.locator('#hsTr .hj-l').count() === 0 && /Falaste com Recarregou/.test(await pergunta(page)) && /ainda estão a chegar/.test(await aviso(page)), 'E: responder antes de os pedidos chegarem não perde a resposta: a pergunta fica, e diz-se porquê', [await pergunta(page), await aviso(page)]);
    await page.unroute(/\/rest\/v1\/(pedidos|v_pedidos|rpc\/)/); await page.waitForSelector(`#hsTr .hj-l[data-id="${ID(41)}"]`, { timeout: 20000 }); await espera(1200); await responde(page, 'sim');
    ok(await ateQue(async () => (await pedido(ID(41))).versao > v0 && !!(await dados(41)).contactoCliente, 9000), 'E: com a lista já lida, grava-se');
    // A rede cai entre as duas gravações de «Sim, falei»: a pergunta passa a ser a do que falta.
    await espera(600); await tocaLinha(page, 42); await espera(300);
    await page.route(/\/rpc\/seg_respondeu/, (r) => r.abort('internetdisconnected')); await responde(page, 'sim');
    ok(await ateQue(async () => (await segs(42)).some((x) => x.r === 'atendeu'), 8000), 'E: a chamada ficou registada'); await espera(1500);
    ok(/Falaste com Rede Caiu Fictício/.test(await pergunta(page)) && !(await dados(42)).proximaAcao.startsWith('Definir'), 'E: e a pergunta continua, porque falta o resto', await pergunta(page));
    await page.unroute(/\/rpc\/seg_respondeu/); await relê(page); ok(/Falaste com Rede Caiu Fictício/.test(await pergunta(page)), 'E: também depois da leitura seguinte', await pergunta(page));
    await responde(page, 'sim'); ok(await ateQue(async () => /^Definir a próxima ação/.test((await dados(42)).proximaAcao), 8000) && await ateQue(async () => await pergunta(page) === '', 4000), 'E: responder outra vez acaba o que faltava', (await dados(42)).proximaAcao); await fecha(page); await hoje(page);
    // A base gravou a chamada, mas a confirmação perdeu-se no caminho: a página vai ver como ficou e acaba o resto, com um só toque.
    const perde = () => { let k = 0; stub.perdeResposta = ({ caminho }) => /seg_enviar/.test(caminho) && ++k === 1; };
    perde(); await tocaLinha(page, 44); await responde(page, 'sim');
    ok(await ateQue(async () => (await dados(44)).proximaAcao === 'Marcar a visita' && !!(await dados(44)).contactoCliente, 15000) && await ateQue(async () => await pergunta(page) === '', 5000), 'E: com a confirmação da base perdida, «Sim, falei» fica todo registado', [(await dados(44)).proximaAcao, await pergunta(page)]); stub.perdeResposta = null; await espera(700);
    // Se nem isso se consegue saber, a pergunta fica, e continua a perguntar pelo que falta depois de a rede voltar.
    perde(); await page.route(/\/rest\/v1\/seguimentos\?/, (r) => r.abort('internetdisconnected')); await tocaLinha(page, 45); await responde(page, 'sim');
    ok(await ateQue(async () => (await segs(45)).some((x) => x.r === 'atendeu'), 9000) && await ateQue(async () => /Sem rede/.test(await aviso(page)), 9000) && /Falaste com/.test(await pergunta(page)), 'E: sem se saber se ficou gravado, a pergunta continua', [await aviso(page), await pergunta(page)]);
    stub.perdeResposta = null; await page.unroute(/\/rest\/v1\/seguimentos\?/); await espera(700); await relê(page); await relê(page); ok(/Falaste com Caiu E Leu/.test(await pergunta(page)), 'E: também depois de a página voltar a ler', await pergunta(page));
    await responde(page, 'sim'); ok(await ateQue(async () => (await dados(45)).proximaAcao === 'Marcar a visita' && !!(await dados(45)).contactoCliente, 12000) && await ateQue(async () => await pergunta(page) === '', 5000), 'E: e responder outra vez acaba o que falta', [(await dados(45)).proximaAcao, await pergunta(page)]); await espera(700);
    // Sem rede: a mensagem saiu, o pedido sai logo da lista e não se manda outra vez.
    await ctx.setOffline(true); await espera(400); await tocaLinha(page, 43); await espera(300); ok((await ligacoes(page)).some((x) => /^mailto:semrede@/.test(x)), 'E: sem rede, a mensagem abre na mesma'); await responde(page, 'sim');
    ok(await ateLinha(page, 43, (x) => !x) && /Sem rede: fica marcado como enviado/.test(await aviso(page)), 'E: «Sim, enviei» sem rede tira-o logo da lista, e não o põe em «Depois»', await lista(page));
    await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    ok(await ateQue(async () => (await segs(43)).some((x) => x.n === 0 && x.e === 'enviado'), 12000), 'E: e com a rede de volta fica gravado', await segs(43));
    ok(await ateLinha(page, 43, (x) => !!x && x.depois && /^À espera da resposta do cliente/.test(x.porque), 9000), 'E: a linha volta em «Depois», à espera do cliente', await lista(page));
    semErros(ctx, 'E'); await ctx.close();
  }

  // ---------- F: desfazer ----------
  if (corre('F')) {
    await poeRelogio(`${D} 09:30+00`);
    await semeia([doSite(51, 'Engano Na Chamada Fictício', -2), doSite(52, 'Engano No Menu Fictício', -2), doSite(53, 'Engano No Envio Fictício', -2, { canal: 'email', contacto: 'envio@exemplo.invalid' }), doSite(54, 'Com Ligação Fictício', -2, { canal: 'email', contacto: 'ligacao@exemplo.invalid' }),
      // escrito à mão no WhatsApp: nasce com o último contacto igual à hora do registo
      base(55, 'À Mão Fictício', 'novo', -2, { origem: 'whatsapp', canal: 'whatsapp', criado: as(dia(-2), '09:00'), ultimoContacto: as(dia(-2), '09:00'), entrouNoEstado: as(dia(-2), '09:00') })]);
    const { ctx, page } = await noDia(D);
    await abreTodos(page); const antes = {}; for (const n of [51, 52, 53, 55]) antes[n] = await verLinha(page, n);
    ok([51, 52, 53, 55].every((n) => /sem resposta há 2 dias/.test((antes[n] || {}).porque)), 'F: os quatro estão por responder há dois dias', antes);
    const desfaz = async (n, faz) => { await faz(); ok(await ateQue(async () => /Desfazer/.test(await aviso(page)), 8000), `F: ${n}: com «Desfazer»`, await aviso(page)); await espera(500); await page.click('#toast button'); await espera(1200); };
    await desfaz(51, async () => { await tocaLinha(page, 51); await responde(page, 'sim'); await ateQue(async () => /Falta marcar a visita/.test(await aviso(page)), 8000); });
    await desfaz(52, async () => { await menuLinha(page, 52); await escolhe(page, 'Já falei com o cliente'); await ateQue(async () => /Falta marcar a visita/.test(await aviso(page)), 8000); });
    await desfaz(53, async () => { await tocaLinha(page, 53); await responde(page, 'sim'); await ateQue(async () => /mensagem enviada/.test(await aviso(page)), 8000); });
    await desfaz(55, async () => { await menuLinha(page, 55); await escolhe(page, 'Já falei com o cliente'); await ateQue(async () => /Falta marcar a visita/.test(await aviso(page)), 8000); });
    ok(!!(await dados(52)).primeiroContacto && !(await dados(52)).contactoCliente, 'F: (a base guarda o primeiro contacto, mesmo desfeito)');
    await relê(page); await hoje(page); await abreTodos(page);
    for (const n of [51, 52, 53, 55]) { const x = await verLinha(page, n); ok(!!x && !x.depois && x.porque === antes[n].porque && x.bts[0] === antes[n].bts[0], `F: ${antes[n].nome}: desfeito, a linha volta a dizer que ninguém respondeu, para hoje, com o mesmo botão`, [antes[n], x]); }
    await recarrega(page); await abreTodos(page); for (const n of [51, 52, 53, 55]) { const x = await verLinha(page, n); ok(!!x && x.porque === antes[n].porque, `F: ${antes[n].nome}: também depois de recarregar`, x); }
    await tocaLinha(page, 52); await espera(300); ok(/^tel:/.test((await ligacoes(page)).pop() || ''), 'F: e pode ligar-se outra vez'); await page.click('#envieiNao'); await espera(500);
    // Quem recebeu a ligação para escolher o dia teve um contacto: não passa a «sem resposta».
    await abrePed(page, 54); const temLig = await page.locator('#sheetBody button', { hasText: 'Enviar ligação' }).count(); if (temLig) { await page.locator('#sheetBody button', { hasText: 'Enviar ligação' }).first().click(); await ateQue(async () => /Ligação para o cliente/.test(ultimas(await dados(54), 1)[0]), 6000); }
    await fecha(page); await hoje(page); await abreTodos(page); ok(!!temLig && /^Já falaste com o cliente/.test((await verLinha(page, 54) || {}).porque), 'F: a ligação para marcar continua a contar como contacto', await verLinha(page, 54));
    semErros(ctx, 'F'); await ctx.close();
    // Onde os lembretes não voltam, «Falei agora» não oferece «Desfazer»; sem ele, oferece.
    await semeia([base(56, 'Falei Agora Fictício', 'espera_cliente', -1, orc(56, -4)), base(57, 'Só O Dia Fictício', 'orcamento_por_fazer', -1), base(58, 'Fatura Do Escritório Fictícia', 'faturado', -1, { dono: 'Escritório Teste', fatura: 'FT TESTE/58', dataFatura: dia(-40), valorFatura: 200, proximaAcao: 'Confirmar o pagamento' })]);
    const Q = await noDia(D, { disp: COMPUTADOR }), qp = Q.page;
    const muda = async (n, acao, falei) => { await abreTodos(qp); await menuLinha(qp, n); await escolhe(qp, 'Mudar o que falta'); await qp.waitForSelector('#mr-acao'); await qp.fill('#mr-acao', acao); if (falei) await qp.check('#mr-falei'); await qp.locator('.pop.mudar button', { hasText: 'Guardar' }).click(); await ateQue(async () => (await dados(n)).proximaAcao === acao, 8000); await espera(400); return aviso(qp); };
    const a56 = await muda(56, 'Mandar outra proposta', true); ok(!/Desfazer/.test(a56) && a56 !== '', 'F: «Mudar» com «Falei agora com o cliente» não promete desfazer: os lembretes não voltavam', a56);
    const a57 = await muda(57, 'Pedir as medidas', false); ok(/Desfazer/.test(a57), 'F: sem isso, «Mudar» continua a poder desfazer-se', a57); await qp.click('#toast button'); ok(await ateQue(async () => (await dados(57)).proximaAcao === 'Fazer e enviar o orçamento', 6000), 'F: e volta ao que estava');
    semErros(Q.ctx, 'F, mudar'); await Q.ctx.close();
    // O técnico lê «Com o escritório» no lugar da ação da cobrança: desfazer gravava isso por cima.
    const T = await noDia(D, { conta: CONTAS.tecnico, rotina: false }), tp = T.page, f0 = await dados(58); await tp.locator('#hjFilaChips button', { hasText: 'Equipa' }).click(); await espera(500);
    await tp.locator('#hjFila .hj-l', { hasText: 'Fatura Do Escritório' }).first().locator('button', { hasText: /^Mudar$/ }).click(); await tp.waitForSelector('#mr-acao'); await espera(300); await tp.locator('.pop.mudar .chips').last().locator('.chip').nth(1).click(); await tp.locator('.pop.mudar button', { hasText: 'Guardar' }).click();
    ok(await ateQue(async () => (await dados(58)).dataProximaAcao !== f0.dataProximaAcao, 6000) && !/Desfazer/.test(await aviso(tp)) && (await dados(58)).proximaAcao === f0.proximaAcao, 'F: ao técnico, «Mudar» não oferece um «Desfazer» que apagava a ação do escritório', [await aviso(tp), f0.proximaAcao, (await dados(58)).proximaAcao]);
    semErros(T.ctx, 'F, técnico'); await T.ctx.close();
  }

  // ---------- G: o WhatsApp ----------
  if (corre('G')) {
    await poeRelogio(`${D} 09:30+00`);
    await semeia([doSite(61, 'Site E Depois Zap Fictício', -2, { contacto: '912 000 161' }), base(62, 'Aceito Fictício', 'espera_cliente', 2, orc(62, -8, { contacto: '912 000 162' })), base(63, 'Com Visita Fictício', 'visita_por_marcar', 0, { contacto: '912 000 163' }), base(64, 'Com Obra Fictício', 'em_execucao', 0, { contacto: '912 000 164', tipo: 'instalacao', dataAceite: dia(-5) }), base(65, 'Sem Nada Marcado Fictício', 'orcamento_por_fazer', 3, { contacto: '912 000 165' })]);
    await bd.sql(`select public.ag_marcar('${ID(63)}', 'visita', array[id], public.ag_hora('${dia(7)}', '10:00'), public.ag_hora('${dia(7)}', '11:00'), 'escritorio', null, null, 'Chefe Teste') from public.tecnicos limit 1; select public.ag_marcar('${ID(64)}', 'instalacao', array[id], public.ag_hora('${dia(9)}', '08:00'), public.ag_hora('${dia(9)}', '17:00'), 'escritorio', null, null, 'Chefe Teste') from public.tecnicos limit 1`);
    const visita = await dados(63), obra = await dados(64); ok(visita.estado === 'visita_marcada' && visita.dataProximaAcao === dia(7) && obra.proximaAcao === 'Instalar e trazer o RI assinado', 'G: (uma visita e uma obra marcadas)', [visita.dataProximaAcao, obra.dataProximaAcao]);
    // O que a entrada do WhatsApp escreve no pedido quando chega uma mensagem (whatsapp.sql).
    const chega = (n, t) => bd.sql(`update public.pedidos set dados = dados || jsonb_build_object('whatsappNovo', jsonb_build_object('em', '${as(D, '09:20')}', 'n', 1, 'id', 'wamid.${n}'), 'contactoCliente', '${as(D, '09:20')}', 'proximaAcao', 'Responder no WhatsApp', 'dataProximaAcao', '${D}',
      'historico', (dados -> 'historico') || jsonb_build_array(jsonb_build_object('em', '${as(D, '09:20')}', 'texto', '${t}', 'por', 'whatsapp'))), versao = versao + 1, atualizado_por = 'whatsapp' where id = '${ID(n)}'`);
    for (const [n, t] of [[61, 'WhatsApp: Já viram o meu pedido?'], [62, 'WhatsApp: Aceito o orçamento'], [63, 'WhatsApp: Pode ser às 11?'], [64, 'WhatsApp: Estacionam no pátio'], [65, 'WhatsApp: Bom dia']]) await chega(n, t);
    const { ctx, page } = await noDia(D, { rotina: false }); await abreTodos(page);
    ok((await lista(page)).linhas.every((x) => /^Escreveu no WhatsApp e espera uma resposta$/.test(x.porque)), 'G: os cinco escreveram', await lista(page));
    // Vista a mensagem, sem ninguém ter respondido.
    for (const n of [61, 62, 65]) { await abreTodos(page); await menuLinha(page, n); await escolhe(page, 'Já vi a mensagem'); await ateLinha(page, n, (x) => !!x && !/espera uma resposta/.test(x.porque)); await espera(300); }
    for (const n of [61, 62, 65]) { const x = await verLinha(page, n); ok(!!x && x.porque === 'Escreveu no WhatsApp: falta responder' && x.bts[0] === 'Responder', `G: ${x ? x.nome : ID(n)}: vista, a linha diz que falta responder`, x); }
    // Vista, numa visita marcada: o dia combinado volta.
    await abreTodos(page); await menuLinha(page, 63); await escolhe(page, 'Já vi a mensagem'); ok(await ateQue(async () => { const x = await dados(63); return x.dataProximaAcao === dia(7) && /^Fazer a visita/.test(x.proximaAcao); }, 6000), 'G: vista a mensagem de quem tem visita marcada, o dia da visita volta', [(await dados(63)).proximaAcao, (await dados(63)).dataProximaAcao]);
    ok(await ateLinha(page, 63, (x) => !x), 'G: e a linha sai até lá', await verLinha(page, 63));
    // Respondida.
    const escreve = async (n) => { await abreTodos(page); await tocaLinha(page, n); await espera(400); await responde(page, 'sim'); await ateQue(async () => await pergunta(page) === '', 8000); await espera(500); };
    await escreve(64); let d = await dados(64); ok(d.proximaAcao === 'Instalar e trazer o RI assinado' && d.dataProximaAcao === dia(9) && !!d.whatsappNovo.visto, 'G: respondida, a obra marcada volta ao dia dela', [d.proximaAcao, d.dataProximaAcao]);
    await escreve(61); ok(await ateLinha(page, 61, (x) => !!x && /^Já falaste com o cliente: falta marcar a visita/.test(x.porque)), 'G: respondido um pedido novo, falta marcar a visita', await verLinha(page, 61));
    await escreve(62); await fecha(page); await hoje(page); ok(await ateLinha(page, 62, (x) => !!x && /^O cliente respondeu: falta decidir o passo seguinte$/.test(x.porque)), 'G: num orçamento, falta decidir: ninguém diz que está «sem resposta»', await verLinha(page, 62));
    await escreve(65); d = await dados(65); ok(d.proximaAcao === 'Fazer e enviar o orçamento' && d.dataProximaAcao === D, 'G: sem nada marcado, volta a ação do passo, para hoje', [d.proximaAcao, d.dataProximaAcao]);
    semErros(ctx, 'G'); await ctx.close();
  }

  // ---------- H: as frases e a ordem ----------
  if (corre('H')) {
    await poeRelogio(`${D} 09:30+00`);
    const ri = (d) => [{ id: 'riA', dataInicio: d, assTec: 'x', concluidaSim: true, linhas: [], materiais: [] }];
    await semeia([base(71, 'Telefonou Fictício', 'novo', 0, { canal: 'telefone', contacto: '210 000 171', proximaAcao: 'Marcar a visita', criado: as(D, '08:00'), ultimoContacto: as(D, '08:00') }), base(72, 'Data Na Ficha Fictícia', 'em_execucao', 0, { tipo: 'instalacao', dataAceite: dia(-4), obra: { dataInstalacao: dia(7) }, ris: ri(dia(-6)) }),
      base(73, 'Obra Hoje Na Ficha Fictícia', 'em_execucao', 0, { tipo: 'instalacao', dataAceite: dia(-4), obra: { dataInstalacao: D } }), base(74, 'Faltava O NIF Fictício', 'por_faturar', 0, { entrouNoEstado: as(D, '09:00'), ris: ri(dia(-12)), folha: { num: 'FO 74', totalDebito: 100, totalCustos: 40, linhas: [] } }),
      base(75, 'Visita Para Vir Fictícia', 'visita_marcada', -1, { dataVisita: dia(5) }), base(76, 'Sem Lembretes Fictício', 'espera_cliente', -5, orc(76, -20, { contactoCliente: as(dia(-6)), entrouNoEstado: as(dia(-20)) }))]);
    await bd.sql(`update public.seguimentos set fechado_em = now(), fecho = 'respondeu', estado = case when estado = 'pendente' then 'cancelado' else estado end where pedido_id = '${ID(76)}'`);
    await bd.sql(`select public.ag_marcar('${ID(75)}', 'visita', array[id], public.ag_hora('${dia(7)}', '10:00'), public.ag_hora('${dia(7)}', '11:00'), 'escritorio', null, null, 'Chefe Teste') from public.tecnicos limit 1; update public.pedidos set dados = dados || '{"dataProximaAcao":"${dia(-1)}"}'::jsonb where id = '${ID(75)}'`);
    let { ctx, page } = await noDia(D, { rotina: false, disp: COMPUTADOR }); await abreTodos(page); let x = await verLinha(page, 72);
    ok(/^Obra marcada para 19 jan: ver se está tudo pronto$/.test((x || {}).porque), 'H: com a data da obra escrita na ficha, a linha diz o dia dela, e não «ver se já acabou»', x);
    x = await verLinha(page, 73); ok(/^Obra marcada para hoje$/.test((x || {}).porque), 'H: e no próprio dia diz que é hoje', x);
    x = await verLinha(page, 74); ok(/^Trabalho feito há 12 dias: falta passar a fatura$/.test((x || {}).porque), 'H: o trabalho feito conta do dia do relatório, não de quando voltou de uma pausa', x);
    x = await verLinha(page, 75); ok(/^Visita marcada para 19 jan$/.test((x || {}).porque), 'H: uma visita que ainda está para vir não está atrasada', x);
    ok(/a próxima é na terça, 19 jan às 10:00/.test((await ecra(page)).texto), 'H: a próxima visita diz-se com o dia do mês, para não parecer que é hoje', (await ecra(page)).texto.slice(0, 160));
    await menuLinha(page, 76); await escolhe(page, 'O cliente já respondeu'); await page.waitForSelector('#sheetBody .ficha-topo'); await fecha(page); await hoje(page); await abreTodos(page);
    ok(await ateLinha(page, 76, (y) => !!y && y.porque === 'O cliente respondeu: falta decidir o passo seguinte'), 'H: o que o cliente acabou de responder não aparece com dias de atraso', await verLinha(page, 76));
    // Quem telefonou, e não atende quando se lhe liga de volta.
    await menuLinha(page, 71); await escolhe(page, /^Ligar/); await espera(300); await responde(page, 'nao'); await ateQue(async () => /Não atendeu/.test(await aviso(page)), 8000); semErros(ctx, 'H'); await ctx.close();
    ({ ctx, page } = await noDia('2027-01-13')); x = await verLinha(page, 71); ok(/^Ligaste e não atendeu/.test((x || {}).porque) && x.bts[0] === 'Ligar', 'H: no dia seguinte a linha lembra que se ligou e ninguém atendeu', x); semErros(ctx, 'H, dia seguinte'); await ctx.close();
    // A ordem: quem espera a primeira resposta há mais tempo à frente, mesmo adiado e com outros do mesmo grupo pelo meio.
    await poeRelogio(`${D} 09:30+00`); const resp = (n, nome, d) => base(n, nome, 'visita_por_marcar', d, { criado: as(dia(-7)), proximaAcao: 'Definir a próxima ação: o cliente respondeu' });
    await semeia([doSite(81, 'Dez Dias Fictício', -10, { dataProximaAcao: D }), doSite(82, 'Oito A Fictício', -8), doSite(83, 'Oito B Fictício', -8), doSite(84, 'Oito C Fictício', -8), resp(85, 'Respondeu Um Fictício', -1), resp(86, 'Respondeu Dois Fictício', -1)]);
    await bd.sql(`update public.pedidos set dados = dados || '{"dataProximaAcao":"${D}"}'::jsonb where id = '${ID(81)}'`);
    ({ ctx, page } = await noDia(D, { rotina: false })); const nomes = (await lista(page)).linhas.map((y) => y.nome.replace(' Fictício', ''));
    ok(nomes[0] === 'Dez Dias' && nomes.slice(1, 4).every((y) => /^Oito/.test(y)) && /^Respondeu/.test(nomes[4]), 'H: quem espera há dez dias é o primeiro', nomes); semErros(ctx, 'H, ordem'); await ctx.close();
  }

  // ---------- I: no telemóvel ----------
  if (corre('I')) {
    const mail = (n, nome) => doSite(n, nome, -n % 7 - 1, { canal: 'email', contacto: `m${n}@exemplo.invalid` });
    const muitos = () => [mail(101, 'Maria Fictícia'), mail(102, 'Ana Fictícia'), mail(103, 'Rui Fictício'), mail(104, 'Eva Fictícia'), base(105, 'Quinto Fictício', 'orcamento_por_fazer', -1), base(106, 'Sexto Fictício', 'orcamento_por_fazer', 0), base(107, 'Sétimo Fictício', 'visita_por_marcar', 0),
      base(120, 'Antigo Orçamento Fictício', 'orcamento_por_fazer', -60, { porConfirmar: true, proximaAcao: 'Enviar orçamento' }), base(121, 'Antigo Dois Fictício', 'visita_por_marcar', -60, { porConfirmar: true })];
    // Um botão alcança-se quando há uma posição da página em que o dedo lhe toca. Devolve os que ficam sempre por baixo da caixa da pergunta ou da barra.
    const tapados = (p, sel) => p.evaluate((s) => { const l = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0), livre = new Set(), fundo = document.documentElement.scrollHeight - innerHeight;
      for (let y = 0; y <= fundo + 20; y += 20) { window.scrollTo(0, y); l.forEach((e) => { const r = e.getBoundingClientRect(), m = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (m && (e === m || e.contains(m))) livre.add(e); }); }
      window.scrollTo(0, 0); return l.filter((e) => !livre.has(e)).map((e) => e.innerText.trim().slice(0, 40)); }, sel);
    for (const [nome, l, a] of [['390x844', 390, 844], ['360x640', 360, 640], ['412x915', 412, 915]]) {
      await poeRelogio(`${D} 09:30+00`); await semeia(muitos()); const { ctx, page } = await noDia(D, { rotina: false, disp: { largura: l, altura: a, tatil: true } });
      for (const q of [101, 102, 103, 104]) {
        await page.evaluate(() => window.scrollTo(0, 0)); await tocaLinha(page, q); await espera(450);
        if (q === 103) continue;
        const t = await tapados(page, '#hsAntBt, #hsOutros, #hjTudoBt, #hsTr button'); await espera(80);
        ok(!t.length, `I: ${nome}: com ${q - 100} ${q === 101 ? 'pergunta' : 'perguntas'} por responder, chega-se a tudo o que está em Hoje`, t);
      }
      // O cartão dos antigos: as respostas são dele, e a pergunta sobre outro cliente espera.
      const antes = await pergunta(page); await page.click('#hsAntBt'); await page.waitForSelector('#antCartao'); await espera(400);
      const cartao = await page.evaluate(() => [...document.querySelectorAll('#antCartao [data-ant]')].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(), m = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top < innerHeight && !(m && (m === e || e.contains(m))); }).map((e) => e.innerText.trim()));
      ok(!cartao.length, `I: ${nome}: as respostas de «Arrumar os antigos» ficam livres`, cartao);
      ok(/O trabalho ainda é para fazer\?/.test(await page.innerText('#antCartao')) && /Ficou por fazer: Enviar orçamento/.test(await page.innerText('#antCartao')), `I: ${nome}: o cartão pergunta pelo trabalho, não pelo orçamento que ficou por enviar`, await page.innerText('#antCartao h4'));
      await page.goBack(); await espera(500); ok(await pergunta(page) === antes && await page.isVisible('#enviei'), `I: ${nome}: fechado o cartão, a pergunta volta`, await pergunta(page));
      semErros(ctx, `I, ${nome}`); await ctx.close();
    }
    // «Ver os outros»: a página não salta, e a sexta linha está logo a seguir à quinta.
    await semeia(Array.from({ length: 12 }, (_, i) => base(130 + i, `Para Hoje ${i + 1} Fictício`, 'orcamento_por_fazer', 0))); const { ctx, page } = await noDia(D, { rotina: false });
    const vis = () => page.evaluate(() => { const rail = document.querySelector('.rail').getBoundingClientRect().top; return { y: Math.round(scrollY), linhas: [...document.querySelectorAll('#hsTr .hj-l')].map((e, i) => [i + 1, e.getBoundingClientRect()]).filter(([, r]) => r.top >= 0 && r.bottom <= rail).map(([i]) => i) }; });
    await page.locator('#hsOutros').scrollIntoViewIfNeeded(); const v0 = await vis(); await page.click('#hsOutros'); await espera(300); const v1 = await vis();
    ok(v1.y === v0.y && v1.linhas.includes(5) && v1.linhas.includes(6), 'I: «Ver os outros» abre-os no mesmo sítio, sem saltar para o fim', [v0, v1]);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'hsOutros', 'I: e o foco continua no botão, para quem usa o teclado');
    // O «voltar» do telemóvel fecha a procura.
    await page.evaluate(() => window.scrollTo(0, 0)); const p0 = await page.evaluate(() => history.length); await page.click('#hjProcurar'); await page.waitForSelector('#procQ', { state: 'visible' }); await page.fill('#procQ', 'Para Hoje 3'); await espera(400); await page.goBack(); await espera(500);
    ok(/#hoje$/.test(page.url()) && !(await page.isVisible('#procura')) && await page.isVisible('#hsTr'), 'I: «voltar» com a procura aberta fecha-a e fica em Hoje', page.url());
    for (let i = 0; i < 2; i++) { await page.click('#hjProcurar'); await espera(250); await page.click('#procFechar'); await espera(400); }
    ok(await page.evaluate(() => history.length) <= p0 + 1 && /#hoje$/.test(page.url()), 'I: abrir e fechar não deixa passos a mais no «voltar»', [p0, await page.evaluate(() => history.length)]);
    await page.click('#hjProcurar'); await page.fill('#procQ', 'Para Hoje 3'); await espera(500); await page.locator('#procRes button').first().click(); await page.waitForSelector('#sheetBody .ficha-topo'); await espera(300); await page.goBack(); await espera(500);
    ok(!(await page.isVisible('#sheetWrap')) && /#hoje$/.test(page.url()), 'I: e a partir de um resultado, «voltar» fecha o pedido', page.url());
    // E com um pedido novo a meio, pergunta antes de o deitar fora, em vez de sair do registo.
    page.avisos.length = 0; await page.locator('#railNovo, #btnNovoTop, #btnNovoTab').locator('visible=true').first().click(); await page.waitForSelector('#d-cliente', { state: 'visible' }); await page.fill('#d-cliente', 'A Meio Fictício'); await espera(200); page.recusa = true; await page.goBack(); await espera(500);
    ok(page.avisos.length === 1 && /por guardar/.test(page.avisos[0]) && await page.inputValue('#d-cliente') === 'A Meio Fictício', 'I: «voltar» com um pedido novo a meio pergunta, e «Cancelar» deixa tudo escrito', page.avisos);
    page.recusa = false; await page.goBack(); await espera(500); ok(page.avisos.length === 2 && !(await page.isVisible('#sheetWrap')) && /#hoje$/.test(page.url()), 'I: com «OK», fecha-o e fica em Hoje', [page.avisos.length, page.url()]);
    await page.locator('#railNovo, #btnNovoTop, #btnNovoTab').locator('visible=true').first().click(); await page.waitForSelector('#d-cliente', { state: 'visible' }); await page.goBack(); await espera(400); ok(page.avisos.length === 2 && !(await page.isVisible('#sheetWrap')) && /#hoje$/.test(page.url()), 'I: sem nada escrito, fecha logo', page.url());
    semErros(ctx, 'I'); await ctx.close();
  }

  // ---------- J: o endereço guardado ----------
  if (corre('J')) {
    // Com o relógio verdadeiro: o parado troca o «performance» do browser, e é nele que a página lê se foi aberta ou recarregada.
    await soltaRelogio(); await semeia([base(141, 'Um Fictício', 'orcamento_por_fazer', 0)]);
    const guardado = async (conta, resto, completo) => {
      const ctx = await aparelho({ ...TELEFONE, antes: completo ? () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } : undefined });
      const page = await ctx.newPage(); page.setDefaultTimeout(9000); const url = `${BASE}/registo/${resto}`; await page.goto(url); await entra(page, conta); await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome); await espera(500);
      const vista = () => page.evaluate(() => [...document.querySelectorAll('main > section, [id^="v-"]')].filter((e) => /^v-/.test(e.id) && e.getClientRects().length).map((e) => e.id)[0]);
      return { ctx, page, vista, outraVez: async (u = url) => { await page.goto('about:blank'); await page.goto(u); await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome); await espera(500); return vista(); }, recarrega: async () => { await page.reload(); await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome); await espera(500); return vista(); } };
    };
    // Um aparelho que ainda só abriu a versão de antes: sem a marca, e com o endereço que ela deixou.
    const A = await guardado(CONTAS.chefe, '#agenda');
    ok(await A.vista() === 'v-hoje', 'J: o endereço que a versão de antes deixou («#agenda») abre em Hoje', await A.vista());
    ok(await A.outraVez() === 'v-hoje' && await A.outraVez() === 'v-hoje', 'J: e o atalho guardado também, sempre que se abre');
    await A.page.evaluate(() => { localStorage.removeItem('registo-hoje-visto'); }); await A.page.click('#rail-agenda'); await espera(300);
    ok(await A.recarrega() === 'v-hoje', 'J: o separador que ficou aberto, ao recarregar para a versão nova, passa a Hoje');
    await A.page.click('#rail-agenda'); await espera(300); ok(await A.recarrega() === 'v-agenda', 'J: daí em diante, recarregar na Agenda fica na Agenda');
    ok(await A.outraVez(`${BASE}/registo/#gerir`) === 'v-gerir', 'J: um endereço com outra vista abre nela'); semErros(A.ctx, 'J'); await A.ctx.close();
    const C = await guardado(CONTAS.chefe, '#agenda', true); ok(await C.vista() === 'v-agenda', 'J: com o ecrã completo, «#agenda» é a Agenda', await C.vista()); await C.ctx.close();
    const T = await guardado(CONTAS.tecnico, '#agenda'); ok(await T.vista() === 'v-agenda', 'J: e para o técnico, que a escolheu, também', await T.vista()); await T.ctx.close();
  }

  // ---------- K: a agenda ----------
  if (corre('K')) {
    const obra = (n, nome, extra) => base(n, nome, 'visita_por_marcar', 0, { tipo: 'instalacao', unidades: 3, num: `ORC0${n}_${ANO}`, seq: n, ano: Number(ANO), valor: 4200, dataEnvio: dia(-6), dataAceite: dia(-1), ...extra });
    const marcs = (n) => bd.json(`select tipo, (inicio at time zone 'Europe/Lisbon')::date::text as i, (fim at time zone 'Europe/Lisbon')::date::text as f from public.marcacoes where pedido_id = '${ID(n)}' and estado <> 'cancelada'`);
    for (const [nome, disp] of [['telemóvel', TELEFONE], ['computador', COMPUTADOR]]) {
      await poeRelogio(`${D} 09:30+00`); await semeia([obra(151, 'Três Aparelhos Fictício'), obra(152, 'Outra Visita Fictícia', { proximaAcao: 'Marcar outra visita: falta ver a cobertura' }), obra(153, 'Reparação Aceite Fictícia', { tipo: 'reparacao', unidades: 1 })]); await bd.sql('delete from public.marcacoes');
      const { ctx, page } = await noDia(D, { rotina: false, disp });
      ok(/^Obra aceite: falta marcar o dia/.test((await verLinha(page, 151) || {}).porque), `K: ${nome}: a linha diz que é uma obra`, await verLinha(page, 151)); await tocaLinha(page, 151);
      if (nome === 'telemóvel') { await page.waitForSelector('#sheetWrap .bloco-agenda .ag-acao button'); await espera(400); ok(/Instalação/.test(await page.innerText('#sheetWrap .bloco-agenda')), 'K: telemóvel: propõe os dias da instalação', (await page.innerText('#sheetWrap .bloco-agenda')).slice(0, 160)); await page.locator('#sheetWrap .bloco-agenda .ag-acao button').first().click(); }
      else { await page.waitForSelector('#agEscolha:not([hidden])'); ok(await ateQue(async () => /Instalação/.test(await page.innerText('#agEscolha')) && (await page.$$('#agSemana .ag-vaga.sug')).length > 0, 8000), 'K: computador: a agenda propõe a instalação, com dias sugeridos', await page.innerText('#agEscolha')); await page.locator('#agSemana .ag-vaga.sug').first().click(); await page.waitForSelector('#agc-ok'); await espera(200); await page.click('#agc-ok'); }
      ok(await ateQue(async () => (await marcs(151)).length === 1, 9000), `K: ${nome}: um toque marca`); const m = (await marcs(151))[0], d = await dados(151);
      ok(m.tipo === 'instalacao' && m.f > m.i && d.estado === 'em_execucao' && d.obra.dataInstalacao === m.i, `K: ${nome}: a obra de três aparelhos fica com os dias dela, e não com uma hora`, [m, d.estado, d.obra]); await fecha(page); await hoje(page);
      if (nome === 'telemóvel') {
        await tocaLinha(page, 153); await page.waitForSelector('#sheetWrap .bloco-agenda .ag-acao button'); await espera(300);
        ok((await dados(153)).estado === 'visita_por_marcar' && !/Instalação/.test(await page.innerText('#sheetWrap .bloco-agenda .ag-acao')), 'K: uma reparação aceite continua a marcar-se em horas', (await dados(153)).estado); await fecha(page); await hoje(page);
        await tocaLinha(page, 152); await espera(900); ok((await dados(152)).estado === 'visita_por_marcar', 'K: e uma visita que alguém pediu por escrito não passa a obra', (await dados(152)).estado);
      }
      semErros(ctx, `K, ${nome}`); await ctx.close();
    }
    // Uma lista comprida: ao marcar, a agenda abre no cimo, com as vagas à vista; e a semana escolhida com as setas não foge.
    await semeia(Array.from({ length: 18 }, (_, i) => base(160 + i, `Fila ${i + 1} Fictício`, i % 2 ? 'visita_por_marcar' : 'orcamento_por_fazer', -1 - i))); await bd.sql('delete from public.marcacoes');
    const { ctx, page } = await noDia(D, { rotina: false, disp: COMPUTADOR }); await abreTodos(page); const ult = page.locator('#hsTr .hj-l button.btn', { hasText: /^Marcar$/ }).last(); await ult.scrollIntoViewIfNeeded(); await espera(150); await ult.click(); await page.waitForSelector('#agEscolha:not([hidden])');
    ok(await ateQue(async () => await page.evaluate(() => { const v = [...document.querySelectorAll('#agSemana .ag-vaga.sug')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 60 && r.top < innerHeight; }); const f = document.getElementById('agEscolha').getBoundingClientRect(); return v.length > 0 && f.top >= 0 && f.top < innerHeight; }), 8000), 'K: «Marcar» no fundo de uma lista comprida mostra logo a agenda e as vagas', await page.evaluate(() => scrollY));
    await page.keyboard.press('Escape'); await espera(200); await page.evaluate(() => { location.hash = '#hoje'; }); await espera(400); let demora = 1300; await page.route(/rpc\/agenda_sugerir/, async (r) => { await espera(demora); return r.fallback(); });
    // Sexta-feira ao fim do dia: as sugeridas são da semana seguinte, e a página salta para lá sozinha, uma vez.
    await abreTodos(page); await page.locator('#hsTr .hj-l button.btn', { hasText: /^Marcar$/ }).first().click(); await page.waitForSelector('#agEscolha:not([hidden])'); await espera(300); await page.click('#agNext'); await espera(200); await page.click('#agNext'); await espera(200);
    const sem = () => page.innerText('#agSemTxt'), escolhida = await sem(); await espera(demora * 2 + 900); ok(await sem() === escolhida, 'K: a semana escolhida com as setas fica, mesmo quando as sugestões chegam depois', [escolhida, await sem()]);
    demora = 0; semErros(ctx, 'K, lista comprida'); await ctx.close();
    await poeRelogio('2027-01-15 16:50+00'); const S = await entrar(CONTAS.chefe, COMPUTADOR, false, { quando: '2027-01-15T16:50:00.000Z' }); await S.page.route(/rpc\/agenda_sugerir/, async (r) => { await espera(1300); return r.fallback(); }); await abreTodos(S.page); await S.page.locator('#hsTr .hj-l button.btn', { hasText: /^Marcar$/ }).first().click(); await S.page.waitForSelector('#agEscolha:not([hidden])');
    ok(await ateQue(async () => /18 a 22 de janeiro/.test(await S.page.innerText('#agSemTxt')) && (await S.page.$$('#agSemana .ag-vaga.sug')).length > 0, 9000), 'K: à sexta-feira ao fim do dia, continua a abrir na semana que tem vagas', await S.page.innerText('#agSemTxt'));
    await S.page.click('#agNext'); await espera(150); await S.page.click('#agNext'); await espera(3400); ok(/1 a 5 de fevereiro/.test(await S.page.innerText('#agSemTxt')), 'K: e daí para a frente anda-se com as setas sem ela fugir', await S.page.innerText('#agSemTxt')); semErros(S.ctx, 'K, sexta'); await S.ctx.close();
    // Leads, no telemóvel: as horas livres na ficha.
    await poeRelogio(`${D} 09:30+00`); const L = await noDia(D, { rotina: false, hash: '#leads' }), lp = L.page; await lp.evaluate(() => { location.hash = '#leads'; }); await espera(500); await lp.locator('#ldLista .ld-b button.btn', { hasText: 'Marcar visita' }).first().click();
    ok(await lp.waitForSelector('#sheetWrap .bloco-agenda .ag-acao button', { timeout: 7000 }).then(() => true, () => false), 'K: em Leads, no telemóvel, «Marcar visita» mostra as horas livres'); semErros(L.ctx, 'K, leads'); await L.ctx.close();
  }

  // ---------- L: o cliente, o técnico e o que está escrito ao lado ----------
  if (corre('L')) {
    await poeRelogio(`${D} 09:30+00`);
    await semeia([base(201, 'Ana Escrita Fictícia', 'espera_cliente', -1, orc(201, -4, { contacto: '912 000 201', valor: 1100 })), base(202, 'Sem Valor Fictício', 'espera_cliente', -1, orc(202, -4, { contacto: '210 000 202', canal: 'telefone', valor: null }))]);
    let { ctx, page } = await noDia(D, { conta: CONTAS.escritorio, disp: COMPUTADOR }); await page.evaluate(() => { location.hash = '#seguimentos'; }); await espera(700);
    const cartao = (nome) => page.locator('#sgHoje .sg', { hasText: nome }).first(), escreveu = 'Olá Ana, conseguimos fazer por 1 100,00 € (+ IVA). Pode confirmar?';
    await cartao('Ana Escrita').locator('.mais-b').click(); await espera(300); await page.locator('.pop [role=menuitem]', { hasText: 'Editar o texto' }).click(); await page.waitForSelector('#sg-texto'); await page.fill('#sg-texto', escreveu); await page.locator('.sg-ed button', { hasText: 'Guardar' }).click(); await page.waitForSelector('#sg-texto', { state: 'detached' }); await espera(500); await ligacoes(page);
    await cartao('Ana Escrita').locator('button.btn', { hasText: /^Enviar/ }).click(); await espera(300); const saiu = decodeURIComponent(((await ligacoes(page))[0] || '').split('text=')[1] || '');
    ok(saiu === escreveu, 'L: um preço escrito com «(+ IVA)» chega ao cliente como se escreveu', saiu);
    const guiao = (await cartao('Sem Valor').innerText()).replace(/\s+/g, ' '); ok(/Perguntar se viu o orçamento/.test(guiao) && !/\( ?\+ IVA\)/.test(guiao), 'L: e o guião da chamada de um orçamento sem valor não mostra «( + IVA)»', guiao);
    // Sair com uma chamada por responder.
    await page.click('#envieiNao'); await espera(500); await page.evaluate(() => { location.hash = '#hoje'; }); await espera(400); await tocaLinha(page, 202); await espera(400); page.avisos.length = 0;
    await page.evaluate(() => { window.__confirm = []; window.confirm = (t) => { window.__confirm.push(t); return false; }; document.getElementById('btnSair').click(); }); await espera(300);
    ok(/Há 1 pergunta por responder \(se a mensagem foi enviada, ou se falaste com o cliente\)/.test((await page.evaluate(() => window.__confirm)).join()), 'L: «Sair» com uma chamada por responder não fala de mensagens', await page.evaluate(() => window.__confirm)); semErros(ctx, 'L'); await ctx.close();

    // No tablet deitado, com um passo a meio no pedido do lado: mexer noutro não toca no que está escrito.
    await semeia([base(211, 'Do Escritório Fictício', 'orcamento_por_fazer', -3), base(212, 'Restaurante Fictício', 'visita_por_marcar', -2), base(213, 'Oficina Fictícia', 'visita_por_marcar', -4, { whatsappNovo: { em: as(D, '08:00'), texto: 'Bom dia' } })]);
    ({ ctx, page } = await noDia(D, { rotina: false, disp: TABLET })); await abrePed(page, 211); await page.click('#btnPrincipal'); await page.waitForSelector('#t-num'); await espera(300); await page.fill('#t-num', `ORC0321_${ANO}`); await page.fill('#t-valor', '1850,00');
    const escrito = async () => ((await page.locator('#t-num').count()) ? `${await page.inputValue('#t-num')} ${await page.inputValue('#t-valor')}` : 'fechou-se'), certo = `ORC0321_${ANO} 1850,00`;
    await menuLinha(page, 212); await escolhe(page, 'Passar para '); await ateQue(async () => /Desfazer/.test(await aviso(page)), 8000); await espera(300); await page.click('#toast button'); await ateQue(async () => ultimas(await dados(212), 1)[0].startsWith('Desfeito'), 6000); await espera(400);
    ok(await escrito() === certo, 'L: «Desfazer» noutro pedido não fecha o formulário do lado', await escrito());
    await menuLinha(page, 213); await escolhe(page, 'Já vi a mensagem'); await ateQue(async () => !!((await dados(213)).whatsappNovo || {}).visto, 6000); await espera(400); ok(await escrito() === certo, 'L: «Já vi a mensagem» também não', await escrito());
    semErros(ctx, 'L, ao lado'); await ctx.close();

    // O técnico fecha a visita com «Falta material ou peça»: encomendar é para hoje.
    await poeRelogio(`${D} 09:30+00`); await semeia([base(221, 'Falta Peça Fictício', 'visita_por_marcar', 0), base(222, 'Outro De Hoje Fictício', 'orcamento_por_fazer', 0)]);
    await bd.sql(`select public.ag_marcar('${ID(221)}', 'reparacao', array[id], public.ag_hora('${D}', '09:00'), public.ag_hora('${D}', '10:30'), 'escritorio', null, null, 'Chefe Teste') from public.tecnicos limit 1`);
    await poeRelogio(`${D} 13:00+00`); const T = await entrar(CONTAS.tecnico, TELEFONE, false, { quando: as(D, '13:00') }), tp = T.page; await abrePed(tp, 221); await passoDe(tp, 'Fechar o trabalho'); await tp.waitForSelector('#fcForm'); await espera(400);
    if (await tp.isVisible('#fc-feito')) await tp.fill('#fc-feito', 'Diagnóstico feito, falta a peça'); await tp.check('input[name="fc-estado"][value="falta"]'); await espera(200); await tp.fill('#fc-falta', 'compressor');
    await tp.locator('#t-ok, #fcForm .t-cab .btn:not(.btn-ghost), #sheetBody .t-cab .btn:not(.btn-ghost)').locator('visible=true').first().click();
    ok(await ateQue(async () => (await dados(221)).estado === 'espera_fornecedor', 9000), 'L: o técnico fecha a visita com «Falta material ou peça»', (await dados(221)).estado); semErros(T.ctx, 'L, técnico'); await T.ctx.close();
    ({ ctx, page } = await entrar(CONTAS.escritorio, TELEFONE, false, { quando: as(D, '14:00') })); const pc = await verLinha(page, 221); ok(/^Encomendar ou pedir ao fornecedor: compressor/.test((pc || {}).porque) && !pc.depois && pc.bts[0] === 'Já pedi', 'L: no mesmo dia, o escritório tem na lista a peça por encomendar, com «Já pedi»', pc);
    await tocaLinha(page, 221); await page.waitForSelector('#t-data', { state: 'attached' }); ok(/fornecedor/i.test(await page.innerText('#sheetBody')), 'L: que pede o dia de voltar a perguntar'); semErros(ctx, 'L, peça'); await ctx.close();
    ok(!TRAV.test(JSON.stringify(await bd.json('select dados from public.pedidos'))), 'L: nenhum texto gravado leva travessões');
  }

  await soltaRelogio();
  await fim();
} catch (e) { await soltaRelogio().catch(() => {}); await rebentou(e); }
