/* Peças comuns às suites registo-valores-pagina.mjs e registo-valores-versoes.mjs: um pedido com valores inventados fáceis de
   reconhecer, como se procuram e se comparam, e entrar, abrir e gravar um pedido na página como uma pessoa. */
import path from 'node:path';
import { aparelho, abre, entra, espera, bd, CONTAS, ANO, PED, REGISTO } from './comum.mjs';

export const VALORES = path.join(REGISTO, 'supabase/valores.sql');
export const dia = '2028-03-06', hora = (h) => new Date(`${dia}T${h}:00Z`);
export const lit = (s) => `'${String(s).replace(/'/g, "''")}'`, j = (o) => `$j$${JSON.stringify(o)}$j$::jsonb`;
export const copia = (o) => JSON.parse(JSON.stringify(o));
export const inteiro = async (id) => (await bd.json(`select dados, versao from public.pedidos where id = ${lit(id)}`))[0];
export const ord = (v) => (Array.isArray(v) ? v.map(ord) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = ord(v[k]); return o; }, {}) : v);
export const igual = (a, b) => JSON.stringify(ord(a)) === JSON.stringify(ord(b));
// Os valores inventados: todos começam por 7 0 e têm centavos, e as faturas chamam-se FT TESTE.
export const VALOR = /(?<!\d)7[ .,\u00a0\u202f]?0\d\d[.,]\d\d(?!\d)|FT TESTE|Cobrança em atraso|2025-03-17/;
export const onde = (t) => { const m = VALOR.exec(t); return m ? t.slice(Math.max(0, m.index - 80), m.index + 40) : null; };
// Todos os campos de dinheiro de um documento, com o caminho: {'folha.linhas.0.custo': 7003.03, ...}.
let CAMPOS = [];
export async function leCampos() { CAMPOS = (await bd.json('select unnest(public.val_campos()) as c')).map((x) => x.c); }
export function dinheiro(o, c = '', out = {}) {
  if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) { const cam = c ? `${c}.${k}` : k; if (CAMPOS.includes(k) && x !== null && x !== '') out[cam] = x; dinheiro(x, cam, out); }
  return out;
}
export const P1 = PED(1), P2 = PED(2), P3 = PED(3), P4 = PED(4), P5 = PED(5);
export const visita = async (id, a, b, tipo = 'reparacao') => Number((await bd.sql(`insert into public.marcacoes (pedido_id, tipo, tecnicos, inicio, fim, estado, origem) select ${lit(id)}, '${tipo}', array[t.id], '${dia} ${a}+00', '${dia} ${b}+00', 'confirmada', 'escritorio'
  from public.tecnicos t where nome = 'Técnico Teste' returning id`)).trim().split('\n')[0]);

