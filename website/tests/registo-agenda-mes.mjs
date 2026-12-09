/* Registo: a agenda tem uma vista de mês (pedido do dono, 08/12/2026: «a agenda não devia ter um calendário?»).
   O relógio do browser fica parado numa segunda-feira (6 de março de 2028; sem feriados nas semanas à volta; 1 de março é uma
   quarta-feira), com dados inventados:
   - um seletor «Semana» | «Mês» junto das setas (no telemóvel «Dia» | «Mês»), guardado neste aparelho (sobrevive a recarregar);
   - o calendário de segunda a domingo com o cabeçalho «março de 2028», o primeiro dia na coluna certa, hoje destacado, os dias de
     outros meses esbatidos, as setas, «Hoje» e «Ir para» a mudarem de mês, feriados e ausências assinalados;
   - em cada dia as marcações em etiquetas curtas (hora e cliente) com a cor e o ícone do estado da grelha, a provisória
     tracejada com «?», a cancelada fora, até 3 por dia e «+N» para o resto;
   - tocar no dia abre a semana (no telemóvel, o dia); tocar numa etiqueta abre o detalhe da marcação; com uma bolha escolhida,
     tocar num dia abre a semana com as vagas acesas;
   - o técnico vê só as marcações dele (firmes e provisórias dele), sem bolhas nem arrastar;
   - um mês fora das semanas já lidas pede o intervalo à mesma vista da grelha; sem rede fica o que já havia;
   - 1366x768, iPad 1024x768 e telemóvel: alvos de 40 px ou mais, sem barra horizontal, sem janelas do browser, sem erros.
   Uso: node website/tests/registo-agenda-mes.mjs (ou website/tests/registo/correr.sh). */
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, stub, bd, contaPassos, semDialogos, CONTAS, PED } from './registo/comum.mjs';

