import { useState, type FormEvent } from 'react'
import { assimilacao } from '../../shared/systems/assimilacao.ts'
import type { Role } from '../../shared/types.ts'
import { api, type User } from './api.ts'
import { Die } from './glyphs.tsx'
import { Ruins } from './Ruins.tsx'

const { faces, symbols } = assimilacao.symbolDice!
const START = [{ die: 'd6', face: 'S' }, { die: 'd10', face: 'SA' }, { die: 'd12', face: 'SSPP' }]

export function Login({ onUser, invited }: { onUser: (u: User) => void; invited: boolean }) {
  const [creating, setCreating] = useState(invited)
  const [kind, setKind] = useState<Role>('jogador')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dice, setDice] = useState(START)
  const [turn, setTurn] = useState(0)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true); setError('')
    try { onUser((await api<{ user: User }>('POST', creating ? '/register' : '/login', { ...f, kind })).user) }
    catch (err) { setError((err as Error).message); setBusy(false) }
  }
  const reroll = () => {
    setTurn(t => t + 1)
    setDice(d => d.map(x => ({ ...x, face: faces[x.die][Math.floor(Math.random() * faces[x.die].length)] })))
  }
  return (
    <main className="login">
      <Ruins seed="abrigo" light="aurora" />
      <section className="login-hero">
        <h1>A mata tomou a cidade. Sua mesa continua de pé.</h1>
        <p>Reúna o grupo, abra o mapa e jogue Assimilação RPG de onde cada um estiver.</p>
        <button className="hero-dice" onClick={reroll} aria-label="Rolar os dados">
          {dice.map((d, i) => <span key={`${i}-${turn}`} className={turn ? 'tumble' : ''} style={{ animationDelay: `${i * 70}ms` }}><Die {...d} symbols={symbols} size={110} /></span>)}
        </button>
      </section>
      <form className="login-form" onSubmit={submit}>
        <h2>{creating ? 'Criar conta' : 'Entrar'}</h2>
        {invited && <p>Você recebeu um convite. {creating ? 'Crie sua conta' : 'Entre'} para sentar à mesa.</p>}
        {creating && <>
          <fieldset className="kind">
            <legend>Como você vai jogar?</legend>
            {([['mestre', 'Mestre', 'Cria mesas, cenas e ameaças. Também pode jogar em outras mesas.'], ['jogador', 'Jogador', 'Entra por convite e cuida das próprias fichas.']] as const).map(([k, t, d]) => (
              <label key={k} className={kind === k ? 'on' : ''}>
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /><strong>{t}</strong><span>{d}</span>
              </label>))}
          </fieldset>
          <label>Seu nome na mesa<input name="name" required minLength={2} maxLength={40} autoComplete="nickname" /></label>
        </>}
        <label>Usuário<input name="login" required autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
        <label>Senha<input name="password" type="password" required minLength={creating ? 8 : 1} autoComplete={creating ? 'new-password' : 'current-password'} />
          {creating && <small>Pelo menos 8 caracteres.</small>}</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{creating ? 'Criar conta' : 'Entrar'}</button>
        <button type="button" className="link" onClick={() => { setCreating(!creating); setError('') }}>{creating ? 'Já tenho conta' : 'Criar uma conta'}</button>
      </form>
    </main>
  )
}
