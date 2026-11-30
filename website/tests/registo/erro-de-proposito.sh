#!/usr/bin/env bash
# Prova de que as suites de browser do registo apanham erros: põe dois erros de propósito, fora do repositório, e
# confirma que a suite certa falha com cada um. Nada no repositório muda (website/registo/index.html fica igual).
#   1. Numa CÓPIA da app (pasta temporária, servida com MDM_REGISTO_DIR), a mudança de estado deixa de gravar o estado
#      novo (em confirmarTrans, «novo.estado = t.para» passa a «novo.estado = r.estado»): registo-estado.mjs tem de falhar.
#   2. Uma regra RLS afrouxada só na base de dados de teste (MDM_SQL_EXTRA: o técnico passa a ler a faturação):
#      registo-papeis.mjs tem de falhar.
# Sai com 0 se as duas suites falharam como deviam, e com 1 se alguma passou com o erro posto.
# Usa um Postgres de teste à parte (outra pasta e outra porta), para não mexer num correr.sh a decorrer.
set -u
RAIZ="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$RAIZ" || exit 1
TMP="$(mktemp -d)"
export MDM_PG_DIR=/var/tmp/mdm-registo-pg-erro MDM_PG_PORT=54339
trap 'rm -rf "$TMP"; MDM_PG_DIR=$MDM_PG_DIR node website/tests/registo/bd.mjs para > /dev/null' EXIT
falhas=0

cp -r website/registo "$TMP/registo"
python3 - "$TMP/registo/index.html" <<'PY'
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
velho = 'novo.estado = t.para; novo.entrouNoEstado'
assert s.count(velho) == 1, 'o sítio do erro mudou na app: atualizar erro-de-proposito.sh'
open(p, 'w', encoding='utf-8').write(s.replace(velho, 'novo.estado = r.estado; novo.entrouNoEstado'))
PY
echo "== 1. Mudança de estado que não grava o estado (cópia da app): registo-estado.mjs tem de falhar"
if MDM_REGISTO_DIR="$TMP/registo" node website/tests/registo-estado.mjs; then
  echo "ERRO: registo-estado.mjs passou com o erro posto"; falhas=$((falhas + 1))
else
  echo "OK: registo-estado.mjs apanhou o erro"
fi

cat > "$TMP/afrouxa.sql" <<'SQL'
-- Erro de propósito, só na base de dados de teste: qualquer colaborador (também o técnico) lê a faturação.
create policy "faturacao: afrouxada de proposito" on public.faturacao for select to authenticated using (public.autorizado());
SQL
echo "== 2. Regra afrouxada (o técnico lê a faturação): registo-papeis.mjs tem de falhar"
node website/tests/registo/bd.mjs para > /dev/null
if MDM_SQL_EXTRA="$TMP/afrouxa.sql" node website/tests/registo-papeis.mjs; then
  echo "ERRO: registo-papeis.mjs passou com a regra afrouxada"; falhas=$((falhas + 1))
else
  echo "OK: registo-papeis.mjs apanhou a regra afrouxada"
fi

[ "$falhas" -eq 0 ] && echo "As suites apanharam os dois erros postos de propósito."
[ "$falhas" -eq 0 ]
