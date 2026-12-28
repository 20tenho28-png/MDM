/* Registo: duas pessoas mudam o mesmo pedido e as mudanças juntam-se sozinhas (28/12/2026). O técnico trabalha sem rede e,
   entretanto, o escritório mexe no mesmo pedido: quando a rede volta, o que só um mudou fica, e só se pergunta o que os dois
   mudaram para valores diferentes. Postgres local com os SQL de produção e dados inventados (website/tests/registo/), stub do
   Supabase, Chromium com o relógio parado num dia fixo.
   0.  A função da junção sozinha (o bloco «juntar» do index.html, sem browser): os casos à mão e centenas de casos gerados com
       uma semente fixa. O que só um mudou fica, nada desaparece, a ordem das duas chegadas não muda o resultado, repetir não
       muda nada e o estado nunca fica a meio.
   1.  Chegada, relatório, assinatura e entrega sem rede, com uma nota, a morada e o dono mudados pelo escritório.
   2.  Os dois acrescentam um relatório.   3. Os dois mudam a próxima ação (a dele e a minha, em palavras).
   4.  Os dois mudam o estado.             5. Dois campos em conflito, escolhidos um a um.
   6.  O escritório apaga o pedido.        7. O escritório grava três vezes enquanto o técnico tenta (e sem parar).
   8.  A resposta que se perde, com mais mudanças a seguir e com o escritório por cima.
   9.  Uma fila guardada por uma página sem a partida funciona como dantes.
   10. Sem espaço no aparelho.             11. Com rede: gravar junta, «Desfazer» não apaga o do outro, e o conflito diz o quê.
   12. As fichas dos clientes.             13. O que a base de dados recusa vai para «não entrou», com a razão.
   14. Um formulário aberto enquanto o pedido muda não repõe o que não se mexeu nele.
   15. Só um mudou o estado: a próxima ação é a dele, sem perguntas; a do outro vai para o histórico, com o nome e a hora, e uma
       mensagem do WhatsApp por responder continua a ver-se.
   16. Fechar um pedido a que o outro deu uma próxima ação: pergunta-se ao escritório (data para a frente), nunca ao técnico.
   17. Um relatório por dentro, sem browser: o que cada um mudou junta-se, o que os dois mudaram escolhe-se, com os dois
       textos, e as horas dos aparelhos não contam.
   Uso: node website/tests/registo-juntar.mjs [n.º do caso ...] (ou website/tests/registo/correr.sh). */
import fs from 'node:fs';
import path from 'node:path';
import { prepara, aparelho, abre, entra, ok, fim, rebentou, espera, ateQue, maisDaFicha, formularioPronto, stub, bd, CONTAS, PED, REGISTO } from './registo/comum.mjs';

const copia = (o) => JSON.parse(JSON.stringify(o));
const ord = (v) => (Array.isArray(v) ? v.map(ord) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = ord(v[k]); return o; }, {}) : v);
const igual = (a, b) => JSON.stringify(ord(a)) === JSON.stringify(ord(b));
const CASOS = {};

