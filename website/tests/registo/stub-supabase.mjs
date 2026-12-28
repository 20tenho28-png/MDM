/* Stub do Supabase para os testes de browser do registo: responde, a partir do Postgres local (bd.mjs), a tudo o que o
   supabase-js 2.49.1 da página (website/registo/supabase.min.js) pede ao endereço SUPABASE_URL. Nada sai para a rede: o
   Playwright interceta cada pedido (context.route) e o websocket do tempo real (context.routeWebSocket).

   O que imita:
   - Auth (/auth/v1): entrar com email e palavra-passe (as contas de auth.users da semente), renovar a sessão, ler a conta
     e sair. O access_token é um JWT a sério no formato (cabeçalho, conteúdo, assinatura de teste), com sub, email e role;
     o stub não confia em mais nada: lê as claims do token que a página manda em cada pedido.
   - REST (/rest/v1, o PostgREST): select com colunas, aliases e caminhos JSON (fnum:dados->folha->>num), filtros eq, neq,
     gt, gte, lt, lte, like, ilike, is, in (e not.), order, limit, offset, maybeSingle e single; insert, upsert
     (on_conflict, merge-duplicates), update e delete, com Prefer: return=representation; rpc com argumentos nomeados.
   - Cada pedido corre numa transação própria com SET LOCAL ROLE authenticated (ou anon, sem sessão) e SET LOCAL
     request.jwt.claims, como o PostgREST: as regras RLS e os papéis de papeis.sql aplicam-se a sério.
   - Erros no formato do PostgREST ({code, message, details, hint}) e com o status HTTP que ele daria ao SQLSTATE.
   - Tempo real: aceita o websocket do canal, responde ao phx_join com as mesmas ligações postgres_changes (a página fica
     «SUBSCRIBED») e aos heartbeats. Por omissão não envia mudanças (a página recarrega sozinha depois de gravar). Uma suite
     que as queira chama stub.ligaTempoReal() depois de prepara(): cada tabela da publicação supabase_realtime ganha, só na
     cópia de teste, um gatilho que anota a mudança, e o stub envia-a como o Realtime do Supabase: a cada ligação, só se a
     sessão dela ler essa linha (RLS com o papel e as claims do access_token que o canal mandou), com as colunas que esse
     papel pode ler; um DELETE vai a todos, só com a chave. Uma tabela que não existe ou não está na publicação não liga (o
     canal recebe o aviso de erro e nenhuma mudança). stub.enviados guarda o que saiu ({email, tabela, tipo, texto}).

   - Storage (/storage/v1/object): enviar um ficheiro (POST, com x-upsert), criar um link assinado (POST object/sign/<bucket>/<ficheiro>,
     com expiresIn) e abri-lo (GET object/sign/...?token=, sem sessão, como o link que o cliente recebe). O acesso passa
     pelas regras RLS de storage.objects (relatorios.sql) com o papel e as claims da sessão; o limite de tamanho e o tipo
     do bucket também se aplicam. Os ficheiros ficam numa pasta temporária (stub.pasta/<bucket>/<ficheiro>); stub.assinados
     guarda cada link criado ({bucket, nome, expiresIn, token}).

   stub.registo guarda cada pedido tratado ({metodo, caminho, status, papel, email, erro, linhas, args}, com os argumentos se for rpc); stub.cortado = true faz cair todos os
   pedidos ao Supabase como sem rede (além do context.setOffline do Playwright). stub.semSessao = true trata-os como feitos
   por quem não entrou, que é o que o servidor faz a uma sessão que expirou. */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql as sqlBd } from './bd.mjs';

export const SUPABASE_HOST = 'kfhxlrikqjynvjdtywuc.supabase.co';
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVADOS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

const b64url = (s) => Buffer.from(s).toString('base64url');
const lit = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const qi = (s) => { if (!IDENT.test(s)) throw erroPgrst(400, 'PGRST100', `Nome inválido: ${s}`); return `"${s}"`; };
function dolar(texto) { let tag = 'j'; while (texto.includes(`$${tag}$`)) tag += 'x'; return `$${tag}$${texto}$${tag}$`; }
function erroPgrst(status, code, message, details = null, hint = null) { const e = new Error(message); Object.assign(e, { status, code, details, hint }); return e; }

