import { EyeOff, Send, Trash2 } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { countSymbols } from '../../../shared/dice.ts'
import type { Message } from '../../../shared/types.ts'
import { VOICE_FX } from '../fx.ts'
import { Die, Glyph } from '../glyphs.tsx'
import { useConn, type TableConn } from '../store.ts'
import { Stepper } from '../ui.tsx'

export function RollCard({ m, conn }: { m: Message; conn: TableConn }) {
  const r = m.roll!
  const symbols = conn.system.symbolDice?.symbols ?? []
  const mine = m.uid === conn.me.id || conn.gm
  const kept = r.kept ?? []
  const fresh = Date.now() - m.ts < 2500
  if (r.mode === 'numeric') return (
    <div className="roll">
      {r.label && <strong>{r.label}</strong>}
      <div className="dice">{r.dice.map((d, i) => <span key={i} className={`${d.dropped ? 'dropped' : ''} ${fresh ? 'tumble' : ''}`}><Die die={d.die} value={d.value} size={40} /></span>)}</div>
      <p className="total"><span>{r.formula}</span><output>{r.total}</output></p>
    </div>)
  const totals = countSymbols(kept.map(i => r.dice[i]))
  const success = Math.max(0, (totals.S ?? 0) - (r.penaltyChoice ? 0 : r.penalty ?? 0))
  const toggle = (i: number) => conn.op({ op: 'keep', id: m.id, kept: kept.includes(i) ? kept.filter(k => k !== i) : [...kept, i] })
  return (
    <div className="roll">
      <strong>{r.label || r.formula}</strong>
      <div className="dice">{r.dice.map((d, i) => (
        <button key={i} disabled={!mine} aria-pressed={kept.includes(i)} className={`${kept.includes(i) ? 'kept' : kept.length ? 'dropped' : ''} ${fresh ? 'tumble' : ''}`}
          aria-label={`${d.die}: ${[...(d.face ?? '')].map(k => symbols.find(s => s.key === k)?.name ?? k).join(', ') || 'vazio'}`} onClick={() => toggle(i)}>
          <Die die={d.die} face={d.face} symbols={symbols} size={50} />
        </button>))}</div>
      {kept.length
        ? <ul className="symbols">{symbols.map(s => {
          const n = s.key === 'S' ? success : totals[s.key] ?? 0
          return <li key={s.key} className={n ? '' : 'zero'}><Glyph k={s.key} color={s.color} /><b>{n}</b> {s.name}</li>
        })}</ul>
        : <p className="hint">{mine ? 'Escolha os dados mantidos.' : 'Escolhendo…'}</p>}
      {!!r.penalty && <p className="hint">Ferimentos: −{r.penalty} Sucesso{r.penaltyChoice && ' ou Adaptação, à escolha'}</p>}
      {mine && r.dice.length > 1 && <div className="keep-row">Manter <Stepper label="dados mantidos" min={1} max={r.dice.length} value={r.keep ?? 1} onChange={keep => conn.op({ op: 'keep', id: m.id, keep, kept })} /></div>}
    </div>)
}
const Line = memo(function Line({ m, conn, members }: { m: Message; conn: TableConn; members: unknown }) {
  void members
  const to = m.to && (m.to === conn.me.id ? 'você' : conn.members.find(x => x.id === m.to)?.name)
  return (
    <li className={`msg ${m.to ? 'whisper' : ''} ${m.secret ? 'secret' : ''} ${m.system ? 'system' : ''}`}>
      <header><b>{m.author}</b>{to && <span>para {to}</span>}{m.secret && <span><EyeOff size={13} /> só o mestre vê</span>}
        <time>{new Date(m.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></header>
      {m.text && <p>{m.text}</p>}
      {m.audio && <div className="note"><span>{VOICE_FX[m.audio.fx]?.caption || 'Mensagem de voz'}</span><audio controls preload="none" src={m.audio.url} /></div>}
      {m.roll && <RollCard m={m} conn={conn} />}
    </li>)
})

export function Chat() {
  const conn = useConn()
  const [text, setText] = useState('')
  const [as, setAs] = useState('')
  const list = useRef<HTMLOListElement>(null)
  const stick = useRef(true)
  useLayoutEffect(() => { if (stick.current) list.current!.scrollTop = list.current!.scrollHeight }, [conn.messages])
  const mine = conn.list('sheet').filter(s => s.data.owners.includes(conn.me.id) || (conn.gm && s.data.type !== 'infectado'))
  useEffect(() => { if (!conn.gm && mine.length === 1) setAs(mine[0].data.name) }, [mine[0]?.data.name, mine.length])
  const sym = conn.system.symbolDice
  return (
    <div className="panel chat">
      <ol ref={list} className="log" aria-live="polite" onScroll={e => { const t = e.currentTarget; stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 60 }}>
        {!conn.messages.length && <li className="empty">Nenhuma mensagem.</li>}
        {conn.messages.map(m => <Line key={m.id} m={m} conn={conn} members={conn.members} />)}
      </ol>
      <form className="say" onSubmit={e => { e.preventDefault(); if (text.trim()) { conn.op({ op: 'chat', text, as }); setText(''); stick.current = true } }}>
        {mine.length > 0 && <select aria-label="Falar como" value={as} onChange={e => setAs(e.target.value)}><option value="">{conn.me.name}</option>{mine.map(s => <option key={s.id}>{s.data.name}</option>)}</select>}
        <input aria-label="Mensagem" placeholder={`Mensagem ou /r ${sym ? '2d6+1d10' : '1d20+3'}`} value={text} maxLength={4000} onChange={e => setText(e.target.value)} />
        {conn.gm && <button type="button" className="icon" aria-label="Apagar o histórico" data-tip="Apagar histórico" onClick={() => confirm('Apagar todo o histórico do chat?') && conn.op({ op: 'clearChat' })}><Trash2 size={16} /></button>}
        <button className="icon" aria-label="Enviar"><Send size={18} /></button>
      </form>
    </div>
  )
}
