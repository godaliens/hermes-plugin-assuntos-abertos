/**
 * assuntos-abertos — desktop half.
 *
 * Página com os assuntos em aberto dos chats (marcador `## ● Assunto`), com
 * clique para abrir a conversa (host.openSession).
 *
 * Dados vêm do backend half (dashboard/plugin_api.py) via ctx.rest — ele roda na
 * máquina do backend (a VPS, onde vive o state.db), não aqui. Por isso não se lê
 * arquivo local: o Desktop pode estar em outra máquina.
 *
 * FECHAMENTO: quando o agente escreve `✅ RESOLVIDO: <assunto>` no chat, o backend
 * marca resolved e o assunto sai da lista de abertos no próximo refresh.
 */
import { useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'
import { ROUTES_AREA, SIDEBAR_NAV_AREA, PALETTE_AREA, host, useQuery, queryClient } from '@hermes/plugin-sdk'

const PLUGIN_ID = 'assuntos-abertos'
const ROUTE = '/assuntos-abertos'
// Visível na página: responde "qual build está rodando?" sem changelog.
const VERSION = '0.4.0'

// Emoji COLORIDO, não glifo de texto: `●` (U+25CF) herda a cor do tema e
// vira bola branca no tema escuro. `🟡` = aberto, `✅` = resolvido.
const MARK_OPEN = '🟡'
const MARK_RESOLVED = '✅'

function ago(ts) {
  if (!ts) return '?'
  const d = Math.max(0, Date.now() / 1000 - Number(ts))
  if (d < 3600) return `${Math.floor(d / 60)}min`
  if (d < 86400) return `${Math.floor(d / 3600)}h`
  return `${Math.floor(d / 86400)}d`
}

const btn = {
  padding: '3px 10px', borderRadius: 5, cursor: 'pointer', fontSize: 12,
  border: '1px solid var(--border)', background: 'transparent', color: 'inherit',
}

function AssuntosPage({ rest }) {
  const [q, setQ] = useState('')
  const [onlyOpen, setOnlyOpen] = useState(true)

  // React Query do app: cache, dedupe e refetch — nunca um poll loop manual.
  const { data, error } = useQuery({
    queryKey: [PLUGIN_ID, 'assuntos'],
    queryFn: () => rest('/assuntos'),
    refetchInterval: 5 * 60 * 1000,
    staleTime: 60 * 1000,
  })

  const err = error ? String((error && error.message) || error) : null
  const busy = false

  function reload() {
    queryClient.invalidateQueries({ queryKey: [PLUGIN_ID, 'assuntos'] })
  }

  if (err) {
    const notFound = /\b404\b|not found/i.test(err)
    return jsxs('div', {
      style: { padding: 24 },
      children: [
        jsx('h2', { children: 'Assuntos em aberto' }),
        jsx('p', { style: { color: 'var(--ui-red, #e5484d)' }, children: `Erro ao ler o backend: ${err}` }),
        jsx('p', {
          style: { color: 'var(--muted-foreground)', fontSize: 12, lineHeight: 1.6 },
          children: notFound
            ? 'Esta conexão/agente não tem a metade backend do plugin. Em Settings → Plugins, ' +
              'a coluna AGENT tem um seletor: escolha o agente certo e clique Install here ' +
              '(ou re-instale com alvo Backend). A coluna DESKTOP é único e serve todas as conexões.'
            : 'Verifique se o plugin está habilitado em Settings → Plugins nesta conexão.',
        }),
      ],
    })
  }
  if (!data) return jsx('div', { style: { padding: 24 }, children: 'Carregando…' })

  const all = data.assuntos || []
  const rows = all.filter((a) => {
    if (onlyOpen && a.status !== 'open') return false
    if (!q) return true
    return (a.assunto + ' ' + a.chat).toLowerCase().includes(q.toLowerCase())
  })
  const openCount = all.filter((a) => a.status === 'open').length

  const openChat = (a) => {
    if (typeof host.openSession === 'function') {
      host.openSession(a.session_id, {})
    } else if (typeof host.notifyError === 'function') {
      host.notifyError(new Error('openSession indisponível'), 'Abra o chat pela sidebar')
    }
  }

  return jsxs('div', {
    style: { padding: 20, height: '100%', overflow: 'auto', fontFamily: 'var(--app-font, system-ui)' },
    children: [
      jsxs('div', {
        style: { display: 'flex', alignItems: 'baseline', gap: 12 },
        children: [
          jsx('h2', { style: { margin: 0 }, children: 'Assuntos em aberto' }),
          jsx('span', {
            style: { color: 'var(--muted-foreground)', fontSize: 13 },
            children: `${openCount} aberto(s)`,
          }),
        ],
      }),
      jsx('div', {
        style: { color: 'var(--muted-foreground)', fontSize: 12, margin: '4px 0 14px' },
        children: `v${VERSION} · Fecha um assunto escrevendo ✅ RESOLVIDO: <assunto> no chat.`,
      }),
      jsxs('div', {
        style: { display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14 },
        children: [
          jsx('input', {
            value: q,
            onChange: (e) => setQ(e.target.value),
            placeholder: 'Filtrar por assunto ou chat…',
            style: {
              flex: 1, maxWidth: 420, padding: '6px 10px', borderRadius: 6,
              border: '1px solid var(--border)', background: 'transparent',
              color: 'inherit', fontSize: 13,
            },
          }),
          jsxs('label', {
            style: { fontSize: 12, color: 'var(--muted-foreground)', display: 'flex', gap: 6, alignItems: 'center' },
            children: [
              jsx('input', { type: 'checkbox', checked: onlyOpen, onChange: (e) => setOnlyOpen(e.target.checked) }),
              'só abertos',
            ],
          }),
          jsx('button', { onClick: reload, disabled: busy, style: btn, children: busy ? '…' : 'Atualizar' }),
        ],
      }),
      rows.length === 0
        ? jsxs('div', {
            style: { color: 'var(--muted-foreground)', fontSize: 13, lineHeight: 1.6 },
            children: [
              jsx('p', { style: { margin: '0 0 8px' }, children: 'Nenhum assunto aberto neste banco.' }),
              jsx('p', {
                style: { margin: 0, fontSize: 12 },
                children:
                  'Cada máquina lê o seu próprio state.db. Esta conexão não tem assuntos marcados ' +
                  'ou tem as sessões em outra máquina (troque de conexão para ver as daquela). ' +
                  'Para marcar: escreva "## 🟡 Assunto" no chat.',
              }),
            ],
          })
        : jsxs('table', {
            style: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
            children: [
              jsx('thead', {
                children: jsx('tr', {
                  children: ['Assunto', '', 'Chat', 'Território', 'Toque', ''].map((h) =>
                    jsx('th', {
                      style: {
                        textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid var(--border)',
                        color: 'var(--muted-foreground)', fontWeight: 500, fontSize: 12,
                      },
                      children: h,
                    }, h)),
                }),
              }),
              jsx('tbody', {
                children: rows.map((a, i) =>
                  jsxs('tr', {
                    style: { borderBottom: '1px solid var(--border)' },
                    children: [
                      jsx('td', { style: { padding: '6px 8px' }, children: a.assunto }),
                      jsx('td', {
                        style: { padding: '6px 8px', whiteSpace: 'nowrap' },
                        children: a.status === 'open' ? MARK_OPEN : MARK_RESOLVED,
                      }),
                      jsx('td', { style: { padding: '6px 8px', color: 'var(--muted-foreground)' }, children: a.chat }),
                      jsx('td', {
                        style: { padding: '6px 8px', color: 'var(--muted-foreground)', fontSize: 12 },
                        children: a.territorio || '—',
                      }),
                      jsx('td', {
                        style: { padding: '6px 8px', color: 'var(--muted-foreground)', fontSize: 12, whiteSpace: 'nowrap' },
                        children: ago(a.last),
                      }),
                      jsx('td', {
                        style: { padding: '6px 8px' },
                        children: jsx('button', { onClick: () => openChat(a), style: btn, children: 'Abrir' }),
                      }),
                    ],
                  }, `${a.session_id}-${i}`)
                ),
              }),
            ],
          }),
    ],
  })
}

export default {
  id: PLUGIN_ID,
  name: 'Assuntos Abertos',
  version: VERSION,
  description:
    'Página com os assuntos em aberto dos chats (marcador ## 🟡), com clique para abrir a conversa.',
  defaultEnabled: true,
  register(ctx) {
    // A metade DESKTOP é única e app-level: existe em toda conexão e agente.
    // A metade AGENT (as rotas /api/plugins/…) só existe onde foi instalada.
    // Sem isso a página aparecia na sidebar em agentes onde só sabia responder
    // 404 — visível e quebrada é pior que invisível.
    // `when` é a visibilidade dinâmica da área: a nav some quando o backend
    // daquele agente não responde.
    let backendOk = false
    const probe = async () => {
      try {
        await ctx.rest('/assuntos')
        backendOk = true
      } catch {
        backendOk = false
      }
    }
    probe()

    // Sonda de novo quando o agente ativo muda (host.state.profile é um atom).
    const readProfile = () =>
      host.state && host.state.profile && host.state.profile.get
        ? host.state.profile.get()
        : null
    let lastProfile = readProfile()
    ctx.setInterval(() => {
      const now = readProfile()
      if (now !== lastProfile) {
        lastProfile = now
        probe()
      }
    }, 2000)

    ctx.register({
      id: 'page',
      area: ROUTES_AREA,
      data: { path: ROUTE },
      render: () => jsx(AssuntosPage, { rest: ctx.rest }),
    })
    ctx.register({
      id: 'nav',
      area: SIDEBAR_NAV_AREA,
      // Só aparece onde o backend desta instalação existe.
      when: () => backendOk,
      data: { path: ROUTE, label: 'Assuntos', codicon: 'checklist' },
    })
    ctx.register({
      id: 'cmd',
      area: PALETTE_AREA,
      // Mesma regra no ⌘K: sem backend, o comando não é oferecido.
      when: () => backendOk,
      data: {
        id: 'assuntos-abertos.open',
        label: 'Assuntos Abertos: Abrir página',
        keywords: ['assuntos', 'chats', 'abertos', 'pendentes', 'dashboard'],
        run: () => host.navigate(ROUTE),
      },
    })
  },
}