// SQLSTATE → status HTTP, como o PostgREST.
function statusDe(code, papel) {
  if (code === '42501') return papel === 'anon' ? 401 : 403;
  if (code === '23505' || code === '23503') return 409;
  if (code === '42P01' || code === '42883') return 404;
  if (code === 'P0001') return 400;
  if (/^(22|23)/.test(code)) return 400;
  return 400;
}

// «dados->folha->>num» → expressão SQL e o nome por omissão (o último passo, como o PostgREST).
function caminho(campo) {
  const partes = campo.split(/(->>|->)/);
  let expr = qi(partes[0].trim()), nome = partes[0].trim();
  for (let i = 1; i < partes.length; i += 2) {
    const op = partes[i], k = partes[i + 1].trim();
    expr += op + (/^-?\d+$/.test(k) ? k : lit(k));
    nome = k;
  }
  return { expr, nome };
}
function colunas(select) {
  if (!select || select === '*') return '*';
  return select.split(',').map((s) => s.trim()).filter(Boolean).map((item) => {
    if (item === '*') return '*';
    if (/[()]/.test(item)) throw erroPgrst(400, 'PGRST100', `Recursos embutidos não suportados pelo stub: ${item}`);
    let alias = null, campo = item;
    const m = /^([A-Za-z_][A-Za-z0-9_]*):(.+)$/.exec(item);
    if (m && !m[2].startsWith(':')) { alias = m[1]; campo = m[2]; }
    let cast = null;
    const c = /^(.+?)::([A-Za-z_][A-Za-z0-9_]*)$/.exec(campo);
    if (c) { campo = c[1]; cast = c[2]; }
    const { expr, nome } = caminho(campo);
    return `${cast ? `(${expr})::${qi(cast)}` : expr} as ${qi(alias || nome)}`;
  }).join(', ');
}
function lista(v) {
  const m = /^\((.*)\)$/.exec(v); if (!m) throw erroPgrst(400, 'PGRST100', `Lista inválida: ${v}`);
  const out = []; let cur = '', aspas = false;
  for (const ch of m[1]) {
    if (ch === '"') { aspas = !aspas; continue; }
    if (ch === ',' && !aspas) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur !== '' || out.length) out.push(cur);
  return out;
}
function filtros(params) {
  const conds = [];
  for (const [k, v] of params) {
    if (RESERVADOS.has(k)) continue;
    if (k === 'or' || k === 'and') throw erroPgrst(400, 'PGRST100', `Filtro ${k} não suportado pelo stub`);
    const { expr } = caminho(k);
    let resto = v, nao = false;
    if (resto.startsWith('not.')) { nao = true; resto = resto.slice(4); }
    const i = resto.indexOf('.'); const op = resto.slice(0, i), val = resto.slice(i + 1);
    let c;
    switch (op) {
      case 'eq': c = `${expr} = ${lit(val)}`; break;
      case 'neq': c = `${expr} <> ${lit(val)}`; break;
      case 'gt': c = `${expr} > ${lit(val)}`; break;
      case 'gte': c = `${expr} >= ${lit(val)}`; break;
      case 'lt': c = `${expr} < ${lit(val)}`; break;
      case 'lte': c = `${expr} <= ${lit(val)}`; break;
      case 'like': c = `${expr} like ${lit(val.replace(/\*/g, '%'))}`; break;
      case 'ilike': c = `${expr} ilike ${lit(val.replace(/\*/g, '%'))}`; break;
      case 'is': if (!/^(null|true|false|unknown)$/i.test(val)) throw erroPgrst(400, 'PGRST100', `is.${val}`); c = `${expr} is ${val}`; break;
      case 'in': c = `${expr} in (${lista(val).map(lit).join(', ') || 'null'})`; break;
      default: throw erroPgrst(400, 'PGRST100', `Operador não suportado pelo stub: ${op}`);
    }
    conds.push(nao ? `not (${c})` : c);
  }
  return conds.length ? ' where ' + conds.join(' and ') : '';
}
function ordem(v) {
  if (!v) return '';
  return ' order by ' + v.split(',').map((p) => {
    const [campo, ...mods] = p.split('.');
    let s = caminho(campo).expr;
    for (const m of mods) {
      if (m === 'asc' || m === 'desc') s += ' ' + m;
      else if (m === 'nullsfirst') s += ' nulls first';
      else if (m === 'nullslast') s += ' nulls last';
    }
    return s;
  }).join(', ');
}
function limite(params) {
  let s = '';
  const l = params.get('limit'), o = params.get('offset');
  if (l != null && /^\d+$/.test(l)) s += ` limit ${l}`;
  if (o != null && /^\d+$/.test(o)) s += ` offset ${o}`;
  return s;
}
const agrega = (sub) => `select coalesce(json_agg(t), '[]'::json) from (${sub}) t`;

