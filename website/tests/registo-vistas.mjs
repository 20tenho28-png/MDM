/* Registo: as vistas que vêm das vistas e funções SQL (painel.sql, seguimentos.sql, agenda.sql, contratos.sql) abrem sem erros, com
   os dados inventados da semente (Postgres local, stub do Supabase; website/tests/registo/).
   - Ao entrar, cada leitura das vistas SQL (v_passos, v_fila_humana, v_seguimentos_hoje, v_agenda, v_por_marcar, ...) e
     o RPC seg_correr respondem 200: a página encontra as três partes instaladas e mostra as vistas na navegação.
   - Números (#painel, chefe): os 12 passos com os 5 pedidos abertos e a fila do chefe com o pedido dele.
   - Seguimentos (#seguimentos): o orçamento enviado ao Cliente Fictício Gama («Orçamento 1/3»), criado pelo motor.
   - Agenda (#agenda): a linha do Técnico Teste e «Por marcar» com os pedidos da semente; «Sugerir» chama
     agenda_sugerir (função que devolve uma tabela) e recebe horas propostas.
   - Agenda › Contratos (#contratos): abre para o chefe (contratos e v_contrato_visitas lidos sem erro), ainda sem contratos.
   - O técnico abre Seguimentos e Agenda sem erros (Números não lhe aparece; ver registo-papeis.mjs).
   - Nenhum erro de JavaScript nem erro na consola.
   Uso: node website/tests/registo-vistas.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, CONTAS } from './registo/comum.mjs';

const VISTAS_SQL = ['v_passos', 'v_fila_humana', 'v_atrasos', 'v_funil', 'v_tempos', 'v_carga', 'v_followups', 'v_bloqueados', 'v_perdas', 'v_tendencia',
  'v_cobertura', 'v_config', 'v_seguimentos_hoje', 'v_seg_proximo', 'v_violacoes', 'v_taxa_resposta', 'v_perdidos_silencio_lista', 'v_dias_pagamento',
  'v_agenda', 'v_agenda_conflitos', 'v_por_marcar', 'contratos', 'v_contrato_visitas'];

async function entrar(conta) {
  const ctx = await aparelho({ antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) {} } });
  const page = await abre(ctx);
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
async function vista(page, v) {
  await page.evaluate((h) => { location.hash = '#' + h; }, v);
  await page.waitForSelector('#v-' + v, { state: 'visible', timeout: 5000 }).catch(() => {});
  await espera(300);
  return page.$eval('#v-' + v, (x) => (x.hidden ? null : x.innerText));
}

try {
  await prepara('registo-vistas');
  stub.limpa();
  const C = await entrar(CONTAS.chefe);
  for (const v of VISTAS_SQL) {
    const r = stub.registo.filter((x) => x.caminho.startsWith(`/rest/v1/${v}?`));
    ok(r.length > 0 && r.every((x) => x.status === 200), `0: a página leu ${v} sem erro`, r.map((x) => [x.status, x.erro]));
  }
  // A página só corre a tarefa do dia a partir das 07:00 (hora do aparelho); antes disso não a deve chamar.
  const correuSeg = stub.registo.some((x) => x.caminho === '/rest/v1/rpc/seg_correr' && x.status === 200);
  const chamouSeg = stub.registo.some((x) => x.caminho === '/rest/v1/rpc/seg_correr');
  const horaAparelho = await C.page.evaluate(() => new Date().getHours());
  if (horaAparelho >= 7) ok(correuSeg, '0: a tarefa do dia (seg_correr) correu ao abrir');
  else ok(!chamouSeg, '0: antes das 07:00 a página não chama a tarefa do dia (seg_correr)', horaAparelho);

  // Números.
  let txt = await vista(C.page, 'painel');
  ok(txt !== null, 'painel: a vista Números abre');
  ok(/Os 12 passos/.test(txt || '') && /5 itens abertos/.test(txt || ''), 'painel: os 12 passos com os 5 pedidos abertos (v_passos)', (txt || '').slice(0, 300));
  ok(/A tua fila/.test(txt || '') && /Cliente Fictício Alfa/.test(txt || ''), 'painel: a fila do chefe mostra o pedido dele (v_fila_humana)');

  // Seguimentos.
  txt = await vista(C.page, 'seguimentos');
  ok(txt !== null && /Cliente Fictício Gama/.test(txt) && /Orçamento 1\/3/.test(txt), 'seguimentos: o seguimento do orçamento enviado aparece', (txt || '').slice(0, 300));

  // Agenda.
  txt = await vista(C.page, 'agenda');
  ok(txt !== null && /Técnico Teste/.test(txt) && /Por marcar/.test(txt) && /Cliente Fictício Beta/.test(txt), 'agenda: o técnico e os pedidos por marcar aparecem', (txt || '').slice(0, 300));
  stub.limpa();
  await C.page.click('#v-agenda button:has-text("Sugerir") >> nth=0');
  const sug = await ateQue(() => stub.registo.find((x) => x.caminho === '/rest/v1/rpc/agenda_sugerir'), 5000);
  ok(sug && sug.status === 200 && sug.linhas > 0, 'agenda: «Sugerir» chama agenda_sugerir e recebe horas propostas', sug);
  await espera(500);

  // Agenda › Contratos.
  txt = await vista(C.page, 'contratos');
  ok(txt !== null && /Contratos de manutenção/.test(txt) && /nenhuma visita de contrato devida/.test(txt), 'contratos: a vista abre para o chefe, sem contratos', (txt || '').slice(0, 300));

  // O técnico.
  const T = await entrar(CONTAS.tecnico);
  ok((await vista(T.page, 'seguimentos')) !== null, 'técnico: Seguimentos abre');
  txt = await vista(T.page, 'agenda');
  ok(txt !== null && /Técnico Teste/.test(txt), 'técnico: a Agenda abre com a linha dele');

  const erros = C.ctx.erros.concat(T.ctx.erros), consola = C.ctx.consola.concat(T.ctx.consola);
  ok(erros.length === 0, 'sem erros de JavaScript', erros);
  ok(consola.length === 0, 'sem erros na consola', consola);
  await fim();
} catch (e) { await rebentou(e); }
