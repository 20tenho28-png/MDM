/* Ponte do site para o registo. O nome do ficheiro é o do acontecimento: o Netlify corre sozinho a função chamada
   «submission-created» cada vez que uma submissão de um formulário do site é verificada (as que ele marca como spam não
   chegam aqui). A função traduz os campos que o site envia (site/assets/assistant.js, site/formularios.html) e chama a
   função pedido_do_site do registo (registo/supabase/site.sql), que cria o pedido «novo», com origem «site».

   - A chave da entrada vem só da variável de ambiente SITE_ENTRADA_CHAVE (Netlify, Project configuration, Environment
     variables). A base de dados guarda apenas o resumo dela (tabela segredos, linha «site_entrada»). Sem a variável, a
     função termina bem, não chama a base e deixa uma linha clara no registo de execução (Logs, Functions).
   - Serviço: «Avaria: …» entra como reparação (a base dá-lhe a prioridade P1), «Manutenção» como manutenção,
     «Instalação» como instalação; a avaliação técnica entra sem tipo, para o escritório decidir.
   - Erro de rede ou resposta 5xx: tenta outra vez, até três tentativas, com uma espera curta. Não duplica: a base devolve
     o pedido que já existe com a mesma referência. Uma submissão sem referência fica com uma estável, «NF-» mais o id
     da submissão no Netlify.
   - O registo de execução leva só a referência, o formulário e o número do pedido: nunca a chave nem dados do cliente.

   Formato antigo das funções do Netlify (export handler, com o corpo em texto), que é o que os acontecimentos usam
   desde sempre; o corpo é {"payload": {form_name, data, id, ...}, "site": {...}}. README.md, «Ponte para o registo».
   Testes: tests/ponte-site/ (respostas simuladas) e tests/registo-ponte-site.mjs (base de dados de teste). */
import { createHash } from "node:crypto"
import { SUPABASE_URL, SUPABASE_KEY } from "../lib/registo-supabase.mjs"

export const VARIAVEL_CHAVE = "SITE_ENTRADA_CHAVE"
const FORMULARIOS = ["orcamento", "orcamento-comercial"]
const TENTATIVAS = 3
const ESPERAS_MS = [400, 1200]
const PRAZO_MS = 8000
const MARCA = "[ponte-site]"