export function criaStub({ sql = sqlBd } = {}) {
  const tokens = new Map(); // refresh_token → user
  const funcoes = new Map(); // nome → [{args: [{nome, tipo}], retset, ret}]
  const chaves = new Map(); // tabela → colunas da chave primária
  // validade: segundos de vida da sessão (1 h, como o Supabase); uma suite com o relógio do browser parado noutro dia
  // (registo-poucos-toques) alarga-a, para a página não dar a sessão por expirada.
  // perdeResposta: (pedido) => boolean; a base de dados faz o que se pediu mas a resposta não chega à página (rede que cai a meio).
  const stub = { registo: [], cortado: false, semSessao: false, atraso: 0, sockets: new Set(), pasta: null, assinados: [], validade: 3600, enviados: [], perdeResposta: null };
  const canais = new Map(); // ws → Map(tópico → {claims, papel, ligacoes: [{id, event, table}]})
  const aLigar = new Map(); // ws → Map(tópico → o pedido de ligação que ligaCanal ainda está a tratar)
  let ouvinte = null, ultimaMudanca = 0;
  const links = new Map(); // token → {bucket, nome, ate}

  const utilizador = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: '2026-01-01T00:00:00Z',
    phone: '', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
  function sessao(u) {
    const agora = Math.floor(Date.now() / 1000) - (stub.validade > 3600 ? stub.validade : 0), exp = Math.floor(Date.now() / 1000) + stub.validade;
    const claims = { aud: 'authenticated', exp, iat: agora, sub: u.id, email: u.email, role: 'authenticated', session_id: randomUUID() };
    const access = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}.${b64url('assinatura-de-teste')}`;
    const refresh = 'rt-' + randomUUID();
    tokens.set(refresh, u);
    return { access_token: access, token_type: 'bearer', expires_in: exp - Math.floor(Date.now() / 1000), expires_at: exp, refresh_token: refresh, user: utilizador(u) };
  }
  // As claims vêm só do token que a página manda; sem token (a chave publicável), é anon.
  function claimsDe(headers) {
    const m = /^Bearer\s+(.+)$/i.exec(headers.authorization || '');
    const partes = m ? m[1].split('.') : [];
    if (partes.length === 3) {
      try {
        const c = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
        if (c.exp && c.exp * 1000 < Date.now()) return { papel: 'anon', claims: { role: 'anon' }, expirado: true };
        if (c.role === 'authenticated') return { papel: 'authenticated', claims: c };
      } catch (e) { /* token mal formado: anon */ }
    }
    return { papel: 'anon', claims: { role: 'anon' } };
  }
  async function comoPapel(papel, claims, stmt) {
    const texto = `begin;\nset local role ${papel};\nset local request.jwt.claims to ${lit(JSON.stringify(claims))};\n${stmt};\ncommit;\n`;
    const out = (await sql(texto)).trim();
    return out === '' ? null : JSON.parse(out);
  }
  async function infoFuncao(nome) {
    if (funcoes.has(nome)) return funcoes.get(nome);
    const out = await sql(`select coalesce(json_agg(json_build_object('args', (select coalesce(json_agg(json_build_object('nome', n, 'tipo', format_type(t, null)) order by i), '[]'::json)
        from unnest(coalesce(p.proargnames[1:p.pronargs], array[]::text[]), p.proargtypes::oid[]) with ordinality as a(n, t, i)),
      'retset', p.proretset, 'ret', format_type(p.prorettype, null))), '[]'::json)
      from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = ${lit(nome)};`);
    const v = JSON.parse(out.trim()); if (v.length) funcoes.set(nome, v); return v; // a que não existe volta a procurar-se: pode ser instalada a meio de uma suite
  }
  async function chaveDe(tabela) {
    if (chaves.has(tabela)) return chaves.get(tabela);
    const out = await sql(`select coalesce(json_agg(a.attname order by a.attnum), '[]'::json) from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      where i.indrelid = ${lit('public.' + tabela)}::regclass and i.indisprimary;`);
    const v = JSON.parse(out.trim()); chaves.set(tabela, v); return v;
  }

  async function rest(metodo, url, headers, corpo, quem) {
    const partes = url.pathname.replace(/^\/rest\/v1\/?/, '').split('/');
    const prefer = String(headers.prefer || '');
    const devolve = /return=representation/.test(prefer);
    const params = url.searchParams;
    if (partes[0] === 'rpc') {
      const nome = partes[1]; qi(nome);
      const args = corpo ? JSON.parse(corpo) : {};
      const cands = (await infoFuncao(nome)).filter((f) => Object.keys(args).every((k) => f.args.some((a) => a.nome === k)));
      if (!cands.length) throw erroPgrst(404, 'PGRST202', `Could not find the function public.${nome}(${Object.keys(args).join(', ')}) in the schema cache`);
      const f = cands.sort((a, b) => a.args.length - b.args.length)[0];
      const j = dolar(JSON.stringify(args)) + '::jsonb';
      const chamadas = Object.keys(args).map((k) => {
        const tipo = f.args.find((a) => a.nome === k).tipo;
        let v;
        if (tipo === 'jsonb' || tipo === 'json') v = `(${j} -> ${lit(k)})::${tipo}`;
        else if (tipo.endsWith('[]')) v = `(select array_agg(x) from jsonb_array_elements_text(${j} -> ${lit(k)}) x)::${tipo}`;
        else v = `(${j} ->> ${lit(k)})::${tipo}`;
        return `${qi(k)} := ${v}`;
      }).join(', ');
      const chamada = `public.${qi(nome)}(${chamadas})`;
      if (f.retset) return { status: 200, corpo: await comoPapel(quem.papel, quem.claims, agrega(`select * from ${chamada}`)) };
      if (f.ret === 'void') { await comoPapel(quem.papel, quem.claims, `select ${chamada}`); return { status: 204, corpo: undefined }; }
      return { status: 200, corpo: await comoPapel(quem.papel, quem.claims, `select coalesce(to_json(${chamada}), 'null'::json)`) };
    }
    const tabela = partes[0]; const T = `public.${qi(tabela)}`;
    const cols = colunas(params.get('select'));
    if (metodo === 'GET' || metodo === 'HEAD') {
      const linhas = await comoPapel(quem.papel, quem.claims, agrega(`select ${cols} from ${T}${filtros(params)}${ordem(params.get('order'))}${limite(params)}`));
      return { status: 200, corpo: linhas };
    }
    if (metodo === 'POST') {
      const dados = corpo ? JSON.parse(corpo) : [];
      const linhas = Array.isArray(dados) ? dados : [dados];
      const nomes = [...new Set(linhas.flatMap((x) => Object.keys(x)))];
      nomes.forEach(qi);
      const lista = nomes.map(qi).join(', ');
      let conflito = '';
      if (/resolution=(merge|ignore)-duplicates/.test(prefer)) {
        const alvo = params.get('on_conflict') ? params.get('on_conflict').split(',') : await chaveDe(tabela);
        alvo.forEach(qi);
        const sets = nomes.filter((n) => !alvo.includes(n)).map((n) => `${qi(n)} = excluded.${qi(n)}`);
        conflito = ` on conflict (${alvo.map(qi).join(', ')}) do ` + (/ignore-duplicates/.test(prefer) || !sets.length ? 'nothing' : `update set ${sets.join(', ')}`);
      }
      const ins = `insert into ${T} (${lista}) select ${lista} from json_populate_recordset(null::${T}, ${dolar(JSON.stringify(linhas))}::json)${conflito} returning *`;
      const r = await comoPapel(quem.papel, quem.claims, `with w as (${ins}) ${agrega(`select ${cols} from w`)}`);
      return { status: 201, corpo: devolve ? r : undefined };
    }
    if (metodo === 'PATCH') {
      const dados = corpo ? JSON.parse(corpo) : {};
      const nomes = Object.keys(dados); nomes.forEach(qi);
      if (!nomes.length) return { status: 204, corpo: undefined };
      const rec = `json_populate_record(null::${T}, ${dolar(JSON.stringify(dados))}::json)`;
      const upd = `update ${T} set ${nomes.map((n) => `${qi(n)} = (select ${qi(n)} from ${rec})`).join(', ')}${filtros(params)} returning *`;
      const r = await comoPapel(quem.papel, quem.claims, `with w as (${upd}) ${agrega(`select ${cols} from w`)}`);
      return { status: devolve ? 200 : 204, corpo: devolve ? r : undefined };
    }
    if (metodo === 'DELETE') {
      const r = await comoPapel(quem.papel, quem.claims, `with w as (delete from ${T}${filtros(params)} returning *) ${agrega(`select ${cols} from w`)}`);
      return { status: devolve ? 200 : 204, corpo: devolve ? r : undefined };
    }
    throw erroPgrst(405, 'PGRST000', `Método ${metodo} não suportado pelo stub`);
  }

  async function auth(metodo, url, headers, corpo) {
    const p = url.pathname.replace(/^\/auth\/v1/, '');
    const dados = corpo ? JSON.parse(corpo) : {};
    const malEntrada = { status: 400, corpo: { code: 'invalid_credentials', error_code: 'invalid_credentials', error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', message: 'Invalid login credentials' } };
    if (p === '/token' && url.searchParams.get('grant_type') === 'password') {
      const r = JSON.parse((await sql(`select coalesce(json_agg(json_build_object('id', id, 'email', email)), '[]'::json) from auth.users where lower(email) = lower(${lit(dados.email)}) and senha = ${lit(dados.password)};`)).trim());
      return r.length ? { status: 200, corpo: sessao(r[0]) } : malEntrada;
    }
    if (p === '/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const u = tokens.get(dados.refresh_token);
      if (!u) return { status: 400, corpo: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found', message: 'Invalid Refresh Token: Refresh Token Not Found' } };
      tokens.delete(dados.refresh_token);
      return { status: 200, corpo: sessao(u) };
    }
    if (p === '/user' && metodo === 'GET') {
      const q = claimsDe(headers);
      if (q.papel !== 'authenticated') return { status: 401, corpo: { code: 'bad_jwt', msg: 'invalid JWT', message: 'invalid JWT' } };
      return { status: 200, corpo: utilizador({ id: q.claims.sub, email: q.claims.email }) };
    }
    if (p === '/logout') return { status: 204, corpo: undefined };
    return { status: 404, corpo: { code: 'not_found', msg: `O stub não conhece ${metodo} ${p}`, message: `O stub não conhece ${metodo} ${p}` } };
  }


  // O Storage: enviar, assinar e abrir por link assinado. Devolve {status, corpo} (JSON) ou {status, bruto, tipo} (ficheiro).
  async function armazem(metodo, url, headers, buf, quem) {
    const resto = url.pathname.replace(/^\/storage\/v1\/object\/?/, '');
    const erro = (status, msg, nome) => ({ status, corpo: { statusCode: String(status), error: nome || 'error', message: msg } });
    const ficheiro = (bucket, nome) => path.join(stub.pasta, bucket, nome);
    const seguro = (nome) => !nome.split('/').some((x) => x === '..' || x === '.' || x === '');
    // Link assinado aberto (GET): sem sessão, vale o token.
    let m = /^sign\/([^/]+)\/(.+)$/.exec(resto);
    if (m && metodo === 'GET') {
      const t = links.get(url.searchParams.get('token') || '');
      const nome = decodeURIComponent(m[2]);
      if (!t || t.bucket !== m[1] || t.nome !== nome) return erro(400, 'Invalid token', 'InvalidJWT');
      if (t.ate < Date.now()) return erro(400, 'exp claim timestamp check failed', 'InvalidJWT');
      if (!fs.existsSync(ficheiro(t.bucket, t.nome))) return erro(404, 'Object not found', 'not_found');
      return { status: 200, bruto: fs.readFileSync(ficheiro(t.bucket, t.nome)), tipo: 'application/pdf' };
    }
    if (!stub.pasta) stub.pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mdm-storage-'));
    // Criar o link assinado (POST): o objeto tem de ser legível pela sessão (RLS).
    if (m && metodo === 'POST') {
      const bucket = m[1], nome = decodeURIComponent(m[2]);
      const { expiresIn } = JSON.parse(buf.toString('utf8') || '{}');
      if (!seguro(nome) || !(expiresIn > 0)) return erro(400, 'Invalid request', 'invalid_request');
      const vistos = await comoPapel(quem.papel, quem.claims, agrega(`select name from storage.objects where bucket_id = ${lit(bucket)} and name = ${lit(nome)}`));
      if (!vistos.length) return erro(404, 'Object not found', 'not_found');
      const token = 'tk-' + randomUUID();
      links.set(token, { bucket, nome, ate: Date.now() + expiresIn * 1000 });
      stub.assinados.push({ bucket, nome, expiresIn, token });
      return { status: 200, corpo: { signedURL: `/object/sign/${bucket}/${nome.split('/').map(encodeURIComponent).join('/')}?token=${token}` } };
    }
    // Enviar (POST, ou PUT para substituir): as regras de storage.objects decidem.
    m = /^([^/]+)\/(.+)$/.exec(resto);
    if (m && (metodo === 'POST' || metodo === 'PUT')) {
      const bucket = m[1], nome = decodeURIComponent(m[2]);
      if (!seguro(nome)) return erro(400, 'Invalid key', 'invalid_key');
      const b = JSON.parse((await sql(`select coalesce(json_agg(t), '[]'::json) from (select file_size_limit, allowed_mime_types from storage.buckets where id = ${lit(bucket)}) t;`)).trim());
      if (!b.length) return erro(404, 'Bucket not found', 'Bucket not found');
      const tipo = String(headers['content-type'] || '').split(';')[0];
      if (b[0].file_size_limit && buf.length > b[0].file_size_limit) return erro(413, 'The object exceeded the maximum allowed size', 'Payload too large');
      if (b[0].allowed_mime_types && !b[0].allowed_mime_types.includes(tipo)) return erro(415, 'mime type ' + tipo + ' is not supported', 'invalid_mime_type');
      const upsert = metodo === 'PUT' || String(headers['x-upsert']).toLowerCase() === 'true';
      const meta = JSON.stringify({ size: buf.length, mimetype: tipo });
      const conflito = upsert ? ' on conflict (bucket_id, name) do update set metadata = excluded.metadata, updated_at = now()' : '';
      try {
        const linhas = await comoPapel(quem.papel, quem.claims, `with w as (insert into storage.objects (bucket_id, name, owner, metadata) values (${lit(bucket)}, ${lit(nome)}, auth.uid(), ${lit(meta)}::jsonb)${conflito} returning id) ${agrega('select id from w')}`);
        if (!linhas.length) return erro(403, 'new row violates row-level security policy', 'Unauthorized');
      } catch (e) {
        if (e.code === '42501') return erro(403, 'new row violates row-level security policy', 'Unauthorized');
        if (e.code === '23505') return erro(409, 'The resource already exists', 'Duplicate');
        throw e;
      }
      fs.mkdirSync(path.dirname(ficheiro(bucket, nome)), { recursive: true });
      fs.writeFileSync(ficheiro(bucket, nome), buf);
      return { status: 200, corpo: { Id: randomUUID(), Key: `${bucket}/${nome}` } };
    }
    return erro(404, `O stub não conhece ${metodo} ${url.pathname}`, 'not_found');
  }

  async function trata(route) {
    const req = route.request();
    const url = new URL(req.url());
    const metodo = req.method();
    const headers = req.headers();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    if (metodo === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (stub.cortado) { stub.registo.push({ metodo, caminho: url.pathname + url.search, status: 0, cortado: true }); return route.abort('internetdisconnected'); }
    if (stub.atraso) await new Promise((r) => setTimeout(r, stub.atraso));
    const quem = stub.semSessao ? { papel: 'anon', claims: { role: 'anon' } } : claimsDe(headers);
    let r;
    try {
      if (url.pathname.startsWith('/auth/v1/')) r = await auth(metodo, url, headers, req.postData());
      else if (url.pathname.startsWith('/rest/v1/')) r = await rest(metodo, url, headers, req.postData(), quem);
      else if (url.pathname.startsWith('/storage/v1/object')) r = await armazem(metodo, url, headers, req.postDataBuffer() || Buffer.alloc(0), quem);
      else r = { status: 404, corpo: { message: `O stub não conhece ${url.pathname}` } };
    } catch (e) {
      const status = e.status || statusDe(e.code, quem.papel);
      r = { status, corpo: { code: e.code || 'XX000', message: e.message, details: e.details || null, hint: e.hint || null } };
    }
    stub.registo.push({ metodo, caminho: decodeURIComponent(url.pathname + url.search), status: r.status, papel: quem.papel, email: quem.claims.email || null,
      erro: r.status >= 400 && r.corpo ? r.corpo.message : undefined, linhas: Array.isArray(r.corpo) ? r.corpo.length : undefined,
      // Os argumentos de uma chamada rpc, para os testes verem o que a página enviou (por exemplo p_confirmar).
      args: url.pathname.startsWith('/rest/v1/rpc/') && req.postData() ? JSON.parse(req.postData()) : undefined });
    if (stub.perdeResposta && stub.perdeResposta({ metodo, caminho: url.pathname, status: r.status })) return route.abort('connectionreset');
    if (r.bruto) return route.fulfill({ status: r.status, headers: { ...cors, 'content-type': r.tipo }, body: r.bruto });
    const h = { ...cors, 'content-type': 'application/json; charset=utf-8' };
    if (Array.isArray(r.corpo)) h['content-range'] = r.corpo.length ? `0-${r.corpo.length - 1}/*` : '*/*';
    // .single(): o PostgREST devolve o objeto, ou 406 se não houver exatamente uma linha.
    if (/vnd\.pgrst\.object/.test(headers.accept || '') && Array.isArray(r.corpo) && r.status < 300) {
      if (r.corpo.length !== 1) r = { status: 406, corpo: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${r.corpo.length} rows`, hint: null } };
      else r = { status: r.status, corpo: r.corpo[0] };
    }
    return route.fulfill({ status: r.status, headers: h, body: r.corpo === undefined ? '' : JSON.stringify(r.corpo) });
  }

  // O websocket do tempo real (Phoenix, vsn 1.0.0: mensagens {topic, event, payload, ref, join_ref}).
  function socket(ws) {
    stub.sockets.add(ws);
    ws.onMessage((m) => {
      let msg; try { msg = JSON.parse(String(m)); } catch (e) { return; }
      if (stub.cortado) return;
      const resp = (payload) => ws.send(JSON.stringify({ topic: msg.topic, event: 'phx_reply', payload, ref: msg.ref, join_ref: msg.join_ref }));
      if (msg.event === 'phx_join') {
        const pc = ((msg.payload && msg.payload.config && msg.payload.config.postgres_changes) || []).map((f, i) => ({ ...f, id: 1000 + i }));
        resp({ status: 'ok', response: { postgres_changes: pc } });
        if (ouvinte) { aLigar.set(ws, (aLigar.get(ws) || new Map()).set(msg.topic, msg)); ligaCanal(ws, msg, pc).catch((e) => console.log('stub: o canal do tempo real não ligou:', String((e && e.message) || e).slice(0, 200))); }
      } else if (msg.event === 'access_token' && ouvinte) {
        const c = canais.get(ws) && canais.get(ws).get(msg.topic);
        if (c && msg.payload && msg.payload.access_token) Object.assign(c, claimsDe({ authorization: 'Bearer ' + msg.payload.access_token }));
        // A página liga o canal com a chave pública e diz logo a seguir quem é. Se isso chega com o canal ainda a ligar (a consulta de
        // ligaCanal), fica no pedido de ligação: perdê-lo deixava o canal como anon, sem nenhum aviso até ao fim (só em máquinas lentas).
        const a = !c && aLigar.get(ws) && aLigar.get(ws).get(msg.topic);
        if (a && msg.payload && msg.payload.access_token) a.payload = { ...a.payload, access_token: msg.payload.access_token };
      } else if (msg.event === 'phx_leave') {
        if (canais.get(ws)) canais.get(ws).delete(msg.topic);
        if (aLigar.get(ws)) aLigar.get(ws).delete(msg.topic);
        resp({ status: 'ok', response: {} });
      } else if (msg.event === 'heartbeat' || msg.event === 'access_token' || msg.event === 'phx_leave') resp({ status: 'ok', response: {} });
    });
    ws.onClose(() => { stub.sockets.delete(ws); canais.delete(ws); aLigar.delete(ws); });
  }

  async function ligaCanal(ws, msg, pc) {
    const pub = new Set(JSON.parse((await sql("select coalesce(json_agg(tablename), '[]'::json) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public';")).trim()));
    const fora = pc.filter((f) => f.table && !pub.has(f.table));
    const sistema = (status, message) => ws.send(JSON.stringify({ topic: msg.topic, event: 'system', payload: { extension: 'postgres_changes', status, message, channel: String(msg.topic).replace(/^realtime:/, '') }, ref: null }));
    if (fora.length) return sistema('error', `Unable to subscribe to changes with given parameters. Please check Realtime is enabled for the given connect parameters: [schema: public, table: ${fora[0].table}]`);
    if (!aLigar.get(ws) || aLigar.get(ws).get(msg.topic) !== msg) return; // saiu do canal, ou ligou-o outra vez, entretanto
    aLigar.get(ws).delete(msg.topic);
    if (!canais.has(ws)) canais.set(ws, new Map());
    canais.get(ws).set(msg.topic, { ...claimsDe({ authorization: 'Bearer ' + ((msg.payload && msg.payload.access_token) || '') }), ligacoes: pc });
    sistema('ok', 'Subscribed to PostgreSQL');
  }
  async function enviaMudancas() {
    const novas = JSON.parse((await sql(`select coalesce(json_agg(t order by id), '[]'::json) from (select id, tabela, tipo, chave from tempo_real_teste.mudancas where id > ${ultimaMudanca} order by id limit 200) t;`)).trim());
    for (const m of novas) {
      ultimaMudanca = m.id;
      if (stub.cortado) continue;
      for (const [ws, topicos] of canais) for (const [topic, c] of topicos) {
        const ids = c.ligacoes.filter((f) => f.table === m.tabela && (f.event === '*' || f.event === m.tipo)).map((f) => f.id);
        if (!ids.length) continue;
        let record = {};
        if (m.tipo !== 'DELETE') {
          const onde = Object.entries(m.chave).map(([k, v]) => `${qi(k)}::text = ${lit(v)}`).join(' and ');
          const r = await comoPapel(c.papel, c.claims, agrega(`select * from public.${qi(m.tabela)} where ${onde}`)).catch(() => []);
          if (!r || !r.length) continue; // esta sessão não lê a linha
          record = r[0];
        }
        const texto = JSON.stringify({ topic, event: 'postgres_changes', payload: { ids, data: { schema: 'public', table: m.tabela, commit_timestamp: new Date().toISOString(), type: m.tipo, columns: [], record, old_record: m.tipo === 'INSERT' ? undefined : m.chave, errors: null } }, ref: null });
        stub.enviados.push({ email: c.claims.email || null, tabela: m.tabela, tipo: m.tipo, texto });
        try { ws.send(texto); } catch (e) { /* o browser já fechou */ }
      }
    }
  }
  stub.ligaTempoReal = async () => {
    await sql(`create schema if not exists tempo_real_teste;
      create table if not exists tempo_real_teste.mudancas (id bigserial primary key, tabela text, tipo text, chave jsonb);
      create or replace function tempo_real_teste.anota() returns trigger language plpgsql security definer as $f$
      declare l jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
      begin
        insert into tempo_real_teste.mudancas (tabela, tipo, chave) select tg_table_name, tg_op, jsonb_object_agg(a.attname, l -> a.attname)
          from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = tg_relid and i.indisprimary;
        return null;
      end $f$;
      do $d$ declare t text; begin
        for t in select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' loop
          execute format('drop trigger if exists zz_tempo_real_teste on public.%I', t);
          execute format('create trigger zz_tempo_real_teste after insert or update or delete on public.%I for each row execute function tempo_real_teste.anota()', t);
        end loop; end $d$;`);
    ultimaMudanca = Number((await sql('select coalesce(max(id), 0) from tempo_real_teste.mudancas;')).trim());
    let aCorrer = false;
    if (ouvinte) clearInterval(ouvinte);
    ouvinte = setInterval(async () => { if (aCorrer) return; aCorrer = true; try { await enviaMudancas(); } catch (e) { /* a base de dados está a ser reposta */ } finally { aCorrer = false; } }, 150);
    ouvinte.unref();
  };
  stub.desligaTempoReal = () => { if (ouvinte) clearInterval(ouvinte); ouvinte = null; canais.clear(); };
  // A estrutura da base de dados mudou a meio da suite (outra versão dos SQL): esquece o que se sabia das funções e das chaves.
  stub.esquece = () => { funcoes.clear(); chaves.clear(); };

  stub.liga = async (context) => {
    // Um pedido que o browser já largou enquanto o stub lia a base de dados (o aparelho ficou sem rede, a página fechou)
    // não se pode responder: o Playwright diz «Route is already handled!». A página já o viu falhar; não é um erro do stub.
    await context.route((u) => u.hostname === SUPABASE_HOST, (route) => trata(route).catch((e) => {
      if (!/Route is already handled|Target page, context or browser has been closed/.test(String(e && e.message))) throw e;
    }));
    await context.routeWebSocket((u) => u.hostname === SUPABASE_HOST, socket);
  };
  stub.limpa = () => { stub.registo.length = 0; };
  // Os ficheiros do Storage de teste (pasta temporária) e os links assinados; a suite chama isto no fim.
  stub.limpaArmazem = () => { if (stub.pasta) fs.rmSync(stub.pasta, { recursive: true, force: true }); stub.pasta = null; stub.assinados.length = 0; links.clear(); };
  return stub;
}
