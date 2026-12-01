/* Função do servidor «faturacao» (Supabase Edge Function, Deno): a ponte entre o registo e o TOConline.
 * Toda a lógica está em toconline.ts (módulo puro, testado no Node com respostas simuladas); aqui só se liga ao Deno.
 *
 * Ambiente (Edge Functions, Secrets, no painel do Supabase; nada disto vai para o repositório):
 *   TOCONLINE_API_URL, TOCONLINE_TOKEN_URL, TOCONLINE_CLIENT_ID   configuração (endereços e identificador da app)
 *   TOCONLINE_CLIENT_SECRET, TOCONLINE_REFRESH_TOKEN              credenciais (o refresh token só serve na primeira vez)
 *   FATURACAO_ORIGEM                                               endereço do registo, para o browser poder chamar
 *   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY     postos pelo próprio Supabase
 * Publicar a função e pôr os segredos é do dono (tarefa 1.4 e seguintes). */
import { trata } from './toconline.ts';

Deno.serve((req: Request) =>
  trata(req, Deno.env.toObject(), {
    fetch: (url, init) => fetch(url, init),
    agora: () => Date.now(),
    dormir: (ms) => new Promise((r) => setTimeout(r, ms)),
  }),
);
