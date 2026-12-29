import { LogOut, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { getSystem, SYSTEMS } from '../../shared/systems/index.ts'
import { api, go, type TableInfo, type User } from './api.ts'
import { ThemeButton } from './ThemeButton.tsx'
import { Topo } from './Topo.tsx'

export function Lobby({ user, onLogout, notice }: { user: User; onLogout: () => void; notice: string }) {
  const [tables, setTables] = useState<TableInfo[] | null>(null)
  const [error, setError] = useState(notice)
  const [form, setForm] = useState<'criar' | 'convite' | null>(null)
  const load = () => api<{ tables: TableInfo[] }>('GET', '/tables').then(r => setTables(r.tables), e => setError(e.message))
  useEffect(() => { void load() }, [])
  const act = async (f: () => Promise<unknown>) => { setError(''); try { await f() } catch (e) { setError((e as Error).message) } }
  const send = (path: string) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.currentTarget))
    void act(async () => go(`/mesa/${(await api('POST', path, body)).id}`))
  }
  const gm = user.kind === 'mestre'
  const problem = error && <p className="error" role="alert">{error}</p>
  return (
    <main className="lobby">
      <header><h1>Mesas</h1><span>{user.name}</span><ThemeButton />
        <button className="icon" aria-label="Sair da conta" title="Sair da conta" onClick={() => act(async () => { await api('POST', '/logout'); onLogout() })}><LogOut size={18} /></button></header>
      <div className="row">
        {gm && <button className="primary" onClick={() => setForm('criar')}><Plus size={16} />Criar mesa</button>}
        <button className={gm ? '' : 'primary'} onClick={() => setForm('convite')}>Usar convite</button>
      </div>
      {!form && problem}
      {tables?.length === 0 && <p className="empty">Nenhuma mesa.</p>}
      <ul className="tables">{tables?.map(t => (
        <li key={t.id}>
          <button className="table-open" onClick={() => go(`/mesa/${t.id}`)}>
            <span className="cover">{t.cover ? <img src={t.cover} alt="" loading="lazy" /> : <Topo seed={t.id} w={480} h={240} />}</span>
            <strong>{t.name}</strong><span>{getSystem(t.system).name}</span>
            <span>{t.role === 'mestre' ? 'Você é o mestre' : `Mestre: ${t.gm}`}, {t.people} {t.people === 1 ? 'pessoa' : 'pessoas'}</span>
          </button>
          <button className="icon" aria-label={t.role === 'mestre' ? `Apagar ${t.name}` : `Sair de ${t.name}`} title={t.role === 'mestre' ? 'Apagar' : 'Sair da mesa'} onClick={() => {
            const q = t.role === 'mestre' ? `Apagar "${t.name}" para todos? Cenas, fichas e arquivos serão perdidos.` : `Sair de "${t.name}"?`
            if (confirm(q)) void act(async () => { await api('DELETE', `/tables/${t.id}`); await load() })
          }}>{t.role === 'mestre' ? <Trash2 size={16} /> : <LogOut size={16} />}</button>
        </li>))}</ul>
      {form && <div className="veil" onPointerDown={e => { if (e.target === e.currentTarget) setForm(null) }} onKeyDown={e => { if (e.key === 'Escape') setForm(null) }}>
        <form className="dialog" role="dialog" aria-modal aria-label={form === 'criar' ? 'Criar mesa' : 'Usar convite'} onSubmit={send(form === 'criar' ? '/tables' : '/join')}>
          <header><h2>{form === 'criar' ? 'Criar mesa' : 'Usar convite'}</h2><button type="button" className="icon" aria-label="Fechar" onClick={() => setForm(null)}><X size={18} /></button></header>
          {form === 'criar' ? <>
            <label>Nome da mesa<input name="name" autoFocus required maxLength={80} /></label>
            <label>Sistema<select name="system">{SYSTEMS.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          </> : <label>Link ou código<input name="code" autoFocus required /></label>}
          {problem}
          <button className="primary">{form === 'criar' ? 'Criar' : 'Entrar'}</button>
        </form></div>}
    </main>)
}