try {
  await prepara('registo-agenda-mes');
  stub.validade = 800 * 86400; // o relógio do browser fica em 2028: a sessão não pode expirar por isso
  const TEC = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Teste'`))[0].id;
  await bd.sql(`insert into public.tecnicos (nome, cor, email, zonas) values ('Técnico Outro', '#AA3355', 'outro@registo-teste.invalid', '{}')`);
  const OUTRO = (await bd.json(`select id from public.tecnicos where nome = 'Técnico Outro'`))[0].id;
  const P = [0, 1, 2, 3, 4, 5, 6].map((n) => (n ? PED(n) : null));
  const poeEstado = (pedido, estado) => bd.sql(`update public.pedidos set dados = dados || '${JSON.stringify({ estado })}'::jsonb where id = '${pedido}'`);
  const marca = (pedido, dia, hora, estado, tec = TEC, tipo = 'visita') => bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem)
    values ('${pedido}', '${tipo}', array['${tec}']::uuid[], public.ag_hora('${dia}', '${hora}'), public.ag_hora('${dia}', '${hora.replace(/^\d\d/, (h) => String(Number(h) + 1).padStart(2, '0'))}'), '${estado}', 'escritorio')`);
  await bd.sql(`delete from public.marcacoes`);
  await poeEstado(P[6], 'visita_por_marcar');
  await marca(P[1], '2028-03-08', '10:00', 'marcada');
  await marca(P[2], '2028-03-08', '14:00', 'proposta');
  await marca(P[3], '2028-03-09', '09:00', 'confirmada', OUTRO);
  await marca(P[4], '2028-03-10', '11:00', 'proposta');
  await marca(P[5], '2028-03-11', '11:00', 'proposta', OUTRO);
  for (const [n, h] of [[1, '08:00'], [2, '09:00'], [3, '10:00'], [4, '11:00'], [5, '15:00']]) await marca(P[n], '2028-03-14', h, 'marcada');
  await marca(P[5], '2028-03-16', '11:00', 'cancelada');
  await marca(P[1], '2029-01-10', '10:00', 'marcada'); // fora das semanas lidas à partida
  await bd.sql(`insert into public.ausencias (tecnico, tipo, inicio, fim) values ('${TEC}', 'ferias', public.ag_hora('2028-03-20', '00:00'), public.ag_hora('2028-03-23', '00:00'))`);

  async function agendaMes(largura, altura, tatil, conta = CONTAS.escritorio) {
    const c = await aparelho({ largura, altura, tatil, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
    await c.clock.setFixedTime(new Date('2028-03-06T10:00:00Z'));
    const pg = contaPassos(await abre(c));
    await entra(pg, conta);
    await pg.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
    await pg.waitForLoadState('networkidle');
    await vaiAgenda(pg, largura > 640);
    return { c, pg, movel: largura <= 640 };
  }
  async function vaiAgenda(pg, largo) {
    await pg.evaluate(() => { location.hash = '#agenda'; });
    await pg.waitForSelector(largo ? '#agSemana .ag-grid:visible, #agMes .ag-md:visible' : '#agDia .ag-dnav:visible, #agMes .ag-md:visible', { timeout: 6000 });
    await espera(300);
  }
  // Recarregar a página: a sessão fica, e se pedir a entrada entra-se outra vez.
  async function recarrega(pg) {
    await pg.reload();
    const dentro = await pg.waitForFunction((n) => { const u = document.getElementById('userTxt'); return !!u && u.textContent === n; }, CONTAS.escritorio.nome, { timeout: 8000 }).then(() => true, () => false);
    if (!dentro) { await entra(pg, CONTAS.escritorio); await pg.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS.escritorio.nome); }
    await pg.waitForLoadState('networkidle');
  }
  const mesTxt = (pg) => pg.$eval('#agMesTxt', (x) => x.textContent.trim());
  const dia = (d) => `#agMes .ag-md[data-dia="${d}"]`;
  const etiquetas = (pg, d) => pg.$$eval(`#agMes .ag-md[data-dia="${d}"] .ag-mc`, (xs) => xs.map((x) => ({ t: x.innerText.replace(/\s+/g, ' ').trim(), id: x.getAttribute('data-id'), prov: x.classList.contains('prov'), borda: getComputedStyle(x).borderTopStyle,
    cor: getComputedStyle(x).borderLeftColor, ico: !!x.querySelector('svg'), q: !!x.querySelector('.ag-q'), alt: x.getBoundingClientRect().height })));
  const escolheMes = (A) => A.pg.click(A.movel ? '#agVMesM' : '#agVMes');
  const toastTxt = (pg) => pg.$eval('#toast', (x) => (x.hidden ? '' : x.innerText)).catch(() => '');

  for (const [largura, altura, tatil, nome] of [[1366, 768, false, '1366x768'], [1024, 768, true, 'iPad 1024x768']]) {
    const A = await agendaMes(largura, altura, tatil);
    const { pg } = A;
    // ---------- 1. O seletor e o cabeçalho ----------
    ok(await pg.$eval('#agMesSec', (x) => x.hidden) && await pg.$eval('#agSemana', (x) => x.offsetParent !== null), `1: ${nome}: a agenda abre na semana (o mês só aparece quando se escolhe)`);
    const botoes = await pg.$$eval('#agVSem, #agVMes', (xs) => xs.map((x) => x.textContent.trim() + ':' + x.getAttribute('aria-pressed')));
    ok(botoes.join('|') === 'Semana:true|Mês:false', `1: ${nome}: junto das setas há «Semana» | «Mês», com a semana escolhida`, botoes);
    await escolheMes(A);
    await espera(250);
    ok(await mesTxt(pg) === 'março de 2028', `1: ${nome}: o cabeçalho diz «março de 2028»`, await mesTxt(pg));
    ok(await pg.$eval('#agMesSec', (x) => !x.hidden && x.offsetParent !== null) && await pg.$eval('#agSemana', (x) => x.offsetParent === null), `1: ${nome}: o mês vê-se e a grelha da semana esconde-se`);
    ok(await pg.$eval('#agVMes', (x) => x.getAttribute('aria-pressed')) === 'true' || await pg.$eval('#agMVMes', (x) => x.getAttribute('aria-pressed')) === 'true', `1: ${nome}: «Mês» fica escolhido`);

    // ---------- 2. Os dias certos ----------
    const cab = await pg.$$eval('#agMes .ag-mth', (xs) => xs.map((x) => x.textContent.trim()));
    ok(cab.join(' ') === 'seg ter qua qui sex sáb dom', `2: ${nome}: de segunda a domingo`, cab);
    const dias = await pg.$$eval('#agMes .ag-md', (xs) => xs.map((x) => x.getAttribute('data-dia')));
    ok(dias.length === 35 && dias[0] === '2028-02-28' && dias[34] === '2028-04-02', `2: ${nome}: cinco semanas, de 28 de fevereiro a 2 de abril`, [dias.length, dias[0], dias[34]]);
    const col = await pg.evaluate(() => {
      const c = [...document.querySelectorAll('#agMes .ag-mth')].map((x) => Math.round(x.getBoundingClientRect().left));
      const d1 = document.querySelector('#agMes .ag-md[data-dia="2028-03-01"]').getBoundingClientRect();
      return { c, esq: Math.round(d1.left), idx: [...document.querySelectorAll('#agMes .ag-md')].findIndex((x) => x.getAttribute('data-dia') === '2028-03-01') % 7 };
    });
    ok(col.idx === 2 && col.esq === col.c[2], `2: ${nome}: o dia 1 (quarta-feira) cai na coluna «qua»`, col);
    const hoje = await pg.$$eval('#agMes .ag-md.hoje', (xs) => xs.map((x) => ({ d: x.getAttribute('data-dia'), atual: x.querySelector('.ag-mdn').getAttribute('aria-current'), bg: getComputedStyle(x.querySelector('.ag-mdn')).backgroundColor })));
    ok(hoje.length === 1 && hoje[0].d === '2028-03-06' && hoje[0].atual === 'date' && hoje[0].bg !== 'rgba(0, 0, 0, 0)', `2: ${nome}: só o dia 6 está destacado (hoje)`, hoje);
    const fora = await pg.$$eval('#agMes .ag-md.fora', (xs) => xs.map((x) => x.getAttribute('data-dia')));
    ok(fora.join() === '2028-02-28,2028-02-29,2028-04-01,2028-04-02', `2: ${nome}: os dias de outros meses ficam esbatidos`, fora);
    ok(await pg.$eval(dia('2028-02-29'), (x) => Number(getComputedStyle(x).opacity) < 1), `2: ${nome}: e esbatidos de facto (opacidade)`);

    // ---------- 3. As marcações no dia certo, com o aspeto certo ----------
    const d8 = await etiquetas(pg, '2028-03-08');
    ok(d8.length === 2 && /^10:00 Cliente Fictício Alfa$/.test(d8[0].t) && /^14:00 \? Cliente Fictício Beta$/.test(d8[1].t), `3: ${nome}: a quarta-feira 8 tem a firme (10:00) e a provisória (14:00, com «?»)`, d8);
    ok(!d8[0].prov && d8[0].borda === 'solid' && !d8[0].q && d8[0].ico, `3: ${nome}: a firme é de linha cheia, sem «?» e com o ícone do estado`, d8[0]);
    ok(d8[1].prov && d8[1].borda === 'dashed' && d8[1].q && d8[1].ico, `3: ${nome}: a provisória é tracejada, com «?» e com o ícone`, d8[1]);
    ok(d8[0].cor !== d8[1].cor, `3: ${nome}: a cor acompanha o estado (marcada e por confirmar diferem)`, [d8[0].cor, d8[1].cor]);
    const d9 = await etiquetas(pg, '2028-03-09');
    ok(d9.length === 1 && d9[0].cor !== d8[0].cor && /Gama/.test(d9[0].t), `3: ${nome}: a confirmada tem outra cor`, [d9, d8[0].cor]);
    ok((await etiquetas(pg, '2028-03-16')).length === 0, `3: ${nome}: a cancelada não aparece`);
    ok((await etiquetas(pg, '2028-03-07')).length === 0, `3: ${nome}: um dia sem marcações não tem etiquetas`);
    const d14 = await etiquetas(pg, '2028-03-14');
    const mais = await pg.$$eval(`${dia('2028-03-14')} .ag-mmais`, (xs) => xs.map((x) => x.textContent.trim()));
    ok(d14.length === 3 && d14.map((x) => x.t.slice(0, 5)).join() === '08:00,09:00,10:00' && mais.join() === '+2', `3: ${nome}: cinco marcações num dia: três etiquetas e «+2»`, [d14, mais]);
    ok(d14.every((x) => x.alt >= 40), `3: ${nome}: as etiquetas têm 40 px ou mais de altura`, d14.map((x) => x.alt));
    const aus = await pg.evaluate(() => { const x = document.querySelector('#agMes .ag-md[data-dia="2028-03-21"] .ag-mt.aus'); return x && { t: x.textContent.trim(), titulo: x.title }; });
    ok(aus && /Férias/.test(aus.t) && /Técnico Teste/.test(aus.titulo), `3: ${nome}: a ausência do técnico fica assinalada nos dias dela`, aus);
    ok(await pg.$(`${dia('2028-03-23')} .ag-mt.aus`) === null && await pg.$(`${dia('2028-03-19')} .ag-mt.aus`) === null, `3: ${nome}: e só nesses dias`);

    // ---------- 4. As setas, «Hoje» e «Ir para» ----------
    await pg.click('#agMesNext'); await espera(250);
    ok(await mesTxt(pg) === 'abril de 2028', `4: ${nome}: «mês seguinte» passa para abril de 2028`, await mesTxt(pg));
    ok((await pg.$$eval('#agMes .ag-md.hoje', (xs) => xs.length)) === 0 && (await pg.$$eval('#agMes .ag-md', (xs) => xs[0].getAttribute('data-dia'))) === '2028-03-27', `4: ${nome}: em abril nada está destacado e a grelha começa a 27 de março`);
    await pg.click('#agMesPrev'); await pg.click('#agMesPrev'); await espera(250);
    ok(await mesTxt(pg) === 'fevereiro de 2028', `4: ${nome}: duas vezes «mês anterior» chega a fevereiro de 2028`, await mesTxt(pg));
    await pg.click('#agMesHoje'); await espera(250);
    ok(await mesTxt(pg) === 'março de 2028' && (await pg.$$eval('#agMes .ag-md.hoje', (xs) => xs.length)) === 1, `4: ${nome}: «Hoje» volta a março de 2028`, await mesTxt(pg));
    await pg.fill('#agMesData', '2028-04-19'); await espera(300);
    ok(await mesTxt(pg) === 'abril de 2028' && await pg.$eval('#agMesData', (x) => x.value) === '2028-04-19', `4: ${nome}: «Ir para» 19 de abril salta para abril de 2028 e fica com o dia`, [await mesTxt(pg), await pg.$eval('#agMesData', (x) => x.value)]);
    const fer = await pg.evaluate(() => ['2028-04-14', '2028-04-25', '2028-04-20'].map((d) => { const x = document.querySelector(`#agMes .ag-md[data-dia="${d}"]`); const t = x.querySelector('.ag-mt.fer'); return { d, fer: x.classList.contains('fer'), t: t ? t.textContent.trim() : null }; }));
    ok(fer[0].fer && /Sexta-feira Santa/.test(fer[0].t) && fer[1].fer && /Dia da Liberdade/.test(fer[1].t) && !fer[2].fer && fer[2].t === null, `4: ${nome}: os feriados (14 e 25 de abril) ficam assinalados com o nome`, fer);
    await pg.fill('#agMesData', '2028-03-20'); await espera(300);
    ok(await mesTxt(pg) === 'março de 2028', `4: ${nome}: «Ir para» outra vez, de volta a março`);

    // ---------- 5. Tocar no dia abre a semana; tocar na etiqueta abre o detalhe ----------
    const cor8 = d8[0].cor, id8 = d8[0].id;
    await pg.click(`${dia('2028-03-08')} .ag-mc[data-id="${id8}"]`); await espera(300);
    const det = await pg.$eval('#agDetMes', (x) => x.innerText).catch(() => '');
    ok(/Cliente Fictício Alfa/.test(det) && await pg.$eval('#agMesSec', (x) => !x.hidden), `5: ${nome}: tocar na etiqueta abre o detalhe da marcação (e o mês continua à vista)`, det.slice(0, 120));
    ok(await pg.$eval(`${dia('2028-03-08')} .ag-mc[data-id="${id8}"]`, (x) => x.classList.contains('on')), `5: ${nome}: a etiqueta escolhida fica marcada`);
    await pg.click(`${dia('2028-03-15')} .ag-mdn`); await espera(300);
    ok(await pg.$eval('#agSemTxt', (x) => x.textContent.trim()) === 'Semana de 13 a 17 de março de 2028' && await pg.$eval('#agSemana', (x) => x.offsetParent !== null) && await pg.$eval('#agMesSec', (x) => x.hidden), `5: ${nome}: tocar no dia 15 abre a semana de 13 a 17 de março`, await pg.$eval('#agSemTxt', (x) => x.textContent));
    ok(await pg.$eval('#agVMes', (x) => x.getAttribute('aria-pressed')) === 'false', `5: ${nome}: e o seletor volta a dizer «Semana»`);
    await escolheMes(A); await espera(250);
    ok(await mesTxt(pg) === 'março de 2028', `5: ${nome}: «Mês» volta ao mês dessa semana`, await mesTxt(pg));
    const caixa = await pg.$eval(dia('2028-03-22'), (x) => { const r = x.getBoundingClientRect(); return { w: r.width, h: r.height }; });
    await pg.click(dia('2028-03-22'), { position: { x: caixa.w - 6, y: caixa.h - 6 } }); await espera(300);
    ok(await pg.$eval('#agSemTxt', (x) => x.textContent.trim()) === 'Semana de 20 a 24 de março de 2028', `5: ${nome}: tocar no espaço vazio do dia 22 também abre a semana`, await pg.$eval('#agSemTxt', (x) => x.textContent));
    // as cores da semana são as mesmas do mês
    await escolheMes(A); await espera(250);
    await pg.click(`${dia('2028-03-14')} .ag-mmais`); await espera(300);
    ok(await pg.$eval('#agSemTxt', (x) => x.textContent.trim()) === 'Semana de 13 a 17 de março de 2028', `5: ${nome}: «+2» abre a semana do dia 14`);
    ok((await pg.$$('#agSemana .ag-c.ag-m')).length >= 5, `5: ${nome}: e a grelha tem as cinco marcações desse dia`);
    await escolheMes(A); await espera(250);
    await pg.click(`${dia('2028-03-08')} .ag-mdn`); await espera(300);
    const corSemana = await pg.$eval(`#agSemana .ag-c[data-id="${id8}"]`, (x) => getComputedStyle(x).borderLeftColor).catch(() => null);
    ok(corSemana === cor8, `5: ${nome}: a mesma marcação tem a mesma cor na semana e no mês`, [corSemana, cor8]);
    ok(semDialogos(pg), `5: ${nome}: sem janelas do browser (confirm, alert)`, pg.__dialogos);

    // ---------- 6. A escolha guarda-se neste aparelho ----------
    await escolheMes(A); await espera(250);
    ok(await pg.evaluate(() => { try { return Object.keys(localStorage).some((k) => /agvista/.test(k)) && localStorage.getItem(Object.keys(localStorage).find((k) => /agvista/.test(k))) === '"mes"'; } catch (e) { return false; } }), `6: ${nome}: «Mês» fica guardado no aparelho`);
    await recarrega(pg);
    await vaiAgenda(pg, true);
    ok(await pg.$eval('#agMesSec', (x) => !x.hidden) && await mesTxt(pg) === 'março de 2028', `6: ${nome}: depois de recarregar a agenda abre no mês`, await mesTxt(pg).catch(() => null));
    await pg.click('#agMVSem'); await espera(250);
    await recarrega(pg);
    await vaiAgenda(pg, true);
    ok(await pg.$eval('#agMesSec', (x) => x.hidden) && await pg.$eval('#agSemana', (x) => x.offsetParent !== null), `6: ${nome}: escolhida a «Semana», recarregar volta à semana`);
    await escolheMes(A); await espera(250);

    // ---------- 7. Medidas: sem barra horizontal, alvos de 40 px, nada cortado ----------
    const m = await pg.evaluate(() => {
      const caixa = (x) => { const r = x.getBoundingClientRect(); return Math.min(r.width, r.height); };
      const sel = (s) => [...document.querySelectorAll(s)].filter((x) => x.offsetParent !== null);
      return { larg: document.documentElement.scrollWidth, janela: window.innerWidth,
        alvos: sel('#agMesPrev, #agMesNext, #agMesHoje, #agMesData, #agVSem, #agVMes, #agMVSem, #agMVMes, #agMes .ag-mdn, #agMes .ag-mc, #agMes .ag-mmais').map(caixa),
        cortes: sel('#agMes .ag-md').filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.getAttribute('data-dia')),
        titulo: (() => { const t = document.getElementById('agMesTxt').getBoundingClientRect(); return t.right <= window.innerWidth && t.left >= 0; })(),
        fonte: parseFloat(getComputedStyle(document.getElementById('agMesData')).fontSize) };
    });
    ok(m.larg <= m.janela && m.titulo, `7: ${nome}: sem barra horizontal e com o cabeçalho inteiro`, m);
    ok(m.alvos.length >= 20 && m.alvos.every((v) => v >= 40), `7: ${nome}: botões, dias e etiquetas com 40 px ou mais`, m.alvos.filter((v) => v < 40));
    ok(m.cortes.length === 0 && m.fonte >= 16, `7: ${nome}: nenhum dia deixa o texto sair da caixa e o campo de data tem 16 px`, m);
    ok(A.c.erros.length === 0, `7: ${nome}: sem erros de JavaScript`, A.c.erros);
    if (largura === 1024) await pg.screenshot({ path: process.env.MDM_CAPTURAS ? `${process.env.MDM_CAPTURAS}/mes-ipad.png` : '/dev/null' }).catch(() => {});
    await A.c.close();
  }

  // ---------- 8. O telemóvel: «Dia» | «Mês» ----------
  {
    const A = await agendaMes(390, 844, true);
    const { pg } = A;
    ok(await pg.$eval('#agDia', (x) => x.offsetParent !== null) && await pg.$eval('#agMesSec', (x) => x.hidden), '8: telemóvel: abre no dia, não no mês');
    const bt = await pg.$$eval('#agVDia, #agVMesM', (xs) => xs.map((x) => x.textContent.trim() + ':' + x.getAttribute('aria-pressed')));
    ok(bt.join('|') === 'Dia:true|Mês:false', '8: telemóvel: o seletor diz «Dia» | «Mês»', bt);
    await escolheMes(A); await espera(250);
    ok(await mesTxt(pg) === 'março de 2028' && await pg.$eval('#agDia', (x) => x.offsetParent === null), '8: telemóvel: «Mês» mostra março de 2028 e esconde o dia');
    const bm = await pg.$$eval('#agMesSec .ag-vista button', (xs) => xs.filter((x) => x.offsetParent !== null).map((x) => x.textContent.trim() + ':' + x.getAttribute('aria-pressed')));
    ok(bm.join('|') === 'Dia:false|Mês:true', '8: telemóvel: no mês o seletor também diz «Dia» | «Mês»', bm);
    const d8 = await etiquetas(pg, '2028-03-08');
    ok(d8.length === 2 && d8[1].prov && d8[1].q && d8[1].borda === 'dashed' && /^10:00/.test(d8[0].t) && !/Alfa/.test(await pg.$eval(`${dia('2028-03-08')} .ag-mc`, (x) => x.innerText)), '8: telemóvel: as etiquetas levam a hora, o estado e a provisória tracejada com «?»', d8);
    ok((await pg.$$eval(`${dia('2028-03-14')} .ag-mmais`, (xs) => xs.map((x) => x.textContent.trim()))).join() === '+2', '8: telemóvel: «+2» também aparece');
    const m = await pg.evaluate(() => {
      const caixa = (x) => { const r = x.getBoundingClientRect(); return Math.min(r.width, r.height); };
      const sel = (s) => [...document.querySelectorAll(s)].filter((x) => x.offsetParent !== null);
      return { larg: document.documentElement.scrollWidth, janela: window.innerWidth,
        alvos: sel('#agMesPrev, #agMesNext, #agMesHoje, #agMesData, #agMesSec .ag-vista button, #agMes .ag-mdn, #agMes .ag-md').map(caixa),
        cortes: sel('#agMes .ag-md').filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.getAttribute('data-dia')) };
    });
    ok(m.larg <= m.janela && m.cortes.length === 0, '8: telemóvel: sem barra horizontal e sem texto fora dos dias', m);
    ok(m.alvos.every((v) => v >= 40), '8: telemóvel: botões e dias com 40 px ou mais', m.alvos.filter((v) => v < 40));
    await pg.click(`${dia('2028-03-15')} .ag-mdn`); await espera(300);
    ok(await pg.$eval('#agDiaTxt', (x) => x.textContent.trim()) === 'quarta-feira, 15 de março de 2028', '8: telemóvel: tocar no dia 15 abre o dia (quarta-feira, 15 de março de 2028)', await pg.$eval('#agDiaTxt', (x) => x.textContent).catch(() => null));
    await pg.click('#agVMesM'); await espera(250);
    const cx = await pg.$eval(`${dia('2028-03-08')} .ag-mc`, (x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await pg.mouse.click(cx.x, cx.y); await espera(300);
    ok(await pg.$eval('#agDiaTxt', (x) => x.textContent.trim()) === 'quarta-feira, 8 de março de 2028', '8: telemóvel: tocar numa etiqueta (que não é alvo próprio) abre o dia dela');
    ok(semDialogos(pg) && A.c.erros.length === 0, '8: telemóvel: sem janelas do browser e sem erros de JavaScript', [pg.__dialogos, A.c.erros]);
    await A.c.close();
  }

  // ---------- 9. Com uma bolha escolhida, tocar num dia abre a semana com as vagas acesas ----------
  {
    const A = await agendaMes(1366, 768, false);
    const { pg } = A;
    await escolheMes(A); await espera(250);
    await pg.click('#agPor .ag-bolha:has-text("Cliente Fictício Zeta") .sg-meta'); await espera(400);
    const faixa = await pg.$eval('#agEscolhaMes', (x) => (x.hidden ? '' : x.innerText));
    ok(/A marcar: Cliente Fictício Zeta/.test(faixa) && /Toca num dia/.test(faixa) && await pg.$eval('#agEscolha', (x) => x.hidden), '9: com a bolha escolhida o mês diz «Toca num dia para ver as vagas»', faixa);
    ok((await pg.$$('#agMes .ag-vaga')).length === 0 && await pg.$eval('#agMesSec', (x) => !x.hidden), '9: o mês não tem vagas nem arrastar (não é preciso arrastar para o mês)');
    await pg.click(`${dia('2028-03-15')} .ag-mdn`); await espera(500);
    ok(await pg.$eval('#agSemTxt', (x) => x.textContent.trim()) === 'Semana de 13 a 17 de março de 2028', '9: tocar no dia 15 abre a semana desse dia');
    ok(await ateQue(async () => (await pg.$$(`#agSemana .ag-vaga[data-dia="2028-03-15"]:not(.indisp)`)).length > 0, 5000), '9: com as vagas desse dia acesas, para escolher a hora');
    ok(/A marcar: Cliente Fictício Zeta/.test(await pg.$eval('#agEscolha', (x) => (x.hidden ? '' : x.innerText))), '9: e a escolha continua na semana');
    await pg.click('#agEscolha .btn');
    await espera(200);
    ok(semDialogos(pg), '9: sem janelas do browser');
    await A.c.close();
  }

  // ---------- 10. Um mês fora das semanas já lidas vai buscar o seu intervalo; sem rede fica o que já havia ----------
  {
    const A = await agendaMes(1366, 768, false);
    const { pg } = A;
    await escolheMes(A); await espera(250);
    ok((await etiquetas(pg, '2028-03-14')).length === 3, '10: março mostra as marcações lidas à partida');
    await pg.fill('#agMesData', '2029-01-15'); await espera(200);
    ok(await mesTxt(pg) === 'janeiro de 2029', '10: «Ir para» janeiro de 2029');
    ok(await ateQue(async () => (await etiquetas(pg, '2029-01-10')).length === 1, 6000), '10: a marcação de janeiro de 2029 aparece (o mês pede o seu intervalo)');
    const e = (await etiquetas(pg, '2029-01-10'))[0];
    ok(e && /10:00 Cliente Fictício Alfa/.test(e.t), '10: com a hora e o cliente', e);
    await pg.fill('#agMesData', '2028-03-20'); await espera(300);
    ok((await etiquetas(pg, '2028-03-14')).length === 3, '10: voltar a março continua a mostrar as marcações de março');
    await A.c.setOffline(true); await espera(300);
    await pg.click('#agMesNext'); await espera(300);
    ok(await mesTxt(pg) === 'abril de 2028' && await pg.$eval('#agMes', (x) => x.querySelectorAll('.ag-md').length) >= 35, '10: sem rede o mês muda na mesma');
    await pg.click('#agMesPrev'); await espera(300);
    ok((await etiquetas(pg, '2028-03-14')).length === 3 && (await etiquetas(pg, '2028-03-08')).length === 2, '10: sem rede o mês mostra o que já tinha');
    await pg.fill('#agMesData', '2031-05-10'); await espera(400);
    ok(await mesTxt(pg) === 'maio de 2031' && (await pg.$$('#agMes .ag-mc')).length === 0 && await pg.$eval('#agMes', (x) => x.querySelectorAll('.ag-md').length) >= 28, '10: sem rede, um mês por ler mostra a grelha vazia, sem estragar');
    await pg.fill('#agMesData', '2029-01-15'); await espera(300);
    ok((await etiquetas(pg, '2029-01-10')).length === 1, '10: e o mês que já tinha sido lido continua à vista sem rede');
    await A.c.setOffline(false);
    ok(A.c.erros.length === 0, '10: sem erros de JavaScript', A.c.erros);
    await A.c.close();
  }

  // ---------- 11. O técnico vê o mês só com as marcações dele ----------
  {
    const A = await agendaMes(1366, 768, false, CONTAS.tecnico);
    const { pg } = A;
    await escolheMes(A); await espera(300);
    ok(await mesTxt(pg) === 'março de 2028', '11: o técnico também tem o mês');
    const todas = await pg.$$eval('#agMes .ag-mc', (xs) => xs.map((x) => ({ d: x.closest('.ag-md').getAttribute('data-dia'), t: x.innerText.replace(/\s+/g, ' ').trim(), prov: x.classList.contains('prov') })));
    ok(todas.some((x) => x.d === '2028-03-08' && /Alfa/.test(x.t) && !x.prov) && todas.some((x) => x.d === '2028-03-08' && x.prov && /Beta/.test(x.t)) && todas.some((x) => x.d === '2028-03-10' && x.prov && /Delta/.test(x.t)), '11: vê as firmes dele e as provisórias dele', todas);
    ok(!todas.some((x) => x.d === '2028-03-09') && !todas.some((x) => x.d === '2028-03-11'), '11: não vê as marcações de outro técnico (nem a firme de dia 9 nem a provisória de dia 11)', todas);
    ok(todas.length === 3 + 3, '11: só as dele (duas de dia 8, a provisória de dia 10 e as de dia 14)', todas.length);
    ok(await pg.$eval('#agPorSec', (x) => x.hidden) && (await pg.$$eval('#agPor .ag-bolha', (xs) => xs.filter((x) => x.offsetParent !== null).length)) === 0 && (await pg.$$('#agMes [data-arr], #agMes .ag-pega')).length === 0, '11: sem bolhas nem arrastar');
    const ausOutro = await pg.$(`${dia('2028-03-21')} .ag-mt.aus`);
    ok(!!ausOutro, '11: vê a ausência dele');
    await pg.click(`${dia('2028-03-08')} .ag-mc`); await espera(300);
    ok(/Cliente Fictício Alfa/.test(await pg.$eval('#agDetMes', (x) => x.innerText)), '11: tocar na etiqueta abre o detalhe');
    ok(A.c.erros.length === 0 && semDialogos(pg), '11: sem erros nem janelas do browser', A.c.erros);
    await A.c.close();
  }

  await fim();
} catch (e) { await rebentou(e); }
