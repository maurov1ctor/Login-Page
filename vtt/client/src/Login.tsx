import { useState, type FormEvent } from 'react'
import type { Role } from '../../shared/types.ts'
import { api, type User } from './api.ts'
import { ThemeButton } from './ThemeButton.tsx'
import { Topo } from './Topo.tsx'

export function Login({ onUser, invited }: { onUser: (u: User) => void; invited: boolean }) {
  const [creating, setCreating] = useState(invited)
  const [kind, setKind] = useState<Role>('jogador')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true); setError('')
    try { onUser((await api<{ user: User }>('POST', creating ? '/register' : '/login', { ...f, kind })).user) }
    catch (err) { setError((err as Error).message); setBusy(false) }
  }
  const mode = (c: boolean) => { setCreating(c); setError('') }
  return (
    <main className="login">
      <Topo seed="mesa" />
      <ThemeButton />
      <form className="login-form" onSubmit={submit}>
        <h1>Mesa</h1>
        <div className="segments"><button type="button" aria-pressed={!creating} onClick={() => mode(false)}>Entrar</button><button type="button" aria-pressed={creating} onClick={() => mode(true)}>Criar conta</button></div>
        {creating && <>
          <fieldset className="kind"><legend>Tipo de conta</legend>
            {(['jogador', 'mestre'] as const).map(k => <label key={k}><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{k === 'mestre' ? 'Mestre' : 'Jogador'}</label>)}
          </fieldset>
          <label>Nome<input name="name" required minLength={2} maxLength={40} autoComplete="nickname" /></label>
        </>}
        <label>Usuário<input name="login" required autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
        <label>Senha<input name="password" type="password" required minLength={creating ? 8 : 1} placeholder={creating ? 'Mínimo de 8 caracteres' : undefined} autoComplete={creating ? 'new-password' : 'current-password'} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{creating ? 'Criar conta' : 'Entrar'}</button>
      </form>
    </main>)
}
