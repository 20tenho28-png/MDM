/* Registo: Hoje no modo simples, quando as coisas se cruzam (31/12/2026): alguém decide enquanto se está ao telefone, o motor fecha um pedido com a pergunta por
   responder, a rede cai a meio, um colega responde primeiro, ou carrega-se em «voltar» a meio de escrever. Postgres local com os SQL de produção e dados
   inventados (website/tests/registo/), stub do Supabase, Chromium. É a segunda revisão independente do ecrã novo: cada caso daqui é um defeito que três
   revisores e três verificadores reproduziram, com os passos que uma pessoa faz. O relógio da base e o do aparelho estão parados em 12 de janeiro de 2027.
   - A: quem respondeu «Sim, falei» nunca perde o pedido por falta de resposta: com «Fica por marcar» pelo meio, com um colega a dizer «Não atendeu» na mesma
     chamada, com a pergunta por responder no dia do fecho, e com o contacto registado sem rede.
   - B: o dia que alguém escolhe vale, antes e depois de se responder à pergunta, e também o do colega; e os avisos não prometem um dia que não vai ser.
   - C: escrever ao cliente não é ele ter respondido: os lembretes e o dia do fecho ficam.
   - D: numa fatura, falar com o cliente não pára a cobrança.
   - E: a rede e os outros ecrãs: ninguém entra em conflito consigo próprio, e a pergunta já respondida não volta.
   - F: «Desfazer» desfaz só o que a resposta escreveu, e um envio desfeito não conta como contacto.
   - G: o «voltar» do telemóvel com um orçamento, a procura, a ficha de um cliente ou um contrato abertos; e responder não deita fora um formulário a meio.
   - H: marcar a obra: a que já teve um primeiro dia, a que tem uma ação escrita à mão, e a visita que alguém pediu; e o pedido novo no telemóvel.
   - I: (terceira revisão) responder na manhã do prazo, responder duas vezes com a rede a falhar, o dia escolhido com um texto igual aos do sistema, a fatura
     quase a passar a urgente, e a resposta com notas por guardar na ficha.
   - J: (terceira revisão) o trabalho aceite, a peça que chegou e o que o técnico pede ficam na lista desde o próprio dia; o recado escrito vê-se; a obra de
     vários dias não se atrasa antes do último; nada se perde sem pergunta ao sair de uma ficha; e «Sair» não deixa nada para a conta seguinte.
   Uso: node website/tests/registo-hoje-decisoes.mjs [A B ...] (ou website/tests/registo/correr.sh). */
import { prepara, ok, fim, rebentou, espera, ateQue, bd, stub, CONTAS, ANO, entra } from './registo/comum.mjs';
import { TELEFONE, TABLET, COMPUTADOR, TRAV, ID, pedido, semeia, junta, ligacoes, poeRelogio, soltaRelogio, manha, lista, tocaLinha, menuLinha, escolhe, abreTodos, fecha, hoje, aviso, semErros, verLinha, ateLinha,
  D, dia, as, base, dados, segs, ultimas, noDia, outroDia, passaDias, pergunta, responde, relê, doSite, orc, abrePed, passoDe, muda } from './registo/hoje.mjs';

const PARTES = process.argv.slice(2).filter((x) => /^[A-J]$/.test(x));
const corre = (l) => !PARTES.length || PARTES.includes(l);
const resto = (p) => ateQue(async () => await pergunta(p) === '', 9000); // a pergunta respondida saiu do ecrã
const sqlDe = (n, campos, nota = null) => bd.sql(`update public.pedidos set dados = dados || '${JSON.stringify(campos).replace(/'/g, "''")}'::jsonb${nota ? ` || jsonb_build_object('historico', (dados -> 'historico') || jsonb_build_array(jsonb_build_object('em', '${as(D)}', 'texto', '${nota}', 'por', 'Escritório Teste')))` : ''}, versao = versao + 1, atualizado_por = 'Escritório Teste' where id = '${ID(n)}'`);
const parouTudo = async (n) => { const l = await segs(n); return l.length > 0 && l.filter((x) => x.c === 1).every((x) => x.fechado); };
const novoPedido = async (p) => { await p.locator('#railNovo, #btnNovoTop, #btnNovoTab').locator('visible=true').first().click(); await p.waitForSelector('#d-cliente', { state: 'visible' }); await espera(300); };