/* ---------- 0. A função, sem browser ---------- */
CASOS[0] = async () => {
  const bloco = /\/\/ juntar:inicio[^\n]*\n([\s\S]*?)\/\/ juntar:fim/.exec(fs.readFileSync(path.join(REGISTO, 'index.html'), 'utf8'));
  if (!ok(!!bloco, '0: a página tem o bloco da junção')) return;
  const JT = new Function(`${bloco[1]}\nreturn JT;`)();
  const junta = (p, m, a, o) => JT.junta(JT.resumo(p), m, a, o || { hoje: '2028-03-06', perguntar: true });
  const H = (n) => `2028-03-06T${String(8 + Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}:00.000Z`;
  const nota = (n, texto, por = 'X') => ({ em: H(n), texto, por });
  const base = { cliente: 'Cliente Fictício', localidade: 'Rua Inventada 1', dono: 'Rita', notas: null, estado: 'em_execucao', entrouNoEstado: H(0), proximaAcao: 'Seguir', dataProximaAcao: '2028-03-06', acumuladoH: 2, seguimentos: 0,
    obra: { equipa: 'Rui', fornecedor: 'Forn' }, historico: [nota(0, 'Registado')], ris: [{ id: 'ri1', obs: ['a'], guardadoEm: H(1) }] };
  const com = (o, h) => ({ ...copia(base), ...copia(o), ...(h ? { historico: base.historico.concat(h) } : {}) });

  // Os casos do pedido, um a um.
  let r = junta(base, com({ ris: [...base.ris, { id: 'ri2', obs: ['b'] }] }, [nota(5, 'Meu')]), com({ notas: 'Portão azul', localidade: 'Rua Inventada 2', dono: 'Ana' }, [nota(3, 'Dele')]));
  ok(!r.conflitos.length && r.mudou && r.doc.notas === 'Portão azul' && r.doc.localidade === 'Rua Inventada 2' && r.doc.dono === 'Ana' && r.doc.ris.length === 2, '0: campos diferentes juntam-se sem perguntas', r);
  ok(r.doc.historico.map((x) => x.texto).join() === 'Registado,Dele,Meu', '0: o histórico fica pela ordem da hora', r.doc.historico);
  ok(r.outros.sort().join() === 'dono,localidade,notas', '0: e sabe-se o que o outro mudou', r.outros);
  r = junta(base, com({ obra: { equipa: 'Zé', fornecedor: 'Forn' }, chegadas: { 7: H(9) } }), com({ obra: { equipa: 'Rui', fornecedor: 'Outro', dataInstalacao: '2028-03-09' }, chegadas: { 8: H(8) } }));
  ok(!r.conflitos.length && igual(r.doc.obra, { equipa: 'Zé', fornecedor: 'Outro', dataInstalacao: '2028-03-09' }) && igual(r.doc.chegadas, { 7: H(9), 8: H(8) }), '0: a obra e as chegadas juntam-se campo a campo', r.doc);
  r = junta(base, com({ ris: [{ id: 'ri1', obs: ['minha'] }] }), com({ ris: [{ id: 'ri1', obs: ['dele'] }] }));
  ok(r.conflitos.length === 1 && r.conflitos[0].k === 'ris.ri1' && r.doc.ris[0].obs[0] === 'dele' && !r.mudou, '0: o mesmo relatório mudado pelos dois é conflito, e fica o que lá está', r.conflitos);
  const comPdf = { caminho: 'p/a.pdf', em: H(4), de: H(5) };
  r = junta(base, com({ ris: [{ id: 'ri1', obs: ['a'], morada: 'M', guardadoEm: H(3) }] }), com({ ris: [{ id: 'ri1', obs: ['dele'], pdf: comPdf, guardadoEm: H(5) }] }));
  ok(!r.conflitos.length && igual(r.doc.ris[0].pdf, comPdf) && r.doc.ris[0].guardadoEm !== comPdf.de, '0: o PDF de um deles não passa por ser o do relatório junto', r.doc.ris[0]);
  r = junta(base, com({ proximaAcao: 'Minha' }), com({ dataProximaAcao: '2028-03-20' }));
  ok(r.conflitos.length === 1 && r.conflitos[0].k === 'proximaAcao' && r.doc.proximaAcao === 'Seguir' && r.doc.dataProximaAcao === '2028-03-20', '0: a próxima ação e a data andam juntas', r);
  r = junta(base, com({ dono: 'Ana' }), com({ dono: 'Ana', notas: 'x' }));
  ok(!r.conflitos.length && !r.mudou, '0: os dois a escrever o mesmo não é conflito nem nova gravação', r);
  r = junta(base, com({ notas: '', porConfirmar: false }), com({ notas: 'Dele' }));
  ok(!r.conflitos.length && r.doc.notas === 'Dele', '0: gravar vazio onde já estava vazio não conta como mudança', r.conflitos);

  // O estado é um bloco.
  const FEITO = { estado: 'por_faturar', entrouNoEstado: H(30), acumuladoH: 0, proximaAcao: 'Conferir', dataProximaAcao: '2028-03-07', entregaTecnica: { ri: 'ri1', em: H(30) }, ris: [{ id: 'ri1', obs: ['a'], assTec: 'data:image/png;base64,AAAA', guardadoEm: H(30) }] };
  const PAUSA = { estado: 'espera_cliente', esperaDe: 'em_execucao', esperaMotivo: 'pausa', entrouNoEstado: H(20), acumuladoPausa: 2, acumuladoH: 0, falta: ['Fotografias'], proximaAcao: 'Aguardar', dataProximaAcao: '2028-03-10' };
  r = junta(base, com(FEITO), com({ seguimentos: 1, ultimoSeguimento: H(10), notas: 'n' }));
  ok(!r.conflitos.length && r.doc.estado === 'por_faturar' && r.doc.entregaTecnica.ri === 'ri1' && r.doc.acumuladoH === 0 && r.doc.notas === 'n', '0: se só um mudou o estado, fica o dele, com a entrega', [r.conflitos, r.doc.estado]);
  r = junta(base, com(FEITO), com(PAUSA));
  ok(r.conflitos.length === 1 && r.conflitos[0].k === 'estado' && r.conflitos[0].partes.includes('proximaAcao') && r.doc.estado === 'espera_cliente' && r.doc.esperaDe === 'em_execucao' && !r.doc.entregaTecnica && r.doc.proximaAcao === 'Aguardar' && r.doc.falta.length === 1,
    '0: se os dois mudaram, é um só conflito, e o que lá está fica inteiro', [r.conflitos, r.doc]);
  ok(r.doc.ris[0].assTec && r.mudou, '0: e o relatório assinado entra na mesma');
  r = junta(base, com(FEITO), com({ estado: 'por_faturar', entrouNoEstado: H(25), proximaAcao: 'Conferir', dataProximaAcao: '2028-03-07', acumuladoH: 0 }));
  ok(!r.conflitos.length && r.doc.entrouNoEstado === H(25) && r.doc.entregaTecnica.ri === 'ri1', '0: os dois passaram ao mesmo estado: não se pergunta', [r.conflitos, r.doc.entrouNoEstado]);
  // Desde 28/12/2026 o relatório junta-se por dentro: só está em conflito se os dois mudaram a mesma parte dele.
  r = junta(base, com({ ...FEITO, ris: [{ ...FEITO.ris[0], obs: ['minha'] }] }), com({ ris: [{ id: 'ri1', obs: ['dele'] }] }));
  ok(r.conflitos.length === 1 && r.conflitos[0].k === 'estado' && r.conflitos[0].partes.includes('ris.ri1') && r.doc.estado === 'em_execucao', '0: a entrega não se separa do relatório que está em conflito', r.conflitos);
  ok(r.doc.ris[0].obs[0] === 'dele' && !r.doc.ris[0].assTec, '0: e a assinatura não fica no texto do outro antes de se escolher', r.doc.ris[0]);
  r = junta(base, com(FEITO), com({ ris: [{ id: 'ri1', obs: ['dele'], guardadoEm: H(40) }] }));
  ok(!r.conflitos.length && r.doc.estado === 'por_faturar' && r.doc.entregaTecnica.ri === 'ri1' && r.doc.ris[0].obs[0] === 'dele' && r.doc.ris[0].assTec === FEITO.ris[0].assTec && r.doc.ris[0].guardadoEm > H(40), '0: a entrega de um e o texto que só o outro mudou juntam-se', [r.conflitos, r.doc.ris]);
  // Só um mudou o estado: a próxima ação é a dele, sem perguntar, e a do outro não se perde.
  const HOJE = '2028-03-06', escr = { hoje: HOJE, perguntar: true }, tec = { hoje: HOJE, perguntar: false }, dele = { proximaAcao: 'Ligar ao cliente', dataProximaAcao: '2028-03-08' };
  for (const [quem, o] of [['escritório', escr], ['técnico', tec]]) {
    r = junta(base, com(FEITO), com({ ...dele, contacto: '900 000 099' }), o);
    ok(!r.conflitos.length && r.doc.estado === 'por_faturar' && r.doc.proximaAcao === 'Conferir' && r.doc.dataProximaAcao === '2028-03-07' && r.doc.contacto === '900 000 099' && r.deixada.lado === 'a' && r.deixada.acao.proximaAcao === 'Ligar ao cliente', `0 (${quem}): quem mudou o estado fica com a próxima ação`, [r.conflitos, r.doc.proximaAcao, r.deixada]);
    r = junta(base, com(dele), com(FEITO), o);
    ok(!r.conflitos.length && r.doc.proximaAcao === 'Conferir' && r.deixada.lado === 'm', `0 (${quem}): seja qual for o que chega primeiro`, [r.conflitos, r.deixada]);
  }
  r = junta(base, com({ ...FEITO, proximaAcao: 'Seguir', dataProximaAcao: '2028-03-06' }), com(dele), tec);
  ok(!r.conflitos.length && r.doc.proximaAcao === 'Ligar ao cliente' && !r.deixada, '0: se quem mudou o estado não mexeu na ação, fica a do outro', r.doc.proximaAcao);
  // Um cliente à espera de resposta continua a ver-se.
  const WA = { proximaAcao: 'Responder no WhatsApp', dataProximaAcao: HOJE, whatsappNovo: { em: H(20), n: 1, id: 'w1' }, contactoCliente: H(20) };
  r = junta(base, com(FEITO), com(WA), tec);
  ok(!r.conflitos.length && r.doc.proximaAcao === 'Conferir; responder no WhatsApp' && !r.doc.whatsappNovo.visto && !r.deixada, '0: a mensagem do WhatsApp por responder vai no fim da ação', [r.doc.proximaAcao, r.deixada]);
  const rep = junta(base, com(FEITO), r.doc, { ...tec, enviado: JT.marca(null, JT.resumo(base), com(FEITO)) });
  ok(!rep.conflitos.length && !rep.mudou && rep.doc.proximaAcao === 'Conferir; responder no WhatsApp', '0: e repetir (a resposta perdeu-se) não a tira nem a repete', [rep.conflitos, rep.doc.proximaAcao]);
  const outraA = junta(base, com({ ...FEITO, proximaAcao: 'Conferir com urgência' }), r.doc, { ...tec, enviado: JT.marca(null, JT.resumo(base), com(FEITO)) });
  ok(!outraA.conflitos.length && outraA.doc.proximaAcao === 'Conferir com urgência; responder no WhatsApp', '0: nem mudando a minha a seguir', [outraA.conflitos, outraA.doc.proximaAcao]);
  r = junta({ ...base, ...WA }, { ...com(FEITO), whatsappNovo: { ...WA.whatsappNovo, visto: H(29) } }, com({ ...WA, notas: 'n' }), tec);
  ok(r.doc.proximaAcao === 'Conferir', '0: uma mensagem já vista não', r.doc.proximaAcao);
  r = junta(base, com(FEITO), com({ proximaAcao: 'Ligação de marcação expirada: ligar ao cliente', dataProximaAcao: HOJE }), tec);
  ok(r.doc.proximaAcao === 'Conferir; ligação de marcação expirada: ligar ao cliente', '0: nem se esconde o cliente que não conseguiu marcar pela ligação', r.doc.proximaAcao);
  // Fechar um pedido a que o outro deu uma ação: só se pergunta com a data para a frente, e nunca ao técnico.
  const FECHO = { estado: 'perdido', motivo: 'Recusou', dataFecho: HOJE, proximaAcao: null, dataProximaAcao: null, entrouNoEstado: H(9) };
  r = junta(base, com(FECHO), com(dele), escr);
  ok(r.conflitos.length === 1 && r.conflitos[0].k === 'estado' && r.doc.estado === 'em_execucao' && r.doc.proximaAcao === 'Ligar ao cliente', '0: o escritório a fechar um pedido com uma ação para a frente escolhe', r.conflitos);
  for (const [nome, u, o] of [['ao técnico', dele, tec], ['ao escritório, se a ação era para hoje', { proximaAcao: 'Ligar ao cliente' }, escr]]) {
    r = junta(base, com(FECHO), com(u), o);
    ok(!r.conflitos.length && r.doc.estado === 'perdido' && !r.doc.proximaAcao && r.doc.motivo === 'Recusou' && r.deixada.acao.proximaAcao === 'Ligar ao cliente', `0: não se pergunta ${nome}: fecha, e a do outro vai para o histórico`, [r.conflitos, r.doc.estado, r.deixada]);
  }
  r = junta(base, com(FECHO), com(WA), tec);
  ok(!r.conflitos.length && r.doc.estado === 'em_execucao' && !r.doc.motivo && r.doc.proximaAcao === 'Responder no WhatsApp' && r.aberto.estado === 'perdido', '0: um pedido com uma mensagem do cliente por responder não fecha às escondidas', [r.doc.estado, r.aberto]);
  ok(junta(base, com(FECHO), com(WA), escr).conflitos.length === 1, '0: e ao escritório pergunta-se');
  r = junta({ ...base, prioridade: 'P3' }, com({ prioridade: 'P2', escalado: true, escaladoEm: '2028-03-06' }), com({ prioridade: 'P1' }));
  ok(!r.conflitos.length && r.doc.prioridade === 'P1' && r.doc.escalado, '0: a prioridade que subiu sozinha não ganha à que alguém escolheu', r.conflitos);

  // A resposta que se perdeu: o que está na base de dados é o que eu já tinha mandado.
  const env = JT.marca(null, JT.resumo(base), com({ notas: 'Primeira', dono: 'Ana' }));
  r = junta(base, com({ notas: 'Segunda', dono: 'Rita' }), com({ notas: 'Primeira', dono: 'Ana', localidade: 'Outra' }), { enviado: env, hoje: '2028-03-06', perguntar: true });
  ok(!r.conflitos.length && r.doc.notas === 'Segunda' && r.doc.dono === 'Rita' && r.doc.localidade === 'Outra' && r.outros.join() === 'localidade', '0: o que já era meu na base de dados não é um conflito, nem quando voltei atrás', [r.conflitos, r.outros]);
  // Relatórios de antes da lista (r.ri, sem id).
  const antigo = { ...copia(base), ri: { obs: ['velho'] } }; delete antigo.ris;
  r = junta(antigo, { ...copia(antigo), ris: [{ id: 'riL0', grupo: 'riL0', obs: ['velho'] }, { id: 'rix', obs: ['novo'] }], ri: undefined }, { ...copia(antigo), notas: 'n' });
  ok(!r.conflitos.length && r.doc.ris.length === 2 && !r.doc.ri && r.doc.notas === 'n', '0: um relatório de antes da lista não se repete nem se perde', r.doc.ris);
  // O histórico cheio.
  const cheio = { ...copia(base), historico: Array.from({ length: 60 }, (_, i) => nota(i, 'n' + i)) };
  r = junta(cheio, { ...copia(cheio), historico: cheio.historico.concat([nota(90, 'minha')]) }, { ...copia(cheio), historico: cheio.historico.concat([nota(80, 'dele 1'), nota(95, 'dele 2')]) });
  ok(r.doc.historico.length === 60 && r.doc.historico.slice(-3).map((x) => x.texto).join() === 'dele 1,minha,dele 2' && r.doc.historico[0].texto === 'n3', '0: o histórico fica com as 60 linhas mais novas', r.doc.historico.length);
  ok(JT.porHora([nota(5, 'b'), { texto: 'sem hora' }, nota(3, 'a')]).map((x) => x.texto).join() === 'a,b,sem hora', '0: uma linha sem hora fica a seguir à que tinha antes');
  const tam = JSON.stringify(JT.resumo({ ...com(FEITO), ris: [{ id: 'ri1', assTec: 'x'.repeat(60000), assCli: 'y'.repeat(60000) }] })).length;
  ok(tam < 800, '0: o que a fila guarda da partida é pequeno, mesmo com assinaturas grandes', tam);

  // Centenas de casos ao acaso, sempre os mesmos (semente fixa).
  let s = 20281228; const acaso = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const um = (l) => l[Math.floor(acaso() * l.length)], vez = (p) => acaso() < p;
  const SIMPLES = ['cliente', 'contacto', 'localidade', 'descricao', 'notas', 'dono', 'pasta', 'canal', 'tipo', 'dataPedido', 'campoNovo'];
  let relogio = 0, nId = 0;
  const partida = () => {
    const d = { historico: [] }; relogio = 10; nId = 0;
    SIMPLES.forEach((k) => { if (vez(0.7)) d[k] = um([null, '', 'v' + Math.floor(acaso() * 3)]); });
    Object.assign(d, { estado: um(['novo', 'visita_marcada', 'em_execucao', 'por_faturar']), entrouNoEstado: H(1), proximaAcao: 'pa0', dataProximaAcao: '2028-03-06', acumuladoH: um([0, 3]), seguimentos: um([0, 1]), escalado: false, prioridade: um(['P1', 'P2', 'P3']) });
    if (vez(0.6)) d.obra = { equipa: um(['', 'e1']), fornecedor: um([null, 'f1']) };
    if (vez(0.5)) d.extra = { c1: 'x' };
    if (vez(0.5)) d.folha = { num: '1/2028', linhas: [{ desc: 'a' }] };
    if (vez(0.5)) d.ris = Array.from({ length: 1 + Math.floor(acaso() * 3) }, () => ({ id: 'ri' + String(++nId).padStart(3, '0'), obs: ['o' + nId], assTec: '', guardadoEm: H(2) }));
    for (let i = 0, n = Math.floor(acaso() * 6); i < n; i++) d.historico.push(nota(vez(0.3) && i ? 2 + i : 3 + i, 'antes ' + i));
    return d;
  };
  // Uma pessoa mexe em algumas coisas. Só muda com as regras da página: um estado novo leva a hora, o relógio e a ação.
  const mexe = (b, quem) => {
    const d = copia(b), t = () => H(++relogio), diz = (x) => { (d.historico = d.historico || []).push(nota(relogio, `${quem}: ${x}`, quem)); if (vez(0.3)) d.historico.push(nota(relogio, `${quem}: ${x}, outra no mesmo instante`, quem)); };
    for (let n = Math.floor(acaso() * 8); n > 0; n--) {
      const op = um(['simples', 'simples', 'simples', 'acao', 'estado', 'obra', 'extra', 'chegada', 'riNovo', 'riMuda', 'folha', 'contacto', 'tira', 'mensagem']);
      if (op === 'simples') { const k = um(SIMPLES); d[k] = um([null, 'v' + Math.floor(acaso() * 4), quem + Math.floor(acaso() * 3)]); t(); diz(k); }
      if (op === 'tira') { delete d[um(SIMPLES)]; }
      if (op === 'acao' && !/^(resolvido|perdido)$/.test(d.estado)) { d.proximaAcao = um(['pa1', 'pa2', 'pa ' + quem]); d.dataProximaAcao = um(['2028-03-07', '2028-03-08']); t(); diz('ação'); }
      if (op === 'estado') {
        const para = um(['visita_marcada', 'em_execucao', 'por_faturar', 'espera_cliente', 'espera_fornecedor', 'resolvido', 'perdido'].filter((x) => x !== d.estado)); const pausa = /^espera/.test(para);
        Object.assign(d, { esperaDe: pausa ? (/^espera/.test(d.estado) ? d.esperaDe : d.estado) : null, esperaMotivo: pausa ? 'pausa' : null, acumuladoPausa: pausa ? 5 : 0, acumuladoH: 0, entrouNoEstado: t(), estado: para });
        delete d.entregaTecnica;
        if (/^(resolvido|perdido)$/.test(para)) Object.assign(d, { proximaAcao: null, dataProximaAcao: null, motivo: 'm ' + quem, dataFecho: '2028-03-06' });
        else Object.assign(d, { proximaAcao: 'pa de ' + para, dataProximaAcao: '2028-03-09', motivo: null, dataFecho: null });
        if (para === 'por_faturar' && (d.ris || []).length) { const x = um(d.ris); x.assTec = 'ass ' + quem; x.guardadoEm = d.entrouNoEstado; d.entregaTecnica = { ri: x.id, em: d.entrouNoEstado }; }
        if (pausa) d.seguimentos = 0;
        if (!d.escalado && d.prioridade !== 'P1' && vez(0.3)) Object.assign(d, { prioridade: d.prioridade === 'P3' ? 'P2' : 'P1', escalado: true, escaladoEm: '2028-03-06' });
        diz('estado ' + para);
      }
      if (op === 'obra') { d.obra = { ...(d.obra || {}), [um(['equipa', 'fornecedor', 'riNum'])]: um(['', 'o1', 'o ' + quem]) }; t(); diz('obra'); }
      if (op === 'extra') { d.extra = { ...(d.extra || {}), [um(['c1', 'c2'])]: um(['e1', 'e ' + quem]) }; t(); }
      if (op === 'chegada') { d.chegadas = { ...(d.chegadas || {}), [um([1, 2, 3])]: t() }; diz('chegada'); }
      if (op === 'riNovo') { const x = { id: 'ri' + String(++nId).padStart(3, '0'), obs: [quem], assTec: '', guardadoEm: t() }; d.ris = (d.ris || []).concat([x]); diz('relatório'); }
      if (op === 'riMuda' && (d.ris || []).length) { const x = um(d.ris); x.obs = [quem + relogio]; x.guardadoEm = t(); diz('relatório mudado'); }
      if (op === 'folha') { d.folha = { ...(d.folha || { num: '1/2028' }), linhas: [{ desc: um(['a', 'b', quem]) }] }; t(); diz('folha'); }
      if (op === 'mensagem' && !/^(resolvido|perdido)$/.test(d.estado)) { Object.assign(d, { whatsappNovo: { em: t(), n: 1, id: 'w' + relogio }, contactoCliente: H(relogio), proximaAcao: 'Responder no WhatsApp', dataProximaAcao: '2028-03-06' }); diz('mensagem'); }
      if (op === 'contacto') { d.ultimoContacto = t(); diz('contacto'); }
    }
    return d;
  };
  const conta = {}, falhou = (k, extra) => { conta[k] = (conta[k] || 0) + 1; if (conta[k] === 1) conta[k + ' (o primeiro)'] = extra; };
  let comConf = 0, semConf = 0, comEstado = 0, semPergunta = 0, comMensagem = 0, ficouAberto = 0;
  const R = (k, v) => JT.resumoDe(k, v), N = 900;
  for (let i = 0; i < N; i++) {
    const b = partida(), a = mexe(b, 'A'), c = mexe(b, 'B'), antes = JSON.stringify([b, a, c]);
    const o = { hoje: '2028-03-07', perguntar: vez(0.5) }; // hoje: metade das ações do outro são para a frente
    const x = junta(b, a, c, o), y = junta(b, c, a, o), pb = JT.partes(b), pa = JT.partes(a), pc = JT.partes(c), px = JT.partes(x.doc), py = JT.partes(y.doc);
    const todas = new Set([pb, pa, pc, px, py].flatMap((o) => Object.keys(o))), presas = new Set(x.conflitos.flatMap((z) => z.partes));
    if (JSON.stringify([b, a, c]) !== antes) falhou('mexeu nos documentos que recebeu', i);
    if (x.conflitos.length) comConf++; else semConf++;
    if (presas.has('estado')) comEstado++;
    const moveu = (p) => R('estado', p.estado) !== R('estado', pb.estado), mexeu = (p, k) => R(k, p[k]) !== R(k, pb[k]), acaoT = (d) => String(d.proximaAcao || '');
    // Só um mudou o estado: a ação é a dele (com o aviso da mensagem, se a há), nunca se pergunta por ela, e a do outro fica dita.
    const so = moveu(pa) !== moveu(pc) ? (moveu(pa) ? [a, c, pa, pc, 'a'] : [c, a, pc, pa, 'm']) : null, fechado = (d) => /^(resolvido|perdido)$/.test(d.estado);
    if (so) {
      const [q, u, pq, pu, ladoU] = so, porResponder = mexeu(pu, 'whatsappNovo') && x.doc.whatsappNovo && !x.doc.whatsappNovo.visto;
      if (presas.has('proximaAcao') && !presas.has('estado')) falhou('perguntou pela ação de quem não mudou o estado', [i, x.conflitos]);
      if (presas.has('estado') && !x.conflitos[0].partes.some((k) => /^(ris\.|folha)/.test(k)) && !(o.perguntar && fechado(q) && (porResponder || (mexeu(pu, 'proximaAcao') && u.dataProximaAcao > o.hoje)))) falhou('perguntou pelo fecho sem ser preciso', [i, o, q.estado, u.proximaAcao, u.dataProximaAcao]);
      if (!presas.has('estado')) {
        if (x.aberto) { ficouAberto++; if (o.perguntar || !fechado(q) || !porResponder || fechado(x.doc)) falhou('ficou aberto sem razão', i); }
        else if (mexeu(pq, 'proximaAcao') || fechado(q)) {
          if (acaoT(x.doc).replace(/; responder no WhatsApp$/, '') !== acaoT(q)) falhou('a ação não é a de quem mudou o estado', [i, q.proximaAcao, u.proximaAcao, x.doc.proximaAcao]);
          const perdida = mexeu(pu, 'proximaAcao') && u.proximaAcao && R('proximaAcao', pu.proximaAcao) !== R('proximaAcao', pq.proximaAcao) && !(porResponder && acaoT(u) === 'Responder no WhatsApp' && !fechado(q));
          if (perdida) semPergunta++;
          if (!!x.deixada !== !!perdida || (perdida && (x.deixada.lado !== ladoU || x.deixada.acao.proximaAcao !== u.proximaAcao || y.deixada.acao.proximaAcao !== u.proximaAcao))) falhou('a ação do outro perdeu-se sem se dizer', [i, u.proximaAcao, x.deixada]);
        }
        if (porResponder) { comMensagem++; if (fechado(x.doc) || (acaoT(x.doc) !== acaoT(u) && !/responder no WhatsApp$/i.test(acaoT(x.doc)))) falhou('a mensagem por responder deixou de se ver', [i, x.doc.estado, x.doc.proximaAcao]); }
      }
    } else if (x.deixada || x.aberto) falhou('resolveu sozinho sem ser só um a mudar o estado', i);
    for (const k of todas) {
      const h = [pb, pa, pc, px, py].map((o) => R(k, o[k])), [hb, ha, hc, hx, hy] = h;
      if (presas.has(k)) { if (hx !== hc || hy !== ha) falhou('num conflito tem de ficar o que lá está', [i, k, h]); continue; }
      if (hx !== hy) falhou('a ordem das chegadas mudou o resultado', [i, k, h]);
      if (so && (k === 'proximaAcao' || (x.aberto && /^(estado|relogio|motivo|dataFecho|escalado|escaladoEm|prioridade)$/.test(k)))) continue; // visto acima, com o estado
      if (k === 'relogio' && (moveu(pa) || moveu(pc))) { if (hx !== ha && hx !== hc) falhou('o relógio não é de nenhum dos dois', [i, h]); continue; }
      if (ha === hb && hc !== hb && hx !== hc) falhou('perdeu-se o que só o outro mudou', [i, k, h]);
      if (hc === hb && ha !== hb && hx !== ha) falhou('perdeu-se o que só eu mudei', [i, k, h]);
      if (ha === hc && hx !== ha) falhou('perdeu-se o que os dois escreveram igual', [i, k, h]);
      if (/^ris\./.test(k) && ha !== hb && hc !== hb && ha !== hc) {
        // Juntou-se por dentro: cada parte do relatório cumpre a mesma regra, e o que os dois mudaram tinha de se perguntar.
        const de = (d) => JT.ri.resumo((d.ris || []).find((z) => 'ris.' + z.id === k)), [rb, ra, rc, rx] = [b, a, c, x.doc].map(de);
        for (const q of new Set([rb, ra, rc, rx].flatMap((z) => Object.keys(z)))) {
          if (ra[q] !== rb[q] && rc[q] !== rb[q] && ra[q] !== rc[q]) falhou('os dois mudaram a mesma parte do relatório e ninguém perguntou', [i, k, q]);
          else if (rx[q] !== (ra[q] !== rb[q] ? ra[q] : rc[q])) falhou('perdeu-se uma parte do relatório que só um mudou', [i, k, q]);
        }
        continue;
      }
      if (ha !== hb && hc !== hb && ha !== hc && !/^(relogio|ultimoContacto|contactoCliente|whatsappNovo|escaladoEm|prioridade|estado|chegadas\..*)$/.test(k)) falhou('os dois mudaram e ninguém perguntou', [i, k, h]);
    }
    if (!igual(x.conflitos.map((z) => z.partes.slice().sort()), y.conflitos.map((z) => z.partes.slice().sort()))) falhou('os conflitos dependem da ordem', [i, x.conflitos, y.conflitos]);
    // Nada desaparece: as linhas do histórico e os relatórios dos dois.
    const textos = new Set((x.doc.historico || []).map((z) => z.em + z.texto)), linhas = new Set([...(a.historico || []), ...(c.historico || [])].map((z) => z.em + z.texto));
    if (linhas.size <= 60 && ([...linhas].some((z) => !textos.has(z)) || textos.size !== linhas.size || (x.doc.historico || []).length !== linhas.size)) falhou('o histórico perdeu ou repetiu linhas', [i, linhas.size, textos.size]);
    if (!igual(x.doc.historico || [], y.doc.historico || [])) falhou('o histórico depende da ordem', i);
    if ((x.doc.historico || []).some((z, n, l) => n && l[n - 1].em > z.em)) falhou('o histórico não está pela hora', i);
    for (const lado of [a.historico || [], c.historico || []]) { const l = (x.doc.historico || []).filter((z) => lado.some((w) => w.em === z.em && w.texto === z.texto)); if (!igual(l, lado)) falhou('as linhas de cada um trocaram de ordem', i); }
    const ids = (d) => (d.ris || []).map((z) => z.id);
    if (!igual(ids(x.doc), ids(y.doc)) || [...ids(a), ...ids(c)].some((z) => !ids(x.doc).includes(z)) || new Set(ids(x.doc)).size !== ids(x.doc).length) falhou('os relatórios perderam-se, repetiram-se ou trocaram', [i, ids(a), ids(c), ids(x.doc)]);
    // Coerente: o estado é inteiro de um dos dois (ou o mesmo nos dois), um pedido fechado não fica com uma ação, e a entrega aponta para um relatório assinado.
    const est = R('estado', px.estado); if (est !== R('estado', pa.estado) && est !== R('estado', pc.estado) && !(a.estado === c.estado)) falhou('o estado ficou a meio', [i, px.estado]);
    if (/^(resolvido|perdido)$/.test(x.doc.estado) && x.doc.proximaAcao) falhou('fechado com uma ação por fazer', [i, x.doc.proximaAcao]);
    if (x.doc.entregaTecnica && !(x.doc.ris || []).some((z) => z.id === x.doc.entregaTecnica.ri && z.assTec)) falhou('entrega sem relatório assinado', [i, x.doc.entregaTecnica]);
    if (/^espera/.test(x.doc.estado) !== !!x.doc.esperaDe) falhou('pausa sem se saber de onde veio', [i, x.doc.estado, x.doc.esperaDe]);
    // Escolher num lado «a minha» é o mesmo que escolher no outro «a do outro».
    const f1 = copia(x.doc); x.conflitos.forEach((z) => z.partes.forEach((k) => JT.poe(f1, k, pa[k])));
    if (Object.keys({ ...JT.resumo(f1), ...JT.resumo(y.doc) }).some((k) => R(k, JT.partes(f1)[k]) !== R(k, py[k]))) falhou('a escolha não dá o mesmo dos dois lados', i);
    // Repetir (a resposta que se perdeu) não muda nada; e não há nada para gravar quando ninguém mexeu.
    const outraVez = junta(b, a, x.doc, { ...o, enviado: JT.marca(null, JT.resumo(b), a) });
    if (!x.conflitos.length && (outraVez.mudou || outraVez.conflitos.length)) falhou('repetir voltou a mudar', [i, x.doc.proximaAcao, outraVez.conflitos]);
    if (junta(b, b, c).mudou || junta(b, b, c).conflitos.length) falhou('quem não mexeu não tem nada para gravar', i);
    if (!igual(JT.resumo(junta(b, a, b).doc), JT.resumo(a))) falhou('sem o outro, fica o meu', i);
  }
  ok(Object.keys(conta).length === 0, `0: ${N} casos ao acaso`, conta);
  ok(comConf > 100 && semConf > 100 && comEstado > 40 && semPergunta > 40 && comMensagem > 20 && ficouAberto > 3, '0: os casos ao acaso passam por tudo isto', [comConf, semConf, comEstado, semPergunta, comMensagem, ficouAberto]);
};

