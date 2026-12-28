#!/usr/bin/env bash
# Testes de browser do registo: liga o Postgres de teste (bd.mjs), corre cada suite website/tests/registo-*.mjs no
# Chromium do Playwright, desliga o Postgres e sai com 1 se alguma suite falhou.
# Precisa do Postgres 16 (os programas do servidor; não tem de estar ligado) e do Node com o Playwright e o Chromium
# (fora das dependências do package.json; no CI instala-se só para este trabalho).
# Uso, de qualquer pasta: website/tests/registo/correr.sh [suite ...]   (sem argumentos, corre todas; MDM_PARTE=1/4, uma parte)
set -u
RAIZ="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$RAIZ" || exit 1
BD=website/tests/registo/bd.mjs

if [ $# -gt 0 ]; then SUITES=("$@"); else SUITES=(website/tests/registo-*.mjs); fi
# MDM_PARTE=2/4: só a segunda de quatro partes (o CI corre-as ao mesmo tempo). As partes juntas têm todas as suites, uma vez.
if [ -n "${MDM_PARTE:-}" ]; then
  n="${MDM_PARTE%/*}"; de="${MDM_PARTE#*/}"; todas=("${SUITES[@]}"); SUITES=()
  for i in "${!todas[@]}"; do if [ $((i % de + 1)) -eq "$n" ]; then SUITES+=("${todas[$i]}"); fi; done
fi

inicio=$(date +%s)
node "$BD" arranca || { echo "Não foi possível ligar o Postgres de teste."; exit 1; }
trap 'node "$BD" para >/dev/null' EXIT

falhas=0
resumo=""
for s in "${SUITES[@]}"; do
  echo "== $s"
  t0=$(date +%s)
  if node "$s"; then estado="passou"; else estado="FALHOU"; falhas=$((falhas + 1)); fi
  resumo="${resumo}$(printf '%-48s %-7s %3ss' "$(basename "$s")" "$estado" "$(( $(date +%s) - t0 ))")"$'\n'
done

echo
echo "Resumo:"
printf '%s' "$resumo"
echo "Total: ${#SUITES[@]} suites, $falhas falharam, $(( $(date +%s) - inicio )) s"
[ "$falhas" -eq 0 ]
