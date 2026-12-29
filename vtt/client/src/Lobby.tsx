import { useEffect, useState, type FormEvent } from 'react'
import { getSystem, SYSTEMS } from '../../shared/systems/index.ts'
import { Ruins } from './Ruins.tsx'
import { api, go, type TableInfo, type User } from './api.ts'

export function Lobby({ user, onLogout, notice }: { user: User; onLogout: () => void; notice: string }) {
  const [tables, setTables] = useState<TableInfo[] | null>(null)
  const [error, setError] = useState(notice)
  const load = () => api<{ tables: TableInfo[] }>('GET', '/tables').then(r => setTables(r.tables), e => setError(e.message))
  useEffect(() => { void load() }, [])
  const act = async (f: () => Promise<unknown>) => { setError(''); try { await f() } catch (e) { setError((e as Error).message) } }
  const send = (path: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.currentTarget))
    void act(async () => go(`/mesa/${(await api('POST', path, body)).id}`))
  }
  const gm = user.kind === 'mestre'
  const join = (
    <form className="lobby-form" onSubmit={send('/join')}>
      <h2>Entrar com convite</h2>
      <label>Link ou código do convite<input name="code" required /></label>
      <button className={gm ? '' : 'primary'}>Entrar na mesa</button>
    </form>)
  return (
    <main className="lobby">
      <header><Ruins seed="abrigo" light="aurora" /><h1>Olá, {user.name}</h1><span className="role">Conta de {user.kind}</span>
        <button className="link" onClick={() => act(async () => { await api('POST', '/logout'); onLogout() })}>Sair</button></header>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="lobby-cols">
        <section>
          <h2>Suas mesas</h2>
          {tables?.length === 0 && <p>{gm ? 'Nenhuma mesa ainda. Crie a primeira e convide seu grupo.' : 'Nenhuma mesa ainda. Peça o link de convite ao seu mestre.'}</p>}
          <ul className="tables">{tables?.map(t => (
            <li key={t.id}>
              <button onClick={() => go(`/mesa/${t.id}`)}>
                <Ruins seed={t.id} />
                <strong>{t.name}</strong>
                <span>{getSystem(t.system).name}. {t.role === 'mestre' ? 'Você é o mestre.' : `Mestre: ${t.gm}.`} {t.people} {t.people === 1 ? 'pessoa' : 'pessoas'}.</span>
              </button>
              <button className="link" onClick={() => {
                const q = t.role === 'mestre' ? `Apagar "${t.name}" para todos? Cenas, fichas e arquivos serão perdidos.` : `Sair de "${t.name}"?`
                if (confirm(q)) void act(async () => { await api('DELETE', `/tables/${t.id}`); await load() })
              }}>{t.role === 'mestre' ? 'Apagar' : 'Sair da mesa'}</button>
            </li>))}</ul>
        </section>
        <div>
          {gm && <form className="lobby-form" onSubmit={send('/tables')}>
            <h2>Criar mesa</h2>
            <label>Nome da mesa<input name="name" required maxLength={80} /></label>
            <fieldset className="kind"><legend>Sistema</legend>
              {SYSTEMS.map((s, i) => <label key={s.id}><input type="radio" name="system" value={s.id} defaultChecked={!i} /><strong>{s.name}</strong><span>{s.summary}</span></label>)}
            </fieldset>
            <button className="primary">Criar mesa</button>
          </form>}
          {join}
        </div>
      </div>
    </main>
  )
}