const texto = (v) => (v === null || v === undefined ? "" : String(v)).trim()
/* minúsculas e sem acentos, para comparar o que o site escreve */
const simples = (v) => texto(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

/* Um campo da submissão: o Netlify põe-os em payload.data; payload.ordered_human_fields traz os mesmos com o nome. */
function campo(payload, nome) {
  const dados = payload.data && typeof payload.data === "object" ? payload.data : {}
  if (typeof dados[nome] === "string" && dados[nome].trim()) return dados[nome].trim()
  const lista = Array.isArray(payload.ordered_human_fields) ? payload.ordered_human_fields : []
  const achado = lista.find((c) => c && c.name === nome && typeof c.value === "string")
  return achado ? achado.value.trim() : ""
}

/* O serviço do site («Pedido: Solução», por exemplo «Avaria: Ar condicionado») no tipo que pedido_do_site aceita:
   instalacao, manutencao, reparacao (obra nunca vem do site) ou null. Segue a triagem do próprio site. */
export function tipoDe(servico, triagem) {
  const s = simples(servico)
  const [pedido, solucao = ""] = s.split(":").map((x) => x.trim())
  if (/^(avaria|reparac|assistencia corretiva)/.test(pedido)) return "reparacao"
  if (/^manutenc/.test(pedido) || /^manutenc/.test(solucao)) return "manutencao"
  if (/^(instalac|montagem)/.test(pedido)) return "instalacao"
  if (!s) {
    const t = simples(triagem)
    if (/avaria/.test(t)) return "reparacao"
    if (/manutenc/.test(t)) return "manutencao"
    if (/(montagem|instalac)/.test(t)) return "instalacao"
  }
  return null
}

/* A referência que o cliente viu (AAMMDD-HHMM-XXXX): vem na mensagem e no assunto. Sem ela, uma que não muda para a
   mesma submissão: o id do Netlify ou, sem ele, um resumo do conteúdo. */
function referenciaDe(payload, mensagem, assunto) {
  const m = /^Refer[êe]ncia:\s*([A-Za-z0-9][A-Za-z0-9-]{3,39})\s*$/m.exec(mensagem) || /\bPedido\s+(\d{6}-\d{4}-[A-Za-z0-9]{4})\b/.exec(assunto)
  if (m) return m[1]
  const id = texto(payload.id).replace(/[^A-Za-z0-9-]/g, "").slice(0, 50)
  if (id) return "NF-" + id
  const resumo = createHash("sha256").update(JSON.stringify([payload.form_name, payload.created_at, payload.data])).digest("hex")
  return "NF-" + resumo.slice(0, 16)
}

/* A submissão do Netlify nos argumentos de pedido_do_site (sem a chave). null se não for um pedido do site. */
export function traduz(payload) {
  if (!payload || typeof payload !== "object") return null
  const formulario = texto(payload.form_name)
  if (!FORMULARIOS.includes(formulario)) return null
  const mensagem = campo(payload, "mensagem"), assunto = campo(payload, "subject")
  const localidade = (/^Localidade:\s*(.+)$/m.exec(mensagem) || [])[1] || ""
  const extras = [["Potência", campo(payload, "potencia")], ["Estimativa", campo(payload, "estimativa")], ["Página", campo(payload, "pagina")]]
    .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)
  const servico = campo(payload, "servico")
  const descricao = [mensagem || (servico ? "Serviço: " + servico : ""), extras.join("\n")].filter(Boolean).join("\n\n")
  return {
    referencia: referenciaDe(payload, mensagem, assunto),
    formulario,
    cliente: campo(payload, "nome"),
    telefone: campo(payload, "telefone"),
    email: campo(payload, "email"),
    tipo: tipoDe(servico, campo(payload, "triagem")),
    localidade: localidade.trim(),
    descricao,
    isco: campo(payload, "bot-field"),
  }
}

function ambiente(nome) {
  try { if (typeof Netlify !== "undefined" && Netlify.env) { const v = Netlify.env.get(nome); if (v) return v } } catch { /* fora do Netlify */ }
  return process.env[nome]
}
function meios(opcoes = {}) {
  return {
    env: opcoes.env ? (n) => opcoes.env[n] : ambiente,
    fetch: opcoes.fetch || globalThis.fetch,
    espera: opcoes.espera || ((ms) => new Promise((r) => setTimeout(r, ms))),
    log: opcoes.log || null,
  }
}

/* Entrega uma submissão ao registo. Devolve {estado, ...}: «entrou» (com o id do pedido), «ignorado» (não é um pedido do
   site), «sem_chave» (falta a variável de ambiente), «recusado» (a base disse que não: não adianta repetir) ou «falhou»
   (rede ou 5xx em todas as tentativas). Nunca lança. As opções (env, fetch, espera, log) são só para os testes. */