export const comValores = (n) => ({ num: `ORC000${n}_${ANO}`, dataAceite: '2028-02-20', valor: 7001.01, valorFatura: 7002.02, fatura: 'FT TESTE/9001', dataFatura: '2025-03-17', adiantamento: true, probabilidade: 73,
  folha: { num: `160/${ANO}`, estado: 'aberta', fatura: '', cliente: 'Cliente Fictício Beta', trabalhos: 'Ver o aparelho do quarto', observacoes: 'Levar escadote', executante: 'Técnico Teste', totalCustos: 7003.03, totalDebito: 7004.04, guardadaEm: '2028-03-01T09:00:00.000Z',
    linhas: [{ g: 'mo', ref: 'Hora_Técnico', desc: 'Mão de obra: técnico', qtd: 1, custo: 7005.05, venda: 7006.06 }] },
  orcamento: { v: 1, num: `ORC000${n}_${ANO}`, rev: 1, emitidoEm: '2028-03-01T09:00:00.000Z', enviadoRev: 1, hash: 'x', recomendada: 'A', aceite: { rev: 1, k: 'A', titulo: 'Reparar', marca: '', base: 700808, unico: true }, cliente: { nome: 'x', tipo: 'particular' }, opcoes: [{ k: 'A', titulo: 'Reparar', marca: '', linhas: [{ desc: 'Peça', qtd: 1, preco: 7007.07, iva: 23 }] }], comuns: [],
    ultimoPdf: { rev: 1, conteudo: { recomendada: 'A', opcoes: [{ k: 'A', titulo: 'Reparar', marca: '', linhas: [{ desc: 'Peça', qtd: 1, preco: 7008.08, iva: 23 }] }], comuns: [] } } },
  ris: [{ id: 'riVelho', grupo: 'riVelho', num: `150/${ANO}`, pag: '1', de: '1', dataInicio: '2028-02-01', tecResp: 'Técnico Teste', tipo: {}, linhas: [{ desc: 'Diagnóstico', tec: '', data: '', ini: '09:00', fim: '10:00' }], materiais: [{ desc: 'Fusível', adq: true, stk: false, cli: false, qtd: '1', vun: '7009,09', vtot: '7010,10' }], obs: ['Ficou por ver', ''], concluidaNao: true, assTec: '', assCli: '', cliObs: [], equip: [], guardadoEm: '2028-02-01T10:00:00.000Z' }],
  historico: [{ em: '2028-02-01T09:00:00.000Z', texto: 'Pedido registado', por: 'Escritório Teste' }, { em: '2028-02-02T09:00:00.000Z', texto: 'Orçamento emitido (rev. 1, 1 opção: 7 011,11 € s/IVA)', por: 'Escritório Teste' }, { em: '2028-02-03T09:00:00.000Z', texto: 'Enviar Pagamento 1/3 por WhatsApp', por: 'motor' }] });

export async function entrar(conta, disp = {}, relogio, antes) {
  const ctx = await aparelho({ ...disp, antes: () => { try { localStorage.setItem('registo-simples', '0'); } catch (e) { /* sem armazenamento */ } } });
  if (relogio) await ctx.clock.setFixedTime(relogio);
  if (antes) await antes(ctx);
  // Tudo o que chega a este aparelho: o corpo de cada resposta da API.
  ctx.recebido = [];
  ctx.on('response', async (r) => { if (/\/rest\/v1\//.test(r.url())) { const t = await r.text().catch(() => ''); ctx.recebido.push({ url: decodeURIComponent(r.url().split('/rest/v1/')[1]), t }); } });
  const page = await abre(ctx);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await entra(page, conta);
  await page.waitForFunction((n) => document.getElementById('userTxt').textContent === n, conta.nome);
  await page.waitForLoadState('networkidle');
  return { ctx, page };
}
export const guardado = (page) => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))));
export const abrePedido = async (page, id) => { await page.evaluate((x) => { location.hash = '#p/' + x; }, id); await page.waitForSelector('#sheetWrap:not([hidden]) #sheet h3'); await espera(300); };
export const fechaPedido = async (page) => { await page.evaluate(() => { const b = document.getElementById('btnClose'); if (b && !document.getElementById('sheetWrap').hidden) b.click(); }); await espera(200); };
export const ficha = (page) => page.$eval('#sheet', (b) => b.textContent);
// Escreve nas notas de «Dados do pedido», como uma pessoa.
export async function notas(page, id, texto) {
  await abrePedido(page, id);
  if (!(await page.$eval('#sheetWrap details.dados', (d) => d.open))) await page.click('#sheetWrap details.dados summary');
  await page.fill('#d-notas', texto); await page.click('#sheetWrap button:has-text("Guardar dados")'); await espera(300);
  await fechaPedido(page);
}
export const volta = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
export const naLista = (page, id, re) => page.waitForFunction(({ id, re }) => { const x = document.querySelector(`[data-id="${id}"]`); return !!x && new RegExp(re).test(x.textContent); }, { id, re }, { timeout: 8000 }).then(() => true, () => false);
// Uma mudança do escritório feita noutro sítio (sem passar por nenhuma página aberta).
export const escritorio = async (id, muda) => { const p = await inteiro(id); await bd.sql(`begin; set local role authenticated; set local request.jwt.claims to '${JSON.stringify({ role: 'authenticated', email: CONTAS.escritorio.email })}'; select public.guardar_pedido(${lit(id)}, ${j({ ...p.dados, ...muda })}, ${p.versao}, null); commit;`); };
