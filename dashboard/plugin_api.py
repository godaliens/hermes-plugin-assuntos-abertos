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
OPEN = re.compile(r"^#{2,3}\s*[●○]\s*(.+)$")
CLOSED = re.compile(r"(✅|RESOLVIDO|FECHADO|CONCLU[ÍI]DO)", re.I)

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
    c = _conn()
    rows = c.execute(
        "select content from messages where session_id=? and role='assistant' "
        "order by timestamp, id", (sid,)).fetchall()
    c.close()

    out, cur = [], None
    for (text,) in rows:
        if not text:
            continue
        for line in text.splitlines():
            line = line.strip()
            m = OPEN.match(line)
            if m:
                name = re.sub(r"^#+\s*", "", m.group(1).strip("*` ")).strip()
                if not name or name.lower() in BOILER or len(name) < 4:
                    cur = None
                    continue
                if CLOSED.search(name):
                    if cur:
                        cur[1] = "resolved"
                    continue
                cur = [name, "open"]
                out.append(cur)
                continue
            if cur and CLOSED.search(line) and len(line) < 200:
                cur[1] = "resolved"

    order, status = [], {}
    for name, st in out:
        if name not in status:
            order.append(name)
            status[name] = st
        elif st == "resolved":
            status[name] = "resolved"
    return [(n, status[n]) for n in order]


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
