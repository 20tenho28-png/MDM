/* Entrada do WhatsApp no registo (tarefa 4.4): o endereço que a WhatsApp Business Cloud API da Meta chama (o «webhook»),
   em /.netlify/functions/whatsapp-entrada. SÓ RECEBE: o registo nunca envia mensagens a clientes; quem responde é uma
   pessoa, no WhatsApp dela, a partir da ligação wa.me do pedido.

   - GET: a verificação da Meta (hub.mode=subscribe, hub.verify_token, hub.challenge). Com o token certo devolve o
     desafio tal e qual; com outro, ou sem a variável WHATSAPP_VERIFY_TOKEN, recusa (403).
   - POST: antes de tudo confere a assinatura X-Hub-Signature-256 («sha256=» e o HMAC SHA-256 do corpo cru com o segredo da
     app, WHATSAPP_APP_SECRET). Sem assinatura válida recusa (401) e nada chega ao registo. Sem o segredo, ou sem a chave
     do registo (WHATSAPP_ENTRADA_CHAVE), responde 503 para a Meta voltar a tentar mais tarde, e o registo de execução diz
     o nome da variável em falta.
   - Cada mensagem (só o campo «messages»; os estados de entrega ignoram-se) vai à função mensagem_whatsapp do registo
     (registo/supabase/whatsapp.sql), com a chave. Texto: o texto. Imagem, vídeo, documento: só o tipo e a legenda (nada
     se descarrega). Áudio, autocolante, localização, contactos: só o tipo. A base não duplica pelo id da mensagem, por
     isso as novas tentativas (até três, com espera curta, em erro de rede, 429 e 5xx) e as repetições da Meta são seguras.
     Se alguma mensagem ficar por entrar, responde 500: a Meta volta a enviar a notificação mais tarde.
   - O tipo do pedido novo segue a triagem da ponte do site (tipoDe: avaria é reparação, que a base põe em P1).
   - O registo de execução (Netlify, Logs › Functions) leva só o id da mensagem, o fim do telefone («…543») e o número do
     pedido: nunca o texto, o nome, o telefone completo, a chave nem o segredo.

   Formato novo das funções do Netlify (Request e Response): o corpo cru, que a assinatura precisa, lê-se tal e qual.
   README.md e registo/LEIA-ME.md, «WhatsApp». Testes: tests/ponte-site/whatsapp.test.mjs (respostas simuladas) e
   tests/registo-whatsapp.mjs (base de dados de teste e página). */
import { createHmac, timingSafeEqual } from "node:crypto"
import { SUPABASE_URL, SUPABASE_KEY } from "../lib/registo-supabase.mjs"
import { tipoDe } from "./submission-created.mjs"

export const VARIAVEIS = { verificacao: "WHATSAPP_VERIFY_TOKEN", segredo: "WHATSAPP_APP_SECRET", chave: "WHATSAPP_ENTRADA_CHAVE" }
const TENTATIVAS = 3
const ESPERAS_MS = [400, 1200]
const PRAZO_MS = 8000
const MARCA = "[whatsapp-entrada]"
/* Os tipos da Meta nos nomes que o registo guarda; os outros ficam «outro». */
const TIPOS = { text: "texto", image: "imagem", video: "video", audio: "audio", document: "documento", sticker: "autocolante",
  location: "localizacao", contacts: "contactos", button: "botao", interactive: "botao", reaction: "reacao" }

const texto = (v) => (v === null || v === undefined ? "" : String(v)).trim()

/* «…543»: o bastante para reconhecer uma linha no registo de execução, sem o número. */
export function telefoneEscondido(t) { return "…" + texto(t).replace(/\D/g, "").slice(-3) }

/* A assinatura da Meta: «sha256=» e o HMAC SHA-256 do corpo cru com o segredo da app, em hexadecimal. */
export function assinaturaValida(corpo, cabecalho, segredo) {
  const s = texto(segredo), m = /^sha256=([0-9a-f]{64})$/i.exec(texto(cabecalho))
  if (!s || !m) return false
  const esperada = createHmac("sha256", s).update(typeof corpo === "string" ? Buffer.from(corpo, "utf8") : Buffer.from(corpo)).digest()
  return timingSafeEqual(esperada, Buffer.from(m[1].toLowerCase(), "hex"))
}

