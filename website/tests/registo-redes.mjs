/* Registo: redes de segurança (Postgres local, stub do Supabase; website/tests/registo/). Seis proteções que evitam perdas
   caladas, sem mudar regras do negócio:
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
   Os pedidos com os seguimentos todos enviados ficam com a perda marcada para amanhã: nada depende da hora a que corre.
   Uso: node website/tests/registo-redes.mjs (ou website/tests/registo/correr.sh). */
import crypto from 'node:crypto';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, formularioPronto, stub, bd, CONTAS, PED, ANO } from './registo/comum.mjs';

const antes = () => { try { localStorage.setItem('registo-simples', '0'); localStorage.setItem('registo-fila', 'meus'); } catch (e) { /* sem armazenamento */ } };
const pedido = async (id) => (await bd.json(`select id, versao, dados from pedidos where id = '${id}'`))[0] || null;
const eventos = (id) => bd.json(`select texto, estado, prioridade, por from eventos where pedido_id = '${id}' order by id`);
// Quantos ciclos de seguimentos do pedido estão ativos.
const ativos = async (id) => Number((await bd.sql(`select count(distinct (sequencia, ciclo)) from seguimentos where pedido_id = '${id}' and fechado_em is null`)).trim());
const limpa = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const texto = (page, sel) => page.$eval(sel, (x) => (x.hidden ? '' : x.innerText.replace(/\s+/g, ' ').trim())).catch(() => null);

