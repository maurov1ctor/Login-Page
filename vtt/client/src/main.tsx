import '@fontsource-variable/instrument-sans'
import '@fontsource/saira-semi-condensed/latin-600.css'
import './styles.css'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { api, go, type User } from './api.ts'
import { Lobby } from './Lobby.tsx'
import { Login } from './Login.tsx'
import { TableView } from './TableView.tsx'
import { applyTheme } from './theme.ts'

function App() {
  const [user, setUser] = useState<User | null | undefined>()
  const [path, setPath] = useState(location.pathname)
  const [error, setError] = useState('')
  useEffect(() => {
    const f = () => setPath(location.pathname)
    addEventListener('popstate', f)
    api<{ user: User | null }>('GET', '/me').then(r => setUser(r.user), e => setError(e.message))
    return () => removeEventListener('popstate', f)
  }, [])
  const invite = /^\/convite\/([\w-]+)/.exec(path)?.[1]
  const table = /^\/mesa\/([\w-]{36})/.exec(path)?.[1]
  useEffect(() => { // convite aberto por quem já tem conta entra direto
    if (user && invite) api('POST', '/join', { code: invite }).then(r => go(`/mesa/${r.id}`), e => { setError(e.message); go('/') })
  }, [user, invite])

  if (user === undefined) return <p className="center-note" role="status">{error || 'Abrindo…'}</p>
  if (!user) return <Login invited={!!invite} onUser={setUser} />
  if (invite) return <p className="center-note" role="status">Entrando na mesa…</p>
  if (table) return <TableView key={table} id={table} />
  return <Lobby user={user} notice={error} onLogout={() => { setError(''); setUser(null) }} />
}
applyTheme()
createRoot(document.getElementById('root')!).render(<App />)
