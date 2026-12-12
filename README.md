# hermes-plugin-assuntos-abertos

Página no Hermes Desktop com os **assuntos em aberto** dos seus chats, com um
clique para abrir a conversa a que pertencem.

## O problema

O título de uma sessão é gerado **uma vez**, da primeira mensagem, e nunca é
regenerado. Um chat de 400 mensagens mantém o título do primeiro turno — que já
não descreve nada do que está em pauta. Voltar depois de uma semana significa
reler tudo para saber onde cada assunto parou.

## A solução

O agente marca o assunto **no texto** da conversa:

```markdown
## 🟡 Recurso Y do indicador       ← abre o assunto
... conteúdo ...
✅ RESOLVIDO: Recurso Y — marcadores plotados e validados
```

O plugin lê essas marcas, lista o que está aberto e fecha sozinho o que recebeu
o `✅ RESOLVIDO`. Nada é apagado: o histórico do chat fica intacto, só o índice
muda.

Só os glifos `🟡`/`🟠` contam como assunto. Headings comuns (`## O que encontrei`) e o
boilerplate de compactação (`## Goal`, `## Context Recovery`) são ignorados — a
primeira versão sem o marcador rendeu 3.236 falsos assuntos.

Os marcadores são **emoji coloridos**, não glifos de texto: o `●` (U+25CF) herda
a cor do tema e vira bola branca no tema escuro. Os glifos legados `●`/`○`
continuam sendo aceitos pelo parser, para os assuntos já gravados.

## Instalação

O plugin é um **pacote unificado** (duas metades):

| Metade | Onde roda | O que faz |
|---|---|---|
| `dashboard/plugin_api.py` | backend (a máquina com o `state.db`) | `GET /api/plugins/assuntos-abertos/assuntos` |
| `desktop/plugin.js` | Electron (a máquina com a janela) | página + nav + comando ⌘K |

### Na máquina da janela (Desktop)

Settings → Plugins → **Install from Git**, cole:

```
godaliens/hermes-plugin-assuntos-abertos
```

> **Marque o alvo `Desktop` no diálogo.** Sem isso o cartão mostra
> "Desktop unavailable (remote backend)" e a página não aparece na sidebar.

Depois habilite em Settings → Plugins (vem opt-in).

### No backend (CLI)

```bash
hermes plugins install godaliens/hermes-plugin-assuntos-abertos --enable
hermes gateway restart        # de FORA do processo do gateway
```

## Uso

- Sidebar: **Assuntos** (ícone de checklist)
- ⌘K: "Assuntos Abertos: Abrir página"
- Filtrar por assunto ou chat; caixa "só abertos"; botão **Atualizar**
- **Abrir** → vai para o chat na mensagem do assunto

## Limites conhecidos

- Só enxerga assuntos marcados com `## 🟡` / `### 🟠` (e os glifos legados
  `## ●` / `### ○`). Chats antigos, anteriores à convenção,
  não têm assuntos extraíveis — o arquivo `.md` gerado separa esses numa seção
  "antes das regras de indexação".
- A leitura é read-only (`sqlite3 mode=ro`): o plugin nunca escreve numa sessão.
- O desktop half atualiza por Rescan/reinstall, não pelo auto-update do gateway.

## Licença

MIT
