"""Backend do plugin assuntos-abertos.

Serve GET /api/plugins/assuntos-abertos/assuntos: os assuntos marcados com
`## ●` nos chats, com o id da sessão para o clique abrir a conversa.

Lê ~/.hermes/state.db em modo read-only. Nunca escreve em sessão.
Um assunto fecha quando o chat tem `✅ RESOLVIDO: <assunto>` depois do heading.
"""

import re
import sqlite3
from pathlib import Path

from fastapi import APIRouter

router = APIRouter()

STATE = Path.home() / ".hermes" / "state.db"
# `## 🟡` / `### 🟠` — emoji COLORIDO (o `●` U+25CF é glifo de texto e herda
# a cor do tema: bola branca no tema escuro). `●`/`○` legados seguem aceitos
# para os assuntos já gravados no banco. `\ufe0f?` = variation selector
# opcional (VS16 grudaria no nome do assunto).
OPEN = re.compile(r"^#{2,3}\s*(?:🟡\ufe0f?|🟠\ufe0f?|●|○)\s*(.+)$")
CLOSED = re.compile(r"(✅|RESOLVIDO|FECHADO|CONCLU[ÍI]DO)", re.I)
# Fechamento explícito: precisa COMEÇAR com o verbo. `| Tailscale | ✅ ativo |`
# e `→ conectou ✅` são prosa e não fecham nada.
CLOSE_LINE = re.compile(
    r"^[ \t>*-]*✅?[ \t]*\**\s*(?:RESOLVIDO|FECHADO|CONCLU[ÍI]DO)\s*:?\s*\**\s*(.+)$",
    re.I | re.M)

BOILER = {
    "goal", "constraints & preferences", "completed actions", "active state",
    "blocked", "key decisions", "errors & fixes", "resolved questions",
    "relevant files", "critical context", "detailed session log",
    "anchor index (mechanically extracted, exact)",
    "user messages (verbatim, newest first)",
    "context recovery", "historical task snapshot", "pruned skills",
}


def _conn():
    return sqlite3.connect(f"file:{STATE}?mode=ro", uri=True)


def _territory(cwd):
    if not cwd:
        return "sem território"
    p = Path(cwd)
    for part in reversed(p.parts):
        if part.startswith(("area-", "dept-", "empresa-", "mesa-")):
            return part
    if "/kanban/" in str(p):
        return "kanban-worker"
    if p == Path.home() / "WorkSpace":
        return "WorkSpace"
    return p.name or str(p)


def _sections(sid: str):
    """Assuntos da sessão, com fechamento casado PELO NOME.

    O fechamento (`✅ RESOLVIDO: <assunto> — <resultado>`) vive numa linha de
    prosa, não num heading: uma varredura linha a linha não tem como voltar ao
    assunto que ela deveria fechar. Então o texto inteiro é lido uma vez e os
    fechamentos são casados por similaridade de nome contra os assuntos abertos.

    Só linhas que começam com o verbo contam. `| Tailscale | ✅ ativo |` e
    `- omniroute → conectou ✅` são prosa comum: 1.738 dessas linhas existem no
    banco e fechariam assuntos por acidente se qualquer ✅ contasse.
    """
    c = _conn()
    rows = c.execute(
        "select content from messages where session_id=? and role='assistant' "
        "order by timestamp, id", (sid,)).fetchall()
    c.close()

    order, status, textos = [], {}, []
    for (text,) in rows:
        if not text:
            continue
        textos.append(text)
        for line in text.splitlines():
            line = line.strip()
            m = OPEN.match(line)
            if not m:
                continue
            name = re.sub(r"^#+\s*", "", m.group(1).strip("*` ")).strip()
            if not name or name.lower() in BOILER or len(name) < 4:
                continue
            if name not in status:
                order.append(name)
                status[name] = "open"

    # fechamentos explícitos, casados pelo nome
    blob = "\n".join(textos)
    for m in CLOSE_LINE.finditer(blob):
        target = m.group(1).strip(" <`*")
        if not target or len(target) < 4:
            continue
        hit = _match(target, order)
        if hit and status.get(hit) == "open":
            status[hit] = "resolved"

    return [(n, status[n]) for n in order]


def _match(target: str, names):
    """Assunto aberto que o fechamento nomeia; None se não casar."""
    t = _norm(target)
    if not t:
        return None
    # 1. exato / prefixo (o fechamento costuma citar o título inteiro)
    for n in names:
        if _norm(n) == t:
            return n
    for n in names:
        nn = _norm(n)
        if len(nn) >= 6 and (nn.startswith(t) or t.startswith(nn)):
            return n
    # 2. por sobreposição de palavras, exigindo fração alta para não casar errado
    tt = set(t.split())
    best, score = None, 0.0
    for n in names:
        nn = set(_norm(n).split())
        if not nn or not tt:
            continue
        common = len(tt & nn) / max(len(tt), len(nn))
        if common > score:
            best, score = n, common
    return best if score >= 0.6 else None


def _norm(s: str) -> str:
    s = re.sub(r"[^\w\s]", " ", s.lower())
    return re.sub(r"\s+", " ", s).strip()


@router.get("/assuntos")
def assuntos():
    if not STATE.exists():
        return {"assuntos": [], "abertos": 0, "erro": "state.db não encontrado"}

    c = _conn()
    rows = c.execute(
        "select id, title, cwd, last_activity_at, message_count from sessions "
        "where archived=0 and title is not null and title != '' "
        "order by last_activity_at desc").fetchall()
    c.close()

    items = []
    for sid, title, cwd, last, msgs in rows:
        for name, status in _sections(sid):
            items.append({
                "session_id": sid,
                "chat": title,
                "assunto": name,
                "status": status,
                "territorio": _territory(cwd),
                "last": last,
                "msgs": msgs,
            })

    items.sort(key=lambda a: (a["status"] != "open", -(a["last"] or 0)))
    return {
        "total": len(items),
        "abertos": sum(1 for a in items if a["status"] == "open"),
        "assuntos": items,
    }