/* ---------- O browser, com duas pessoas ---------- */
const DIA = '2028-03-06', hora = (v) => new Date(`${DIA}T${v}:00Z`), iso = (v) => hora(v).toISOString(); // hora de inverno: Lisboa é UTC
const CAP = process.env.MDM_CAPTURAS || '', foto = async (p, nome) => { if (CAP) await p.screenshot({ path: path.join(CAP, nome + '.png') }); };
const ASS = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const j = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const linhaBd = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = '${id}'`))[0];
const ler = async (id) => (await linhaBd(id))?.dados;
const textos = (d) => d.historico.map((x) => x.texto);
let nPed = 60;
// Um pedido inventado por caso, com um valor (que o técnico não vê), e sem mais marcações no dia dele.
async function cria(extra = {}) {
  const id = PED(nPed++);
  await bd.sql('delete from public.marcacoes');
  await bd.sql(`insert into public.pedidos (id, dados, versao, atualizado, atualizado_por) values ('${id}', ${j({ cliente: 'Cliente Fictício ' + id.slice(3, 7), contacto: '900 000 060', localidade: 'Rua Inventada 60, 1000-060 Lisboa',
    tipo: 'reparacao', origem: 'telefone', canal: 'whatsapp', prioridade: 'P3', prioridadeEntrada: 'P3', descricao: 'O quarto não arrefece', dataPedido: DIA, estado: 'visita_marcada', entrouNoEstado: iso('08:00'), criado: iso('08:00'), dono: 'Chefe Teste',
    proximaAcao: 'Fazer a visita', dataProximaAcao: DIA, dataVisita: DIA, acumuladoH: 0, seguimentos: 0, escalado: false, porConfirmar: false, valor: 321.5, historico: [{ em: iso('08:00'), texto: 'Pedido registado', por: 'Chefe Teste' }], ...extra })}, 1, now(), 'chefe@registo-teste.invalid')`);
  return id;
}
const marca = async (id, a, b) => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) select '${id}', 'reparacao', array[t.id], '${DIA} ${a}+00', '${DIA} ${b}+00', 'confirmada', 'escritorio' from public.tecnicos t where nome = 'Técnico Teste' returning id`)).trim().split('\n')[0]);
// O que outra pessoa grava noutro aparelho, pelas regras da base de dados (guardar_pedido com a sessão dela). undefined tira o campo.
async function outro(id, muda, { quem = 'escritorio', as = '09:30', diz = 'Mudado pelo escritório' } = {}) {
  const x = await linhaBd(id), c = CONTAS[quem], d = { ...x.dados, ...muda, atualizado: iso(as), atualizadoPor: c.email, historico: x.dados.historico.concat(diz ? [{ em: iso(as), texto: diz, por: c.nome }] : []) };
  await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email: c.email })}'; select public.guardar_pedido('${id}', ${j(d)}, ${x.versao}, null); commit;`);
}
const local = (p, chave) => p.evaluate((k) => { const n = Object.keys(localStorage).find((x) => x.startsWith('registo-' + k + ':')); return n ? JSON.parse(localStorage.getItem(n)) : []; }, chave);
const barra = (p) => p.$eval('#offBar', (x) => (x.hidden ? '' : x.innerText.trim()));
const aviso = (p) => p.evaluate(() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.innerText.trim() : ''; });
async function sessao(conta, h = '09:00', o = {}) {
  const ctx = await aparelho(o.largura ? o : { largura: 1366, altura: 850 });
  await ctx.clock.setFixedTime(hora(h));
  const p = await abre(ctx); p.setDefaultTimeout(9000); p.dlg = [];
  p.on('dialog', (d) => { p.dlg.push(d.message()); d.accept().catch(() => {}); });
  await entra(p, CONTAS[conta]);
  await p.waitForFunction((n) => document.getElementById('userTxt').textContent === n, CONTAS[conta].nome);
  // Tudo lido e guardado no aparelho (a agenda é das últimas partes) antes de alguém lhe tirar a rede.
  await p.waitForFunction(() => ['base', 'agenda'].every((k) => Object.keys(localStorage).some((x) => x.startsWith('registo-cache-' + k + ':'))), null, { timeout: 20000 });
  await p.waitForLoadState('networkidle'); await espera(250);
  return { ctx, p, as: (v) => ctx.clock.setFixedTime(hora(v)), rede: async (sim) => { await ctx.setOffline(!sim); await espera(200); },
    fecha: async (n) => { ok(ctx.erros.length === 0, `${n}: sem erros de JavaScript`, ctx.erros); await ctx.close(); } };
}
// marcacao: espera pelo cartão dessa visita em «O meu dia».
async function tecnico(marcacao) {
  const T = await sessao('tecnico', '09:00', { largura: 390, altura: 844, tatil: true });
  if (marcacao) await T.p.waitForSelector(`#hjFila .td-c[data-marc="${marcacao}"]`, { timeout: 20000 });
  return T;
}
const vai = async (p, id) => { await p.evaluate(() => { location.hash = '#agenda'; }); await espera(150); await p.evaluate((x) => { location.hash = '#p/' + x; }, id); await p.waitForSelector('#sheetBody .ficha-topo'); await espera(300); };
const sai = async (p) => { await p.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); }); await espera(150); };
// «Dados do pedido», como uma pessoa. campos: {id do campo: texto}.
async function dados(p, id, campos) {
  await vai(p, id);
  if (!(await p.$eval('#sheetWrap details.dados', (d) => d.open))) await p.click('#sheetWrap details.dados summary');
  for (const [k, v] of Object.entries(campos)) await p.fill('#' + k, v);
  await p.click('#sheetWrap button:has-text("Guardar dados")'); await espera(300); await sai(p);
}
async function acao(p, id, texto) { await vai(p, id); await maisDaFicha(p, 'Mudar a próxima ação'); await formularioPronto(p, '#t-acao'); await p.fill('#t-acao', texto); await p.click('#t-ok'); await espera(350); }
// A página já leu da base de dados um texto que outra pessoa lá pôs (a cópia da leitura guarda-se quando ela chega ao ecrã).
const leu = async (p, texto) => { const x = await ateQue(() => p.evaluate((t) => Object.keys(localStorage).some((k) => /^registo-cache-base:/.test(k) && localStorage.getItem(k).includes(t)), texto), 10000); await espera(200); return x; };
const semConflitos = (p) => ateQue(async () => (await local(p, 'conflitos')).length === 0);
const vazia = (p, ms = 12000) => ateQue(async () => (await local(p, 'fila')).length === 0, ms);
const abreEscolha = async (p) => { await sai(p); await p.click('#offVer'); await p.waitForSelector('.pop.conflitos'); await espera(150); return p.innerText('.pop.conflitos'); };
const lado = (p, k, q) => p.innerText(`.cf-campo[data-k="${k}"] .cf-op[data-lado="${q}"]`);
async function risca(p, sel) {
  const b = await p.locator(sel).boundingBox();
  await p.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.4); await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.75, { steps: 4 }); await p.mouse.move(b.x + b.width * 0.8, b.y + b.height * 0.3, { steps: 4 }); await p.mouse.up();
  await espera(150);
}
// Sem rede: chegada, relatório, assinatura e entrega, pelo registo rápido do telemóvel.
async function trabalha(T, M, feito = 'Placa trocada e testada.') {
  const { p } = T, card = `#hjFila .td-c[data-marc="${M}"]`;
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

// ---------- 17. Um relatório por dentro, sem browser ----------
CASOS[17] = async () => {
  const bloco = /\/\/ juntar:inicio[^\n]*\n([\s\S]*?)\/\/ juntar:fim/.exec(fs.readFileSync(path.join(REGISTO, 'index.html'), 'utf8')), JT = new Function(`${bloco[1]}\nreturn JT;`)();
  if (!ok(!!JT.ri, '17: o bloco junta um relatório por dentro')) return;
  const base = { id: 'r1', dataInicio: '2028-03-06', morada: 'Rua Inventada 1', guardadoEm: 'x', linhas: [{ tec: 'Rui', data: '2028-03-06', ini: '10:00', fim: '11:00', desc: '' }, {}, {}], materiais: [{ desc: 'Placa', qtd: '1', vun: '', vtot: '' }, {}, {}], obs: ['Montado.', '', '', ''], assTec: '', assCli: '', cliNome: '', cliObs: ['', '', ''] };
  const com = (f) => { const d = copia(base); f(d); return d; }, junta = (a, c, o) => JT.ri.junta(JT.ri.resumo(base), a, c, o), ks = (r) => r.conflitos.map((z) => z.k).join();
  let r = junta(com((d) => { d.materiais[0].vun = '10,50'; d.guardadoEm = 'a'; }), com((d) => { d.materiais[0].qtd = '2'; d.obs[1] = 'Fuga.'; d.assTec = 'png'; d.guardadoEm = 'z'; }));
  ok(!ks(r) && r.doc.materiais[0].vun === '10,50' && r.doc.materiais[0].qtd === '2' && r.doc.obs[1] === 'Fuga.' && r.doc.assTec === 'png', '17: preço, quantidade, texto e assinatura juntam-se', r);
  r = junta(com((d) => { d.obs[0] = 'Meu.'; d.morada = 'M'; }), com((d) => { d.obs[0] = 'Dele.'; d.linhas[0].fim = '12:00'; }));
  ok(ks(r) === 'obs.0' && r.conflitos[0].meu === 'Meu.' && r.conflitos[0].dele === 'Dele.' && r.doc.obs[0] === 'Dele.' && r.meu.obs[0] === 'Meu.' && r.doc.morada === 'M' && r.meu.linhas[0].fim === '12:00', '17: a mesma linha escolhe-se, com os dois textos, e o resto junta-se', r);
  r = junta(com((d) => { d.linhas[1] = { tec: 'Rui', data: '2028-03-06', ini: '14:00', fim: '15:00' }; }), com((d) => { d.linhas[1] = { tec: 'Rui', data: '2028-03-06', ini: '16:00', fim: '17:00' }; }));
  ok(!ks(r) && r.doc.linhas.map((l) => l.ini).join() === '10:00,16:00,14:00', '17: duas linhas de horas novas ficam as duas', r.doc.linhas);
  r = junta(com((d) => { d.linhas[1] = { tec: 'Rui', data: '2028-03-06', ini: '14:00', fim: '15:00' }; }), com((d) => { d.linhas[1] = { tec: 'Rui', data: '2028-03-06', ini: '14:00', fim: '15:30' }; }));
  ok(ks(r) === 'linhas.1' && r.doc.linhas.filter((l) => l.ini).length === 2, '17: a mesma visita escrita duas vezes não fica a dobrar: escolhe-se', r);
  r = junta(com((d) => { d.assCli = 'png'; d.cliNome = 'Sr. Fictício'; }), com((d) => { d.cliObs[0] = 'Ligar antes.'; }));
  ok(!ks(r) && r.doc.assCli === 'png' && r.doc.cliNome === 'Sr. Fictício' && r.doc.cliObs[0] === 'Ligar antes.', '17: a assinatura do cliente nunca se perde', r);
  const mandei = JT.ri.marca({}, JT.ri.resumo(base), com((d) => { d.obs[0] = 'Meu.'; }));
  r = junta(com((d) => { d.obs[0] = 'Meu, depois.'; }), com((d) => { d.obs[0] = 'Meu.'; }), { enviado: mandei });
  ok(!ks(r) && r.doc.obs[0] === 'Meu, depois.' && !r.outros.length, '17: o que este aparelho já mandou não conta como do outro', r);
  r = junta(com((d) => { d.materiais[0].qtd = '3'; d.materiais[0].vtot = '30'; }), com((d) => { d.materiais[0].vun = '5'; d.materiais[0].vtot = '5'; }));
  ok(ks(r) === 'materiais.0', '17: um total escrito à mão pelos dois não se deita fora', r);

  // Relatórios ao acaso (semente fixa): nenhum texto dos dois desaparece, e o resultado não depende das horas nem de quem chega primeiro.
  let s = 20281229, n = 0; const acaso = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const um = (l) => l[Math.floor(acaso() * l.length)], conta = {}, falhou = (k, x) => { conta[k] = conta[k] || x; };
  const mexe = (b, q) => {
    const d = copia(b), t = () => `${q}${++n}_`;
    for (let i = 1 + Math.floor(acaso() * 5); i > 0; i--) {
      const op = um(['obs', 'obs', 'mat', 'matTudo', 'hora', 'horaDesc', 'morada', 'cli', 'tec', 'fim']);
      if (op === 'obs') d.obs[Math.floor(acaso() * 4)] = t();
      if (op === 'mat') d.materiais[Math.floor(acaso() * 3)][um(['desc', 'qtd', 'vun'])] = t();
      if (op === 'matTudo') d.materiais[Math.floor(acaso() * 3)] = { desc: t(), qtd: t(), vun: '', vtot: '' };
      if (op === 'hora') { const h = 8 + Math.floor(acaso() * 9); d.linhas[1 + Math.floor(acaso() * 2)] = { tec: um(['Rui', 'Zé']), data: '2028-03-06', ini: `${String(h).padStart(2, '0')}:00`, fim: `${String(h + 1).padStart(2, '0')}:00`, desc: t() }; }
      if (op === 'horaDesc') d.linhas[0].desc = t();
      if (op === 'morada') d.morada = t();
      if (op === 'cli') d.cliObs[0] = t();
      if (op === 'tec') d.assTec = 'ass';
      if (op === 'fim') Object.assign(d, { concluidaSim: false, concluidaNao: true, pecaPendente: t() });
    }
    d.guardadoEm = String(Math.floor(acaso() * 1e6)); return d;
  };
  const textos = (d) => new Set(JSON.stringify(d).match(/[AB]\d+_/g) || []);
  let comConf = 0;
  for (let i = 0; i < 1500; i++) {
    const a = mexe(base, 'A'), c = mexe(base, 'B'), antes = JSON.stringify([a, c]), x = junta(a, c), y = junta(c, a), l = (z) => z.conflitos.map((w) => w.k).sort().join();
    if (JSON.stringify([a, c]) !== antes) falhou('mexeu no que recebeu', i);
    if (x.conflitos.length) comConf++;
    if (l(x) !== l(y)) falhou('os conflitos dependem de quem chega primeiro', [i, l(x), l(y)]);
    const nMeu = textos([x.meu, x.conflitos.map((z) => z.meu)]), nDele = textos([x.doc, x.conflitos.map((z) => z.dele)]);
    if ([...textos(a)].some((t) => !nMeu.has(t))) falhou('perdeu-se um texto meu sem se dizer', [i, l(x), a, x.meu]);
    if ([...textos(c)].some((t) => !nDele.has(t))) falhou('perdeu-se um texto do outro sem se dizer', [i, l(x), c, x.doc]);
    if (!x.conflitos.length) { const f = textos(x.doc); if ([...textos(a), ...textos(c)].some((t) => !f.has(t))) falhou('juntou sem perguntar e perdeu texto', [i, a, c, x.doc]); }
    const z = junta({ ...a, guardadoEm: '9' }, { ...c, guardadoEm: '1' }); if (l(z) !== l(x) || !JT.ri.igual(z.doc, x.doc)) falhou('as horas dos aparelhos mudaram o resultado', i);
  }
  ok(!Object.keys(conta).length && comConf > 200 && comConf < 1300, `17: 1500 relatórios ao acaso (${comConf} com escolha), sem perder um texto`, conta);
};

// ---------- 1. O dia de cave: entrega sem rede, com o escritório a mexer pelo meio ----------
CASOS[1] = async () => {
  const P = await cria(), M = await marca(P, '09:00', '10:00'), T = await tecnico(M), E = await sessao('escritorio', '09:30');
  await T.rede(false);
  await trabalha(T, M);
  const f = await local(T.p, 'fila');
  ok(f.length === 1 && f[0].versao === 1 && f[0].doc.estado === 'por_faturar' && !!f[0].doc.entregaTecnica, '1: sem rede, fica tudo guardado no telemóvel', f.map((x) => [x.versao, x.doc.estado]));
  // O escritório, com rede: a nota e a morada na ficha, o dono noutro aparelho.
  await dados(E.p, P, { 'd-notas': 'O portão é o azul', 'd-localidade': 'Rua Inventada 61, 1000-061 Lisboa' });
  ok(await ateQue(async () => (await linhaBd(P)).versao === 2), '1: o escritório muda a nota e a morada');
  await outro(P, { dono: 'Escritório Teste', valor: 400 }, { as: '09:35', diz: 'Dono: Chefe Teste → Escritório Teste' });
  await T.as('10:00'); await T.rede(true);
  ok(await vazia(T.p), '1: com a rede de volta, a fila fica vazia');
  await ateQue(async () => /Junto|junta/.test(await aviso(T.p)), 3000); const av = await aviso(T.p); await foto(T.p, '1-aviso');
  const d = await ler(P), h = textos(d);
  ok(!(await local(T.p, 'conflitos')).length && await barra(T.p) === '', '1: não ficou nada por resolver', [await local(T.p, 'conflitos'), await barra(T.p)]);
  ok(d.estado === 'por_faturar' && d.entregaTecnica?.ri === d.ris?.[0]?.id && d.ris[0].assTec.length > 200 && /Placa trocada e testada/.test(d.ris[0].obs.join(' ')) && !!d.chegadas?.[M], '1: a chegada, o relatório, a assinatura e a entrega estão na base de dados', [d.estado, d.entregaTecnica, d.chegadas]);
  ok(d.notas === 'O portão é o azul' && d.localidade === 'Rua Inventada 61, 1000-061 Lisboa' && d.dono === 'Escritório Teste', '1: e a nota, a morada e o dono do escritório também', [d.notas, d.localidade, d.dono]);
  ok(d.valor === 400, '1: o valor, que o técnico não vê, ficou o do escritório', d.valor);
  ok(h.some((x) => /^Cheguei ao cliente às 09:00/.test(x)) && h.some((x) => /^Entregue ao escritório/.test(x)) && h.includes('Dono: Chefe Teste → Escritório Teste') && new Set(h).size === h.length, '1: o histórico tem as linhas dos dois, sem repetir', h);
  const junto = h.filter((x) => /^Junto com a mudança/.test(x));
  ok(junto.length === 1 && /^Junto com a mudança de Escritório Teste \(.*morada.*\)$/.test(junto[0]) && /notas/.test(junto[0]) && /dono/.test(junto[0]) && !/valor/i.test(junto[0]), '1: uma linha discreta diz com quem se juntou, e o quê', junto);
  ok(/1 alteração feita sem rede enviada, junta com a mudança de Escritório Teste/.test(av), '1: e o aviso também', av);
  ok((await bd.sql(`select estado from public.marcacoes where id = ${M}`)).trim() === 'feita' || await ateQue(async () => (await bd.sql(`select estado from public.marcacoes where id = ${M}`)).trim() === 'feita', 5000), '1: a visita fica dada por feita');
  await vai(T.p, P);
  const horas = await T.p.$$eval('#sheetWrap .hist-ped .when', (xs) => xs.map((x) => x.textContent.trim().slice(-5)));
  ok(horas.length >= 6 && horas.every((x, i) => !i || horas[i - 1] >= x), '1: na ficha, o histórico lê-se pela hora', horas);
  await E.fecha('1 (escritório)'); await T.fecha('1');
};

// ---------- 2. Cada um acrescenta um relatório ----------
CASOS[2] = async () => {
  const P = await cria({ estado: 'em_execucao', ris: [ri('ri0', { dataInicio: '2028-03-01', assCli: ASS })] }), M = await marca(P, '09:00', '10:00'), T = await tecnico(M);
  await T.rede(false);
  await T.p.click(`#hjFila .td-c[data-marc="${M}"] .tm-chegar`); await T.p.click(`#hjFila .td-c[data-marc="${M}"] button:has-text("Começar relatório")`); await T.p.waitForSelector('#tmFeito'); await espera(300);
  await T.p.fill('#tmFim-texto', '0930'); await T.p.fill('#tmFeito', 'Relatório do técnico.'); await T.p.click('#riGuardar'); await espera(400);
  await outro(P, { ris: [...(await ler(P)).ris, ri('riEsc', { obs: ['Relatório do escritório', '', '', '', '', ''] })], obra: { equipa: 'Técnico Teste' } }, { diz: 'Relatório de intervenção de 06/03/2028 aberto' });
  await T.rede(true);
  await vazia(T.p);
  const d = await ler(P), obs = d.ris.map((x) => x.obs.filter(Boolean).join(' '));
  ok(d.ris.length === 3 && d.ris[0].id === 'ri0' && obs.includes('Relatório do técnico.') && obs.includes('Relatório do escritório') && d.ris[0].assCli === ASS, '2: ficam os dois relatórios novos, e o de antes como estava', obs);
  ok(!(await local(T.p, 'conflitos')).length && d.obra.equipa === 'Técnico Teste', '2: sem perguntas');
  await T.fecha('2');
  // O mesmo relatório mudado pelos dois, e o técnico já o assinou e entregou: a entrega não entra sem o relatório dele.
  {
    const Q = await cria(), N = await marca(Q, '09:00', '10:00'), U = await tecnico(N), card = `#hjFila .td-c[data-marc="${N}"]`;
    await U.p.click(card + ' .tm-chegar'); await ateQue(async () => !!(await ler(Q)).chegadas?.[N]); await U.p.waitForSelector(card + ' .td-cheg');
    await U.p.click(card + ' button:has-text("Começar relatório")'); await U.p.waitForSelector('#tmFeito'); await ateQue(async () => (await ler(Q)).ris?.length === 1); await U.p.waitForLoadState('networkidle'); await espera(300);
    await U.rede(false); await U.as('09:40');
    await U.p.fill('#tmFim-texto', '0940'); await U.p.fill('#tmFeito', 'Placa trocada.'); await U.p.click('#tmAssinar'); await risca(U.p, '#assinaturaTela'); await U.p.click('#assinaturaAplicar'); await U.p.waitForSelector('#riEntregar'); await U.p.click('#riEntregar'); await espera(500);
    const doEsc = (await ler(Q)).ris[0];
    await outro(Q, { ris: [{ ...doEsc, obs: ['Escrito pelo escritório', '', '', '', '', ''], guardadoEm: iso('09:30') }], notas: 'Nota' }, { diz: 'Relatório de intervenção atualizado' });
    await U.rede(true); await vazia(U.p);
    let e = await ler(Q);
    ok(e.estado === 'visita_marcada' && !e.entregaTecnica && e.ris.length === 1 && /Escrito pelo escritório/.test(e.ris[0].obs[0]) && !!e.chegadas[N], '2: o mesmo relatório mudado pelos dois: até se escolher fica o que lá está, sem uma entrega solta', [e.estado, e.ris.length]);
    await abreEscolha(U.p); await foto(U.p, '2-mesmo-relatorio');
    const minha = await lado(U.p, 'estado', 'minha'), dele = await lado(U.p, 'estado', 'dele');
    ok(await U.p.innerText('.cf-nome') === 'Estado e relatório' && /«Por faturar», com o relatório entregue/.test(minha) && /Relatório: de 06\/03\/2028, assinado pelo técnico/.test(minha) && /Placa trocada\./.test(minha) && /por assinar/.test(dele) && /Escrito pelo escritório/.test(dele) && !/data:image|[{}]/.test(minha + dele), '2: vê-se o que cada um escreveu no relatório', [minha, dele]);
    await U.p.click('.pop.conflitos button:has-text("Ficar com a minha")');
    e = await ateQue(async () => { const x = await ler(Q); return x.estado === 'por_faturar' ? x : null; }, 6000) || await ler(Q);
    ok(e.estado === 'por_faturar' && e.entregaTecnica?.ri === e.ris[0].id && e.ris[0].assTec.length > 200 && /Placa trocada/.test(e.ris[0].obs.join(' ')) && e.notas === 'Nota', '2: e ficar com a minha entrega o relatório assinado', [e.estado, e.ris[0].obs]);
    await U.fecha('2 (mesmo relatório)');
  }
};

// ---------- 3. Os dois mudam a próxima ação ----------
CASOS[3] = async () => {
  for (const fica of ['dele', 'minha']) {
    const P = await cria({ estado: 'em_execucao' }), T = await tecnico();
    await T.rede(false);
    await dados(T.p, P, { 'd-notas': 'Levar escadote' });
    await acao(T.p, P, 'Encomendar a placa');
    await outro(P, { proximaAcao: 'Ligar à administração do prédio', dataProximaAcao: '2028-03-09', localidade: 'Rua Inventada 62' }, { diz: 'Próxima ação: Ligar à administração do prédio' });
    await T.rede(true);
    ok(await vazia(T.p), `3 (${fica}): a fila fica vazia`);
    let d = await ler(P);
    ok(d.notas === 'Levar escadote' && d.localidade === 'Rua Inventada 62', `3 (${fica}): o resto dos dois junta-se na mesma`, [d.notas, d.localidade]);
    ok(d.proximaAcao === 'Ligar à administração do prédio' && d.dataProximaAcao === '2028-03-09', `3 (${fica}): até se escolher, fica o que lá está`, d.proximaAcao);
    ok(textos(d).some((x) => /Por escolher: próxima ação$/.test(x)), `3 (${fica}): e o histórico diz que falta escolher`, textos(d));
    ok(/mudaram o mesmo: escolhe o que fica/.test(await barra(T.p)) && !/não entr/.test(await barra(T.p)), `3 (${fica}): a barra de cima diz o que há a fazer`, await barra(T.p));
    await vai(T.p, P);
    ok(/Escritório Teste mudaram o mesmo neste pedido \(próxima ação\)/.test(await T.p.innerText('#fichaNaoEntrou')), `3 (${fica}): e a ficha do pedido também`, await T.p.innerText('#fichaNaoEntrou')); await foto(T.p, '3-ficha');
    if (fica === 'dele') await T.p.click('#fichaNaoEntrou button'); else await abreEscolha(T.p);
    await T.p.waitForSelector('.pop.conflitos .cf-campo'); await espera(200); await foto(T.p, '3-escolha-' + fica);
    const t = await T.p.innerText('.pop.conflitos');
    ok(/«Encomendar a placa»/.test(await lado(T.p, 'proximaAcao', 'minha')) && /de Escritório Teste/.test(await lado(T.p, 'proximaAcao', 'dele')) && /«Ligar à administração do prédio», para 09\/03/.test(await lado(T.p, 'proximaAcao', 'dele')), `3 (${fica}): vê-se o que é de cada um, em palavras`, t);
    ok(!/[{}[\]]|null|undefined|proximaAcao/.test(t), `3 (${fica}): sem nada técnico`, t);
    const cabe = await T.p.$eval('.pop.conflitos', (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth && e.scrollWidth <= e.clientWidth + 1 && [...e.querySelectorAll('.cf-b .btn')].every((b) => b.getBoundingClientRect().height >= 44); });
    ok(cabe, `3 (${fica}): cabe no telemóvel, com botões que se acertam com o dedo`);
    await T.p.click(`.pop.conflitos button:has-text("${fica === 'minha' ? 'Ficar com a minha' : 'Ficar com a de Escritório Teste'}")`);
    ok(await ateQue(async () => (await local(T.p, 'conflitos')).length === 0), `3 (${fica}): escolhido, sai da lista`);
    d = await ler(P);
    ok(d.proximaAcao === (fica === 'minha' ? 'Encomendar a placa' : 'Ligar à administração do prédio') && d.notas === 'Levar escadote' && d.localidade === 'Rua Inventada 62' && d.valor === 321.5, `3 (${fica}): fica a que se escolheu, e o resto como estava`, [d.proximaAcao, d.dataProximaAcao]);
    ok(await ateQue(async () => await barra(T.p) === ''), `3 (${fica}): e a barra desaparece`, await barra(T.p));
    await T.fecha(`3 (${fica})`);
  }
};

// ---------- 4. Os dois mudam o estado ----------
CASOS[4] = async () => {
  for (const fica of ['minha', 'dele']) {
    const P = await cria(), M = await marca(P, '09:00', '10:00'), T = await tecnico(M);
    await T.rede(false); await trabalha(T, M);
    await outro(P, { estado: 'espera_cliente', esperaDe: 'visita_marcada', esperaMotivo: 'pausa', entrouNoEstado: iso('09:30'), falta: ['Fotografias'], proximaAcao: 'Esperar pelas fotografias', dataProximaAcao: '2028-03-10', notas: 'Do escritório' }, { diz: 'Visita marcada → À espera do cliente' });
    await T.rede(true); await vazia(T.p);
    let d = await ler(P);
    ok(d.estado === 'espera_cliente' && d.esperaDe === 'visita_marcada' && !d.entregaTecnica && d.proximaAcao === 'Esperar pelas fotografias', `4 (${fica}): até se escolher, o pedido fica inteiro como o escritório o deixou`, [d.estado, d.esperaDe, d.entregaTecnica]);
    ok(d.ris?.[0]?.assTec?.length > 200 && !!d.chegadas?.[M] && d.notas === 'Do escritório', `4 (${fica}): mas o relatório assinado já está guardado`, d.ris?.length);
    const t = await abreEscolha(T.p); await foto(T.p, '4-escolha');
    ok((await T.p.$$('.cf-campo')).length === 1 && /«Por faturar», com o relatório entregue ao escritório/.test(await lado(T.p, 'estado', 'minha')) && /«À espera do cliente» \(vinha de «Visita marcada»\)/.test(await lado(T.p, 'estado', 'dele')) && /O que falta: Fotografias/.test(await lado(T.p, 'estado', 'dele')),
      `4 (${fica}): o estado é uma só escolha, com o que anda com ele`, t);
    await T.p.click(`.pop.conflitos button:has-text("${fica === 'minha' ? 'Ficar com a minha' : 'Ficar com a de'}")`);
    ok(await ateQue(async () => (await local(T.p, 'conflitos')).length === 0), `4 (${fica}): escolhido`);
    d = await ler(P);
    if (fica === 'minha') ok(d.estado === 'por_faturar' && d.entregaTecnica?.ri === d.ris[0].id && !d.esperaDe && /Conferir o relatório/.test(d.proximaAcao) && d.notas === 'Do escritório', '4 (minha): a entrega entra inteira, com a nota do escritório', [d.estado, d.esperaDe, d.proximaAcao]);
    else ok(d.estado === 'espera_cliente' && !d.entregaTecnica && d.ris[0].assTec.length > 200, '4 (dele): fica à espera do cliente, com o relatório guardado', d.estado);
    await T.fecha(`4 (${fica})`);
  }
};

// ---------- 5. Dois campos em conflito, um para cada lado ----------
CASOS[5] = async () => {
  const P = await cria({ estado: 'em_execucao', ris: [ri('riX', { assTec: '', obs: ['Por acabar', '', '', '', '', ''] })] }), T = await tecnico();
  await T.rede(false);
  await dados(T.p, P, { 'd-notas': 'A minha nota', 'd-contacto': '900 000 071' });
  await acao(T.p, P, 'A minha ação');
  await outro(P, { notas: 'A nota do escritório', proximaAcao: 'A ação do escritório', contacto: '900 000 071', contactoNome: 'D. Inventada' });
  await T.rede(true); await vazia(T.p);
  // Aberta a partir da ficha, a meio do ecrã: cabe inteira, com os botões à vista ou ao alcance do deslize dela.
  await vai(T.p, P); await T.p.click('#fichaNaoEntrou button'); await T.p.waitForSelector('.pop.conflitos .cf-campo'); await espera(150); await foto(T.p, '5-na-ficha');
  const r5 = await T.p.$eval('.pop.conflitos', (e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom, window.innerHeight, e.scrollWidth - e.clientWidth]; });
  ok(r5[0] >= 0 && r5[1] <= r5[2] && r5[3] <= 1, '5: com dois campos, a escolha cabe no ecrã do telemóvel', r5);
  await T.p.keyboard.press('Escape');
  await abreEscolha(T.p); await espera(150); await foto(T.p, '5-dois-campos');
  ok((await T.p.$$eval('.cf-campo', (xs) => xs.map((x) => x.dataset.k))).join() === 'notas,proximaAcao', '5: só se pergunta o que os dois mudaram para valores diferentes', await T.p.$$eval('.cf-campo', (xs) => xs.map((x) => x.dataset.k)));
  await T.p.click('.cf-campo[data-k="notas"] .cf-op[data-lado="minha"]');
  await T.p.click('.pop.conflitos button:has-text("Guardar as escolhas")');
  ok(/Falta escolher em «Próxima ação»/.test(await T.p.innerText('.pop.conflitos')) && (await ler(P)).notas === 'A nota do escritório', '5: com um campo por escolher, diz qual e não grava', await T.p.innerText('.pop.conflitos .err'));
  await T.p.click('.cf-campo[data-k="proximaAcao"] .cf-op[data-lado="dele"]');
  await T.p.click('.pop.conflitos button:has-text("Guardar as escolhas")');
  ok(await ateQue(async () => (await local(T.p, 'conflitos')).length === 0), '5: guardadas as escolhas');
  const d = await ler(P);
  ok(d.notas === 'A minha nota' && /^A ação do escritório/.test(d.proximaAcao) && d.contactoNome === 'D. Inventada' && d.contacto === '900 000 071', '5: cada campo ficou com o que se escolheu', [d.notas, d.proximaAcao]);
  // O pedido muda outra vez com a escolha aberta: não se passa por cima do que a pessoa não viu.
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Segunda minha' }); await outro(P, { notas: 'Segunda do escritório' }, { as: '10:00' }); await T.rede(true); await vazia(T.p);
  await abreEscolha(T.p); await outro(P, { notas: 'Terceira do escritório' }, { as: '10:05' });
  await T.p.click('.pop.conflitos button:has-text("Ficar com a minha")');
  ok(await ateQue(async () => /mudou outra vez/.test(await aviso(T.p))) && (await ler(P)).notas === 'Terceira do escritório' && (await local(T.p, 'conflitos')).length === 1, '5: se mudou outra vez entretanto, pergunta-se de novo', await aviso(T.p));
  await leu(T.p, 'Terceira do escritório');
  await abreEscolha(T.p);
  ok(/Terceira do escritório/.test(await lado(T.p, 'notas', 'dele')), '5: com o que lá está agora');
  await T.p.click('.pop.conflitos button:has-text("Ficar com a minha")');
  ok(await ateQue(async () => (await ler(P)).notas === 'Segunda minha'), '5: e então fica a minha');
  // Sem rede, «a minha» espera pela rede e «a do outro», que já lá está, escolhe-se logo.
  await ateQue(async () => !(await local(T.p, 'conflitos')).length);
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Quarta minha' }); await outro(P, { notas: 'Quarta do escritório' }, { as: '10:10' }); await T.rede(true); await vazia(T.p); await T.rede(false);
  await abreEscolha(T.p); await T.p.click('.pop.conflitos button:has-text("Ficar com a minha")'); await espera(200);
  ok(/Sem rede/.test(await aviso(T.p)) && (await local(T.p, 'conflitos')).length === 1, '5: sem rede, «Ficar com a minha» diz que espera pela rede, e não perde a escolha', await aviso(T.p));
  await abreEscolha(T.p); await T.p.click('.pop.conflitos button:has-text("Ficar com a de Escritório Teste")'); await espera(200);
  ok(!(await local(T.p, 'conflitos')).length && (await ler(P)).notas === 'Quarta do escritório', '5: e ficar com a do outro não precisa dela');
  await T.fecha('5');
};