async function entrar(conta, opcoes, relogio) {
  const ctx = await aparelho({ antes, ...(opcoes || {}) });
  if (relogio) await ctx.clock.setFixedTime(new Date(relogio));
  const page = await abre(ctx);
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
const CHAVE_TESTE = 'chave-de-teste-inventada-do-site';

try {
  await prepara('registo-redes');

  // ---------- Preparação (antes de abrir a página) ----------
  // Três pedidos com os seguimentos todos enviados e a perda por silêncio marcada para amanhã: o de controlo (novo), o do
  // «Registar contacto» (à espera do cliente, orçamento enviado) e o do «Falei agora» (novo, do escritório).
  const clone = (id, de, cliente, extra) => `insert into pedidos (id, dados, versao, atualizado, atualizado_por)
    select '${id}', dados || jsonb_build_object('cliente', '${cliente}', 'prioridade', 'P3', 'prioridadeEntrada', 'P3', 'escalado', false,
      'entrouNoEstado', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) || '${JSON.stringify(extra)}'::jsonb, 1, now(), atualizado_por
    from pedidos where id = '${de}';`;
  const TRES = `'${CONTROLO}', '${REGISTAR}', '${FALEI}'`;
  await bd.sql(`
    ${clone(CONTROLO, PED(1), 'Cliente Fictício Controlo', { dono: 'Chefe Teste' })}
    ${clone(REGISTAR, PED(3), 'Cliente Fictício Registar', { dono: 'Chefe Teste' })}
    ${clone(FALEI, PED(1), 'Cliente Fictício Falei', { dono: 'Escritório Teste' })}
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
  const amanha = (await bd.sql(`select (public.seg_hoje() + 1)::text`)).trim();
  const prox = await bd.json(`select p.id, q.tipo, q.devido::text as devido from pedidos p cross join lateral seg_proximo(p.id) q where p.id in (${TRES}) order by p.id`);
  ok(prox.length === 3 && prox.every((x) => x.tipo === 'perdido' && x.devido === amanha), 'preparação: os três pedidos têm a perda por silêncio marcada para amanhã', { prox, amanha });

  const E = await entrar(CONTAS.escritorio);
  const ep = E.page;

  // ===== 6. Os eventos levam todas as notas da gravação =====
  // O Alfa está em Novo há 20 dias (passou o prazo): a mudança de estado escala a prioridade e escreve duas notas.
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, PED(1));
  await ep.waitForSelector('#sheetWrap button:has-text("Precisa de visita")');
  await ep.click('#sheetWrap button:has-text("Precisa de visita")');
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
  const Cedo = await entrar(CONTAS.escritorio, null, AS_SEIS);
  await vista(Cedo.page, 'seguimentos');
  const avCedo = await ateQue(async () => { const t = await texto(Cedo.page, '#sgAviso'); return t && /nunca correu/.test(t) ? t : null; });
  ok(!!avCedo, '5: sem nenhuma corrida registada, Seguimentos avisa que a tarefa diária nunca correu', await texto(Cedo.page, '#sgAviso'));
  ok(/chefe/i.test(avCedo || '') && /Definições/.test(avCedo || ''), '5: e avisa que falta indicar o chefe nas Definições', avCedo);
  ok(!stub.registo.some((r) => /\/rpc\/seg_correr$/.test(r.caminho)) && (await bd.json(`select 1 as x from config where chave = 'seguimentos_motor'`)).length === 0,
    '5: antes das 07:00 a página não corre a tarefa (o aviso é o que resta)', null);
  const TecCedo = await entrar(CONTAS.tecnico, null, AS_SEIS);
  await vista(TecCedo.page, 'seguimentos');
  const avTec = await ateQue(async () => { const t = await texto(TecCedo.page, '#sgAviso'); return t && /nunca correu/.test(t) ? t : null; });
  ok(!!avTec && !/chefe/i.test(avTec), '5: o técnico vê o aviso da tarefa, mas não o do chefe (não mexe nas definições)', avTec);
  // Depois das 07:00 a primeira página aberta corre a tarefa e o aviso sai; o do chefe fica.
  const Tarde = await entrar(CONTAS.escritorio, null, AS_DEZ);
  await vista(Tarde.page, 'seguimentos');
  ok(!!(await ateQue(async () => (await bd.json(`select 1 as x from config where chave = 'seguimentos_motor'`)).length === 1)), '5: depois das 07:00 a página corre a tarefa diária', null);
  const avTarde = await ateQue(async () => { const t = await texto(Tarde.page, '#sgAviso'); return t !== null && !/nunca correu/.test(t) ? (t || 'vazio') : null; });
  ok(!!avTarde && /chefe/i.test(avTarde), '5: o aviso da tarefa sai e o do chefe continua', avTarde);
  await bd.sql(`update config set valor = jsonb_set(valor, '{chefe}', '"Chefe Teste"'), versao = versao + 1 where chave = 'seguimentos'`);
  await recarrega(Tarde.page);
  ok(await ateQue(async () => (await texto(Tarde.page, '#sgAviso')) === ''), '5: com o chefe indicado, o aviso desaparece', await texto(Tarde.page, '#sgAviso'));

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
  await ep.evaluate((id) => { location.hash = '#p/' + id; }, REGISTAR);
  await ep.waitForSelector('#sheetBody .passo-bar .mais-b', { state: 'visible' });
  await ep.waitForSelector('#sheetBody button:has-text("O cliente respondeu")'); // os seguimentos já foram lidos
  await ep.click('#sheetBody .passo-bar .mais-b');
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

  // O dia em que ficariam perdidos (a tarefa diária, três dias depois): só o de controlo, sem contacto, se perde.
  ok((await pedido(CONTROLO)).dados.estado === 'novo', 'preparação: o pedido de controlo ainda está em Novo', null);
  await bd.sql(`select set_config('mdm.agora', (now() + interval '3 days')::text, false); select public.seg_diario(public.seg_hoje());`);
  const depois = { c: (await pedido(CONTROLO)).dados, r: (await pedido(REGISTAR)).dados, f: (await pedido(FALEI)).dados };
  ok(depois.c.estado === 'perdido' && /^sem resposta/.test(depois.c.motivo || ''), '1 (controlo): sem contacto, o pedido fica perdido por silêncio nesse dia', [depois.c.estado, depois.c.motivo]);
  ok(depois.r.estado === 'espera_cliente', '1: com o contacto registado, o pedido do orçamento não fica perdido', [depois.r.estado, depois.r.motivo]);
  ok(depois.f.estado === 'novo', '1: nem o do «Falei agora com o cliente»', [depois.f.estado, depois.f.motivo]);

  const todos = [E, Tec, Cedo, TecCedo, Tarde, Seg, Tab];
  ok(todos.flatMap((x) => x.ctx.erros).length === 0, 'sem erros de JavaScript', todos.flatMap((x) => x.ctx.erros));
  ok(todos.flatMap((x) => x.ctx.consola).length === 0, 'sem erros na consola', todos.flatMap((x) => x.ctx.consola));
  await fim();
} catch (e) { await rebentou(e); }
