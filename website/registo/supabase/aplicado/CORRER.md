# Correr a atualização de 28/12/2026 no computador do dono

Para uma sessão do Claude aberta pelo dono no computador dele (Windows). O dono pode estar no telemóvel. Responder em português de Portugal, frases curtas, sem travessões.

**Objetivo:** correr uma vez, no SQL Editor do Supabase, com a conta em que o dono já está ligado no browser deste computador, o ficheiro `2026-12-28-pr89.sql` desta pasta. A página nova já está no ar e a cópia de segurança «antes de publicar» já está feita. O ficheiro entra todo ou não entra nada, não apaga pedidos nem clientes, e recusa-se a correr sem a cópia de segurança ou com os acentos estragados.

## 1. Ir buscar o ficheiro, sem mexer na pasta de trabalho

Sem checkout, pull, stash nem reset: pode haver trabalho por guardar.

```
git fetch origin ccr-8b5f8c4c-nu3pb2
cmd /c "git show FETCH_HEAD:website/registo/supabase/aplicado/2026-12-28-pr89.sql > %TEMP%\atualizar-registo.sql"
```

A assinatura (`Get-FileHash -Algorithm SHA256`) tem de ser esta. Se não for, parar e dizer:

```
e051afab587e712b31b39a050b5cd378156a5ba21aea8d8ef81a7abbcaef8ff2
```

## 2. Pô-lo no editor

```
Get-Content -Raw -Encoding UTF8 "$env:TEMP\atualizar-registo.sql" | Set-Clipboard
Start-Process "https://supabase.com/dashboard/project/kfhxlrikqjynvjdtywuc/sql/new"
```

## 3. Colar e correr

- **Com uma ferramenta própria para controlar o browser ou o ecrã** (extensão do Chrome, uso do computador): numa consulta nova e vazia, colar, confirmar que o texto começa por «Registo MDM: atualização da base de dados» e acaba em «as entrega) x;», e carregar em Run. Se o Supabase avisar de operações destrutivas, confirmar: troca regras de acesso antigas pelas novas.
- **Sem essa ferramenta:** deixar o texto copiado e a página aberta, e dizer ao dono que só falta Ctrl+V e Run nesse computador.

Corre-se uma só vez. Se der erro, não repetir nem alterar o SQL: copiar a mensagem inteira.

## 4. Dizer o resultado

Aparece uma linha com «resultado». O certo é **TUDO CERTO** e 31 pedidos. Dizer ao dono, palavra por palavra, o que lá está.

## Limites

- Nunca pedir, ler, escrever nem guardar palavras-passe, chaves ou códigos. Se o Supabase pedir para entrar, entra o dono.
- Nenhuma outra via para correr o SQL: nem chaves de serviço, nem ligação direta à base, nem a linha de comandos ou o conector do Supabase.
- Não criar contas, não mudar mais nada no Supabase, no repositório nem no computador, e não enviar nada a clientes.
- No fim, apagar só o ficheiro temporário criado no passo 1.