// ---------- 6. O escritório apagou o pedido ----------
CASOS[6] = async () => {
  const P = await cria(), M = await marca(P, '09:00', '10:00'), T = await tecnico(M);
  await T.rede(false); await trabalha(T, M);
  await bd.sql(`delete from public.marcacoes; delete from public.pedidos where id = '${P}'`);
  await T.rede(true); await vazia(T.p);
  ok(!(await ler(P)), '6: o pedido apagado não volta sozinho');
  const c = await local(T.p, 'conflitos');
  ok(c.length === 1 && c[0].erro === 'apagado' && c[0].doc.ris[0].assTec.length > 200, '6: o trabalho do técnico continua guardado, inteiro', c.map((x) => x.erro));
  const t = await abreEscolha(T.p); await foto(T.p, '6-apagado');
  ok(/outra pessoa apagou o pedido/.test(t) && /O que fizeste está guardado aqui/.test(t), '6: e diz-se o que aconteceu', t);
  await T.p.click('.pop.conflitos button:has-text("Repor o pedido")');
  // Com um número novo: o do pedido apagado pode já ser de outro, e não volta a servir.
  const l = await ateQue(async () => (await bd.json(`select id, dados from public.pedidos where dados ->> 'cliente' = '${c[0].doc.cliente}'`))[0], 6000), d = l && l.dados;
  ok(!!l && l.id !== P && textos(d).some((x) => x.includes(`(era o ${P})`)), '6: reposto, o pedido tem um número novo e diz qual era', l && l.id);
  ok(!!d && d.estado === 'por_faturar' && d.ris[0].assTec.length > 200 && textos(d).some((x) => /apagado entretanto, reposto/.test(x)), '6: «Repor o pedido» traz o trabalho de volta', d && [d.estado, textos(d).slice(-1)]);
  await T.fecha('6');
};