try {
  await prepara('registo-hoje-decisoes');

  // ---------- A: «Sim, falei» salva sempre o pedido ----------
  if (corre('A')) {
    // Quatro chamadas (ou quatro emails) sem resposta, pela rotina das 07:00 e pelas funções da base: fecham-se a 13 de janeiro, e hoje é a véspera.
    await poeRelogio('2026-12-31 09:00+00');
    await semeia([doSite(1, 'Fica Por Marcar Fictício', -12), doSite(3, 'Esqueceu Fictício', -12), doSite(4, 'Sem Rede Fictício', -12), doSite(6, 'Fica Fechado Fictício', -12), base(9, 'Outro Qualquer Fictício', 'orcamento_por_fazer', 0)]);
    await passaDias('2026-12-31', '2027-01-06', 'nao_atendeu');
    // Estes dois entraram uma semana depois: hoje é o dia da última chamada, e o dono e a secretária têm os dois a mesma linha.
    await poeRelogio('2027-01-07 09:00+00'); await junta([doSite(2, 'Ocupado Um Fictício', -5), doSite(7, 'Ocupado Dois Fictício', -5)]); await passaDias('2027-01-07', '2027-01-11', 'nao_atendeu', [2, 7]);
    const { ctx, page } = await noDia(D); await abreTodos(page);
    for (const n of [1, 3, 4, 6]) ok(/^Pedido novo do site: ligaste e não atendeu.*fecha-se sozinho amanhã/.test((await verLinha(page, n) || {}).porque), `A: (o ${n} fecha-se amanhã)`, await verLinha(page, n));

    // Liga-se, abre-se a ficha durante a chamada e toca-se em «Fica por marcar»; só depois se responde.
    await tocaLinha(page, 1); await espera(400); await abrePed(page, 1); await passoDe(page, 'Fica por marcar'); await ateQue(async () => (await dados(1)).estado === 'visita_por_marcar', 7000); const f1 = await dados(1); await espera(600);
    await responde(page, 'sim'); ok(await ateQue(async () => !!(await dados(1)).contactoCliente, 8000), 'A: com «Fica por marcar» antes da resposta, «Sim, falei» fica registado');
    let d = await dados(1); ok(await ateQue(() => parouTudo(1), 4000) && d.proximaAcao === f1.proximaAcao && d.dataProximaAcao === f1.dataProximaAcao, 'A: os lembretes param, e a ação e o dia que se deram ficam', [await segs(1), d.proximaAcao, d.dataProximaAcao]); await fecha(page); await hoje(page);

    // Os dois ligam ao mesmo tempo. A ela dá ocupado e responde «Não atendeu»; ele está a falar com o cliente.
    const S = await noDia(D, { rotina: false, conta: CONTAS.escritorio, disp: COMPUTADOR }), sp = S.page; await abreTodos(page); await abreTodos(sp);
    const naoAtendeu = (n) => ateQue(async () => (await segs(n)).every((x) => x.r === 'nao_atendeu'), 8000);
    await tocaLinha(page, 2); await tocaLinha(sp, 2); await espera(300); await responde(sp, 'nao'); await naoAtendeu(2); await responde(page, 'sim');
    ok(await ateQue(async () => !!(await dados(2)).contactoCliente && (await dados(2)).proximaAcao === 'Marcar a visita', 9000) && await parouTudo(2), 'A: um colega disse «Não atendeu» na mesma chamada, e «Sim, falei» pára os lembretes na mesma', [(await dados(2)).proximaAcao, await segs(2)]);
    ok(await resto(page) && /Falta marcar a visita/.test(await aviso(page)), 'A: e o aviso diz o que falta', await aviso(page)); await espera(500);
    // O mesmo, mas a página dele volta a ler antes de ele responder (a chamada durou): a pergunta fica.
    await tocaLinha(page, 7); await tocaLinha(sp, 7); await espera(300); await poeRelogio(`${D} 09:20+00`); await responde(sp, 'nao'); await naoAtendeu(7); await poeRelogio(`${D} 09:30+00`);
    await page.evaluate(() => { window.__sumiu = 0; window.__vigia = setInterval(() => { const c = document.getElementById('enviei'); if (c.hidden || !/Ocupado Dois Fictício/.test(c.textContent)) window.__sumiu++; }, 10); }); await relê(page);
    ok(await ateQue(async () => /^Falaste com Ocupado Dois Fictício \(210 000 107\)\? Ainda não ?Sim, falei$/.test(await pergunta(page)), 8000), 'A: quem está ao telefone continua com a pergunta no ecrã depois de a página reler', await pergunta(page));
    const sumiu = await page.evaluate(() => { clearInterval(window.__vigia); return window.__sumiu; }); ok(sumiu === 0, 'A: e ela nunca saiu do ecrã pelo meio', sumiu);
    await responde(page, 'sim'); ok(await ateQue(async () => (await dados(7)).proximaAcao === 'Marcar a visita', 9000) && await parouTudo(7), 'A: e a resposta vale', [(await dados(7)).proximaAcao, await segs(7)]); await espera(500);
    semErros(S.ctx, 'A, secretária'); await S.ctx.close();

    // Na véspera, fala-se com um cliente e guarda-se o telemóvel sem responder; com outros dois fala-se sem rede.
    await tocaLinha(page, 3); await espera(500); ok(/Falaste com Esqueceu Fictício/.test(await pergunta(page)), 'A: (a pergunta fica por responder)', await pergunta(page));
    await ctx.setOffline(true); await espera(300); for (const n of [4, 6]) { await menuLinha(page, n); await escolhe(page, 'Já falei com o cliente'); await ateLinha(page, n, (x) => /^Já falaste com o cliente/.test((x || {}).porque)); await espera(300); }
    ok(/Sem rede: fica guardado neste aparelho/.test(await aviso(page)), 'A: (o contacto fica guardado no aparelho)', await aviso(page)); await page.goto('about:blank');
    await manha('2027-01-13'); const est = {}; for (const n of [1, 2, 3, 4, 6, 7]) est[n] = (await dados(n)).estado;
    ok(est[1] === 'visita_por_marcar', 'A: na manhã em que se fechava, o pedido com quem se falou continua aberto', est); ok(est[3] === 'perdido' && est[4] === 'perdido' && est[6] === 'perdido', 'A: (o motor fechou os três de que ainda não sabia nada)', est);
    await ctx.setOffline(false); await outroDia(ctx, page, '2027-01-13'); await espera(1500); const q = await pergunta(page);
    ok(/Sem Rede Fictício: o pedido fechou-se sozinho, por falta de resposta, antes de chegar o contacto que registaste sem rede\. Reabrir\?/.test(q) && /Fica Fechado Fictício: o pedido fechou-se sozinho/.test(q), 'A: ao enviar o que se fez sem rede, diz-se que o pedido se tinha fechado e pergunta-se se é para reabrir', q);
    ok(/Falaste com Esqueceu Fictício/.test(q), 'A: e a chamada por responder continua a perguntar, mesmo com o pedido já fechado', q);
    const qual = (nome, sim) => page.locator('#enviei .enviei-l', { hasText: nome }).locator('button', { hasText: sim }).first(), responder = async (nome, bt) => { const cima = (await page.innerText('#envieiTxt')).includes(nome); await page.waitForFunction(() => !document.getElementById('envieiSim').disabled); await espera(450); if (cima) await page.locator('#envieiSim, #envieiNao').filter({ hasText: bt }).click(); else await qual(nome, bt).click(); await ateQue(async () => !(await pergunta(page)).includes(nome), 9000); await espera(500); };
    await responder('Sem Rede Fictício', 'Reabrir'); await responder('Fica Fechado Fictício', 'Fica fechado'); await responder('Esqueceu Fictício', 'Sim, falei');
    for (const [n, nome] of [[4, 'o que se registou sem rede'], [3, 'a chamada por responder']]) { d = await dados(n); ok(d.estado === 'novo' && d.proximaAcao === 'Marcar a visita' && d.dataProximaAcao === '2027-01-13' && !!d.contactoCliente && (await segs(n)).every((x) => x.fechado), `A: ${nome}: reaberto, com a visita por marcar e sem lembretes a correr`, [d.estado, d.proximaAcao, await segs(n)]); }
    ok((await dados(6)).estado === 'perdido' && await pergunta(page) === '', 'A: «Fica fechado» deixa-o como estava', (await dados(6)).estado);
    await abreTodos(page); ok((await Promise.all([3, 4].map((n) => verLinha(page, n)))).every((x) => /^Já falaste com o cliente: falta marcar a visita/.test((x || {}).porque)) && !(await verLinha(page, 6)), 'A: e a lista di-lo', await lista(page));
    semErros(ctx, 'A'); await ctx.close();
    for (const x of ['2027-01-14', '2027-01-15', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21']) await manha(x);
    const fins = {}; for (const n of [1, 2, 3, 4, 7]) fins[n] = (await dados(n)).estado; ok(Object.values(fins).every((x) => x === 'novo' || x === 'visita_por_marcar'), 'A: uma semana depois, nenhum dos que falaram com o cliente se fechou', fins);
  }

  // ---------- B: o dia que alguém escolhe vale ----------
  if (corre('B')) {
    // A última chamada foi ontem e ninguém atendeu: o pedido só espera pelo fecho, a 18 de janeiro. Quer-se tentar outra vez no dia 14, e muda-se só o dia.
    await poeRelogio('2027-01-04 09:00+00'); await semeia([doSite(11, 'Tenta Outra Vez Fictício', -8), doSite(12, 'Pela Ficha Fictício', -8), base(9, 'Outro Qualquer Fictício', 'orcamento_por_fazer', 0)]);
    await passaDias('2027-01-04', '2027-01-11', 'nao_atendeu'); const fecho = (await bd.json(`select devido::text as d from public.v_seg_proximo where pedido_id = '${ID(11)}' and tipo = 'perdido'`))[0].d; ok(fecho === '2027-01-18', 'B: (sem resposta, fecha-se a 18 de janeiro)', fecho);
    let { ctx, page } = await noDia(D); const m = await muda(page, 11, { data: '2027-01-14' });
    ok(/^Aguardar resposta; sem resposta fica perdido a 18\/01$/.test(m.antes) && /: fica para 14 jan(Desfazer)?$/.test(m.aviso.replace(/\s+Desfazer/, 'Desfazer')), 'B: num pedido que só espera pelo fecho, «Mudar» só o dia aceita-o', m);
    await abrePed(page, 12); await passoDe(page, 'Mudar a próxima ação'); await page.waitForSelector('#t-data', { state: 'attached' }); await espera(300); await page.evaluate(() => { const e = document.getElementById('t-data'); e.value = '2027-01-14'; e._atualiza?.(); e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.locator('#sheet button', { hasText: /^(Confirmar|Guardar)$/ }).locator('visible=true').first().click(); await ateQue(async () => (await dados(12)).dataProximaAcao === '2027-01-14', 7000); semErros(ctx, 'B, mudar o dia'); await ctx.close();
    await manha('2027-01-13'); ({ ctx, page } = await noDia('2027-01-14')); await abreTodos(page);
    for (const [n, onde] of [[11, 'mudado em Hoje'], [12, 'mudado na ficha']]) { const x = await verLinha(page, n); ok(!!x && !x.depois && /ligaste e não atendeu/i.test(x.porque) && x.bts[0] === 'Ligar', `B: ${onde}: nesse dia está na lista, com «Ligar»`, [x, (await dados(n)).proximaAcao, (await dados(n)).dataProximaAcao]); }
    semErros(ctx, 'B, no dia'); await ctx.close(); await manha('2027-01-15'); await manha('2027-01-18'); ok((await dados(11)).estado === 'perdido', 'B: e o fecho continua no dia dele', (await dados(11)).estado);

    // Liga-se, o cliente diz «ligue-me dia 25», escolhe-se o dia, e só depois se responde à pergunta que ficou no fundo.
    await poeRelogio('2027-01-11 09:30+00');
    await semeia([doSite(13, 'Site Fictício', -1), base(14, 'Por Marcar Fictício', 'visita_por_marcar', 0), base(15, 'Orçamento Fictício', 'espera_cliente', 0, orc(15, -4, { canal: 'telefone', contacto: '210 000 115' })), doSite(17, 'Site Com Texto Fictício', -1),
      base(16, 'Fatura Fictícia', 'faturado', 0, { canal: 'telefone', contacto: '210 000 116', fatura: 'FT TESTE/16', dataFatura: dia(-33), valorFatura: 100, proximaAcao: 'Confirmar o pagamento' }), doSite(18, 'Colega No Site Fictício', -1), base(19, 'Colega No Orçamento Fictício', 'espera_cliente', 0, orc(19, -4, { canal: 'telefone', contacto: '210 000 119' }))]);
    ({ ctx, page } = await noDia(D)); await abreTodos(page); const vinte5 = '2027-01-25', texto = 'Ligar outra vez, só pode depois das férias';
    for (const [n, nome, acao] of [[13, 'num pedido do site'], [14, 'por marcar'], [15, 'num orçamento'], [16, 'numa fatura'], [17, 'com outro texto', texto]]) {
      if (n === 14) { await menuLinha(page, n); await escolhe(page, /^Ligar/); } else await tocaLinha(page, n);
      await espera(400); await muda(page, n, { data: vinte5, acao }); const a = await dados(n); await responde(page, 'sim'); await resto(page); await espera(500); const b = await dados(n);
      ok(b.dataProximaAcao === vinte5 && b.proximaAcao === a.proximaAcao && ultimas(b, 1)[0] === 'Contacto com o cliente' && !(await page.isVisible('#sheetWrap')), `B: ${nome}: o dia que se escolheu fica depois de responder, e o contacto também`, [a.proximaAcao, b.proximaAcao, b.dataProximaAcao, ultimas(b)]);
      ok(n === 16 ? (await segs(n)).some((x) => !x.fechado) : await parouTudo(n), `B: ${nome}: ${n === 16 ? 'a cobrança continua' : 'os lembretes param'}`, await segs(n)); await fecha(page); await hoje(page); await abreTodos(page);
    }
    // O mesmo com o que um colega escreveu durante a chamada, pelo botão «Ligar» da linha.
    for (const n of [18, 19]) {
      await abreTodos(page); await tocaLinha(page, n); await espera(400); await sqlDe(n, { proximaAcao: 'Ligar à administração a confirmar o elevador', dataProximaAcao: dia(8) }, 'Próxima ação: Ligar à administração a confirmar o elevador'); await relê(page); await responde(page, 'sim'); await resto(page); await espera(500); const b = await dados(n);
      ok(b.proximaAcao === 'Ligar à administração a confirmar o elevador' && b.dataProximaAcao === dia(8) && !!b.contactoCliente && await parouTudo(n), `B: ${b.cliente}: a ação e o dia que um colega escreveu durante a chamada ficam`, [b.proximaAcao, b.dataProximaAcao, await segs(n)]); await fecha(page); await hoje(page);
    }
    semErros(ctx, 'B, durante a chamada'); await ctx.close();

    // «Mudar» e as linhas que nenhum dia tira da lista; e o dia em que se volta a aparecer depois de insistir.
    await poeRelogio(`${D} 09:30+00`); const ri = [{ id: 'riA', dataInicio: dia(-1), assTec: 'x', concluidaSim: true, linhas: [], materiais: [] }];
    await semeia([base(21, 'Por Faturar Fictício', 'por_faturar', 0, { ris: ri, folha: { num: 'FO 21', totalDebito: 100, totalCustos: 40, linhas: [] } }), doSite(22, 'Por Marcar Sem Resposta Fictício', -1, { estado: 'visita_por_marcar', proximaAcao: 'Combinar a data da visita', dataProximaAcao: D }), doSite(23, 'Chegou Hoje Fictício', 0),
      base(24, 'Quase Trinta Dias Fictício', 'faturado', 0, { fatura: 'FT TESTE/24', dataFatura: dia(-29), valorFatura: 100, proximaAcao: 'Confirmar o pagamento' }), base(25, 'Peça Combinada Fictícia', 'espera_fornecedor', 0, { entrouNoEstado: as(dia(-20)), esperaDe: 'em_execucao' }), base(26, 'Sem Mais Nada Fictício', 'orcamento_por_fazer', 0),
      base(27, 'Antigo Fictício', 'espera_cliente', -50, orc(27, -60, { origem: 'whatsapp', contacto: '912 000 127', porConfirmar: true, proximaAcao: 'Saber se o cliente decidiu', entrouNoEstado: as(dia(-60)) }))]);
    ({ ctx, page } = await noDia(D, { rotina: false })); await abreTodos(page);
    ok(/^À espera do fornecedor: perguntar se já chegou para hoje$/.test((await verLinha(page, 25) || {}).porque), 'B: a peça combinada para hoje é para hoje, e não «dias de atraso» contados do prazo', await verLinha(page, 25));
    for (const [n, re, fica] of [[21, /fica para 20 jan, mas fica na lista até alguém passar a fatura/, true], [22, /fica para 20 jan, mas fica na lista até alguém responder ao cliente/, true], [23, /fica para 20 jan, mas volta antes, quando passar o prazo da primeira resposta/, false], [26, /fica para 20 jan( ?Desfazer)?$/, false]]) {
      const x = await muda(page, n, { data: '2027-01-20' }), l = await verLinha(page, n); ok(re.test(x.aviso) && !!(l && !l.depois) === fica, `B: ${(await dados(n)).cliente}: «Mudar» diz o que vai mesmo acontecer`, [x.aviso, l]);
    }
    await abreTodos(page); await menuLinha(page, 24); await escolhe(page, /^Ligar/); await responde(page, 'sim'); ok(await ateQue(async () => /^Registado\. Volta a aparecer amanhã\./.test(await aviso(page)), 8000), 'B: insistir na véspera de um lembrete diz que se volta amanhã, e não daqui a três dias', await aviso(page)); await espera(500);
    // Um antigo acabado de confirmar: a página ainda não leu os lembretes dele.
    await page.click('#hsAntBt'); await page.waitForSelector('[data-ant=sim]'); await espera(900); await page.click('[data-ant=sim]'); await ateQue(async () => (await dados(27)).porConfirmar === false, 7000); await fecha(page); await hoje(page); await abreTodos(page);
    await tocaLinha(page, 27); await responde(page, 'sim'); ok(await ateQue(async () => /^Registado\. Volta a aparecer amanhã\./.test(await aviso(page)), 8000), 'B: e num antigo acabado de confirmar também', await aviso(page)); semErros(ctx, 'B, avisos'); await ctx.close();
    ({ ctx, page } = await noDia('2027-01-13')); await abreTodos(page); ok((await Promise.all([24, 27].map((n) => verLinha(page, n)))).every((x) => !!x && !x.depois), 'B: e amanhã lá estão os dois', await lista(page)); await ctx.close();
    await manha('2027-01-14'); ({ ctx, page } = await noDia('2027-01-15')); await abreTodos(page); ok(/^Pedido novo do site, sem resposta/.test((await verLinha(page, 23) || {}).porque), 'B: o do site volta antes do dia escolhido, como se disse', await verLinha(page, 23)); await ctx.close();
  }

  // ---------- C: escrever não é o cliente responder ----------
  if (corre('C')) {
    const mail = (n) => ({ canal: 'email', contacto: `912 000 ${100 + n} / cliente${n}@exemplo.invalid` });
    await poeRelogio('2026-12-31 09:00+00'); await semeia([doSite(31, 'Novo Calado Fictício', -12, mail(31)), doSite(32, 'Por Marcar Calado Fictício', -12, { ...mail(32), estado: 'visita_por_marcar', proximaAcao: 'Combinar a data da visita' }), base(9, 'Outro Qualquer Fictício', 'orcamento_por_fazer', 0)]);
    await passaDias('2026-12-31', '2027-01-06', 'enviado');
    await poeRelogio('2027-01-11 09:00+00'); await junta([doSite(33, 'Entre Lembretes Fictício', -1, mail(33)), base(34, 'Já Falado Fictício', 'visita_por_marcar', 0, { ...mail(34), origem: 'site', proximaAcao: 'Marcar a visita', contactoCliente: as(dia(-1), '08:00'), ultimoContacto: as(dia(-1), '08:00'), primeiroContacto: as(dia(-1), '08:00') }), doSite(35, 'Por Outro Lado Fictício', 0, { canal: 'whatsapp', contacto: '912 000 135' })]);
    await bd.sql(`update public.seguimentos set fechado_em = now(), fecho = 'respondeu', estado = 'cancelado' where pedido_id = '${ID(34)}'; update public.seguimentos set canal = 'email' where pedido_id = '${ID(35)}'`); await passaDias('2027-01-11', '2027-01-11', 'enviado', [33]);
    let { ctx, page } = await noDia(D); await abreTodos(page); const escreve = async (n, rot) => { await abreTodos(page); if (rot) { await menuLinha(page, n); await escolhe(page, rot); } else await tocaLinha(page, n); await espera(400); const l = (await ligacoes(page)).pop() || '', q = await pergunta(page); await responde(page, 'sim'); await resto(page); await espera(300); return { l, q, a: await aviso(page) }; };
    for (const [n, rot] of [[31, null], [32, 'Insistir com o cliente']]) {
      const x = await escreve(n, rot), d = await dados(n); ok(/^mailto:cliente3\d@exemplo\.invalid$/.test(x.l) && /^Escreveste a /.test(x.q) && /^Registado\. Sem resposta, fecha-se sozinho amanhã\./.test(x.a), `C: ${d.cliente}: na véspera, escreve-se outra vez e o fecho continua amanhã`, x);
      ok(!d.contactoCliente && (await segs(n)).every((y) => !y.fechado) && /fecha-se sozinho amanhã/.test((await verLinha(page, n) || {}).porque) && !/Já falaste/.test((await verLinha(page, n)).porque), `C: ${d.cliente}: os lembretes ficam, e ninguém diz que já se falou com ele`, [await verLinha(page, n), await segs(n)]);
    }
    const e = await escreve(35, null); ok(/^https:\/\/wa\.me\/351912000135/.test(e.l) && /^Escreveste a /.test(e.q) && /Falta marcar a visita/.test(e.a), 'C: a primeira resposta escrita por outro lado conta como primeira resposta', e);
    let y = await escreve(34, /^Escrever ao cliente/); ok(/^Registado\. Volta a aparecer na sexta, 15 jan\./.test(y.a) && !(await lista(page)).linhas.some((x) => x.id === ID(34)), 'C: escrever a quem já se tinha falado tira a linha da lista por três dias', [y.a, await verLinha(page, 34)]);
    semErros(ctx, 'C'); await ctx.close();
    ({ ctx, page } = await noDia('2027-01-13')); const s = await segs(33); ok(s.some((x) => !x.fechado), 'C: (há um lembrete a correr)', s); await ctx.close(); ok((await dados(31)).estado === 'perdido' && (await dados(32)).estado === 'perdido', 'C: e fecham-se no dia que se disse', [(await dados(31)).estado, (await dados(32)).estado]);
    ({ ctx, page } = await noDia('2027-01-15')); await abreTodos(page); ok(/^Visita por marcar/.test((await verLinha(page, 34) || {}).porque) && !(await verLinha(page, 34)).depois, 'C: no dia certo, a linha volta', await verLinha(page, 34)); await ctx.close();
  }

  // ---------- D: a fatura por telefone ----------
  if (corre('D')) {
    await poeRelogio(`${dia(-1)} 09:30+00`); await semeia([base(41, 'Fatura Ao Telefone Fictício', 'faturado', 0, { canal: 'telefone', contacto: '210 000 141', fatura: 'FT TESTE/41', dataFatura: dia(-30), valorFatura: 100, proximaAcao: 'Confirmar o pagamento' })]);
    let { ctx, page } = await noDia(D), x = await verLinha(page, 41); ok(/^Fatura de 13 dez por receber, há 30 dias/.test((x || {}).porque) && x.bts[0] === 'Ligar', 'D: (o primeiro lembrete da fatura é uma chamada)', x);
    await tocaLinha(page, 41); await responde(page, 'sim'); ok(await ateQue(async () => /^Registado\. Volta a aparecer na sexta, 15 jan\./.test(await aviso(page)), 8000) && !(await page.isVisible('#sheetWrap')), 'D: «Sim, falei» regista o contacto e diz quando volta, sem abrir a ficha', await aviso(page));
    ok((await segs(41)).some((y) => !y.fechado) && /^Aguardar resposta; a seguir Pagamento 2\/3/.test((await dados(41)).proximaAcao), 'D: e a cobrança continua', [(await dados(41)).proximaAcao, await segs(41)]); semErros(ctx, 'D'); await ctx.close();
    await manha('2027-01-14'); ({ ctx, page } = await noDia('2027-01-15')); x = await verLinha(page, 41); ok(/^Fatura de 13 dez por receber, há 33 dias/.test((x || {}).porque) && !x.depois && x.bts[0] === 'Já pagou', 'D: na sexta, a linha continua a dizer que é uma fatura, com «Já pagou»', x); await ctx.close();
    for (const q of [18, 19, 20, 21, 22, 25, 26]) await manha(`2027-01-${q}`); ({ ctx, page } = await noDia('2027-01-27')); x = await verLinha(page, 41); ok(!!x && !x.depois && x.bts[0] === 'Ligar' && (await segs(41)).some((y) => y.n === 2 && y.e === 'pendente'), 'D: e aos 45 dias vem o segundo lembrete', [x, await segs(41)]); await ctx.close();
  }

  // ---------- E: a rede e os outros ecrãs ----------
  if (corre('E')) {
    await poeRelogio('2027-01-11 09:30+00');
    await semeia([doSite(51, 'Rede A Meio Fictício', -1), base(52, 'Fatura A Meio Fictícia', 'faturado', 0, { canal: 'telefone', contacto: '210 000 152', fatura: 'FT TESTE/52', dataFatura: dia(-30), valorFatura: 100, proximaAcao: 'Confirmar o pagamento' }), doSite(53, 'Pela Ficha Fictício', -1), base(54, 'Orçamento Pela Ficha Fictício', 'espera_cliente', 0, orc(54, -4, { canal: 'telefone', contacto: '210 000 154' })),
      base(55, 'Colega Mudou Fictício', 'espera_cliente', 0, orc(55, -4, { origem: 'email', canal: 'email', contacto: '912 000 155 / mudou@exemplo.invalid' })), doSite(56, 'Escolheu E Caiu Fictício', -1)]);
    const { ctx, page } = await noDia(D), guardado = (k) => page.evaluate((x) => { for (let i = 0; i < localStorage.length; i++) { const c = localStorage.key(i); if (c.startsWith('registo-' + x + ':')) return JSON.parse(localStorage.getItem(c)); } return []; }, k);
    // A base grava a chamada e a rede deixa de passar logo a seguir: o que falta fica por perguntar, e ninguém «muda o mesmo que outra pessoa».
    for (const [n, dia25] of [[51], [52], [56, true]]) {
      await abreTodos(page); await tocaLinha(page, n); await espera(300); if (dia25) await muda(page, n, { data: '2027-01-25' });
      const corta = page.waitForResponse((r) => /rpc\/seg_enviar/.test(r.url())).then(() => { stub.cortado = true; }); await responde(page, 'sim'); await corta; await espera(3500);
      const q = await pergunta(page), f = await guardado('fila'); stub.cortado = false; ok(/^Falaste com /.test(q) && !f.length && (await segs(n)).some((x) => x.r === 'atendeu'), `E: ${(await dados(n)).cliente}: com a rede a cair a meio, a chamada fica registada e a pergunta também`, [q, f, await aviso(page)]);
      await relê(page); await relê(page); ok(/^Falaste com /.test(await pergunta(page)), 'E: com a rede de volta, continua lá', await pergunta(page)); await responde(page, 'sim'); await resto(page); await espera(600); const d = await dados(n);
      ok(ultimas(d, 1)[0].replace(/ até .*/, ' até') === (n === 52 ? 'Insistiu com o cliente. Aguardar o pagamento até' : 'Contacto com o cliente') && !(await guardado('conflitos')).length && !(await guardado('fila')).length, 'E: respondida, fica tudo gravado, uma vez só e sem conflito', [ultimas(d), await guardado('conflitos')]);
      if (dia25) ok(d.dataProximaAcao === '2027-01-25', 'E: e o dia que se tinha escolhido também', [d.proximaAcao, d.dataProximaAcao]);
    }
    // Uma pessoa, um ecrã: «Ligar» em Hoje, e «Atendeu» no cartão da ficha, com as gravações mais lentas do que as leituras.
    await page.route(/\/rpc\/(seg_respondeu|guardar_pedido)/, async (r) => { await espera(150); return r.fallback(); });
    for (const n of [53, 54]) { await abreTodos(page); await tocaLinha(page, n); await espera(400); await abrePed(page, n); await page.locator('#sheet .sg .sg-b button', { hasText: /^Atendeu$/ }).first().click(); await ateQue(() => parouTudo(n), 9000); ok(await resto(page), `E: ${(await dados(n)).cliente}: respondida na ficha, a pergunta do fundo sai sozinha`, await pergunta(page)); await espera(1200); ok(await pergunta(page) === '', 'E: e não volta', await pergunta(page)); await fecha(page); await hoje(page); }
    await page.unroute(/\/rpc\/(seg_respondeu|guardar_pedido)/);
    // A página está atrasada: um colega já tinha fechado os lembretes e escrito outra ação. O primeiro toque diz que o pedido mudou; o segundo já vale.
    await abreTodos(page); await menuLinha(page, 55); await escolhe(page, /^Ligar/); await espera(300); await bd.sql(`select public.seg_fecha_resposta('${ID(55)}', 'cliente respondeu', 'cliente respondeu')`); await sqlDe(55, { proximaAcao: 'Mandar a ficha técnica do modelo novo', dataProximaAcao: dia(3) }, 'Próxima ação: Mandar a ficha técnica do modelo novo');
    await responde(page, 'sim'); await espera(2500); if (await pergunta(page)) await responde(page, 'sim'); ok(await resto(page) && await ateQue(async () => ultimas(await dados(55), 1)[0] === 'Contacto com o cliente', 6000) && (await dados(55)).proximaAcao === 'Mandar a ficha técnica do modelo novo', 'E: com a página atrasada, ao segundo toque a resposta fica, e a ação do colega também', [ultimas(await dados(55)), (await dados(55)).proximaAcao, await pergunta(page)]); await fecha(page); await hoje(page);
    // Um pedido registado sem rede cujo número já era de outro: a pergunta vai com ele.
    await ctx.setOffline(true); await espera(300); await novoPedido(page); await page.selectOption('#d-origem', 'whatsapp'); await page.fill('#d-cliente', 'Teresa Sem Rede Fictícia'); await page.fill('#d-contacto', '912 000 777'); await page.fill('#d-localidade', 'Rua do Teste 3, Lisboa'); await page.fill('#d-desc', 'Pedido de teste'); await page.click('#t-ok'); await espera(700); const id = (await guardado('fila'))[0].id; await fecha(page); await hoje(page); await abreTodos(page);
    await page.locator(`#hsTr .hj-l[data-id="${id}"] .mais-b`).click(); await page.waitForSelector('.pop.menu [role=menuitem]'); await escolhe(page, /^Ligar/); await espera(400);
    await bd.sql(`insert into public.pedidos (id, dados, versao) values ('${id}', '${JSON.stringify(doSite(58, 'Do Site Fictício', 0).dados)}'::jsonb, 1)`); await ctx.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    const dela = async () => (await bd.json(`select id, dados from public.pedidos where dados ->> 'cliente' = 'Teresa Sem Rede Fictícia'`))[0]; await ateQue(async () => !!(await dela()), 12000); await relê(page); ok((await dela()).id !== id && /^Falaste com Teresa Sem Rede Fictícia/.test(await pergunta(page)), 'E: um pedido registado sem rede que muda de número leva a pergunta com ele', [id, (await dela()).id, await pergunta(page)]);
    await responde(page, 'sim'); ok(await ateQue(async () => !!(await dela()).dados.contactoCliente, 8000), 'E: e a resposta fica no pedido certo', (await dela()).dados.proximaAcao);
    semErros(ctx, 'E'); await ctx.close();
  }

  // ---------- F: desfazer ----------
  if (corre('F')) {
    await poeRelogio('2027-01-11 09:30+00'); const mail = (n) => ({ canal: 'email', contacto: `f${n}@exemplo.invalid` });
    await semeia([doSite(61, 'Porteira Fictícia', -1), doSite(62, 'Enganou-se Dois Dias Fictício', -1, mail(62)), base(9, 'Outro Qualquer Fictício', 'orcamento_por_fazer', 0), base(64, 'Desfaz A Obra Fictícia', 'visita_por_marcar', 1, { tipo: 'instalacao', unidades: 3, dataAceite: dia(-1), num: `ORC0064_${ANO}`, seq: 64, ano: Number(ANO), valor: 4200, dataEnvio: dia(-6) })]);
    // Um envio dado por feito por engano, em dois dias seguidos: continua a ser um cliente sem resposta.
    let { ctx, page } = await noDia(dia(-1)); const engana = async () => { await tocaLinha(page, 62); await responde(page, 'sim'); await ateQue(async () => /mensagem enviada/.test(await aviso(page)), 8000); await espera(400); await page.click('#toast button'); await ateQue(async () => ultimas(await dados(62), 1)[0] === 'Envio desfeito', 8000); await espera(700); };
    await engana(); await ctx.close(); ({ ctx, page } = await noDia(D)); await engana(); await abreTodos(page); ok(/^Pedido novo do site, sem resposta há 1 dia/.test((await verLinha(page, 62) || {}).porque) && (await verLinha(page, 62)).bts[0] === 'Responder', 'F: um envio desfeito em dois dias seguidos continua a ser um pedido sem resposta', await verLinha(page, 62));
    // Enquanto o dono está ao telefone, a secretária corrige a morada e escreve uma nota. Ele engana-se na resposta e desfaz.
    await tocaLinha(page, 61); await espera(300); await sqlDe(61, { localidade: 'Rua Corrigida 7, 1000-007 Lisboa', notas: 'Tocar à porteira, cão no quintal' }, 'Dados do pedido alterados'); await responde(page, 'sim'); await ateQue(async () => /Falta marcar a visita/.test(await aviso(page)), 8000); await espera(400); await page.click('#toast button');
    ok(await ateQue(async () => ultimas(await dados(61), 1)[0].startsWith('Desfeito'), 8000), 'F: (desfaz-se)'); let d = await dados(61);
    ok(d.localidade === 'Rua Corrigida 7, 1000-007 Lisboa' && d.notas === 'Tocar à porteira, cão no quintal', 'F: «Desfazer» deixa o que um colega gravou durante a chamada', [d.localidade, d.notas]); ok(!d.contactoCliente && d.proximaAcao !== 'Marcar a visita' && !/Aguardar resposta/.test(d.proximaAcao), 'F: e volta ao que estava antes de ligar', [d.proximaAcao, d.dataProximaAcao, d.contactoCliente]); semErros(ctx, 'F'); await ctx.close();
    // Depois de uma mensagem que saiu mesmo, desfazer a chamada seguinte não apaga a mensagem.
    await poeRelogio(`${dia(-1)} 09:30+00`); await semeia([doSite(63, 'Já Teve Uma Fictício', -1, { canal: 'email', contacto: '210 000 163 / ja@exemplo.invalid' }), base(9, 'Outro Qualquer Fictício', 'orcamento_por_fazer', 0)]); await passaDias(dia(-1), dia(-1), 'enviado', [63]); await manha(D); await bd.sql(`update public.seguimentos set canal = 'telefone' where pedido_id = '${ID(63)}' and estado = 'pendente'`);
    ({ ctx, page } = await noDia(D, { rotina: false })); const a63 = await verLinha(page, 63); await tocaLinha(page, 63); await responde(page, 'nao'); await ateQue(async () => /Não atendeu/.test(await aviso(page)), 8000); await espera(400); await page.click('#toast button'); await ateQue(async () => ultimas(await dados(63), 1)[0] === 'Envio desfeito', 8000); await espera(900);
    ok(/^Já teve resposta e ainda não disse nada/.test((a63 || {}).porque) && (await verLinha(page, 63) || {}).porque === a63.porque, 'F: desfazer uma chamada não apaga a mensagem que o cliente já teve', [a63, await verLinha(page, 63)]); semErros(ctx, 'F, mensagem'); await ctx.close();
    // «Marcar» passa a obra a «Em execução» e mostra os dias; desfeito, os dias saem.
    for (const [nome, disp] of [['telemóvel', TELEFONE], ['computador', COMPUTADOR]]) {
      await poeRelogio(`${D} 09:30+00`); await semeia([base(64, 'Desfaz A Obra Fictícia', 'visita_por_marcar', 0, { tipo: 'instalacao', unidades: 3, dataAceite: dia(-1), num: `ORC0064_${ANO}`, seq: 64, ano: Number(ANO), valor: 4200, dataEnvio: dia(-6) })]); await bd.sql('delete from public.marcacoes'); ({ ctx, page } = await noDia(D, { rotina: false, disp })); await tocaLinha(page, 64);
      await ateQue(async () => (await dados(64)).estado === 'em_execucao', 8000); await page.waitForSelector(nome === 'telemóvel' ? '#sheetWrap .bloco-agenda .ag-acao button' : '#agEscolha:not([hidden])'); await espera(500); ok(/Em execução: falta escolher o dia/.test(await aviso(page)), `F: ${nome}: (com «Desfazer»)`, await aviso(page)); await page.click('#toast button'); await ateQue(async () => (await dados(64)).estado === 'visita_por_marcar', 8000); await espera(700);
      ok(!(await page.isVisible('#agEscolha')) && !(await page.locator('#sheetWrap .bloco-agenda .ag-acao button').locator('visible=true').count()), `F: ${nome}: desfeito, os dias da obra saem do ecrã`); await fecha(page); await hoje(page); await espera(300); const l = await verLinha(page, 64); ok(/^Obra aceite: falta marcar o dia/.test((l || {}).porque) && l.bts[0] === 'Marcar', `F: ${nome}: e a linha volta ao que dizia`, l); semErros(ctx, `F, ${nome}`); await ctx.close();
    }
  }

  // ---------- G: o «voltar» ----------
  if (corre('G')) {
    await poeRelogio(`${D} 09:30+00`);
    const seed = () => semeia([base(71, 'Por Orçar Fictício', 'orcamento_por_fazer', 0), base(72, 'Sem Resposta Fictício', 'espera_cliente', -1, orc(72, -6, { canal: 'telefone', contacto: '210 000 172' })), base(73, 'Escolhe O Passo Fictício', 'espera_cliente', -1, orc(73, -6, { origem: 'email', canal: 'email', contacto: '912 000 173 / passo@exemplo.invalid' }))]);
    await seed(); let { ctx, page } = await noDia(D); const registo = () => /\/registo\//.test(page.url()), volta = async () => { page.avisos.length = 0; await page.goBack({ timeout: 4000 }).catch(() => {}); await espera(500); };
    // Um orçamento começado no «⋯», no telemóvel: «voltar» pergunta, e fica-se em Hoje.
    const comeca = async () => { await menuLinha(page, 71); await escolhe(page, 'Fazer o orçamento aqui'); await page.waitForSelector('#orcWrap:not([hidden])'); await espera(400); await page.locator('#orcEd input').first().fill('Substituir o ar condicionado da sala'); await espera(200); };
    await comeca(); page.recusa = true; await volta(); ok(page.avisos.length === 1 && /O orçamento tem alterações por guardar/.test(page.avisos[0]) && await page.isVisible('#orcWrap') && await page.locator('#orcEd input').first().inputValue() === 'Substituir o ar condicionado da sala', 'G: «voltar» com um orçamento a meio pergunta, e «Cancelar» deixa tudo escrito', [page.avisos, page.url()]);
    page.recusa = false; await volta(); ok(page.avisos.length === 1 && registo() && !(await page.isVisible('#orcWrap')) && await page.isVisible('#hsTr'), 'G: com «OK», fecha-o e fica em Hoje', [page.avisos, page.url()]);
    const h0 = await page.evaluate(() => history.length); await comeca(); page.once('dialog', () => {}); await page.locator('#orcWrap button', { hasText: /^(Fechar|×)$/ }).locator('visible=true').first().click(); await espera(500); ok(!(await page.isVisible('#orcWrap')) && await page.evaluate(() => history.length) <= h0 + 1 && /#hoje$/.test(page.url()), 'G: fechado no botão, não deixa passos a mais', [h0, await page.evaluate(() => history.length), page.url()]);
    await abrePed(page, 71); await passoDe(page, 'Fazer no registo'); await page.waitForSelector('#orcWrap:not([hidden])'); await espera(300); await volta(); ok(!(await page.isVisible('#orcWrap')) && await page.isVisible('#sheetWrap') && registo(), 'G: aberto da ficha, «voltar» fecha o orçamento e fica-se no pedido', page.url()); await volta(); ok(!(await page.isVisible('#sheetWrap')) && registo(), 'G: e outra vez fecha o pedido', page.url());
    // A procura aberta, e responde-se à pergunta que está por cima dela: o pedido abre-se à vista, e um só «voltar» fecha-o.
    await tocaLinha(page, 72); await espera(300); await page.click('#hjProcurar'); await espera(300); await page.fill('#procQ', 'Orçar'); await espera(300); await responde(page, 'sim'); await resto(page); await espera(700);
    ok(!(await page.isVisible('#procura')) && await page.isVisible('#sheetBody .ficha-topo') && /#p\//.test(page.url()), 'G: com a procura aberta, «Sim, falei» mostra o pedido, sem a procura à frente', page.url());
    await page.locator('#sheetBody details.dados > summary').click(); await page.locator('#d-notas').fill('Aceita se baixarmos 50 euros'); await espera(200); page.recusa = true; await volta(); ok(registo() && page.avisos.length === 1 && await page.locator('#d-notas').inputValue() === 'Aceita se baixarmos 50 euros', 'G: e «voltar» com texto por guardar pergunta, em vez de sair do registo', [page.avisos, page.url()]); page.recusa = false; await volta(); ok(registo() && !(await page.isVisible('#sheetWrap')), 'G: aceite, fica-se em Hoje', page.url());
    // A resposta com um passo do mesmo pedido a meio: o que se escreveu fica.
    await menuLinha(page, 73); await escolhe(page, /^Ligar/); await espera(300); await abrePed(page, 73); await passoDe(page, 'Pediu revisão'); await page.waitForSelector('#t-ok'); await espera(300); const campo = page.locator('#t-acao'); await campo.fill('Rever: quer a máquina branca'); await responde(page, 'sim'); await resto(page); await espera(800);
    ok(await page.locator('#t-ok').count() === 1 && await campo.inputValue() === 'Rever: quer a máquina branca' && /^Definir a próxima ação/.test((await dados(73)).proximaAcao), 'G: responder com um passo a meio na ficha não deita fora o que lá se escreveu', [await page.locator('#t-ok').count(), (await dados(73)).proximaAcao]); semErros(ctx, 'G'); await ctx.close();
    // A ficha de um cliente e um contrato novo; e a leitura do minuto seguinte com a ficha aberta a partir de um pedido.
    await seed(); ({ ctx, page } = await noDia(D, { rotina: false }));
    for (const [sep, bt, nome] of [['Contactos', 'Por Orçar Fictício', 'a ficha de um cliente'], ['Contratos', /contrato/i, 'um contrato novo']]) {
      await page.click('#rail-mais'); await espera(300); await page.locator('.pop [role=menuitem]', { hasText: sep }).click(); await espera(700); await page.locator(`#v-${sep.toLowerCase()} button`, { hasText: bt }).locator('visible=true').first().click(); await espera(500); const c = page.locator('#sheetBody input:not([type=checkbox]):not([type=date]), #sheetBody textarea').locator('visible=true').first(); await c.click(); await page.keyboard.type('texto por guardar'); await espera(200);
      page.recusa = true; await volta(); ok(registo() && page.avisos.length === 1 && /por guardar/.test(page.avisos[0]) && /texto por guardar/.test(await c.inputValue()), `G: «voltar» com ${nome} a meio pergunta, e fica tudo escrito`, [page.avisos, page.url()]); page.recusa = false; await volta(); ok(registo() && !(await page.isVisible('#sheetWrap')), 'G: aceite, fecha-se e continua-se no registo', page.url());
    }
    await abrePed(page, 71); await passoDe(page, 'Ficha do cliente'); await espera(500); const t0 = await page.innerText('#sheetSub'); await relê(page); await relê(page); ok(await page.innerText('#sheetSub') === t0 && /Ficha do cliente|\d/.test(t0) && !/PED/.test(await page.innerText('#sheetSub')), 'G: a ficha do cliente aberta de um pedido não se troca sozinha pelo pedido', [t0, await page.innerText('#sheetSub')]);
    await volta(); ok(/PED0071/.test(await page.innerText('#sheetSub')), 'G: e «voltar» leva ao pedido de onde se veio', page.url()); semErros(ctx, 'G, clientes'); await ctx.close();
  }

  // ---------- H: marcar a obra, e o pedido novo ----------
  if (corre('H')) {
    const obra = (n, nome, extra) => base(n, nome, 'visita_por_marcar', 0, { tipo: 'instalacao', unidades: 3, num: `ORC00${n}_${ANO}`, seq: n, ano: Number(ANO), valor: 4200, dataEnvio: dia(-20), dataAceite: dia(-10), ...extra });
    const marcs = (n) => bd.json(`select tipo, (inicio at time zone 'Europe/Lisbon')::date::text as i, (fim at time zone 'Europe/Lisbon')::date::text as f from public.marcacoes where pedido_id = '${ID(n)}' and estado = 'marcada'`), ri = [{ id: 'riA', dataInicio: dia(-6), assTec: 'x', concluidaNao: true, pecaPendente: 'suporte', linhas: [], materiais: [] }];
    for (const [nome, disp] of [['telemóvel', TELEFONE], ['computador', COMPUTADOR]]) {
      await poeRelogio(`${D} 09:30+00`); await bd.sql('delete from public.marcacoes');
      await semeia([obra(81, 'Segundo Dia Fictício', { obra: { equipa: 'Técnico Teste', dataInstalacao: dia(-6) }, ris: ri }), obra(82, 'Combinar O Dia Fictício', { proximaAcao: 'Ligar ao cliente a combinar o dia da obra' }), obra(83, 'Elevador Fictício', { proximaAcao: 'Confirmar se o elevador já funciona' }), obra(84, 'Visita Com Empreiteiro Fictícia', { proximaAcao: 'Combinar visita técnica com o empreiteiro' }), obra(85, 'Ver A Cobertura Fictícia', { proximaAcao: 'Marcar outra visita: falta ver a cobertura', ris: ri })]);
      const { ctx, page } = await noDia(D, { rotina: false, disp });
      // Toca-se em «Marcar» e escolhe-se a primeira vaga; devolve o que ficou marcado. desiste: não escolhe nenhuma.
      const marca = async (n, rot, desiste) => {
        await abreTodos(page); if (rot) { await menuLinha(page, n); await escolhe(page, rot); } else await tocaLinha(page, n);
        if (disp === TELEFONE) { const b = page.locator('#sheetWrap .bloco-agenda .ag-acao button'); await b.first().waitFor(); await espera(500); if (!desiste) await b.first().click(); } else { await page.waitForSelector('#agEscolha:not([hidden])'); await ateQue(async () => (await page.$$('#agSemana .ag-vaga.sug')).length > 0, 8000); if (!desiste) { await page.locator('#agSemana .ag-vaga.sug').first().click(); await page.waitForSelector('#agc-ok'); await espera(200); await page.click('#agc-ok'); } }
        if (!desiste) await ateQue(async () => (await marcs(n)).length === 1, 9000); else await espera(400); await espera(500); await fecha(page); await hoje(page); await espera(300); return { m: (await marcs(n))[0] || {}, d: await dados(n), l: await verLinha(page, n) };
      };
      let x = await marca(81, null, true); ok(x.d.estado === 'em_execucao' && /^Obra aceite: falta marcar o dia/.test((x.l || {}).porque) && x.l.bts[0] === 'Marcar', `H: ${nome}: uma obra que já teve um dia, sem se escolher o seguinte, continua a dizer que falta marcar`, [x.d.proximaAcao, x.l]);
      x = await marca(81); ok(x.m.tipo === 'instalacao' && x.m.f > x.m.i && x.d.obra.dataInstalacao === x.m.i, `H: ${nome}: e «Marcar» reserva os dias da obra, e não uma hora`, [x.m, x.d.obra]); ok(!x.l || !/cancelar ou repor/.test(x.l.porque), `H: ${nome}: sem a lista dizer que a marcação está errada`, x.l);
      x = await marca(82); ok(x.m.tipo === 'instalacao' && x.m.f > x.m.i && x.d.estado === 'em_execucao', `H: ${nome}: com uma ação escrita à mão que não fala de visitas, «Marcar» reserva os dias da obra`, [x.m, x.d.estado]);
      x = await marca(83, 'Marcar a obra', true); ok(x.d.estado === 'em_execucao' && x.d.proximaAcao === 'Confirmar se o elevador já funciona' && /^Confirmar se o elevador já funciona/.test((x.l || {}).porque), `H: ${nome}: «Marcar a obra» sem se escolher o dia deixa à vista o que alguém escreveu`, [x.d.proximaAcao, x.l]);
      // A visita que o técnico pediu, e a que alguém escreveu: ligar para a combinar não a transforma numa obra.
      for (const [n, acao] of [[85, 'Marcar outra visita: falta ver a cobertura'], [84, 'Combinar visita técnica com o empreiteiro']]) {
        await abreTodos(page); await menuLinha(page, n); await escolhe(page, /^Ligar/); await responde(page, 'sim'); await resto(page); await espera(500); const l = await verLinha(page, n); ok((await dados(n)).proximaAcao === acao && ((l || {}).porque || '').startsWith(acao), `H: ${nome}: «${acao}»: depois de falar, a linha continua a dizer o que se vai lá fazer`, l);
        x = await marca(n); ok(x.m.tipo === 'visita' && x.d.estado === 'visita_marcada', `H: ${nome}: e «Marcar» marca a visita, de uma hora`, [x.m, x.d.estado]);
      }
      semErros(ctx, `H, ${nome}`); await ctx.close();
    }

    // O pedido novo, com a prioridade escolhida à mão no fim.
    await poeRelogio(`${D} 09:30+00`); await semeia([1, 2, 3, 4, 5].map((n) => base(n, `Do Dia ${n} Fictício`, 'orcamento_por_fazer', 0))); const { ctx, page } = await noDia(D, { rotina: false, conta: CONTAS.escritorio });
    await novoPedido(page); await page.fill('#d-cliente', 'Hospital Fictício'); await page.fill('#d-contacto', '912 000 588'); await page.fill('#d-localidade', 'Rua do Teste 3, Lisboa'); await page.selectOption('#d-tipo', 'manutencao'); await page.fill('#d-desc', 'A máquina da sala de espera tem de ser vista hoje'); const antes = await page.inputValue('#n-data');
    await page.evaluate(() => { const e = document.getElementById('d-prio'); e.closest('details') && (e.closest('details').open = true); }); await page.selectOption('#d-prio', 'P1'); ok(antes > D && await page.inputValue('#n-data') === D && /P1, escolhida à mão/.test(await page.innerText('#d-tipo-aux')), 'H: pôr «Urgente» à mão no fim passa a data proposta para hoje', [antes, await page.inputValue('#n-data'), await page.innerText('#d-tipo-aux')]);
    await page.click('#t-ok'); const u = () => bd.json(`select id from public.pedidos where dados ->> 'cliente' = 'Hospital Fictício'`); await ateQue(async () => (await u()).length === 1, 7000); await espera(500); await fecha(page); await hoje(page); await abreTodos(page); const lu = (await lista(page)).linhas.find((x) => x.nome === 'Hospital Fictício'); ok(!!lu && /Urgente/.test(lu.porque), 'H: e o pedido está na lista de hoje', await lista(page));
    // Com perguntas por responder, chega-se a todos os campos do pedido novo.
    await ctx.close(); for (const [l, a, quantas] of [[360, 640, 2], [393, 740, 2], [412, 915, 4]]) {
      await poeRelogio(`${D} 09:30+00`); await semeia([91, 92, 93, 94].map((n) => doSite(n, `Cliente ${n} Fictício`, -2))); const T = await noDia(D, { rotina: false, disp: { largura: l, altura: a, tatil: true } }), p = T.page; await abreTodos(p); for (let i = 0; i < quantas; i++) { await p.evaluate(() => window.scrollTo(0, 0)); await tocaLinha(p, 91 + i); await espera(400); }
      await novoPedido(p); const tapados = await p.evaluate((ids) => { const s = document.getElementById('sheet'), o = []; for (const id of ids) { const e = document.getElementById(id); let livre = false; for (let y = 0; y <= Math.max(0, s.scrollHeight - s.clientHeight) + 8 && !livre; y += 8) { s.scrollTop = y; const b = e.getBoundingClientRect(), m = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 20)); livre = !!m && (m === e || e.contains(m)); } if (!livre) o.push(id); } s.scrollTop = 0; return o; }, ['d-cliente', 'd-contacto', 'd-localidade', 'd-tipo', 'd-desc', 't-ok']);
      ok(!tapados.length, `H: ${l}x${a}, com ${quantas} perguntas por responder: chega-se a todos os campos do pedido novo`, tapados); semErros(T.ctx, `H, ${l}x${a}`); await T.ctx.close();
    }
    ok(!TRAV.test(JSON.stringify(await bd.json('select dados from public.pedidos'))), 'H: nenhum texto gravado leva travessões');
  }

  // ---------- I: as respostas (terceira revisão) ----------
  if (corre('I')) {
    const q14 = '2027-01-14', site = (n, nome, d = '2027-01-11', x = {}) => doSite(n, nome, 0, { criado: as(d, '09:00'), entrouNoEstado: as(d, '09:00'), dataPedido: d, dataProximaAcao: d, ...x });
    // Entrou na segunda e não atendeu; na quarta fala-se com o cliente e a pergunta fica por responder até à manhã de quinta, quando passa o prazo.
    await poeRelogio('2027-01-11 09:00+00'); await semeia([site(101, 'Prazo Fictício'), base(109, 'Outro Fictício', 'orcamento_por_fazer', 0)]); await passaDias('2027-01-11', '2027-01-11', 'nao_atendeu'); await manha(D);
    let { ctx, page } = await noDia('2027-01-13'); await abreTodos(page); await tocaLinha(page, 101); await espera(500); await page.goto('about:blank'); await manha(q14); await outroDia(ctx, page, q14); await abreTodos(page);
    let d = await dados(101); ok(/^Primeira resposta em atraso \(/.test(d.proximaAcao), 'I: (de manhã o motor escreveu que a primeira resposta está em atraso)', d.proximaAcao);
    await responde(page, 'sim'); ok(await ateQue(async () => (await dados(101)).proximaAcao === 'Marcar a visita', 8000), 'I: respondido na manhã do prazo, «Sim, falei» deixa a visita por marcar', (await dados(101)).proximaAcao);
    ok(await ateLinha(page, 101, (x) => /^Já falaste com o cliente: falta marcar a visita/.test((x || {}).porque) && x.bts[0] === 'Marcar'), 'I: e a linha di-lo', await verLinha(page, 101)); semErros(ctx, 'I, prazo'); await ctx.close();

    // A rede cai a meio e toca-se duas vezes. Com a rede de volta não há conflito nenhum, e o dia escolhido fica.
    await poeRelogio('2027-01-11 09:30+00'); await semeia([site(111, 'Segundo Toque Fictício'), site(112, 'Dia Escolhido Fictício'), site(113, 'Rede De Volta Fictício')]); ({ ctx, page } = await noDia(D));
    const conf = () => page.evaluate(() => { const o = []; for (let i = 0; i < localStorage.length; i++) if (/^registo-(conflitos|fila):/.test(localStorage.key(i))) o.push(...JSON.parse(localStorage.getItem(localStorage.key(i)))); return o.length; });
    for (const [n, segundo] of [[111, 'sem'], [112, 'sem'], [113, 'com']]) {
      await abreTodos(page); await tocaLinha(page, n); await espera(300); if (n === 112) await muda(page, n, { data: '2027-01-25' });
      const corta = page.waitForResponse((r) => /rpc\/seg_enviar/.test(r.url())).then(() => { stub.cortado = true; }); await responde(page, 'sim'); await corta; await ateQue(async () => /Sem rede/.test(await aviso(page)), 15000); await espera(500);
      if (segundo === 'sem') { await responde(page, 'sim'); await espera(2500); ok(/^Falaste com /.test(await pergunta(page)) && /Sem rede/.test(await aviso(page)) && !await conf(), `I: ${n}: o segundo toque sem rede deixa a pergunta e nada fica a meio`, [await pergunta(page), await aviso(page), await conf()]); }
      stub.cortado = false; if (segundo === 'sem') { await relê(page); await relê(page); }
      await responde(page, 'sim'); ok(await ateQue(async () => !!(await dados(n)).contactoCliente, 15000) && await resto(page), `I: ${n}: com rede, a resposta acaba de se gravar`, [await pergunta(page), await aviso(page)]); await relê(page); d = await dados(n);
      ok(!await conf() && !/mudaram o mesmo/.test(await page.innerText('body')), `I: ${n}: ninguém entra em conflito consigo próprio`, await conf());
      ok(n === 112 ? d.dataProximaAcao === '2027-01-25' : d.proximaAcao === 'Marcar a visita' && d.dataProximaAcao === D, `I: ${n}: fica ${n === 112 ? 'o dia escolhido' : 'a visita por marcar, hoje'}`, [d.proximaAcao, d.dataProximaAcao]);
    }
    semErros(ctx, 'I, rede'); await ctx.close();

    // Durante a chamada escolhe-se um dia, com um texto igual aos que o sistema escreve; e «Falei agora» num pedido que o motor ia fechar.
    await poeRelogio('2026-12-31 09:00+00'); await semeia([doSite(122, 'Quase Fechado Fictício', -12), doSite(123, 'Falei Agora Fictício', -12)]); await passaDias('2026-12-31', '2027-01-06', 'nao_atendeu');
    await poeRelogio('2027-01-11 09:30+00'); await junta([site(121, 'Marcar Dia Fictício')]); ({ ctx, page } = await noDia(D)); await abreTodos(page);
    await tocaLinha(page, 121); await espera(300); await muda(page, 121, { acao: 'Marcar a visita', data: q14 }); await responde(page, 'sim'); await ateQue(async () => !!(await dados(121)).contactoCliente, 8000); d = await dados(121);
    ok(d.proximaAcao === 'Marcar a visita' && d.dataProximaAcao === q14, 'I: o dia escolhido durante a chamada fica, mesmo com um texto igual aos do sistema', [d.proximaAcao, d.dataProximaAcao]); await resto(page); await espera(400);
    d = await dados(123); ok(/sem resposta fica perdido|^Ligar:/.test(d.proximaAcao), 'I: (o motor ia fechá-lo)', d.proximaAcao); await sqlDe(123, { proximaAcao: 'Aguardar resposta; sem resposta fica perdido a 13/01' }); await relê(page);
    const m = await muda(page, 123, { data: '2027-01-25', falei: true }); d = await dados(123); ok(d.proximaAcao === 'Marcar a visita' && d.dataProximaAcao === '2027-01-25' && !/fecha-se/.test(m.aviso), 'I: com «Falei agora com o cliente», o pedido deixa de dizer que fica perdido', [d.proximaAcao, d.dataProximaAcao, m.aviso]);
    semErros(ctx, 'I, dias'); await ctx.close();

    // A fatura que amanhã faz 61 dias: passa a urgente, e o aviso não promete outro dia.
    const fat = (n, nome) => base(n, nome, 'faturado', 0, { canal: 'telefone', contacto: `210 000 ${n}`, fatura: `FT TESTE/${n}`, dataFatura: '2026-11-13', valorFatura: 100, faturaTotal: 123, entrouNoEstado: '2026-11-13T10:00:00.000Z' });
    await poeRelogio('2027-01-04 08:00+00'); await semeia([fat(131, 'Sessenta Fictício'), fat(132, 'Sessenta E Um Fictício')]); await passaDias('2027-01-04', '2027-01-11', 'nao_atendeu'); ({ ctx, page } = await noDia(D)); await abreTodos(page);
    const mf = await muda(page, 132, { data: '2027-01-20' }); ok(/fica para 20 jan, mas .*(passa a urgente a 13 jan|lembrete de 1[23] jan)/.test(mf.aviso), 'I: ao mudar o dia de uma fatura com 60 dias, o aviso diz o que acontece antes', mf.aviso);
    if (/^(Insistir|Ligar)$/.test((await verLinha(page, 131)).bts[0])) await tocaLinha(page, 131); else { await menuLinha(page, 131); await escolhe(page, /Insistir|Ligar/); } await responde(page, 'sim'); await ateQue(async () => /^Registado/.test(await aviso(page)), 8000);
    ok(/passa a urgente amanhã/.test(await aviso(page)), 'I: e «Sim, falei» também', await aviso(page)); await manha('2027-01-13'); ok(!!(await dados(131)).cobrancaEscalada && !!(await dados(132)).cobrancaEscalada, 'I: e é o que acontece na manhã seguinte'); semErros(ctx, 'I, fatura'); await ctx.close();

    // Com notas por guardar na ficha: a resposta fica registada, a ficha mostra o passo seguinte, e as notas não se perdem.
    for (const [n, nome, extra] of [[141, 'Orçamento Notas Fictício', true], [142, 'Site Notas Fictício', false]]) {
      await poeRelogio(`${D} 06:00+00`); await semeia([extra ? base(n, nome, 'espera_cliente', 0, orc(n, -6)) : doSite(n, nome, -1)]); ({ ctx, page } = await noDia(D)); await abreTodos(page);
      if ((await verLinha(page, n)).bts[0] === 'Ligar') await tocaLinha(page, n); else { await menuLinha(page, n); await escolhe(page, /^Ligar/); } await espera(500); await abrePed(page, n); await page.locator('#sheetBody details.dados > summary').click(); await espera(300); await page.fill('#d-notas', 'Aceita, mas quer a branca');
      await responde(page, 'sim'); await ateQue(async () => /próxima ação: o cliente respondeu|Marcar a visita/.test((await dados(n)).proximaAcao), 8000); await espera(1200); await relê(page); const topo = await page.innerText('#fichaFalta'), corpo = await page.innerText('#sheetBody');
      ok((extra ? /Definir a próxima ação: o cliente respondeu/ : /Marcar a visita/).test(topo) && !/Enviar por WhatsApp/.test(corpo), `I: ${nome}: a ficha aberta diz o passo seguinte e já não manda enviar o lembrete`, [topo, /Enviar por WhatsApp/.test(corpo)]);
      ok(await page.inputValue('#d-notas') === 'Aceita, mas quer a branca', `I: ${nome}: as notas por guardar ficam`); semErros(ctx, `I, ${nome}`); await ctx.close();
    }
  }

  // ---------- J: a lista e as fichas (terceira revisão) ----------
  if (corre('J')) {
    const cheio = Array.from({ length: 6 }, (_, i) => base(180 + i, `Cheio ${i + 1} Fictício`, i % 2 ? 'orcamento_por_fazer' : 'visita_por_marcar', -1)), obra = (n, nome, x = {}) => base(n, nome, 'em_execucao', 0, { tipo: 'instalacao', dataAceite: dia(-9), ...x });
    // O cliente aceitou, e não se mexe em nada no formulário: fica na lista hoje e amanhã.
    await bd.sql('delete from public.marcacoes'); await poeRelogio(`${D} 06:00+00`);
    await semeia([...cheio, base(151, 'Hotel Aceita Fictício', 'espera_cliente', 0, { tipo: 'instalacao', ...orc(151, -6) }),
      base(152, 'Peça Da Visita Fictícia', 'espera_fornecedor', 0, { esperaDe: 'visita_marcada', dataVisita: dia(-5), horaVisita: '09:00' }), base(153, 'Peça Da Obra Fictícia', 'espera_fornecedor', 0, { tipo: 'instalacao', esperaDe: 'em_execucao', dataAceite: dia(-9), obra: { dataInstalacao: dia(-4) } }),
      base(154, 'Visita Por Vir Fictícia', 'espera_fornecedor', 0, { esperaDe: 'visita_marcada', dataVisita: dia(3), horaVisita: '09:00' })]);
    let { ctx, page } = await noDia(D); await abrePed(page, 151); await passoDe(page, 'Aceitou: começar o trabalho'); await page.waitForSelector('#t-data', { state: 'attached' }); await espera(300); ok(await page.inputValue('#t-data') === D, 'J: um trabalho aceite sem dia marcado propõe hoje', await page.inputValue('#t-data'));
    await page.click('#t-ok'); await ateQue(async () => (await dados(151)).estado === 'em_execucao', 8000); await espera(400); await fecha(page); await hoje(page); await abreTodos(page);
    const chegou = async (n) => { await menuLinha(page, n); await escolhe(page, 'Já chegou'); await page.waitForSelector('#t-ok', { state: 'visible' }); await espera(300); await page.click('#t-ok'); await ateQue(async () => (await dados(n)).estado !== 'espera_fornecedor', 8000); await espera(400); await fecha(page); await hoje(page); await abreTodos(page); };
    await chegou(152); let d = await dados(152); ok(d.estado === 'visita_por_marcar' && d.dataProximaAcao === D, 'J: a peça chegou e a visita já foi: falta marcar outra, hoje', [d.estado, d.dataProximaAcao]);
    ok(await ateLinha(page, 152, (x) => /^Visita por marcar/.test((x || {}).porque) && x.bts[0] === 'Marcar'), 'J: e a linha di-lo, em vez de «falta dizer como correu»', await verLinha(page, 152));
    await chegou(153); d = await dados(153); ok(d.estado === 'em_execucao' && d.dataProximaAcao === D && !!await verLinha(page, 153), 'J: a peça de uma obra já começada também fica para hoje, na lista', [d.estado, d.dataProximaAcao, await verLinha(page, 153)]);
    await chegou(154); ok((await dados(154)).estado === 'visita_marcada', 'J: com a visita ainda por vir, volta à visita marcada', (await dados(154)).estado);
    await manha('2027-01-13'); await outroDia(ctx, page, '2027-01-13'); await abreTodos(page); ok(/^Obra aceite: falta marcar o dia/.test((await verLinha(page, 151) || {}).porque) && !(await verLinha(page, 151)).depois, 'J: no dia seguinte o trabalho aceite continua na lista', await verLinha(page, 151)); semErros(ctx, 'J, aceite'); await ctx.close();

    // O recado que alguém escreve vê-se na linha, com a razão de sempre atrás; o que o sistema escreve não se repete.
    await poeRelogio(`${D} 06:00+00`); await semeia([doSite(161, 'Site Recado Fictício', -1), base(162, 'Faturar Recado Fictício', 'por_faturar', -1, { dataAceite: dia(-12) }), base(163, 'Fatura Recado Fictício', 'faturado', -1, { fatura: 'FT TESTE/163', dataFatura: dia(-33), valorFatura: 180, faturaTotal: 221.4, entrouNoEstado: as(dia(-33)) }),
      base(164, 'Entregue Fictício', 'por_faturar', 0, { proximaAcao: 'Conferir o relatório e preparar a folha de obra' }), doSite(165, 'Atraso Fictício', -1, { proximaAcao: 'Primeira resposta em atraso (Ligar: Primeiro contacto 1/3)', primeiraRespostaAtraso: { em: D } })]); ({ ctx, page } = await noDia(D)); await abreTodos(page);
    for (const [n, txt, razao] of [[161, 'Ligar depois das 18h', 'Pedido novo do site'], [162, 'Falta o NIF', 'Trabalho feito'], [163, 'Prometeu pagar hoje', 'Fatura de ']]) { await muda(page, n, { acao: txt, data: D }); ok(await ateLinha(page, n, (x) => (x || {}).porque?.startsWith(`${txt} · ${razao}`)), `J: o recado «${txt}» vê-se na linha`, await verLinha(page, n)); }
    ok(/^Trabalho feito/.test((await verLinha(page, 164) || {}).porque), 'J: o texto que o sistema escreve na entrega não se repete', await verLinha(page, 164)); ok(!/ · Pedido novo/.test((await verLinha(page, 165) || {}).porque || ''), 'J: nem o da primeira resposta em atraso', await verLinha(page, 165)); semErros(ctx, 'J, recados'); await ctx.close();

    // Uma obra de dois dias, 13 e 14: a 14 não está atrasada, e a 15 está um dia.
    const [{ id: tec }] = await bd.json('select id from public.tecnicos limit 1'); await poeRelogio(`${D} 09:30+00`); await semeia([obra(171, 'Prédio Dois Dias Fictício', { dataProximaAcao: dia(1), obra: { dataInstalacao: dia(1) } })]);
    await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado) values ('${ID(171)}', 'instalacao', array['${tec}']::uuid[], public.ag_hora('${dia(1)}', '08:00'), public.ag_hora('${dia(2)}', '17:00'), 'marcada')`); await sqlDe(171, { dataProximaAcao: dia(1), proximaAcao: 'Instalar e trazer o RI assinado' });
    ({ ctx, page } = await noDia(dia(2))); await abreTodos(page); let l = await verLinha(page, 171); ok(!l || !/de atraso/.test(l.porque), 'J: no último dia de uma obra de dois dias não há atraso', l); await manha(dia(3)); await outroDia(ctx, page, dia(3)); await abreTodos(page); l = await verLinha(page, 171); ok(/ver se já acabou.*1 dia de atraso/.test((l || {}).porque), 'J: no dia a seguir há um, e não dois', l); semErros(ctx, 'J, obra'); await ctx.close();
    await bd.sql('delete from public.marcacoes');

    // Sair de uma ficha com alguma coisa escrita pergunta sempre; e o «voltar» com o menu aberto não o deixa solto.
    await poeRelogio(`${D} 06:00+00`); const par = () => semeia([base(191, 'Restaurante Exemplo', 'espera_cliente', 0, orc(191, -3, { contacto: '912 000 101', valor: 4800 })), base(192, 'Restaurante Exemplo', 'faturado', 0, { fatura: 'FT TESTE/192', dataFatura: dia(-40), valor: 650, contacto: '912 000 101' })]); await par();
    ({ ctx, page } = await noDia(D)); await abrePed(page, 191); await page.locator('#sheetBody details.dados > summary').click(); await espera(300); await page.fill('#d-notas', 'Duas máquinas'); page.avisos.length = 0; page.recusa = true; await passoDe(page, 'Ficha do cliente'); await espera(500);
    ok(/por guardar/.test(page.avisos.join()) && await page.inputValue('#d-notas') === 'Duas máquinas', 'J: abrir a ficha do cliente com notas por guardar pergunta, e «Cancelar» deixa-as', page.avisos); page.recusa = false; await passoDe(page, 'Ficha do cliente'); await espera(600); ok(await page.evaluate(() => location.hash) === '#ficha', 'J: com «OK» abre-a');
    const notas = page.locator('#sheetBody textarea').first(); if (!await notas.isVisible()) { await page.locator('#sheetBody details > summary').first().click(); await espera(300); } await notas.fill('Chave na portaria');
    for (const bt of [page.locator('#sheetBody button', { hasText: 'Novo pedido' }), page.locator('#sheetBody .kpis button', { hasText: 'Pedidos' })]) { page.avisos.length = 0; page.recusa = true; await bt.first().click(); await espera(500); ok(/por guardar/.test(page.avisos.join()) && await notas.inputValue() === 'Chave na portaria', 'J: sair da ficha do cliente também pergunta', page.avisos); }
    page.recusa = false; await fecha(page); await hoje(page); await abreTodos(page); await page.locator(`#hsTr .hj-l[data-id="${ID(191)}"] .hj-n`).click(); await page.waitForSelector('#sheetBody .ficha-topo'); await espera(400); await page.click('#sheetAcoes .mais-b'); await page.waitForSelector('.pop [role=menuitem]'); await page.goBack({ timeout: 4000 }).catch(() => {}); await espera(600);
    ok(!await page.isVisible('#sheetWrap') && !await page.locator('.pop [role=menuitem]').count(), 'J: o «voltar» fecha o pedido e o menu dele'); semErros(ctx, 'J, fichas'); await ctx.close();

    // O dono sai com a ficha do cliente aberta e o técnico entra no mesmo tablet.
    await par(); ({ ctx, page } = await noDia(D, { disp: TABLET })); await abrePed(page, 191); await espera(500); await passoDe(page, 'Ficha do cliente'); await espera(800); ok(/4.?800/.test(await page.innerText('#sheet')), 'J: (o dono vê os valores)');
    await page.evaluate(() => document.getElementById('btnSair').click()); await page.waitForSelector('#l-email', { state: 'visible' }); await entra(page, CONTAS.tecnico); await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.tecnico.nome); await page.waitForLoadState('networkidle'); await espera(1200); await relê(page);
    const euros = await page.evaluate(() => (document.body.innerText.match(/[^\n]*\d\s?€[^\n]*/g) || [])); ok(!await page.isVisible('#sheetWrap') && !euros.length, 'J: o técnico que entra a seguir não vê a ficha nem os valores', euros); semErros(ctx, 'J, sair'); await ctx.close();
  }

  await soltaRelogio();
  await fim();
} catch (e) { await soltaRelogio().catch(() => {}); await rebentou(e); }
