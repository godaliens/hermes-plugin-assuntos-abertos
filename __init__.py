"""assuntos-abertos — backend half.

O plugin não registra tools nem hooks: seu único trabalho é servir a rota
`/api/plugins/assuntos-abertos/assuntos` (ver dashboard/plugin_api.py), que o
desktop half consome com ctx.rest.

Existe para o carregador de plugins reconhecer o pacote (sem __init__.py o
loader loga "No __init__.py" e pula a capability probe).
"""


def register(ctx) -> None:
    """Nada a registrar no agente: só a rota REST do backend."""
    return None