export async function entrega(payload, opcoes) {
  const m = meios(opcoes)
  const diz = (t) => (m.log ? m.log(`${MARCA} ${t}`) : console.log(`${MARCA} ${t}`))
  const avisa = (t) => (m.log ? m.log(`${MARCA} ${t}`) : console.warn(`${MARCA} ${t}`))
  const erro = (t) => (m.log ? m.log(`${MARCA} ${t}`) : console.error(`${MARCA} ${t}`))

  const t = traduz(payload)
  if (!t) {
    diz(`Submissão ignorada: não é de um formulário de pedido (${FORMULARIOS.join(", ")}).`)
    return { estado: "ignorado", motivo: "formulario" }
  }
  if (t.isco) {
    diz(`Submissão ignorada (${t.referencia}): o campo escondido para robôs veio preenchido.`)
    return { estado: "ignorado", motivo: "isco", referencia: t.referencia }
  }
  const chave = texto(m.env(VARIAVEL_CHAVE))
  if (!chave) {
    avisa(`Falta a variável de ambiente ${VARIAVEL_CHAVE} no Netlify: o pedido ${t.referencia} (formulário ${t.formulario}) NÃO entrou no registo. `
      + "O aviso por email do Netlify não depende disto. Depois de criar a variável, registar este pedido à mão.")
    return { estado: "sem_chave", referencia: t.referencia }
  }

  const corpo = JSON.stringify({
    p_chave: chave, p_referencia: t.referencia, p_formulario: t.formulario, p_cliente: t.cliente, p_telefone: t.telefone,
    p_email: t.email, p_tipo: t.tipo, p_localidade: t.localidade, p_descricao: t.descricao,
  })
  let ultimo = ""
  for (let n = 1; n <= TENTATIVAS; n++) {
    if (n > 1) await m.espera(ESPERAS_MS[n - 2] || ESPERAS_MS[ESPERAS_MS.length - 1])
    let r
    try {
      r = await m.fetch(`${SUPABASE_URL}/rest/v1/rpc/pedido_do_site`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
        body: corpo,
        signal: AbortSignal.timeout(PRAZO_MS),
      })
    } catch {
      ultimo = "sem ligação ao registo"
      avisa(`Tentativa ${n} de ${TENTATIVAS} para ${t.referencia}: ${ultimo}.`)
      continue
    }
    if (r.ok) {
      let id = null
      try { id = await r.json() } catch { /* resposta sem corpo: o pedido entrou na mesma */ }
      diz(`Pedido ${t.referencia} (formulário ${t.formulario}) entrou no registo${typeof id === "string" ? " como " + id : ""}, à tentativa ${n}.`)
      return { estado: "entrou", id: typeof id === "string" ? id : null, referencia: t.referencia, tentativas: n }
    }
    if (r.status >= 500 || r.status === 429) {
      ultimo = `o registo respondeu ${r.status}`
      avisa(`Tentativa ${n} de ${TENTATIVAS} para ${t.referencia}: ${ultimo}.`)
      continue
    }
    erro(`O registo recusou o pedido ${t.referencia} (resposta ${r.status}): NÃO entrou. `
      + (r.status === 401 || r.status === 403
        ? `A chave em ${VARIAVEL_CHAVE} não é a que o registo espera (tabela segredos, linha «site_entrada»).`
        : "Ver se a função pedido_do_site existe no projeto do registo (registo/supabase/site.sql)."))
    return { estado: "recusado", status: r.status, referencia: t.referencia, tentativas: n }
  }
  erro(`O pedido ${t.referencia} (formulário ${t.formulario}) NÃO entrou no registo ao fim de ${TENTATIVAS} tentativas (${ultimo}). Registar à mão a partir do email do Netlify.`)
  return { estado: "falhou", referencia: t.referencia, tentativas: TENTATIVAS }
}

/* O que o Netlify chama. Responde 200 quando não há mais nada a fazer (entrou, ignorado, sem a variável) e 500 ou 502
   quando o pedido ficou por entrar, para a falha ficar à vista no registo de execução das funções. */
export async function handler(event, _context, opcoes) {
  let corpo = null
  try {
    if (event && typeof event.json === "function") corpo = await event.json()
    else if (event && typeof event.body === "string" && event.body) corpo = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body)
    else if (event && event.body && typeof event.body === "object") corpo = event.body
  } catch { corpo = null }
  const payload = corpo && typeof corpo === "object" ? corpo.payload : null
  /* o terceiro argumento só serve aos testes; no Netlify pode vir a função de retorno do formato antigo */
  const r = await entrega(payload, opcoes && typeof opcoes === "object" ? opcoes : undefined)
  const statusCode = r.estado === "falhou" ? 502 : r.estado === "recusado" ? 500 : 200
  return { statusCode, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estado: r.estado, referencia: r.referencia || null, pedido: r.id || null }) }
}