// ---------- 7. O escritório não pára de gravar ----------
CASOS[7] = async () => {
  const P = await cria({ estado: 'em_execucao' }), T = await tecnico();
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Escrito na cave' });
  let vezes = 0, max = 3;
  await T.p.route('**/rpc/guardar_pedido', async (route) => { if (vezes < max) { vezes++; await outro(P, { pasta: 'Mudança ' + vezes }, { as: `09:3${vezes}`, diz: 'Escritório ' + vezes }); } await route.fallback(); });
  await T.rede(true);
  ok(await vazia(T.p), '7: três gravações do escritório pelo meio não impedem a do técnico');
  let d = await ler(P);
  ok(vezes === 3 && d.notas === 'Escrito na cave' && d.pasta === 'Mudança 3' && ['Escritório 1', 'Escritório 2', 'Escritório 3'].every((x) => textos(d).includes(x)) && textos(d).filter((x) => /^Junto com/.test(x)).length === 1, '7: fica tudo, com uma só linha a dizer que se juntou', [vezes, textos(d)]);
  ok(!(await local(T.p, 'conflitos')).length, '7: sem perguntas');
  // Sem parar: ao fim de umas tentativas desiste por agora, e nada sai da fila.
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Segunda nota' }); vezes = 0; max = 6;
  await T.rede(true);
  await ateQue(async () => vezes === 6, 10000); await espera(500);
  ok(vezes === 6 && (await local(T.p, 'fila')).length === 1 && !(await local(T.p, 'conflitos')).length, '7: se o pedido não pára de mudar, a alteração espera na fila, sem se perder', [vezes, (await local(T.p, 'fila')).length]);
  await T.p.evaluate(() => window.dispatchEvent(new Event('online')));
  ok(await vazia(T.p) && (await ler(P)).notas === 'Segunda nota' && (await ler(P)).pasta === 'Mudança 6', '7: e entra da próxima vez', [(await ler(P)).notas, (await ler(P)).pasta]);
  // O técnico continua a escrever enquanto a junção vai a caminho: a mudança seguinte junta-se à junção, sem desfazer nada.
  await T.p.unroute('**/rpc/guardar_pedido');
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Terceira nota', 'd-contacto': '900 000 066' }); await outro(P, { pasta: 'Mudança 7', notas: 'Nota do escritório' }, { as: '09:50', diz: 'Escritório 7' });
  let n = 0; await T.p.route('**/rpc/guardar_pedido', async (route) => { if (++n === 2) { await T.as('09:55'); await dados(T.p, P, { 'd-notas': 'Quarta nota', 'd-unid': '3' }); } await route.fallback(); });
  await T.rede(true);
  ok(await vazia(T.p), '7: uma mudança feita a meio do envio também sai da fila', n);
  d = await ler(P);
  ok(d.contacto === '900 000 066' && d.unidades === 3 && d.pasta === 'Mudança 7' && d.notas === 'Nota do escritório', '7: e nada do que os dois escreveram se desfaz', [d.contacto, d.unidades, d.pasta, d.notas]);
  const c7 = await local(T.p, 'conflitos');
  ok(c7.length === 1 && c7[0].campos.length === 1 && c7[0].campos[0].minha.notas === 'Quarta nota' && c7[0].quem.nome === 'Escritório Teste', '7: e o que falta escolher é um só, com a última que o técnico escreveu', c7.map((x) => [x.quem, x.campos]));
  await T.fecha('7');
};