/* O que se guarda de cada mensagem: o texto, ou só a legenda, ou nada (só o tipo). Nunca ficheiros nem coordenadas. */
function conteudo(m) {
  const t = TIPOS[m.type] || "outro"
  const v = {
    texto: m.text && m.text.body,
    imagem: m.image && m.image.caption, video: m.video && m.video.caption, documento: m.document && m.document.caption,
    botao: (m.button && m.button.text) || (m.interactive && ((m.interactive.button_reply && m.interactive.button_reply.title) || (m.interactive.list_reply && m.interactive.list_reply.title))),
    reacao: m.reaction && m.reaction.emoji,
  }[t]
  return { tipo: t, texto: texto(v).slice(0, 4096) || null }
}

/* As mensagens recebidas de uma notificação, sem repetidas: {id, telefone, nome, texto, tipo, quando}. */
export function mensagensDe(n) {
  const out = [], vistos = new Set()
  if (!n || typeof n !== "object" || n.object !== "whatsapp_business_account" || !Array.isArray(n.entry)) return out
  for (const e of n.entry) {
    for (const c of (e && Array.isArray(e.changes) ? e.changes : [])) {
      if (!c || c.field !== "messages" || !c.value || !Array.isArray(c.value.messages)) continue
      const contactos = Array.isArray(c.value.contacts) ? c.value.contacts : []
      for (const m of c.value.messages) {
        if (!m || !texto(m.id) || !texto(m.from) || vistos.has(m.id)) continue
        vistos.add(m.id)
        const ct = contactos.find((x) => x && texto(x.wa_id) === texto(m.from)) || (contactos.length === 1 ? contactos[0] : null)
        const s = Number(m.timestamp)
        out.push({ id: texto(m.id).slice(0, 200), telefone: texto(m.from).replace(/\D/g, ""), nome: texto(ct && ct.profile && ct.profile.name).slice(0, 120) || null,
          ...conteudo(m), quando: Number.isFinite(s) && s > 0 ? new Date(s * 1000).toISOString() : null })
      }
    }
  }
  return out
}

function ambiente(nome) {
  try { if (typeof Netlify !== "undefined" && Netlify.env) { const v = Netlify.env.get(nome); if (v) return v } } catch { /* fora do Netlify */ }
  return process.env[nome]
}
function meios(opcoes = {}) {
  const log = opcoes.log || null
  return {
    env: opcoes.env ? (n) => opcoes.env[n] : ambiente,
    fetch: opcoes.fetch || globalThis.fetch,
    espera: opcoes.espera || ((ms) => new Promise((r) => setTimeout(r, ms))),
    diz: (t) => (log ? log(`${MARCA} ${t}`) : console.log(`${MARCA} ${t}`)),
    avisa: (t) => (log ? log(`${MARCA} ${t}`) : console.warn(`${MARCA} ${t}`)),
    erro: (t) => (log ? log(`${MARCA} ${t}`) : console.error(`${MARCA} ${t}`)),
  }
}
const resposta = (status, corpo) => new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  { status, headers: { "Content-Type": typeof corpo === "string" ? "text/plain; charset=utf-8" : "application/json" } })

/* Entrega uma mensagem ao registo. {estado: entrou | recusado | falhou, pedido, acao}. Nunca lança. */
async function entregaUma(msg, chave, m) {
  const corpo = JSON.stringify({ p_chave: chave, p_id_mensagem: msg.id, p_telefone: msg.telefone, p_nome: msg.nome, p_texto: msg.texto,
    p_tipo: msg.tipo, p_quando: msg.quando, p_tipo_pedido: msg.texto ? tipoDe("", msg.texto) : null })
  const quem = `${msg.id} (${msg.tipo}, de ${telefoneEscondido(msg.telefone)})`
  let ultimo = ""
  for (let n = 1; n <= TENTATIVAS; n++) {
    if (n > 1) await m.espera(ESPERAS_MS[n - 2] || ESPERAS_MS[ESPERAS_MS.length - 1])
    let r
    try {
      r = await m.fetch(`${SUPABASE_URL}/rest/v1/rpc/mensagem_whatsapp`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
        body: corpo,
        signal: AbortSignal.timeout(PRAZO_MS),
      })
    } catch {
      ultimo = "sem ligação ao registo"
      m.avisa(`Tentativa ${n} de ${TENTATIVAS} para a mensagem ${quem}: ${ultimo}.`)
      continue
    }
    if (r.ok) {
      let d = null
      try { d = await r.json() } catch { /* sem corpo */ }
      const pedido = d && typeof d.pedido === "string" ? d.pedido : null, acao = d && d.acao ? String(d.acao) : null
      m.diz(`Mensagem ${quem} ${acao === "novo" ? "criou o pedido" : acao === "repetida" ? "já tinha entrado, no pedido" : "juntou-se ao pedido"} ${pedido || "?"}, à tentativa ${n}.`)
      return { estado: "entrou", pedido, acao }
    }
    if (r.status >= 500 || r.status === 429) {
      ultimo = `o registo respondeu ${r.status}`
      m.avisa(`Tentativa ${n} de ${TENTATIVAS} para a mensagem ${quem}: ${ultimo}.`)
      continue
    }
    m.erro(`O registo recusou a mensagem ${quem} (resposta ${r.status}): NÃO entrou. `
      + (r.status === 401 || r.status === 403
        ? `A chave em ${VARIAVEIS.chave} não é a que o registo espera (tabela segredos, linha «whatsapp_entrada»).`
        : "Ver se a função mensagem_whatsapp existe no projeto do registo (registo/supabase/whatsapp.sql)."))
    return { estado: "recusado", status: r.status }
  }
  m.erro(`A mensagem ${quem} NÃO entrou no registo ao fim de ${TENTATIVAS} tentativas (${ultimo}). A Meta volta a enviá-la mais tarde.`)
  return { estado: "falhou" }
}

