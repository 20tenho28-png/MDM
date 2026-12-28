"""Publicação do registo (o ERP da equipa) e da página de marcação, à parte do site.

O publica.py do site chama copia() e confere() e não sabe mais nada do registo. Assim, mudar ou voltar atrás no site
(páginas, CSS, formulários, publica.py) não toca no registo, e o trabalho no registo não toca no site.

O registo não depende do site em funcionamento: lê e grava só na base de dados (Supabase). Os pedidos do formulário do
site entram pela ponte netlify/functions/submission-created.mjs (o Netlify corre-a em cada submissão), que chama a
função pedido_do_site (supabase/site.sql); as páginas do site não falam com o registo.
No repositório ficam essa ponte e o bloco do orçamento: o build.py (check_registo) confirma que a potência e os
nomes do registo/index.html são os mesmos do netlify/lib/ do site.

copia(root, out, nao_publicar): copia registo/ (só a app: sem o SQL, sem os .md, sem este ficheiro) e marcar/ para a
pasta publicada e carimba a versão do registo.
confere(out): devolve a lista de problemas do registo publicado (lista vazia se está tudo bem).

A versão do registo é um resumo (sha256, 12 algarismos) dos ficheiros do registo publicados: a app aberta num aparelho
compara a sua com o versao.txt e avisa quando há uma nova (registo/index.html, «Versão nova do registo»).
"""
import hashlib
import re
import shutil

# o lugar da versão no registo/index.html do repositório (vazio), e o mesmo com a versão
VERSAO_VAZIA = '<meta name="versao-registo" content="">'
VERSAO_RE = re.compile(r'<meta name="versao-registo" content="([^"]*)">')
FORA = {"supabase", "__pycache__"}


def carimba(out):
    """Escreve a versão do registo publicado (o resumo dos seus ficheiros, antes do carimbo) na meta «versao-registo» do
    registo/index.html e em registo/versao.txt. Sem o lugar da versão na página, não carimba (o confere() avisa)."""
    reg = out / "registo"
    resumo = hashlib.sha256()
    for f in sorted(x for x in reg.rglob("*") if x.is_file()):
        resumo.update(f.relative_to(reg).as_posix().encode("utf-8") + b"\0" + f.read_bytes() + b"\0")
    versao = resumo.hexdigest()[:12]
    pagina = reg / "index.html"
    texto = pagina.read_text(encoding="utf-8")
    if texto.count(VERSAO_VAZIA) != 1:
        return
    pagina.write_text(texto.replace(VERSAO_VAZIA, VERSAO_VAZIA.replace('""', f'"{versao}"')), encoding="utf-8")
    (reg / "versao.txt").write_text(versao + "\n", encoding="utf-8")


def copia(root, out, nao_publicar):
    # registo de pedidos da equipa (registo/, uso interno): só a app; os documentos (.md, todos), o SQL do Supabase e este
    # ficheiro ficam no repositório. Com uma lista de nomes, um plano novo ia parar ao site sem ninguém dar por isso.
    shutil.copytree(root / "registo", out / "registo",
                    ignore=lambda pasta, nomes: [n for n in nomes if n in nao_publicar or n in FORA or n.endswith((".py", ".md"))])
    carimba(out)
    # página pública para o cliente escolher o dia da visita (marcar/?t=<código>, registo/supabase/agenda.sql)
    shutil.copytree(root / "marcar", out / "marcar")


def confere(out):
    problemas = []
    problemas += [f"registo/{f.name}: um documento interno não pode ir para o site" for f in sorted((out / "registo").rglob("*.md"))]
    pagina, ficheiro = out / "registo/index.html", out / "registo/versao.txt"
    m = VERSAO_RE.findall(pagina.read_text(encoding="utf-8")) if pagina.exists() else []
    versao = ficheiro.read_text(encoding="utf-8").strip() if ficheiro.exists() else ""
    if len(m) != 1 or not re.fullmatch(r"[0-9a-f]{12}", m[0]) or m[0] != versao:
        problemas.append("registo/index.html: sem a versão carimbada (uma só meta «versao-registo», igual ao registo/versao.txt);"
                         " o aviso de versão nova não funcionaria")
    for f in (out / "registo").rglob("*.py"):
        problemas.append(f"{f.relative_to(out).as_posix()}: código da publicação no site publicado")
    return problemas