// ---------- 8. A resposta que se perde ----------
CASOS[8] = async () => {
  const P = await cria({ estado: 'em_execucao' }), T = await tecnico(), conta = async (t) => textos(await ler(P)).filter((x) => x === t).length;
  // A resposta perde-se e a rede cai logo a seguir (senão o telemóvel tentava outra vez sozinho, a meio da verificação).
  const perde = () => { stub.perdeResposta = (r) => { if (!/rpc\/guardar_pedido/.test(r.caminho) || r.status !== 200) return false; stub.cortado = true; return true; }; };
  const religa = () => { stub.perdeResposta = null; stub.cortado = false; };
  const outraVez = () => T.p.evaluate(() => window.dispatchEvent(new Event('online')));
  // a) Gravou, mas o telemóvel não soube.
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Primeira' }); await acao(T.p, P, 'Ação um'); perde(); await T.rede(true);
  ok(await ateQue(async () => (await linhaBd(P)).versao === 2) && await ateQue(() => stub.cortado) && (await local(T.p, 'fila')).length === 1, '8a: a base de dados gravou e o telemóvel não soube');
  // b) Muda outra vez o mesmo, sem rede, e o escritório muda outra coisa por cima.
  await T.rede(false); religa(); await T.as('09:20'); await dados(T.p, P, { 'd-notas': 'Segunda' }); await acao(T.p, P, 'Ação dois');
  await outro(P, { dono: 'Escritório Teste' }, { diz: 'Dono mudado' });
  await T.rede(true);
  ok(await vazia(T.p) && !(await local(T.p, 'conflitos')).length, '8b: as minhas duas mudanças do mesmo campo não são um conflito comigo', await local(T.p, 'conflitos'));
  let d = await ler(P);
  ok(d.notas === 'Segunda' && d.proximaAcao === 'Ação dois' && d.dono === 'Escritório Teste', '8b: fica a última minha e a do escritório', [d.notas, d.proximaAcao, d.dono]);
  ok(textos(d).filter((x) => /Ação um/.test(x)).length === 1 && new Set(d.historico.map((x) => x.em + x.texto)).size === d.historico.length, '8b: o histórico não repete linhas', textos(d));
  ok((await bd.json(`select count(*)::int as n from public.eventos where pedido_id = '${P}' and texto like '%Ação um%'`))[0].n === 1, '8b: nem o registo de eventos', await bd.json(`select texto from public.eventos where pedido_id = '${P}'`));
  // c) A resposta perde-se na própria junção.
  await T.rede(false); await dados(T.p, P, { 'd-contacto': '900 000 088' }); await outro(P, { pasta: 'Nova' }, { as: '09:40', diz: 'Pasta mudada' }); const v = (await linhaBd(P)).versao; perde(); await T.rede(true);
  ok(await ateQue(async () => (await linhaBd(P)).versao === v + 1) && await ateQue(() => stub.cortado) && (await local(T.p, 'fila')).length === 1, '8c: a junção gravou e a resposta perdeu-se');
  await espera(300); religa(); await outraVez();
  ok(await vazia(T.p) && (await linhaBd(P)).versao === v + 1, '8c: da próxima vez vê-se que já lá estava, sem gravar outra vez', [(await linhaBd(P)).versao, v]);
  d = await ler(P);
  ok(d.contacto === '900 000 088' && d.pasta === 'Nova' && textos(d).filter((x) => /^Junto com a mudança de Escritório Teste \(pasta\)$/.test(x)).length === 1 && await conta('Pasta mudada') === 1, '8c: tudo uma vez só', textos(d));
  await T.fecha('8');
};

// ---------- 9. Uma fila de uma página de antes ----------
CASOS[9] = async () => {
  const P = await cria({ estado: 'em_execucao' }), T = await tecnico();
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Da página antiga' });
  // A página de antes não guardava a partida.
  await T.p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)), l = JSON.parse(localStorage.getItem(k)); l.forEach((x) => { delete x.partida; delete x.enviado; }); localStorage.setItem(k, JSON.stringify(l)); });
  await acao(T.p, P, 'Mais uma, já na página nova');
  const f = await local(T.p, 'fila');
  ok(f.length === 1 && f[0].n === 2 && !f[0].partida, '9: uma mudança nova junta-se à fila antiga', f.map((x) => [x.n, Object.keys(x)]));
  await outro(P, { dono: 'Escritório Teste' });
  await T.rede(true); await vazia(T.p);
  const c = await local(T.p, 'conflitos');
  ok(c.length === 1 && c[0].erro === 'conflito' && c[0].doc.notas === 'Da página antiga' && (await ler(P)).notas == null, '9: sem se saber de onde partiu, pergunta como dantes e não grava nada', c.map((x) => x.erro));
  await abreEscolha(T.p); await T.p.click('.pop.conflitos button:has-text("Gravar a minha por cima")');
  ok(await ateQue(async () => (await ler(P)).notas === 'Da página antiga') && await semConflitos(T.p), '9: e «Gravar a minha por cima» continua a funcionar');
  // Sem ninguém a mexer, entra como sempre.
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Outra antiga' });
  await T.p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)), l = JSON.parse(localStorage.getItem(k)); l.forEach((x) => { delete x.partida; delete x.enviado; }); localStorage.setItem(k, JSON.stringify(l)); });
  await T.rede(true);
  ok(await vazia(T.p) && (await ler(P)).notas === 'Outra antiga', '9: e sem conflito entra como sempre');
  await T.fecha('9');
};

