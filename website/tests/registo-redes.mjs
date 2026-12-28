/* Registo: redes de segurança (Postgres local, stub do Supabase; website/tests/registo/). Proteções que evitam perdas
   caladas:
   - 6: cada gravação guarda nos eventos todas as notas dessa gravação (uma mudança de estado com escalada fica com as duas).
   - 3: um pedido novo do site (atualizadoPor «site») que chega com a página aberta dá o aviso «Pedido novo do site», com
     «Abrir», e o selo «Novo do site» na linha até alguém lhe pegar. Nada é enviado ao cliente e o técnico não vê nada disto.
   - 5: aviso em Seguimentos quando a tarefa diária nunca correu (antes das 07:00 a página não a corre; depois corre-a e o
     aviso sai) e enquanto o chefe estiver vazio na configuração.
   - 2: os perdidos por silêncio ficam à vista 14 dias, até serem reabertos ou alguém marcar «Visto» (com o relógio da
     página numa segunda-feira, o de sábado aparece).
   - 1: «Registar contacto com o cliente» e «Falei agora com o cliente» travam os seguimentos como «Respondeu»: no dia em
     que o pedido ficaria perdido por silêncio, a tarefa diária não lhe mexe (e o pedido de controlo, sem contacto, perde-se).
   - 7: em Seguimentos, o escritório e o chefe veem a hora do último pedido recebido do site (só leitura) ou, se nunca
     chegou nenhum, um aviso discreto; o técnico não vê nada disto.
   - 8: travões à perda automática (decisão do dono, 05/12/2026). A perda por silêncio só acontece 7 dias depois do
     último seguimento enviado (valor em config, «esperaPerdaDias», editável em Definições › Seguimentos) e nunca ao
     sábado, ao domingo ou num feriado; um pedido já aceite (data de aceite, relatórios ou folha de obra) não ganha o
     «Primeiro contacto»; um pedido aceite, em execução ou por faturar nunca se perde sozinho: fica com uma ação interna
     para decidir e um evento, uma só vez. A página mostra as mesmas datas que a base de dados. A parte só de base de
     dados corre no fim, com o relógio do motor fixado em 2028 («mdm.agora»).
   Os pedidos com os seguimentos todos enviados ontem ficam com a perda marcada para daqui a 6 dias (ou o dia útil
   seguinte): nada depende da hora a que corre.
   Uso: node website/tests/registo-redes.mjs (ou website/tests/registo/correr.sh). */
import crypto from 'node:crypto';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED, ANO, maisDaFicha } from './registo/comum.mjs';

const antes = () => { try { localStorage.setItem('registo-simples', '0'); localStorage.setItem('registo-fila', 'meus'); } catch (e) { /* sem armazenamento */ } };
const pedido = async (id) => (await bd.json(`select id, versao, dados from pedidos where id = '${id}'`))[0] || null;
const eventos = (id) => bd.json(`select texto, estado, prioridade, por from eventos where pedido_id = '${id}' order by id`);
// Quantos ciclos de seguimentos do pedido estão ativos.
const ativos = async (id) => Number((await bd.sql(`select count(distinct (sequencia, ciclo)) from seguimentos where pedido_id = '${id}' and fechado_em is null`)).trim());
const limpa = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const texto = (page, sel) => page.$eval(sel, (x) => (x.hidden ? '' : x.innerText.replace(/\s+/g, ' ').trim())).catch(() => null);

