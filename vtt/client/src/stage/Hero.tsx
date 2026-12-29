import { Dices } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Ask, Doc, Sheet } from '../../../shared/types.ts'
import { VOICE_FX } from '../fx.ts'
import { useConn } from '../store.ts'
import { Roller, shoot, shotLabel, type Shot } from './Test.tsx'

/** Avisa quando o mestre está no ar com uma voz editada. */
export function VoiceCaption() {
  const { source } = useConn().voice
  const cap = source?.live && VOICE_FX[source.fx]?.caption
  return cap ? <div className={`voice-caption ${source.fx}`} role="status"><i aria-hidden>{Array.from({ length: 9 }, (_, i) => <b key={i} style={{ animationDelay: `${i * -0.13}s` }} />)}</i>{cap}</div> : null
}
export function Players() {
  const conn = useConn()
  return <ul className="players" aria-label="Pessoas na mesa">{conn.members.map(m => <li key={m.id} className={m.online ? '' : 'away'}><i />{m.name}{m.role === 'mestre' && <small>Mestre</small>}</li>)}</ul>
}

const SLOTS = 8
/** Barra de atalhos: teclas 1 a 8 rolam; clique direito edita. */
export function Hotbar({ sheet, open, create, ask, done }: { sheet?: Doc<Sheet>; open: (id: string) => void; create: () => void; ask?: Ask; done: () => void }) {
  const conn = useConn()
  const key = `mesa-atalhos-${conn.id}-${conn.me.id}`
  const [slots, setSlots] = useState<(Shot | null)[]>(() => { try { return JSON.parse(localStorage.getItem(key) ?? '[]') } catch { return [] } })
  const [view, setView] = useState<'rolar' | number | null>(null)
  const save = (i: number) => (s: Shot | null) => { const next = Array.from({ length: SLOTS }, (_, k) => (k === i ? s : slots[k] ?? null)); setSlots(next); localStorage.setItem(key, JSON.stringify(next)) }
  const fire = (i: number) => (slots[i] ? shoot(conn, sheet, slots[i]!) : setView(i))
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1
      if (e.ctrlKey || e.metaKey || e.altKey || !(i >= 0 && i < SLOTS) || !slots[i] || (e.target as Element).closest?.('input, textarea, select, [role=dialog]')) return
      shoot(conn, sheet, slots[i]!)
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  })
  const bar = sheet && conn.system.bars(sheet.data.type, sheet.data.data)[0]
  return <div className="hotbar-wrap">
    {ask && sheet ? <Roller key={ask.id} sheet={sheet} title={ask.label} note={ask.note} start={{ traits: ask.traits }} close={done} />
      : view !== null && <Roller key={view} sheet={sheet} title={view === 'rolar' ? 'Rolar' : `Atalho ${view + 1}`} start={view === 'rolar' ? {} : slots[view] ?? {}} save={view === 'rolar' ? undefined : save(view)} close={() => setView(null)} />}
    <div className="hotbar">
      {sheet && <button className="hero-id" onClick={() => open(sheet.id)} aria-label={`Abrir a ficha de ${sheet.data.name}`}>
        {sheet.data.img ? <img src={sheet.data.img} alt="" /> : <span className="avatar">{sheet.data.name[0]}</span>}
        <span><b>{sheet.data.name}</b>{bar && <span className="bar"><i style={{ width: `${Math.max(0, bar.value / bar.max * 100)}%`, background: bar.color }} /><span>{bar.value}/{bar.max}</span></span>}</span></button>}
      {!sheet && !conn.gm && <button onClick={create}>Criar ficha</button>}
      <div className="slots">{Array.from({ length: SLOTS }, (_, i) => {
        const s = slots[i], label = s ? shotLabel(conn, s) : ''
        return <button key={i} className={s ? 'full' : ''} data-tip={label || 'Atalho vazio'} aria-label={`Atalho ${i + 1}: ${label || 'vazio'}`} onClick={() => fire(i)} onContextMenu={e => { e.preventDefault(); setView(i) }}><small>{i + 1}</small>{label.split(' + ').slice(0, 2).map((p, k) => <span key={k}>{p.slice(0, 4)}</span>)}</button>
      })}</div>
      <button className="primary" aria-expanded={view === 'rolar'} onClick={() => setView(view === 'rolar' ? null : 'rolar')}><Dices size={18} />Rolar</button>
    </div>
  </div>
}