// ---------- 10. Sem espaço no aparelho ----------
CASOS[10] = async () => {
  const P = await cria({ estado: 'em_execucao' }), T = await tecnico();
  // Um aparelho cheio: o que não cabe é o que o teste diz.
  await T.p.evaluate(() => { const s = Storage.prototype.setItem; window.__naoCabe = null; Storage.prototype.setItem = function (k, v) { if (window.__naoCabe && window.__naoCabe(k, v)) throw new DOMException('cheio', 'QuotaExceededError'); return s.call(this, k, v); }; });
  await T.rede(false);
  await T.p.evaluate(() => { window.__naoCabe = (k, v) => /^registo-fila:/.test(k) && /"partida"/.test(v); });
  await dados(T.p, P, { 'd-notas': 'Com pouco espaço' });
  const f = await local(T.p, 'fila');
  ok(f.length === 1 && !f[0].partida && f[0].doc.notas === 'Com pouco espaço', '10: sem lugar para a partida, a alteração guarda-se na mesma', f.map((x) => Object.keys(x)));
  ok(!/Sem espaço/.test(await barra(T.p)), '10: e não diz que não ficou guardada', await barra(T.p));
  await T.p.evaluate(() => { window.__naoCabe = (k) => /^registo-fila:/.test(k); });
  await vai(T.p, P); await maisDaFicha(T.p, 'Mudar a próxima ação'); await formularioPronto(T.p, '#t-acao'); await T.p.fill('#t-acao', 'Não coube'); await T.p.click('#t-ok'); await espera(300);
  ok(/Sem espaço neste aparelho/.test(await T.p.innerText('#t-err')) && await T.p.inputValue('#t-acao') === 'Não coube', '10: sem lugar nenhum, diz que não ficou guardada, e o que se escreveu continua no ecrã', await T.p.innerText('#t-err'));
  await T.p.evaluate(() => { window.__naoCabe = null; });
  // Sem lugar para o que falta escolher: não grava nada pela metade, fica tudo na fila.
  await T.p.click('#sheetWrap button:text-is("Voltar")').catch(() => {}); await sai(T.p);
  const Q = await cria({ estado: 'em_execucao' }); await T.rede(true); await vazia(T.p); await T.p.reload(); await T.p.waitForLoadState('networkidle'); await espera(400);
  await T.p.evaluate(() => { const s = Storage.prototype.setItem; window.__naoCabe = null; Storage.prototype.setItem = function (k, v) { if (window.__naoCabe && window.__naoCabe(k, v)) throw new DOMException('cheio', 'QuotaExceededError'); return s.call(this, k, v); }; });
  await T.rede(false); await dados(T.p, Q, { 'd-notas': 'Minha', 'd-contacto': '900 000 077' }); await outro(Q, { notas: 'Dele' }); const v = (await linhaBd(Q)).versao;
  await T.p.evaluate(() => { window.__naoCabe = (k, x) => /^registo-conflitos:/.test(k) && x !== '[]'; });
  await T.rede(true); await espera(2500);
  ok((await local(T.p, 'fila')).length === 1 && (await linhaBd(Q)).versao === v, '10: sem lugar para guardar a escolha, não entra metade: fica tudo na fila', [(await local(T.p, 'fila')).length, (await linhaBd(Q)).versao]);
  await T.p.evaluate(() => { window.__naoCabe = null; window.dispatchEvent(new Event('online')); });
  ok(await vazia(T.p) && (await ler(Q)).contacto === '900 000 077' && (await local(T.p, 'conflitos')).length === 1, '10: com espaço, segue');
  await T.fecha('10');
};

// ---------- 11. Com rede ----------
CASOS[11] = async () => {
  const P = await cria({ estado: 'novo', proximaAcao: 'Ligar', entrouNoEstado: iso('09:00') }), E = await sessao('escritorio', '09:30'), p = E.p;
  await vai(p, P);
  await outro(P, { dono: 'Escritório Teste' }, { quem: 'chefe', diz: 'Dono mudado pelo chefe' });
  await acao(p, P, 'Pedir fotografias');
  let d = await ateQue(async () => { const x = await ler(P); return x.proximaAcao === 'Pedir fotografias' ? x : null; }, 5000) || await ler(P);
  ok(d.proximaAcao === 'Pedir fotografias' && d.dono === 'Escritório Teste' && textos(d).some((x) => /^Junto com a mudança de Chefe Teste \(dono\)$/.test(x)), '11: com rede, o que os dois mudaram junta-se à primeira', [d.proximaAcao, d.dono, textos(d)]);
  // «Desfazer» depois de uma junção volta ao pedido do outro, e não ao de antes dos dois.
  await outro(P, { notas: 'Nota do chefe' }, { quem: 'chefe', as: '09:31', diz: 'Notas mudadas' });
  await vai(p, P); await maisDaFicha(p, 'Precisa de visita'); await formularioPronto(p, '#t-acao'); await p.click('#t-ok');
  await ateQue(async () => (await ler(P)).estado === 'visita_por_marcar'); await ateQue(async () => /Passou a/.test(await aviso(p)));
  ok(/junto com a mudança de Chefe Teste/.test(await aviso(p)), '11: o aviso diz com quem se juntou', await aviso(p)); await foto(p, '11-aviso');
  await p.click('#toast button:has-text("Desfazer")');
  d = await ateQue(async () => { const x = await ler(P); return x.estado === 'novo' ? x : null; }, 5000) || await ler(P);
  ok(d.estado === 'novo' && d.notas === 'Nota do chefe' && d.proximaAcao === 'Pedir fotografias', '11: «Desfazer» desfaz só o meu', [d.estado, d.notas, d.proximaAcao]);
  // O mesmo campo: nada se grava, e a mensagem diz o que a outra pessoa lá pôs.
  await outro(P, { proximaAcao: 'Já pedi as fotografias', dataProximaAcao: '2028-03-08' }, { quem: 'chefe', as: '09:32', diz: null }); const v = (await linhaBd(P)).versao;
  await vai(p, P); await maisDaFicha(p, 'Mudar a próxima ação'); await formularioPronto(p, '#t-acao'); await p.fill('#t-acao', 'Outra ação'); await p.click('#t-ok');
  await ateQue(async () => (await p.innerText('#t-err').catch(() => '')) !== '', 5000); const m = await p.innerText('#t-err'); await foto(p, '11-conflito');
  ok(/^Chefe Teste mudou este pedido entretanto\. Próxima ação: «Já pedi as fotografias», para 08\/03\. Confere/.test(m) && await p.inputValue('#t-acao') === 'Outra ação' && (await linhaBd(P)).versao === v, '11: no mesmo campo, diz o que a outra pessoa escreveu e não grava', m);
  await leu(p, 'Já pedi as fotografias'); await p.click('#t-ok');
  ok(await ateQue(async () => (await ler(P)).proximaAcao === 'Outra ação', 5000), '11: gravar outra vez, já a saber, fica com a minha');
  await E.fecha('11');
};

// ---------- 14. Um formulário aberto enquanto o pedido muda ----------
CASOS[14] = async () => {
  const P = await cria({ estado: 'em_execucao', obra: { equipa: 'Técnico Teste' } }), E = await sessao('escritorio', '09:30'), p = E.p; let d;
  // O que não se mexeu fica como o outro o deixou, e não como o formulário o mostrava.
  const relido = async (texto) => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); return leu(p, texto); };
  const abreDados = async () => { await vai(p, P); if (!(await p.$eval('#sheetWrap details.dados', (x) => x.open))) await p.click('#sheetWrap details.dados summary'); };
  const guarda = () => p.click('#sheetWrap button:has-text("Guardar dados")');
  await abreDados(); await p.fill('#d-pasta', 'Pasta minha');
  await outro(P, { localidade: 'Rua Inventada 99', dono: 'Chefe Teste' }, { quem: 'chefe', as: '09:33', diz: 'Morada mudada' }); await relido('Rua Inventada 99');
  ok(await p.inputValue('#d-pasta') === 'Pasta minha' && await p.inputValue('#d-localidade') !== 'Rua Inventada 99', '14: (preparação) o formulário a meio não se redesenha');
  await guarda();
  d = await ateQue(async () => { const x = await ler(P); return x.pasta === 'Pasta minha' ? x : null; }, 5000) || await ler(P);
  ok(d.pasta === 'Pasta minha' && d.localidade === 'Rua Inventada 99' && d.dono === 'Chefe Teste', '14: «Guardar dados» não apaga a morada que o outro mudou com o formulário aberto', [d.pasta, d.localidade]);
  await sai(p); await abreDados(); await p.fill('#d-pasta', 'Pasta dois');
  await outro(P, { localidade: 'Rua Inventada 100', pasta: 'Pasta do chefe' }, { quem: 'chefe', as: '09:34', diz: null }); await relido('Pasta do chefe');
  await guarda(); await espera(300);
  ok(/Pasta: Pasta do chefe/.test(await p.innerText('#d-err')) && (await ler(P)).pasta === 'Pasta do chefe', '14: no mesmo campo, diz primeiro o que lá está', await p.innerText('#d-err'));
  await guarda();
  d = await ateQue(async () => { const x = await ler(P); return x.pasta === 'Pasta dois' ? x : null; }, 5000) || await ler(P);
  ok(d.pasta === 'Pasta dois' && d.localidade === 'Rua Inventada 100', '14: e gravar outra vez fica com a minha, sem apagar a morada dele', [d.pasta, d.localidade]);
  // A mesma coisa quando é a base de dados que o diz (a página ainda não tinha lido a mudança).
  await sai(p); await abreDados(); await p.fill('#d-pasta', 'Pasta três');
  await outro(P, { localidade: 'Rua Inventada 101', pasta: 'Outra do chefe' }, { quem: 'chefe', as: '09:35', diz: null });
  await guarda(); await ateQue(async () => /Pasta: Outra do chefe/.test(await aviso(p)), 5000);
  ok(/Pasta: Outra do chefe/.test(await aviso(p)) && (await ler(P)).pasta === 'Outra do chefe', '14: também quando a página ainda não tinha lido a mudança', await aviso(p));
  await leu(p, 'Outra do chefe'); await guarda();
  d = await ateQue(async () => { const x = await ler(P); return x.pasta === 'Pasta três' ? x : null; }, 5000) || await ler(P);
  ok(d.pasta === 'Pasta três' && d.localidade === 'Rua Inventada 101', '14: e a segunda vez grava, sem apagar o resto', [d.pasta, d.localidade]);
  // O formulário da obra e o dono no «Mudar a próxima ação».
  await sai(p); await vai(p, P); await p.fill('#o-fornecedor', 'Fornecedor Inventado');
  await outro(P, { obra: { equipa: 'Outra equipa' } }, { quem: 'chefe', as: '09:36', diz: null }); await relido('Outra equipa');
  await p.click('#sheetWrap button:has-text("Guardar obra")');
  d = await ateQue(async () => { const x = await ler(P); return x.obra.fornecedor ? x : null; }, 5000) || await ler(P);
  ok(d.obra.fornecedor === 'Fornecedor Inventado' && d.obra.equipa === 'Outra equipa', '14: «Guardar obra» também não', d.obra);
  await maisDaFicha(p, 'Mudar a próxima ação'); await formularioPronto(p, '#t-acao'); await p.fill('#t-acao', 'Ação com o dono novo');
  await outro(P, { dono: 'Dono Inventado' }, { quem: 'chefe', as: '09:37', diz: null }); await relido('Dono Inventado'); await p.click('#t-ok');
  d = await ateQue(async () => { const x = await ler(P); return x.proximaAcao === 'Ação com o dono novo' ? x : null; }, 5000) || await ler(P);
  ok(d.proximaAcao === 'Ação com o dono novo' && d.dono === 'Dono Inventado', '14: nem o dono, se não se mexeu nele', [d.proximaAcao, d.dono]);
  await E.fecha('14');
};

// ---------- 12. As fichas dos clientes ----------
CASOS[12] = async () => {
  const K = 'cliente ficticio alfa', cli = async () => (await bd.json(`select dados from public.clientes where id = '${K}'`))[0].dados;
  await bd.sql(`delete from public.clientes where id = '${K}'; insert into public.clientes (id, dados) values ('${K}', ${j({ nome: 'Cliente Fictício Alfa', telefone: '900 000 001', notas: '', email: '' })})`);
  const E = await sessao('escritorio', '09:00'), p = E.p;
  const abreFicha = async () => { await p.evaluate(() => { location.hash = '#contactos'; }); await espera(300); await p.click('#cliTabela button:has-text("Fictício Alfa")'); await p.waitForSelector('#c-tel'); };
  await abreFicha(); await E.rede(false);
  await p.fill('#c-tel', '900 000 091'); await p.fill('#c-notas', 'A minha nota'); await p.click('#sheetWrap button:has-text("Guardar ficha")'); await espera(300); await sai(p);
  await bd.sql(`update public.clientes set dados = dados || ${j({ notas: 'A nota do chefe', email: 'alfa@registo-teste.invalid', por: CONTAS.chefe.email })}, versao = versao + 1 where id = '${K}'`);
  await E.rede(true);
  ok(await ateQue(async () => !(await local(p, 'fila-clientes')).length, 10000), '12: a fila das fichas fica vazia');
  let d = await cli();
  ok(d.telefone === '900 000 091' && d.email === 'alfa@registo-teste.invalid' && d.notas === 'A nota do chefe', '12: o telefone entra, e fica o que o colega mudou', d);
  const t = await abreEscolha(p); await foto(p, '12-ficha');
  ok(/^Numa ficha, tu e outra pessoa/.test(await barra(p)) && /Ficha de Cliente Fictício Alfa/.test(t) && (await p.$$('.cf-campo')).length === 1 && /A minha nota/.test(await lado(p, 'notas', 'minha')) && /de Chefe Teste/.test(await lado(p, 'notas', 'dele')) && /A nota do chefe/.test(await lado(p, 'notas', 'dele')), '12: e só se escolhe a nota', t);
  await p.click('.pop.conflitos button:has-text("Ficar com a minha")');
  ok(await ateQue(async () => (await cli()).notas === 'A minha nota') && (await cli()).telefone === '900 000 091' && await semConflitos(p), '12: fica a escolhida', await cli());
  await E.fecha('12');
};