async function entrar(conta, opcoes, relogio) {
  const ctx = await aparelho({ antes, ...(opcoes || {}) });
  // Com o relógio do browser parado noutra hora (às 10:00 de hoje, por exemplo), a sessão do stub (1 h a contar da hora real)
  // já estaria expirada para a página e o tempo real recusava-a («Invalid value for JWT claim "exp"»), conforme a hora a que
  // a suite corre. Como em registo-poucos-toques, a sessão dura o bastante para isso não contar.
  if (relogio) { stub.validade = Math.max(stub.validade, 10 * 86400); await ctx.clock.setFixedTime(new Date(relogio)); }
  const page = await abre(ctx, '#hoje');
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
const vista = async (page, v) => {
  await page.evaluate((h) => { location.hash = '#' + h; }, v);
  await page.waitForSelector('#v-' + v, { state: 'visible', timeout: 5000 }).catch(() => {});
  await espera(300);
};
// O que um colega (ou o site) gravou chega com a leitura seguinte: o stub não envia o tempo real.
const recarrega = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

const CONTROLO = `PED0081_${ANO}`, REGISTAR = `PED0082_${ANO}`, FALEI = `PED0083_${ANO}`;
// 8: um orçamento por aceitar na página («Aceitou: marcar a obra») e uma obra em execução parada à espera do cliente.
const ACEITOU = `PED0084_${ANO}`, PAUSA = `PED0085_${ANO}`;
const ACAO_DECIDIR = 'Cliente sem resposta depois do aceite: decidir';
const ddmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const CHAVE_TESTE = 'chave-de-teste-inventada-do-site';

try {
  await prepara('registo-redes');

  // ---------- Preparação (antes de abrir a página) ----------
  // Três pedidos com os seguimentos todos enviados (o último, ontem) e a perda por silêncio marcada para uma semana depois
  // desse envio: o de controlo (novo), o do «Registar contacto» (à espera do cliente, orçamento enviado) e o do «Falei
  // agora» (novo, do escritório). O quarto (8) é uma obra em execução em pausa «Falta resposta do cliente», também com
  // tudo enviado: não se perde, passa a decisão interna.
  const clone = (id, de, cliente, extra) => `insert into pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${id}', dados || jsonb_build_object('cliente', '${cliente}', 'prioridade', 'P3', 'prioridadeEntrada', 'P3', 'escalado', false,
      'entrouNoEstado', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) || '${JSON.stringify(extra)}'::jsonb, 1, now(), atualizado_por
    from pedidos where id = '${de}';`;
  const TRES = `'${CONTROLO}', '${REGISTAR}', '${FALEI}', '${PAUSA}'`;
  await bd.sql(`
    ${clone(CONTROLO, PED(1), 'Cliente Fictício Controlo', { dono: 'Chefe Teste' })}
    ${clone(REGISTAR, PED(3), 'Cliente Fictício Registar', { dono: 'Chefe Teste' })}
    ${clone(FALEI, PED(1), 'Cliente Fictício Falei', { dono: 'Escritório Teste' })}
    ${clone(ACEITOU, PED(3), 'Cliente Fictício Aceitou', { dono: 'Escritório Teste' })}
    ${clone(PAUSA, PED(4), 'Condomínio Fictício Pausa', { dono: 'Escritório Teste', estado: 'espera_cliente', esperaMotivo: 'pausa', esperaDe: 'em_execucao', falta: ['NIF'] })}
    update seguimentos set estado = 'enviado', ancora = seg_hoje() - 6, devido_em = seg_hoje() - 6, enviado_por = 'Teste', resultado = 'enviado',
      enviado_em = ((seg_hoje() - 6)::timestamp + interval '12 hours') at time zone 'Europe/Lisbon'
      where pedido_id in (${TRES}) and numero = 0;
    insert into seguimentos (pedido_id, sequencia, ciclo, numero, entrada, ancora, devido_em, canal, estado, enviado_em, enviado_por, resultado)
      select pedido_id, sequencia, ciclo, n, entrada, ancora, seg_hoje() - 1, canal, 'enviado',
        ((seg_hoje() - 1)::timestamp + interval '12 hours') at time zone 'Europe/Lisbon', 'Teste', 'enviado'
      from seguimentos, generate_series(1, 3) n where pedido_id in (${TRES}) and numero = 0;
    update pedidos set dados = jsonb_set(dados, '{entrouNoEstado}', to_jsonb(to_char((now() - interval '20 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
      where id = '${PED(1)}';
    insert into segredos (nome, hash) values ('site_entrada', '${crypto.createHash('sha256').update(CHAVE_TESTE).digest('hex')}');
  `);
  // A página só corre o motor depois das 07:00; o teste corre-o já, para não depender da hora a que corre.
  await bd.sql(`select public.seg_diario(public.seg_hoje())`);
  // 8: a perda já não é no dia seguinte ao último seguimento (ontem): é 7 dias depois dele, no próprio dia se for útil.
  const [{ amanha, semana, perda: diaPerda }] = await bd.json(`select (public.seg_hoje() + 1)::text as amanha, (public.seg_hoje() + 6)::text as semana, public.seg_dia_envio(public.seg_hoje() + 6, true)::text as perda`);
  const prox = await bd.json(`select p.id, q.tipo, q.devido::text as devido from pedidos p cross join lateral seg_proximo(p.id) q where p.id in (${TRES}) order by p.id`);
  const proxDe = (id) => prox.filter((x) => x.id === id);
  ok(prox.length === 4 && [CONTROLO, REGISTAR, FALEI].every((id) => proxDe(id).length === 1 && proxDe(id)[0].tipo === 'perdido' && proxDe(id)[0].devido === diaPerda),
    'preparação e 8: os três pedidos têm a perda por silêncio marcada para 7 dias depois do último seguimento (ou o dia útil seguinte)', { prox, diaPerda });
  ok(diaPerda >= semana && diaPerda > amanha, '8: a perda já não cai no dia seguinte ao último seguimento', { amanha, semana, diaPerda });
  ok(proxDe(PAUSA).length === 1 && proxDe(PAUSA)[0].tipo === 'decidir' && proxDe(PAUSA)[0].devido === diaPerda, '8: a obra em execução em pausa não tem perda marcada: passa a decisão interna nesse dia', proxDe(PAUSA));
  const acaoPausa = (await bd.json(`select acao, data::text as data from seg_acao('${PAUSA}')`))[0] || {};
  ok(/decisão interna/.test(acaoPausa.acao || '') && !/perdido/.test(acaoPausa.acao || '') && acaoPausa.data === diaPerda, '8: e a próxima ação que o motor escreve não fala em perda', acaoPausa);

  const E = await entrar(CONTAS.escritorio);
  const ep = E.page;

  // ===== 6. Os eventos levam todas as notas da gravação =====
  // O Alfa está em Novo há 20 dias (passou o prazo): a mudança de estado escala a prioridade e escreve duas notas.
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, PED(1));
  await ep.waitForSelector('#sheetWrap #fichaFalta');
  await maisDaFicha(ep, 'Precisa de visita');
  await formularioPronto(ep, '#t-acao');
  await ep.fill('#t-acao', 'Combinar o dia da visita de teste');
  await ep.click('#t-ok');
  const alfa = await ateQue(async () => { const x = await pedido(PED(1)); return x && x.dados.estado === 'visita_por_marcar' ? x : null; });
  ok(!!alfa && alfa.dados.escalado === true && alfa.dados.prioridade === 'P1', '6: a mudança de estado do Alfa escalou a prioridade (P2 para P1)', alfa && [alfa.dados.estado, alfa.dados.prioridade]);
  const notasAlfa = ((alfa && alfa.dados.historico) || []).map((x) => x.texto);
  ok(notasAlfa.some((t) => /^Escalado de P2 para P1/.test(t)) && notasAlfa.some((t) => /^Novo → Visita por marcar/.test(t)), '6: o histórico do pedido tem as duas notas', notasAlfa);
  const evAlfa = (await eventos(PED(1))).slice(-1)[0] || {};
  ok(/Escalado de P2 para P1/.test(evAlfa.texto || '') && /Novo → Visita por marcar/.test(evAlfa.texto || ''), '6: o evento da gravação guarda as duas notas, não só a última', evAlfa);
  ok(/^Escalado de P2 para P1: .* · Novo → Visita por marcar/.test(evAlfa.texto || ''), '6: pela ordem em que foram escritas, separadas por « · »', evAlfa.texto);
  ok(evAlfa.estado === 'visita_por_marcar' && evAlfa.prioridade === 'P1' && evAlfa.por === CONTAS.escritorio.email, '6: com o estado, a prioridade e a conta de quem gravou', evAlfa);
  await ep.click('#btnClose');

  // ===== 3. Pedido novo do site: aviso e selo, só dentro da aplicação =====
  // 7: antes de chegar algum pedido do site, Seguimentos di-lo, sem alarme.
  await vista(ep, 'seguimentos');
  const semSite = await ateQue(async () => (await texto(ep, '#sgSite')) || null);
  ok(/Ainda não chegou nenhum pedido do site ao registo/.test(semSite || ''), '7: sem nenhum pedido do site, Seguimentos avisa que ainda não chegou nenhum', semSite);
  ok(await ep.$eval('#sgSite', (x) => !x.classList.contains('alert') && !x.querySelector('button, a, input')), '7: o aviso é discreto e só de leitura', null);
  await vista(ep, 'gerir');
  ok(!(await texto(ep, '#toast') || '').includes('Pedido novo do site'), '3: antes de chegar o pedido não há aviso', await texto(ep, '#toast'));
  stub.limpa();
  const idSite = (await bd.sql(`begin; set local role anon; set local request.jwt.claims to '{"role":"anon"}';
    select public.pedido_do_site('${CHAVE_TESTE}', 'REF-REDES-1', 'orcamento', 'Cliente Inventado do Site', '910000000', 'inventado@exemplo.invalid', 'reparacao', 'Lisboa', 'Avaria inventada.'); commit;`)).trim();
  ok(/^PED\d{4}_\d{4}$/.test(idSite), 'preparação: o formulário do site criou um pedido', idSite);
  await recarrega(ep);
  const aviso = await ateQue(async () => { const t = await texto(ep, '#toast'); return t && /Pedido novo do site/.test(t) ? t : null; });
  ok(!!aviso, '3: chega o aviso «Pedido novo do site»', await texto(ep, '#toast'));
  ok(/Cliente Inventado do Site/.test(aviso || ''), '3: com o nome do cliente', aviso);
  ok((await ep.$$eval('#toast button', (xs) => xs.map((x) => x.innerText.trim()))).includes('Abrir'), '3: e com o botão «Abrir»', await texto(ep, '#toast'));
  const selo = () => ep.$eval(`tr.tb-r[data-id="${idSite}"]`, (x) => [...x.querySelectorAll('.tag-site')].map((y) => y.innerText.trim())).catch(() => null);
  ok(((await ateQue(async () => { const s = await selo(); return s && s.length ? s : null; })) || []).includes('Novo do site'), '3: a linha do pedido tem o selo «Novo do site»', await selo());
  ok((await ep.$$eval('tr.tb-r .tag-site', (xs) => xs.length)) === 1, '3: e só essa linha', await ep.$$eval('tr.tb-r .tag-site', (xs) => xs.length));
  await ep.click('#toast button:has-text("Abrir")');
  await ep.waitForSelector('#sheetWrap', { state: 'visible' });
  ok(limpa(await ep.textContent('#sheetSub')).startsWith(idSite), '3: «Abrir» abre o pedido do site', await ep.textContent('#sheetSub'));
  await ep.click('#btnClose');
  // 7: com o pedido do site no registo, Seguimentos mostra a hora (de Lisboa) a que entrou.
  const horaSite = (await bd.sql(`select to_char((dados ->> 'criado')::timestamptz at time zone 'Europe/Lisbon', 'DD/MM "às" HH24:MI') from pedidos where id = '${idSite}'`)).trim();
  await vista(ep, 'seguimentos');
  const comSite = await ateQue(async () => { const t = await texto(ep, '#sgSite'); return t && /Último pedido recebido do site/.test(t) ? t : null; });
  ok(!!comSite && comSite.includes(`Último pedido recebido do site: ${horaSite}`), '7: Seguimentos mostra a hora do último pedido recebido do site', { comSite, horaSite });
  ok(!/Ainda não chegou/.test(comSite || ''), '7: e o aviso de que nunca chegou nenhum sai', comSite);
  await vista(ep, 'gerir');
  // Nada sai para o cliente: nenhuma escrita desta página, o rascunho do primeiro contacto continua por enviar.
  const escritas = stub.registo.filter((r) => !/^\/auth\//.test(r.caminho) && (r.metodo !== 'GET' && !/\/rpc\/(seg_proximo|seg_acao|seg_cfg|seg_quem)$/.test(r.caminho)) && r.metodo !== 'HEAD');
  ok(escritas.every((r) => !/\/rpc\/(seg_enviar|guardar_pedido|seg_respondeu|seg_editar)/.test(r.caminho)), '3: o aviso não grava nem envia nada', escritas.map((r) => `${r.metodo} ${r.caminho}`));
  const segSite = await bd.json(`select numero, estado, enviado_em from seguimentos where pedido_id = '${idSite}'`);
  ok(segSite.length === 1 && segSite[0].estado === 'pendente' && !segSite[0].enviado_em, '3: o rascunho do primeiro contacto continua por enviar (nada foi enviado ao cliente)', segSite);
  ok((await eventos(idSite)).length === 1, '3: e o pedido só tem o evento da entrada', await eventos(idSite));
  // O mesmo pedido não volta a avisar neste aparelho.
  await recarrega(ep);
  await espera(1200);
  ok(!/Pedido novo do site/.test((await texto(ep, '#toast')) || ''), '3: o mesmo pedido não avisa duas vezes no mesmo aparelho', await texto(ep, '#toast'));
  // O técnico não recebe o aviso nem vê o selo (o que o técnico vê não muda).
  const Tec = await entrar(CONTAS.tecnico);
  await espera(800);
  await vista(Tec.page, 'gerir');
  ok(!/Pedido novo do site/.test((await texto(Tec.page, '#toast')) || '') && (await Tec.page.$$eval('.tag-site', (xs) => xs.length)) === 0, '3: o técnico não recebe o aviso nem vê o selo', await texto(Tec.page, '#toast'));
  // 7: o técnico não vê o indicador do site; o chefe vê-o, e continua lá depois de alguém pegar no pedido.
  await vista(Tec.page, 'seguimentos');
  await espera(500);
  ok((await texto(Tec.page, '#sgSite')) === '', '7: o técnico não vê o indicador do último pedido do site', await texto(Tec.page, '#sgSite'));
  const Che = await entrar(CONTAS.chefe);
  await vista(Che.page, 'seguimentos');
  const chefeSite = await ateQue(async () => { const t = await texto(Che.page, '#sgSite'); return t && /Último pedido recebido do site/.test(t) ? t : null; });
  ok(!!chefeSite && chefeSite.includes(horaSite), '7: o chefe também vê a hora do último pedido do site', { chefeSite, horaSite });
  // Alguém pegou no pedido (gravou-o): o selo sai.
  await bd.sql(`update pedidos set dados = dados || '{"atualizadoPor": "escritorio@registo-teste.invalid", "dono": "Escritório Teste"}'::jsonb, versao = versao + 1 where id = '${idSite}'`);
  await recarrega(ep);
  ok(await ateQue(async () => ((await selo()) || []).length === 0), '3: depois de alguém pegar no pedido, o selo sai', await selo());
  await vista(ep, 'seguimentos');
  ok(((await texto(ep, '#sgSite')) || '').includes(`Último pedido recebido do site: ${horaSite}`), '7: depois de alguém pegar no pedido, a hora do último pedido do site continua à vista', await texto(ep, '#sgSite'));

  // ===== 5. Avisos: a tarefa diária nunca correu; o chefe está vazio =====
  await bd.sql(`delete from config where chave = 'seguimentos_motor'`);
  ok(((await bd.json(`select valor ->> 'chefe' as chefe from config where chave = 'seguimentos'`))[0] || {}).chefe === '', 'preparação: o chefe está vazio na configuração', null);
  // O relógio da página fica no dia de hoje, às 06:00 e às 10:00 de Lisboa (os dois lados das 07:00).
  const hora = async (h) => (await bd.sql(`select to_char(((public.seg_hoje()::timestamp + interval '${h} hours') at time zone 'Europe/Lisbon') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)).trim();
  const AS_SEIS = await hora(6), AS_DEZ = await hora(10);
  // Antes das 07:00 a página não corre a tarefa: o aviso diz que nunca correu.
  const Cedo = await entrar(CONTAS.chefe, null, AS_SEIS);
  await vista(Cedo.page, 'seguimentos');
  const avCedo = await ateQue(async () => { const t = await texto(Cedo.page, '#sgAviso'); return t && /nunca correu/.test(t) ? t : null; });
  ok(!!avCedo, '5: sem nenhuma corrida registada, Seguimentos avisa que a tarefa diária nunca correu', await texto(Cedo.page, '#sgAviso'));
  // O papel «chefe» aparece na página como «Admin» (decisão do dono, 06/12/2026).
  ok(/Falta indicar o Admin/.test(avCedo || '') && /Definições/.test(avCedo || ''), '5: e avisa que falta indicar o Admin nas Definições', avCedo);
  ok(!stub.registo.some((r) => /\/rpc\/seg_correr$/.test(r.caminho)) && (await bd.json(`select 1 as x from config where chave = 'seguimentos_motor'`)).length === 0,
    '5: antes das 07:00 a página não corre a tarefa (o aviso é o que resta)', null);
  const TecCedo = await entrar(CONTAS.tecnico, null, AS_SEIS);
  await vista(TecCedo.page, 'seguimentos');
  await TecCedo.page.waitForLoadState('networkidle'); await espera(400);
  const avTec = await texto(TecCedo.page, '#sgAviso');
  ok(avTec === '', '5: o técnico não vê nem o aviso da tarefa (é o Admin que abre o Supabase) nem o do Admin (não mexe nas definições)', avTec);
  const EscCedo = await entrar(CONTAS.escritorio, null, AS_SEIS);
  await vista(EscCedo.page, 'seguimentos');
  const avEsc = await ateQue(async () => { const t = await texto(EscCedo.page, '#sgAviso'); return t && /Falta indicar o Admin/.test(t) ? t : null; });
  ok(!!avEsc && !/pg_cron|Supabase/.test(avEsc), '5: o escritório vê que falta indicar o Admin, sem o aviso da tarefa', avEsc);
  // Depois das 07:00 a primeira página aberta corre a tarefa e o aviso sai; o do chefe fica.
  const Tarde = await entrar(CONTAS.escritorio, null, AS_DEZ);
  await vista(Tarde.page, 'seguimentos');
  ok(!!(await ateQue(async () => (await bd.json(`select 1 as x from config where chave = 'seguimentos_motor'`)).length === 1)), '5: depois das 07:00 a página corre a tarefa diária', null);
  const avTarde = await ateQue(async () => { const t = await texto(Tarde.page, '#sgAviso'); return t !== null && !/nunca correu/.test(t) ? (t || 'vazio') : null; });
  ok(!!avTarde && /Falta indicar o Admin/.test(avTarde) && !/nunca correu/.test(avTarde), '5: o aviso da tarefa sai e o do Admin continua', avTarde);
  await bd.sql(`update config set valor = jsonb_set(valor, '{chefe}', '"Chefe Teste"'), versao = versao + 1 where chave = 'seguimentos'`);
  await recarrega(Tarde.page);
  ok(await ateQue(async () => (await texto(Tarde.page, '#sgAviso')) === ''), '5: com o chefe indicado, o aviso desaparece', await texto(Tarde.page, '#sgAviso'));

  // ===== 8. A espera antes da perda edita-se onde se editam os dias das sequências =====
  const cfgSegDe = async () => ((await bd.json(`select valor from config where chave = 'seguimentos'`))[0] || {}).valor || {};
  const devidoDe = async (id) => ((await bd.json(`select tipo, devido::text as devido from seg_proximo('${id}')`))[0] || {});
  ok(String((await cfgSegDe()).esperaPerdaDias) === '7', '8: a configuração de origem traz 7 dias de espera antes da perda', (await cfgSegDe()).esperaPerdaDias);
  const tc = Tarde.page;
  await vista(tc, 'prazos');
  await tc.waitForSelector('#sgc-espera', { state: 'attached' });
  ok((await tc.inputValue('#sgc-espera')) === '7', '8: Definições › Seguimentos mostra a espera antes da perda (7 dias)', await tc.inputValue('#sgc-espera').catch(() => null));
  ok(/7 dias depois do último seguimento/.test(limpa(await tc.textContent('#sgCfg'))), '8: e cada sequência diz que a perda é 7 dias depois do último seguimento', limpa(await tc.textContent('#sgCfg')).slice(0, 400));
  await tc.fill('#sgc-espera', '0');
  await tc.click('#sgCfg button:has-text("Guardar seguimentos")');
  await tc.waitForSelector('#sgc-err', { state: 'visible' });
  ok(/espera/i.test(await tc.textContent('#sgc-err')) && String((await cfgSegDe()).esperaPerdaDias) === '7', '8: uma espera de 0 dias é recusada e nada se grava', await tc.textContent('#sgc-err'));
  await tc.fill('#sgc-espera', '3');
  await tc.click('#sgCfg button:has-text("Guardar seguimentos")');
  ok(await ateQue(async () => String((await cfgSegDe()).esperaPerdaDias) === '3'), '8: mudar a espera para 3 dias fica gravado na configuração dos seguimentos', (await cfgSegDe()).esperaPerdaDias);
  ok((await cfgSegDe()).chefe === 'Chefe Teste' && !!((await cfgSegDe()).textos || {}).A, '8: sem perder o resto da configuração (chefe, textos)', Object.keys(await cfgSegDe()));
  const comTres = await devidoDe(CONTROLO);
  const esperadoTres = (await bd.sql(`select public.seg_dia_envio(public.seg_hoje() + 2, true)::text`)).trim();
  ok(comTres.tipo === 'perdido' && comTres.devido === esperadoTres, '8: e a base de dados passa a marcar a perda para 3 dias depois do último seguimento', { comTres, esperadoTres });
  await tc.waitForSelector('#sgc-espera', { state: 'attached' });
  await tc.fill('#sgc-espera', '7');
  await tc.click('#sgCfg button:has-text("Guardar seguimentos")');
  ok(await ateQue(async () => String((await cfgSegDe()).esperaPerdaDias) === '7'), '8: de volta aos 7 dias', (await cfgSegDe()).esperaPerdaDias);
  ok((await devidoDe(CONTROLO)).devido === diaPerda, '8: a perda volta ao dia de antes', await devidoDe(CONTROLO));

  // ===== 2. Perdidos por silêncio: 14 dias à vista, até reabrir ou «Visto» =====
  // O relógio da página fica numa segunda-feira já passada (09/03/2026: a sessão de teste não expira); os fechos são do sábado anterior, de há 16 dias, de domingo
  // (já reaberto) e de sexta (já visto).
  const perdido = (n, cliente, em, extra) => `insert into pedidos (id, dados, versao, atualizado, atualizado_por) values ('PED009${n}_${ANO}', jsonb_build_object(
      'cliente', '${cliente}', 'contacto', '900 000 09${n}', 'tipo', 'instalacao', 'origem', 'telefone', 'prioridade', 'P3', 'dono', 'Chefe Teste',
      'estado', 'perdido', 'motivo', 'sem resposta (primeiro contacto)', 'dataFecho', '${em}', 'entrouNoEstado', '${em}T08:00:00.000Z', 'criado', '2026-02-01T08:00:00.000Z',
      'historico', '[]'::jsonb, 'perdidoSilencio', jsonb_build_object('sequencia', 'A', 'ciclo', 1, 'em', '${em}', 'estado', 'novo', 'dono', 'Chefe Teste')) || '${JSON.stringify(extra || {})}'::jsonb, 1, now(), 'motor');
    insert into seguimentos (pedido_id, sequencia, ciclo, numero, entrada, ancora, devido_em, canal, estado, enviado_em, fechado_em, fecho)
      values ('PED009${n}_${ANO}', 'A', 1, 0, 'x', date '${em}' - 7, date '${em}' - 7, 'whatsapp', 'enviado', timestamptz '${em} 08:00+00' - interval '7 days', timestamptz '${em} 08:00+00', 'perdido');`;
  await bd.sql(`
    ${perdido(1, 'Cliente Fictício Sábado', '2026-03-07')}
    ${perdido(2, 'Cliente Fictício Antigo', '2026-02-21')}
    ${perdido(3, 'Cliente Fictício Reaberto', '2026-03-08')}
    ${perdido(4, 'Cliente Fictício Visto', '2026-03-06', { perdaVista: { em: '2026-03-06', por: 'Chefe Teste' } })}
    update pedidos set dados = jsonb_set(dados, '{perdidoSilencio,reabertoEm}', '"2026-03-08T12:00:00.000Z"') || '{"estado": "novo", "motivo": null}'::jsonb
      where id = 'PED0093_${ANO}'; -- o gatilho abre o ciclo seguinte, como numa reabertura
  `);
  const lista = await bd.json(`select pedido_id, perdido_em::text as em, reaberto from v_perdidos_silencio_lista where pedido_id like 'PED009%' order by pedido_id`);
  ok(lista.length === 4 && lista[0].em === '2026-03-07' && lista[2].reaberto === true, 'preparação: a vista tem os quatro fechos por silêncio', lista);
  const Seg = await entrar(CONTAS.escritorio, null, '2026-03-09T10:00:00Z');
  const sp = Seg.page;
  await vista(sp, 'seguimentos');
  const perd = await ateQue(async () => { const t = await texto(sp, '#sgPerd'); return t && /Sábado/.test(t) ? t : null; });
  ok(!!perd, '2: na segunda-feira, o pedido perdido por silêncio no sábado continua na lista', await texto(sp, '#sgPerd'));
  ok(!/Antigo/.test(perd || ''), '2: o de há mais de 14 dias já não aparece', perd);
  ok(!/Reaberto/.test(perd || ''), '2: o que já foi reaberto não aparece', perd);
  ok(!/Cliente Fictício Visto/.test(perd || ''), '2: o que alguém marcou como visto não aparece', perd);
  ok(!/esta semana/i.test((await texto(sp, '#h-sg-perd')) || 'esta semana'), '2: o título já não diz «esta semana»', await texto(sp, '#h-sg-perd'));
  const linhaSab = sp.locator('#sgPerd .lp', { hasText: 'Sábado' });
  const visiveis = await linhaSab.locator('.lb button').evaluateAll((xs) => xs.filter((x) => x.offsetParent !== null && !x.classList.contains('mais-b')).map((x) => x.innerText.trim()));
  ok(visiveis.length === 1 && visiveis[0] === 'Reabrir', '2: a linha tem uma só ação à vista («Reabrir»)', visiveis);
  await linhaSab.locator('.lb .mais-b').click();
  await sp.waitForSelector('.pop.menu button:has-text("Visto")');
  await sp.click('.pop.menu button:has-text("Visto")');
  const sab = await ateQue(async () => { const x = await pedido(`PED0091_${ANO}`); return x && x.dados.perdaVista ? x : null; });
  ok(!!sab && sab.dados.perdaVista.em === '2026-03-07' && sab.dados.perdaVista.por === CONTAS.escritorio.nome, '2: «Visto» fica gravado no pedido, com quem viu', sab && sab.dados.perdaVista);
  ok(!!sab && sab.dados.estado === 'perdido' && sab.dados.perdidoSilencio && !sab.dados.perdidoSilencio.reabertoEm, '2: «Visto» não reabre nem muda o estado', sab && sab.dados.estado);
  ok(await ateQue(async () => !/Sábado/.test((await texto(sp, '#sgPerd')) || '')), '2: e o pedido sai da lista', await texto(sp, '#sgPerd'));

  // ===== 1. Um contacto registado trava os seguimentos, como «Respondeu» =====
  ok((await ativos(REGISTAR)) === 1 && (await ativos(FALEI)) === 1 && (await ativos(CONTROLO)) === 1, 'preparação: os três pedidos continuam com os seguimentos ativos', [await ativos(REGISTAR), await ativos(FALEI), await ativos(CONTROLO)]);
  // «Registar contacto com o cliente», no «⋯» do próximo passo.
  await ep.reload();
  await ep.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome);
  await ep.waitForLoadState('networkidle');
  await espera(800);
  // 8: a folha do pedido mostra a data da perda que a base de dados calculou (já não «amanhã»).
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, CONTROLO);
  await ep.waitForSelector('#sheetBody button:has-text("O cliente respondeu")');
  const folhaControlo = limpa(await ep.textContent('#sheetBody'));
  ok(folhaControlo.includes(`Sem resposta, fica perdido a ${ddmm(diaPerda)}`), '8: a folha do pedido diz o dia da perda igual ao da base de dados', { diaPerda, folha: (folhaControlo.match(/Sem resposta[^.]*\./) || [])[0] });
  await ep.click('#btnClose');
  // 8: a obra em pausa não diz «fica perdido»: diz que passa a decisão interna, no mesmo dia.
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, PAUSA);
  await ep.waitForSelector('#sheetBody button:has-text("O cliente respondeu")');
  const folhaPausa = limpa(await ep.textContent('#sheetBody'));
  ok(folhaPausa.includes(`passa a decisão interna a ${ddmm(diaPerda)}`) && !/fica perdido a/.test(folhaPausa), '8: a folha da obra em pausa diz «passa a decisão interna», não «fica perdido»', (folhaPausa.match(/Sem resposta[^.]*\./) || [])[0]);
  await ep.click('#btnClose');
  // Seguimentos › «A seguir» mostra os próximos 7 dias: o dia da perda pode ficar um ou dois dias além disso quando
  // passa do fim de semana para segunda. O teste cobre os dois lados, conforme o dia em que corre.
  await vista(ep, 'seguimentos');
  const naJanela = diaPerda <= (await bd.sql(`select (public.seg_hoje() + 7)::text`)).trim();
  await ateQue(async () => { const t = await texto(ep, '#sgProx'); return t && (/Pausa/.test(t) || !naJanela) ? t : null; });
  await espera(300);
  const proxLista = (await texto(ep, '#sgProx')) || '';
  if (naJanela) {
    ok(/Condomínio Fictício Pausa Sem resposta depois do aceite: decisão interna/.test(proxLista), '8: em Seguimentos › «A seguir», a obra em pausa aparece como decisão interna, não como perda', proxLista);
    ok(/Cliente Fictício Controlo Sem resposta, fica perdido/.test(proxLista), '8: e o pedido sem aceite continua a aparecer como perda', proxLista);
  } else {
    ok(!/Fictício Pausa/.test(proxLista) && !/Fictício Controlo/.test(proxLista), '8: a perda marcada para além dos próximos 7 dias ainda não aparece em Seguimentos › «A seguir»', proxLista);
    ok(!/Fictício Pausa Sem resposta, fica perdido/.test(proxLista), '8: e a obra em pausa nunca aparece como perda', proxLista);
  }

  // 8: «Aceitou: marcar a obra» não cria o rascunho «Primeiro contacto» (o pedido já foi aceite).
  ok((await ativos(ACEITOU)) === 1, 'preparação: o orçamento por aceitar tem o ciclo do orçamento ativo', await ativos(ACEITOU));
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, ACEITOU);
  await ep.waitForSelector('#sheetWrap #fichaFalta');
  await maisDaFicha(ep, 'Aceitou: marcar a obra');
  await formularioPronto(ep, '#t-acao');
  await ep.fill('#t-acao', 'Combinar o dia da obra de teste');
  await ep.click('#t-ok');
  const aceitou = await ateQue(async () => { const x = await pedido(ACEITOU); return x && x.dados.estado === 'visita_por_marcar' ? x : null; });
  ok(!!aceitou && !!aceitou.dados.dataAceite, '8: «Aceitou: marcar a obra» deixa o pedido em «Visita por marcar», com a data do aceite', aceitou && [aceitou.dados.estado, aceitou.dados.dataAceite]);
  const segAceitou = await bd.json(`select sequencia, numero, estado, fecho from seguimentos where pedido_id = '${ACEITOU}' order by sequencia, numero`);
  ok(segAceitou.length > 0 && segAceitou.every((x) => x.sequencia === 'C' && x.fecho === 'mudou_estado'), '8: o ciclo do orçamento fecha e não nasce o rascunho «Primeiro contacto»', segAceitou);
  ok(!!aceitou && aceitou.dados.proximaAcao === 'Combinar o dia da obra de teste', '8: o pedido fica com a próxima ação que a pessoa escreveu', aceitou && aceitou.dados.proximaAcao);
  await espera(600);
  const folhaAceitou = limpa(await ep.textContent('#sheetBody').catch(() => ''));
  ok(!/Primeiro contacto: resposta/.test(folhaAceitou) && !(await ep.$('#sheetBody button:has-text("Recomeçar os seguimentos")')), '8: e a folha não mostra o «Primeiro contacto» nem «Recomeçar os seguimentos»', folhaAceitou.slice(0, 300));
  await ep.click('#btnClose').catch(() => {});

  await ep.evaluate((id) => { location.hash = '#p/' + id; }, REGISTAR);
  await ep.waitForSelector('#sheetAcoes .mais-b', { state: 'visible' });
  await ep.waitForSelector('#sheetBody button:has-text("O cliente respondeu")'); // os seguimentos já foram lidos
  await ep.click('#sheetAcoes .mais-b');
  await ep.click('.pop.menu button:has-text("Registar contacto com o cliente")');
  ok(await ateQue(async () => (await ativos(REGISTAR)) === 0), '1: «Registar contacto» fecha os seguimentos ativos do pedido', await bd.json(`select numero, estado, fecho from seguimentos where pedido_id = '${REGISTAR}' order by numero`));
  const segReg = await bd.json(`select numero, estado, fecho from seguimentos where pedido_id = '${REGISTAR}' order by numero`);
  ok(segReg.every((s) => s.fecho === 'respondeu') && (segReg.slice(-1)[0] || {}).estado === 'respondido', '1: fechados como em «Respondeu» (o último passo enviado conta como respondido)', segReg);
  const reg = await pedido(REGISTAR);
  ok(reg.dados.estado === 'espera_cliente' && reg.dados.proximaAcao === 'Definir a próxima ação: o cliente respondeu' && !!reg.dados.dataProximaAcao,
    '1: o pedido fica no mesmo estado, com a ação «Definir a próxima ação» para hoje (nunca sem próxima ação)', [reg.dados.estado, reg.dados.proximaAcao, reg.dados.dataProximaAcao]);
  ok((await eventos(REGISTAR)).some((e) => /Contacto com o cliente/.test(e.texto)), '1: e o contacto fica nos eventos', await eventos(REGISTAR));
  await ep.click('#btnClose');

  // «Falei agora com o cliente», no «Mudar» rápido do tablet.
  const Tab = await entrar(CONTAS.escritorio, { largura: 1024, altura: 768, tatil: true });
  const tp = Tab.page;
  await tp.waitForSelector('#hjFila .hj-l');
  const linhaFalei = tp.locator('#hjFila .hj-l', { hasText: 'Cliente Fictício Falei' });
  await linhaFalei.locator('button:has-text("Mudar")').click();
  await tp.waitForSelector('#mr-falei');
  await tp.check('#mr-falei');
  await tp.fill('#mr-acao', 'Voltar a ligar na próxima semana');
  await tp.click('.pop button:has-text("Guardar")');
  ok(await ateQue(async () => (await ativos(FALEI)) === 0), '1: «Falei agora com o cliente» fecha os seguimentos ativos do pedido', await bd.json(`select numero, estado, fecho from seguimentos where pedido_id = '${FALEI}' order by numero`));
  const fal = await pedido(FALEI);
  ok(fal.dados.estado === 'novo' && fal.dados.proximaAcao === 'Voltar a ligar na próxima semana', '1: com a próxima ação que a pessoa escreveu', [fal.dados.estado, fal.dados.proximaAcao]);
  const evFal = (await eventos(FALEI)).slice(-1)[0] || {};
  ok(/Contacto com o cliente/.test(evFal.texto || '') && /Próxima ação: Voltar a ligar/.test(evFal.texto || ''), '6: e o evento dessa gravação tem as duas notas (o contacto e a próxima ação)', evFal);

  // O dia em que ficariam perdidos (a tarefa diária, uma semana depois do último seguimento): só o de controlo, sem
  // contacto, se perde. Antes da decisão de 05/12/2026 a perda era no dia seguinte ao último seguimento, e este teste
  // corria a tarefa «três dias depois»; agora corre-a na véspera do dia da perda (nada se perde) e no próprio dia.
  ok((await pedido(CONTROLO)).dados.estado === 'novo', 'preparação: o pedido de controlo ainda está em Novo', null);
  const corre = (dia) => bd.sql(`select set_config('mdm.agora', ((date '${dia}' + time '10:00') at time zone 'Europe/Lisbon')::text, false); select public.seg_diario(public.seg_hoje());`);
  const vespera = (await bd.sql(`select (date '${diaPerda}' - 1)::text`)).trim();
  await corre(vespera);
  ok((await pedido(CONTROLO)).dados.estado === 'novo' && (await pedido(PAUSA)).dados.proximaAcao !== ACAO_DECIDIR, '8: na véspera (6 dias ou mais depois do último seguimento) ainda nada se perde nem passa a decisão', [vespera, (await pedido(CONTROLO)).dados.estado]);
  await corre(diaPerda);
  const depois = { c: (await pedido(CONTROLO)).dados, r: (await pedido(REGISTAR)).dados, f: (await pedido(FALEI)).dados, p: (await pedido(PAUSA)).dados };
  ok(depois.c.estado === 'perdido' && /^sem resposta/.test(depois.c.motivo || ''), '1 (controlo): sem contacto, o pedido fica perdido por silêncio nesse dia', [depois.c.estado, depois.c.motivo]);
  ok(depois.c.dataFecho === diaPerda && (depois.c.perdidoSilencio || {}).sequencia === 'A', '8: com a data do fecho no dia da perda, e reabre-se como antes', [depois.c.dataFecho, depois.c.perdidoSilencio]);
  ok(depois.r.estado === 'espera_cliente', '1: com o contacto registado, o pedido do orçamento não fica perdido', [depois.r.estado, depois.r.motivo]);
  ok(depois.f.estado === 'novo', '1: nem o do «Falei agora com o cliente»', [depois.f.estado, depois.f.motivo]);
  // 8: a obra em execução em pausa não se perde: fica com a ação interna para hoje e um evento.
  ok(depois.p.estado === 'espera_cliente' && depois.p.esperaDe === 'em_execucao' && depois.p.esperaMotivo === 'pausa', '8: a obra em pausa fica no mesmo estado, não «perdido»', [depois.p.estado, depois.p.esperaDe, depois.p.motivo]);
  ok(depois.p.proximaAcao === ACAO_DECIDIR && depois.p.dataProximaAcao === diaPerda, '8: com a ação interna «decidir» datada para esse dia', [depois.p.proximaAcao, depois.p.dataProximaAcao]);
  ok((await eventos(PAUSA)).filter((e) => /sem resposta depois do aceite/i.test(e.texto)).length === 1, '8: e um evento da escalada', await eventos(PAUSA));

  // ===== 8. Travões à perda automática: só a base de dados, com o relógio do motor fixado (2028) =====
  // Datas de 2028: 3, 10 e 17 de março são sextas; 11 é sábado; 13 e 20 são segundas; 23 e 30 são quintas; 1 de abril é
  // sábado e 3 é segunda; 24 de novembro e 1 de dezembro (feriado) são sextas, 4 de dezembro é segunda.
  const T = (n) => `PED07${String(n).padStart(2, '0')}_${ANO}`;
  const em = (dia, q) => bd.sql(`select set_config('mdm.agora', '${dia} 10:00+00', false); ${q}`);
  const novoPed = (id, estado, extra) => `insert into pedidos (id, dados, versao, atualizado, atualizado_por) values ('${id}', jsonb_build_object(
      'cliente', 'Cliente Fictício Travão ${id.slice(3, 7)}', 'contacto', '900 000 070', 'tipo', 'instalacao', 'origem', 'telefone', 'canal', 'whatsapp',
      'prioridade', 'P3', 'prioridadeEntrada', 'P3', 'dono', 'Escritório Teste', 'estado', '${estado}', 'porConfirmar', false,
      'entrouNoEstado', seg_iso(seg_agora()), 'criado', seg_iso(seg_agora()), 'proximaAcao', 'Ação de teste', 'dataProximaAcao', seg_hoje()::text,
      'historico', '[]'::jsonb) || '${JSON.stringify(extra || {})}'::jsonb, 1, now(), 'escritorio@registo-teste.invalid');`;
  // O passo inicial enviado a d0 e os três seguimentos enviados a dN (o último seguimento enviado é o de dN).
  const enviados = (id, d0, dN) => `
    update seguimentos set estado = 'enviado', ancora = date '${d0}', devido_em = date '${d0}', enviado_por = 'Teste', resultado = 'enviado',
      enviado_em = (date '${d0}' + time '12:00') at time zone 'Europe/Lisbon' where pedido_id = '${id}' and numero = 0 and fechado_em is null;
    insert into seguimentos (pedido_id, sequencia, ciclo, numero, entrada, ancora, devido_em, canal, estado, enviado_em, enviado_por, resultado)
      select pedido_id, sequencia, ciclo, n, entrada, ancora, date '${dN}', canal, 'enviado', (date '${dN}' + time '12:00') at time zone 'Europe/Lisbon', 'Teste', 'enviado'
      from seguimentos, generate_series(1, 3) n where pedido_id = '${id}' and numero = 0 and fechado_em is null;`;
  const proximo = async (id) => bd.json(`select sequencia, tipo, devido::text as devido from seg_proximo('${id}')`);
  const segs = (id) => bd.json(`select sequencia, ciclo, numero, estado, fecho, resultado from seguimentos where pedido_id = '${id}' order by sequencia, ciclo, numero`);
  const dadosDe = async (id) => ((await pedido(id)) || { dados: {} }).dados;
  const escaladas = async (id) => (await eventos(id)).filter((e) => /sem resposta depois do aceite/i.test(e.texto)).length;
  const pausa = (de, extra) => ({ esperaMotivo: 'pausa', esperaDe: de, falta: ['NIF'], ...(extra || {}) });
  const orc = (extra) => ({ esperaMotivo: 'decisao', esperaDe: 'cliente', num: `ORC0700_${ANO}`, valor: 1000, dataEnvio: '2028-03-01', ...(extra || {}) });

  await em('2028-03-01', `
    ${novoPed(T(1), 'novo')} ${novoPed(T(2), 'novo')} ${novoPed(T(3), 'novo')} ${novoPed(T(4), 'novo')} ${novoPed(T(5), 'novo')}
    ${novoPed(T(11), 'visita_por_marcar', { dataAceite: '2028-02-28' })}
    ${novoPed(T(12), 'visita_por_marcar', { ris: [{ num: '1/2028' }] })}
    ${novoPed(T(13), 'visita_por_marcar', { folha: { num: '1/2028' } })}
    ${novoPed(T(14), 'novo', { ri: { num: '2/2028' } })}
    ${novoPed(T(15), 'visita_por_marcar')}
    ${novoPed(T(16), 'espera_cliente', orc())}
    ${novoPed(T(17), 'visita_marcada')}
    ${novoPed(T(18), 'visita_marcada', { dataAceite: '2028-02-28', dataVisita: '2028-03-08', horaVisita: '10:00' })}
    ${novoPed(T(19), 'visita_por_marcar')}
    ${novoPed(T(21), 'espera_cliente', pausa('por_faturar'))}
    ${novoPed(T(22), 'espera_cliente', pausa('em_execucao'))}
    ${novoPed(T(23), 'espera_cliente', orc({ dataAceite: '2028-02-20' }))}
    ${novoPed(T(24), 'espera_cliente', pausa('orcamento_por_fazer'))}
    ${enviados(T(1), '2028-03-03', '2028-03-10')}
    ${enviados(T(2), '2028-03-03', '2028-03-11')}
    ${enviados(T(3), '2028-11-17', '2028-11-24')}
    ${enviados(T(4), '2028-03-16', '2028-03-23')}
    ${enviados(T(5), '2028-03-01', '2028-03-06')}
    ${enviados(T(19), '2028-03-01', '2028-03-02')}
    ${enviados(T(21), '2028-03-03', '2028-03-10')}
    ${enviados(T(22), '2028-03-03', '2028-03-10')}
    ${enviados(T(23), '2028-03-03', '2028-03-10')}
    ${enviados(T(24), '2028-03-03', '2028-03-10')}
    -- A ação que o motor tinha escrito pela regra antiga (perda no dia seguinte ao último seguimento), como na base real.
    update pedidos set dados = dados || '{"proximaAcao": "Aguardar resposta; sem resposta fica perdido a 11/03", "dataProximaAcao": "2028-03-11"}' where id in ('${T(1)}', '${T(21)}');
  `);

  // --- 8.1 A data da perda: 7 dias de calendário depois do último seguimento enviado, nunca ao fim de semana nem em feriado ---
  const umSo = (xs, tipo, devido) => xs.length === 1 && xs[0].tipo === tipo && xs[0].devido === devido;
  ok(umSo(await proximo(T(1)), 'perdido', '2028-03-17'), '8.1: último seguimento numa sexta (10/03): a perda fica para a sexta seguinte (17/03), não para sábado', await proximo(T(1)));
  ok(umSo(await proximo(T(2)), 'perdido', '2028-03-20'), '8.1: último seguimento num sábado (11/03): 7 dias depois é sábado, a perda passa para segunda (20/03)', await proximo(T(2)));
  ok(umSo(await proximo(T(3)), 'perdido', '2028-12-04'), '8.1: 7 dias depois cai no feriado de 1 de dezembro (sexta): a perda passa para segunda (04/12)', await proximo(T(3)));
  await bd.sql(`update config set valor = jsonb_set(valor, '{saltarFeriados}', 'false') where chave = 'seguimentos'`);
  ok(umSo(await proximo(T(3)), 'perdido', '2028-12-04'), '8.1: mesmo com «Só os fins de semana» nos envios, a perda nunca cai num feriado', await proximo(T(3)));
  await bd.sql(`update config set valor = jsonb_set(valor, '{saltarFeriados}', 'true') where chave = 'seguimentos'`);
  ok(umSo(await proximo(T(5)), 'perdido', '2028-03-13'), '8.1: último seguimento a 06/03 (segunda): perda a 13/03', await proximo(T(5)));
  await bd.sql(`update pedidos set dados = dados || '{"prioridade": "P1"}' where id = '${T(5)}'`);
  ok(umSo(await proximo(T(5)), 'perdido', '2028-03-13'), '8.1: num P1 os seguimentos são mais apertados, mas a espera antes da perda é a mesma semana', await proximo(T(5)));
  await bd.sql(`update pedidos set dados = dados || '{"prioridade": "P3"}' where id = '${T(5)}'`);
  await bd.sql(`update config set valor = jsonb_set(valor, '{esperaPerdaDias}', '3') where chave = 'seguimentos'`);
  ok(umSo(await proximo(T(5)), 'perdido', '2028-03-09'), '8.1: a espera lê-se da configuração (3 dias: perda a 09/03)', await proximo(T(5)));
  await bd.sql(`update config set valor = valor - 'esperaPerdaDias' where chave = 'seguimentos'`);
  ok(umSo(await proximo(T(5)), 'perdido', '2028-03-13'), '8.1: sem o valor na configuração (a que já existe na base real), vale 7 por omissão', await proximo(T(5)));
  await bd.sql(`update config set valor = jsonb_set(valor, '{sequencias,A,perdidoDia}', '20') where chave = 'seguimentos'`);
  ok(umSo(await proximo(T(5)), 'perdido', '2028-03-21'), '8.1: «nunca antes do dia» da sequência continua a valer (dia 20 depois de 01/03: 21/03)', await proximo(T(5)));
  await bd.sql(`update config set valor = jsonb_set(jsonb_set(valor, '{sequencias,A,perdidoDia}', '7'), '{esperaPerdaDias}', '7') where chave = 'seguimentos'; delete from pedidos where id = '${T(5)}';`);

  // --- 8.2 Um pedido já aceite não ganha o ciclo A ---
  for (const [n, que] of [[11, 'com data de aceite'], [12, 'com relatórios'], [13, 'com folha de obra'], [14, 'com um relatório de antes (ri)']])
    ok((await segs(T(n))).length === 0, `8.2: pedido ${que} em «${n === 14 ? 'Novo' : 'Visita por marcar'}»: não nasce o «Primeiro contacto»`, await segs(T(n)));
  const seg15 = await segs(T(15));
  ok(seg15.length === 1 && seg15[0].sequencia === 'A' && seg15[0].numero === 0 && seg15[0].estado === 'pendente', '8.2 (não regredir): sem aceite, o «Primeiro contacto» continua a nascer', seg15);
  // «Aceitou: marcar a obra»: do orçamento enviado para «Visita por marcar», com a data do aceite.
  await em('2028-03-02', `update pedidos set dados = dados || jsonb_build_object('estado', 'visita_por_marcar', 'dataAceite', '2028-03-02', 'esperaDe', null, 'esperaMotivo', null, 'entrouNoEstado', seg_iso(seg_agora())), versao = versao + 1 where id = '${T(16)}'`);
  const seg16 = await segs(T(16));
  ok(seg16.length === 1 && seg16[0].sequencia === 'C' && seg16[0].estado === 'respondido' && seg16[0].fecho === 'mudou_estado', '8.2: depois de «Aceitou: marcar a obra» o ciclo do orçamento fecha como resposta e não nasce o ciclo A', seg16);
  // «É preciso voltar»: a visita feita deixa um relatório e o pedido volta a «Visita por marcar».
  await em('2028-03-02', `update pedidos set dados = dados || jsonb_build_object('estado', 'visita_por_marcar', 'ris', '[{"num": "3/2028"}]'::jsonb, 'entrouNoEstado', seg_iso(seg_agora())), versao = versao + 1 where id = '${T(17)}'`);
  ok((await segs(T(17))).length === 0, '8.2: depois de «É preciso voltar» (o pedido já tem relatório) não nasce o ciclo A', await segs(T(17)));
  // Visita cancelada na agenda: o pedido aceite volta a «Visita por marcar».
  const marc = (await bd.sql(`insert into marcacoes (pedido_id, tipo, inicio, fim) values ('${T(18)}', 'visita', timestamptz '2028-03-08 10:00+00', timestamptz '2028-03-08 11:00+00') returning id`)).trim().split('\n')[0];
  await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email: CONTAS.escritorio.email })}'; set local mdm.agora to '2028-03-02 10:00+00'; select public.agenda_cancelar(${Number(marc)}); commit;`);
  ok((await dadosDe(T(18))).estado === 'visita_por_marcar', 'preparação: cancelar a visita devolve o pedido a «Visita por marcar»', (await dadosDe(T(18))).estado);
  ok((await segs(T(18))).length === 0, '8.2: depois de uma visita cancelada, o pedido já aceite não ganha o ciclo A', await segs(T(18)));
  // Um ciclo A aberto antes desta regra num pedido que entretanto ficou aceite (o que pode haver na base real): fecha
  // sem contar como resposta do cliente e o pedido não se perde.
  await em('2028-03-03', `update pedidos set dados = dados || '{"dataAceite": "2028-03-03"}', versao = versao + 1 where id = '${T(19)}'`);
  const seg19 = await segs(T(19));
  ok(seg19.length === 4 && seg19.every((x) => x.fecho === 'aceite') && !seg19.some((x) => x.estado === 'respondido'), '8.2: um ciclo A de antes num pedido já aceite fecha («aceite») sem contar como resposta', seg19);
  ok((await proximo(T(19))).length === 0, '8.2: e deixa de ter perda marcada', await proximo(T(19)));

  // --- 8.3 Aceite, em execução ou por faturar: nunca perdido por silêncio; decisão interna, uma só vez ---
  for (const [n, que] of [[21, 'por faturar, em pausa'], [22, 'em execução, em pausa'], [23, 'orçamento enviado num pedido já aceite']])
    ok(umSo(await proximo(T(n)), 'decidir', '2028-03-17'), `8.3: ${que}: em vez da perda, decisão interna a 17/03`, await proximo(T(n)));
  ok(umSo(await proximo(T(24)), 'perdido', '2028-03-17'), '8.3 (não regredir): pausa num pedido sem aceite (orçamento por fazer) continua com a perda marcada', await proximo(T(24)));
  const linhasAntes = Number((await bd.sql(`select count(*) from seguimentos where pedido_id in ('${T(21)}', '${T(22)}', '${T(23)}')`)).trim());

  // --- A tarefa diária, dia a dia ---
  const versoes = async () => (await bd.json(`select id, versao from pedidos where id in ('${T(1)}', '${T(2)}', '${T(21)}') order by id`)).map((x) => x.versao);
  let vAntes = null;
  for (const dia of ['2028-03-11', '2028-03-12', '2028-03-13', '2028-03-16']) {
    await em(dia, `select public.seg_diario(public.seg_hoje())`);
    const e = [(await dadosDe(T(1))).estado, (await dadosDe(T(24))).estado, (await dadosDe(T(21))).proximaAcao];
    ok(e[0] === 'novo' && e[1] === 'espera_cliente' && e[2] !== ACAO_DECIDIR, `8.1: a ${ddmm(dia)} (último seguimento a 10/03, uma sexta) nada se perde nem passa a decisão`, e);
    if (dia === '2028-03-11') {
      // A ação escrita pelo motor com a regra antiga acerta-se sozinha na primeira corrida: a página e a base dizem o mesmo.
      const a1 = await dadosDe(T(1)), a21 = await dadosDe(T(21)), a2 = await dadosDe(T(2));
      ok(a1.proximaAcao === 'Aguardar resposta; sem resposta fica perdido a 17/03' && a1.dataProximaAcao === '2028-03-17', '8.1: a ação «fica perdido a 11/03» que o motor tinha escrito passa a dizer 17/03', [a1.proximaAcao, a1.dataProximaAcao]);
      ok(a21.proximaAcao === 'Aguardar resposta; sem resposta passa a decisão interna a 17/03' && a21.dataProximaAcao === '2028-03-17', '8.3: e a do pedido por faturar deixa de falar em perda', [a21.proximaAcao, a21.dataProximaAcao]);
      ok(a2.proximaAcao === 'Ação de teste', '8.1: uma ação escrita por uma pessoa não é mudada', a2.proximaAcao);
      ok((await eventos(T(1))).length === 0 && (a1.historico || []).length === 0, '8.1: o acerto da data não deixa nota nem evento', [await eventos(T(1)), a1.historico]);
      vAntes = await versoes();
    }
  }
  ok(JSON.stringify(await versoes()) === JSON.stringify(vAntes), '8.1: nos dias seguintes a tarefa não volta a gravar esses pedidos', [vAntes, await versoes()]);
  const corrida = JSON.parse((await em('2028-03-17', `select public.seg_diario(public.seg_hoje())`)).trim().split('\n').pop());
  ok(corrida.perdidos === 2 && corrida.decisoes === 3, '8: a corrida de 17/03 conta 2 perdidos e 3 decisões internas', corrida);
  const t1 = await dadosDe(T(1)), t24 = await dadosDe(T(24));
  ok(t1.estado === 'perdido' && t1.motivo === 'sem resposta (primeiro contacto)' && t1.dataFecho === '2028-03-17' && (t1.perdidoSilencio || {}).estado === 'novo',
    '8.4 (não regredir): sem aceite, o pedido perde-se sozinho a 17/03, com o motivo e reabrível', [t1.estado, t1.motivo, t1.dataFecho, t1.perdidoSilencio]);
  ok(t24.estado === 'perdido' && t24.motivo === 'sem resposta (informação em falta)', '8.4 (não regredir): a pausa sem aceite também', [t24.estado, t24.motivo]);
  for (const [n, de] of [[21, 'por_faturar'], [22, 'em_execucao'], [23, 'cliente']]) {
    const d = await dadosDe(T(n));
    ok(d.estado === 'espera_cliente' && d.esperaDe === de && !d.motivo && !d.perdidoSilencio, `8.3: ${T(n)} não fica perdido: o estado não muda`, [d.estado, d.esperaDe, d.motivo]);
    ok(d.proximaAcao === ACAO_DECIDIR && d.dataProximaAcao === '2028-03-17' && d.dono === 'Escritório Teste', `8.3: ${T(n)} fica com a ação interna «decidir» para hoje, com o mesmo dono`, [d.proximaAcao, d.dataProximaAcao, d.dono]);
    ok((d.silencioEscalado || {}).em === '2028-03-17', `8.3: ${T(n)} fica marcado como escalado por silêncio`, d.silencioEscalado);
    ok((await escaladas(T(n))) === 1, `8.3: ${T(n)} tem um evento da escalada`, await eventos(T(n)));
    const sg = await segs(T(n));
    ok(sg.every((x) => x.fecho === 'escalado') && !sg.some((x) => x.estado === 'pendente'), `8.3: o ciclo de ${T(n)} fecha («escalado»), sem rascunhos novos para o cliente`, sg);
  }
  // Uma só vez: a mesma corrida outra vez, e as dos dias seguintes, não repetem a escalada nem criam rascunhos.
  for (const dia of ['2028-03-17', '2028-03-20', '2028-03-27']) await em(dia, `select public.seg_diario(public.seg_hoje())`);
  ok((await escaladas(T(21))) === 1 && (await escaladas(T(22))) === 1 && (await escaladas(T(23))) === 1, '8.3: correr outra vez (no dia e nos seguintes) não repete a escalada', [await escaladas(T(21)), await escaladas(T(22)), await escaladas(T(23))]);
  const linhasDepois = Number((await bd.sql(`select count(*) from seguimentos where pedido_id in ('${T(21)}', '${T(22)}', '${T(23)}')`)).trim());
  ok(linhasDepois === linhasAntes, '8.3: nem cria rascunhos novos para o cliente', { linhasAntes, linhasDepois });
  ok((await dadosDe(T(21))).estado === 'espera_cliente' && (await dadosDe(T(23))).estado === 'espera_cliente', '8.3: e os pedidos continuam por perder', null);
  // O sábado: T2 (perda a segunda, 20/03) passou pelas corridas de 17 e 20; T4 (perda a quinta, 30/03) só encontra a
  // tarefa a correr ao sábado e ao domingo: espera pela segunda.
  ok((await dadosDe(T(2))).estado === 'perdido' && (await dadosDe(T(2))).dataFecho === '2028-03-20', '8.1: o do sábado perdeu-se na segunda, 20/03', [(await dadosDe(T(2))).estado, (await dadosDe(T(2))).dataFecho]);
  for (const dia of ['2028-04-01', '2028-04-02']) {
    await em(dia, `select public.seg_diario(public.seg_hoje())`);
    ok((await dadosDe(T(4))).estado === 'novo', `8.1: com a perda vencida, a tarefa que corre a ${ddmm(dia)} (fim de semana) não dá o pedido por perdido`, (await dadosDe(T(4))).estado);
  }
  await em('2028-04-03', `select public.seg_diario(public.seg_hoje())`);
  ok((await dadosDe(T(4))).estado === 'perdido' && (await dadosDe(T(4))).dataFecho === '2028-04-03', '8.1: perde-se na segunda, 03/04', [(await dadosDe(T(4))).estado, (await dadosDe(T(4))).dataFecho]);
  // O que nunca se perde: o aceite com o ciclo A de antes, e o pedido sem aceite com o rascunho por enviar.
  ok((await dadosDe(T(19))).estado === 'visita_por_marcar' && (await dadosDe(T(15))).estado === 'visita_por_marcar' && (await dadosDe(T(11))).estado === 'visita_por_marcar',
    '8.2: um mês depois, os pedidos aceites em «Visita por marcar» continuam abertos', [(await dadosDe(T(19))).estado, (await dadosDe(T(15))).estado, (await dadosDe(T(11))).estado]);

  const todos = [E, Tec, Cedo, TecCedo, EscCedo, Tarde, Seg, Tab];
  ok(todos.flatMap((x) => x.ctx.erros).length === 0, 'sem erros de JavaScript', todos.flatMap((x) => x.ctx.erros));
  ok(todos.flatMap((x) => x.ctx.consola).length === 0, 'sem erros na consola', todos.flatMap((x) => x.ctx.consola));
  await fim();
} catch (e) { await rebentou(e); }