/* O que o Netlify chama (e os testes, com as opções env, fetch, espera e log). Nunca lança. */
export async function atende(req, opcoes) {
  const m = meios(opcoes && typeof opcoes === "object" ? opcoes : undefined)
  const metodo = req && req.method ? req.method.toUpperCase() : ""

  if (metodo === "GET") {
    const q = new URL(req.url).searchParams
    const token = texto(m.env(VARIAVEIS.verificacao))
    if (!token) {
      m.avisa(`Falta a variável de ambiente ${VARIAVEIS.verificacao} no Netlify: a verificação do webhook foi recusada.`)
      return resposta(403, "Recusado")
    }
    const dado = q.get("hub.verify_token") || ""
    const igual = dado.length === token.length && timingSafeEqual(Buffer.from(dado), Buffer.from(token))
    if (q.get("hub.mode") !== "subscribe" || !igual || !q.get("hub.challenge")) {
      m.avisa("Verificação do webhook recusada: o modo ou o token não são os esperados.")
      return resposta(403, "Recusado")
    }
    m.diz("Verificação do webhook aceite.")
    return resposta(200, q.get("hub.challenge"))
  }
  if (metodo !== "POST") return resposta(405, "Método não aceite")

  let cru
  try { cru = Buffer.from(await req.arrayBuffer()) } catch { cru = Buffer.alloc(0) }
  const segredo = texto(m.env(VARIAVEIS.segredo))
  if (!segredo) {
    m.avisa(`Falta a variável de ambiente ${VARIAVEIS.segredo} no Netlify: sem ela não se confere a assinatura e nenhuma mensagem entra. A Meta volta a tentar mais tarde.`)
    return resposta(503, { estado: "sem_segredo" })
  }
  if (!assinaturaValida(cru, req.headers.get("x-hub-signature-256"), segredo)) {
    m.avisa("Notificação recusada: a assinatura X-Hub-Signature-256 falta ou não confere.")
    return resposta(401, { estado: "assinatura" })
  }
  let n = null
  try { n = JSON.parse(cru.toString("utf8")) } catch { n = null }
  if (!n) { m.avisa("Notificação assinada mas sem JSON: ignorada."); return resposta(400, { estado: "invalido" }) }
  const msgs = mensagensDe(n)
  if (!msgs.length) return resposta(200, { estado: "sem_mensagens" })
  const chave = texto(m.env(VARIAVEIS.chave))
  if (!chave) {
    m.avisa(`Falta a variável de ambiente ${VARIAVEIS.chave} no Netlify: ${msgs.length} mensagem(ns) NÃO entraram no registo (${msgs.map((x) => x.id).join(", ")}). A Meta volta a tentar mais tarde.`)
    return resposta(503, { estado: "sem_chave" })
  }
  const res = []
  for (const msg of msgs) res.push(await entregaUma(msg, chave, m))
  const falhas = res.filter((r) => r.estado !== "entrou").length
  return resposta(falhas ? 500 : 200, { estado: falhas ? "incompleto" : "entrou", mensagens: msgs.length, falhas })
}

export default async (req) => atende(req)