// ---------- 13. A base de dados recusa o resultado ----------
CASOS[13] = async () => {
  const entrega = { ri: 'riA', em: iso('08:30') };
  const P = await cria({ estado: 'por_faturar', entrouNoEstado: iso('08:30'), proximaAcao: 'Conferir o relatório', ris: [ri('riA')], entregaTecnica: entrega }), T = await tecnico();
  await T.rede(false); await dados(T.p, P, { 'd-notas': 'Nota do técnico' });
  // Uma alteração de uma página sem a regra: tira a assinatura do relatório que já foi entregue.
  await T.p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-fila:/.test(x)), l = JSON.parse(localStorage.getItem(k)); l[0].doc.ris[0].assTec = 'data:image/png;base64,OUTRA'; localStorage.setItem(k, JSON.stringify(l)); });
  await outro(P, { dono: 'Escritório Teste' }); const v = (await linhaBd(P)).versao;
  await T.rede(true); await vazia(T.p);
  const c = await local(T.p, 'conflitos');
  ok(c.length === 1 && c[0].erro === 'recusado' && /assinatura/.test(c[0].razao) && c[0].doc.notas === 'Nota do técnico' && (await linhaBd(P)).versao === v, '13: a junção não passa por cima das regras: fica em «não entrou», com a razão', c.map((x) => [x.erro, x.razao]));
  await T.p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /^registo-conflitos:/.test(x)), l = JSON.parse(localStorage.getItem(k)); l[0].doc.ris[0].assTec = 'IGUAL'; localStorage.setItem(k, JSON.stringify(l)); });
  await T.p.evaluate((a) => { const k = Object.keys(localStorage).find((x) => /^registo-conflitos:/.test(x)); localStorage.setItem(k, localStorage.getItem(k).replace('IGUAL', a)); }, ASS);
  await abreEscolha(T.p); await T.p.click('.pop.conflitos button:has-text("Tentar outra vez")');
  ok(await ateQue(async () => (await ler(P)).notas === 'Nota do técnico', 6000) && (await ler(P)).dono === 'Escritório Teste' && await semConflitos(T.p) && !T.p.dlg.length, '13: resolvida a causa, «Tentar outra vez» junta sem perguntar e sem apagar o do escritório', [T.p.dlg, (await ler(P)).dono]);
  await T.fecha('13');
};

// ---------- 15. Só um mudou o estado ----------
// Uma mensagem do cliente, pela função que o WhatsApp chama (whatsapp.sql).
async function mensagem(tel, as, texto = 'Afinal quero falar convosco') {
  await bd.sql(`insert into public.segredos (nome, hash) values ('whatsapp_entrada', encode(extensions.digest('chave-de-teste', 'sha256'), 'hex')) on conflict (nome) do update set hash = excluded.hash;
    select public.mensagem_whatsapp('chave-de-teste', 'wamid.${as}.${tel.replace(/\D/g, '')}', '${tel}', 'Cliente Fictício', '${texto}', 'texto', '${iso(as)}');`);
}
CASOS[15] = async () => {
  // O caso da revisão do técnico: assinar e entregar sem rede enquanto o escritório muda só a próxima ação e o telefone.
  {
    const P = await cria(), M = await marca(P, '09:00', '10:00'), T = await tecnico(M);
    await T.rede(false); await trabalha(T, M);
    await outro(P, { proximaAcao: 'Ligar ao cliente', dataProximaAcao: '2028-03-08', contacto: '900 000 099' }, { as: '09:20', diz: 'Próxima ação: Ligar ao cliente (Chefe Teste, 08/03)' });
    await T.as('10:00'); await T.rede(true);
    ok(await vazia(T.p) && !(await local(T.p, 'conflitos')).length && await barra(T.p) === '' && !T.p.dlg.length, '15: entregar sem rede, com a próxima ação e o telefone mudados pelo escritório, entra sem perguntas', [await local(T.p, 'conflitos'), await barra(T.p)]);
    const d = await ler(P);
    ok(d.estado === 'por_faturar' && d.entregaTecnica?.ri === d.ris[0].id && d.ris[0].assTec.length > 200 && d.proximaAcao === 'Conferir o relatório e preparar a folha de obra' && d.contacto === '900 000 099', '15: fica a ação da entrega, e o telefone novo', [d.estado, d.proximaAcao, d.contacto]);
    ok(textos(d).filter((x) => x === 'Escritório Teste tinha posto: Ligar ao cliente, 08/03 (às 09:20)').length === 1, '15: a do escritório fica no histórico, com o nome e a hora', textos(d));
    await vai(T.p, P); ok(!(await T.p.$('#fichaNaoEntrou')), '15: e a ficha não pede nada ao técnico'); await foto(T.p, '15-entrega');
    await T.fecha('15');
  }
  // Uma mensagem do cliente enquanto o técnico trabalha: continua a ver-se que falta responder.
  {
    const TEL = '900 000 115', P = await cria({ contacto: TEL }), M = await marca(P, '09:00', '10:00'), T = await tecnico(M);
    await T.rede(false); await trabalha(T, M); await mensagem(TEL, '09:25');
    ok((await ler(P)).proximaAcao === 'Responder no WhatsApp', '15: (preparação) a mensagem chegou ao pedido', (await ler(P)).proximaAcao);
    await T.rede(true); await vazia(T.p);
    const d = await ler(P);
    ok(!(await local(T.p, 'conflitos')).length && d.estado === 'por_faturar' && d.proximaAcao === 'Conferir o relatório e preparar a folha de obra; responder no WhatsApp' && !d.whatsappNovo.visto, '15: a mensagem do WhatsApp vai no fim da ação da entrega', [d.estado, d.proximaAcao]);
    ok(textos(d).some((x) => /^Junto com a mudança do WhatsApp \(/.test(x)) && textos(d).some((x) => /Afinal quero falar/.test(x)) && !textos(d).some((x) => /tinha posto/.test(x)), '15: e o histórico diz que foi o WhatsApp', textos(d));
    await T.fecha('15 (WhatsApp)');
    // O escritório vê-o no pedido.
    const E = await sessao('escritorio', '10:10'); await vai(E.p, P); await foto(E.p, '15-whatsapp');
    ok(/responder no WhatsApp/.test(await E.p.innerText('#sheetBody .ficha-topo')), '15: o escritório vê-o no cimo da ficha', await E.p.innerText('#sheetBody .ficha-topo')); await E.fecha('15 (escritório)');
  }
  // Ao contrário: o técnico só mudou a próxima ação e foi o escritório que mudou o estado.
  {
    const P = await cria({ estado: 'em_execucao' }), T = await tecnico();
    await T.rede(false); await acao(T.p, P, 'Voltar com a escada grande');
    await outro(P, { estado: 'espera_fornecedor', esperaDe: 'em_execucao', esperaMotivo: 'pausa', entrouNoEstado: iso('09:30'), proximaAcao: 'Perguntar pela placa', dataProximaAcao: '2028-03-09' }, { diz: 'Em execução → À espera de peça/fornecedor' });
    await T.rede(true); await vazia(T.p);
    const d = await ler(P);
    ok(!(await local(T.p, 'conflitos')).length && d.estado === 'espera_fornecedor' && d.proximaAcao === 'Perguntar pela placa' && textos(d).some((x) => /^Técnico Teste tinha posto: Voltar com a escada grande, .* \(às 09:00\)$/.test(x)), '15: se foi o escritório a mudar o estado, fica a ação dele e a do técnico no histórico', [d.proximaAcao, textos(d)]);
    await T.fecha('15 (ao contrário)');
  }
  // Com rede: passar o pedido, com a ação mudada por outro, entra à primeira. (Quando a ação que se perdia é a que a pessoa acabou de escrever, diz-se-lhe: registo-versao.)
  {
    const P = await cria({ estado: 'novo', entrouNoEstado: iso('09:00') }), E = await sessao('escritorio', '09:30'), p = E.p;
    await vai(p, P); await outro(P, { proximaAcao: 'Pedir a planta', dataProximaAcao: '2028-03-07' }, { quem: 'chefe', as: '09:10', diz: 'Próxima ação: Pedir a planta (Chefe Teste, 07/03)' });
    await maisDaFicha(p, 'Precisa de visita'); await formularioPronto(p, '#t-acao'); await p.click('#t-ok');
    const d = await ateQue(async () => { const x = await ler(P); return x.estado === 'visita_por_marcar' ? x : null; }, 6000) || await ler(P);
    ok(d.estado === 'visita_por_marcar' && d.proximaAcao === 'Combinar a data da visita' && textos(d).includes('Chefe Teste tinha posto: Pedir a planta, 07/03 (às 09:10)'), '15: com rede é igual', [d.estado, d.proximaAcao, textos(d)]);
    await E.fecha('15 (com rede)');
  }
};

// ---------- 16. Fechar um pedido a que o outro deu uma próxima ação ----------
CASOS[16] = async () => {
  const fecha = async (p, id) => { await vai(p, id); await maisDaFicha(p, 'Perdido'); await formularioPronto(p, '#t-motivo'); const m = await p.$$eval('#t-motivo option', (xs) => xs.map((x) => x.value).filter(Boolean)[0]); await p.selectOption('#t-motivo', m); await p.click('#t-ok'); await espera(350); await sai(p); return m; };
  const FRENTE = { proximaAcao: 'Ligar ao cliente', dataProximaAcao: '2028-03-08' };
  for (const quem of ['escritorio', 'tecnico']) {
    const P = await cria({ estado: 'visita_por_marcar' }), S = quem === 'tecnico' ? await tecnico() : await sessao('escritorio', '09:00');
    await S.rede(false); const motivo = await fecha(S.p, P);
    await outro(P, FRENTE, { quem: 'chefe', as: '09:20', diz: 'Próxima ação: Ligar ao cliente (Chefe Teste, 08/03)' });
    await S.rede(true); await vazia(S.p);
    let d = await ler(P); const c = await local(S.p, 'conflitos');
    if (quem === 'tecnico') {
      ok(!c.length && d.estado === 'perdido' && !d.proximaAcao && d.motivo === motivo && textos(d).includes('Chefe Teste tinha posto: Ligar ao cliente, 08/03 (às 09:20)'), '16: ao técnico nunca se pergunta: o pedido fecha, e a ação do outro fica no histórico', [c.length, d.estado, textos(d)]);
    } else {
      ok(c.length === 1 && c[0].campos[0].k === 'estado' && d.estado === 'visita_por_marcar' && d.proximaAcao === 'Ligar ao cliente', '16: ao escritório pergunta-se, e até lá o pedido fica aberto', [c.length, d.estado]);
      await abreEscolha(S.p); await foto(S.p, '16-fecho');
      ok(/«Perdido»/.test(await lado(S.p, 'estado', 'minha')) && /Próxima ação: «Ligar ao cliente», para 08\/03/.test(await lado(S.p, 'estado', 'dele')), '16: com o fecho de um lado e a ação do outro', await S.p.innerText('.pop.conflitos'));
      await S.p.click('.pop.conflitos button:has-text("Ficar com a minha")'); await semConflitos(S.p);
      d = await ler(P); ok(d.estado === 'perdido' && !d.proximaAcao && d.motivo === motivo, '16: e fecha se for essa a escolha', [d.estado, d.proximaAcao]);
      // A ação do outro era para hoje: não há nada para a frente, não se pergunta.
      const Q = await cria({ estado: 'visita_por_marcar' }); await S.p.reload(); await S.p.waitForLoadState('networkidle'); await leu(S.p, Q);
      await S.rede(false); await fecha(S.p, Q); await outro(Q, { proximaAcao: 'Ligar hoje', dataProximaAcao: DIA }, { quem: 'chefe', as: '09:20', diz: 'Próxima ação: Ligar hoje (Chefe Teste, 06/03)' }); await S.rede(true); await vazia(S.p);
      d = await ler(Q); ok(!(await local(S.p, 'conflitos')).length && d.estado === 'perdido' && textos(d).includes('Chefe Teste tinha posto: Ligar hoje, 06/03 (às 09:20)'), '16: com a ação para hoje fecha sem perguntar', [d.estado, textos(d)]);
    }
    await S.fecha(`16 (${quem})`);
  }
  // O técnico fecha sem rede e o cliente escreve entretanto: o pedido fica aberto, com a mensagem à vista, e diz-se porquê.
  const TEL = '900 000 116', P = await cria({ estado: 'visita_por_marcar', contacto: TEL }), T = await tecnico();
  await T.rede(false); const motivo = await fecha(T.p, P); await mensagem(TEL, '09:25'); await T.rede(true); await vazia(T.p);
  await ateQue(async () => /ficou aberto/.test(await aviso(T.p)), 3000);
  const d = await ler(P);
  ok(!(await local(T.p, 'conflitos')).length && d.estado === 'visita_por_marcar' && d.proximaAcao === 'Responder no WhatsApp' && !d.motivo && !d.dataFecho, '16: um fecho não esconde uma mensagem do cliente por responder', [d.estado, d.proximaAcao, d.motivo]);
  ok(textos(d).includes(`Técnico Teste tinha passado o pedido a «Perdido» (${motivo}). Fica aberto: há uma mensagem do cliente por responder`) && /ficou aberto: há uma mensagem do cliente por responder/.test(await aviso(T.p)), '16: e diz-se, no histórico e no aviso', [textos(d), await aviso(T.p)]);
  await T.fecha('16 (mensagem)');
};

const pedidos = process.argv.slice(2).map(Number), quais = Object.keys(CASOS).map(Number).filter((n) => !pedidos.length || pedidos.includes(n));
try {
  await prepara('registo-juntar');
  stub.validade = 3 * 366 * 86400; // o relógio do browser fica em 2028: a sessão não pode expirar por isso
  for (const n of quais) await CASOS[n]();
  await fim();
} catch (e) { await rebentou(e); }
