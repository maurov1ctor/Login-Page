import { ChevronRight, Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Clock, CombatEntry } from '../../../shared/types.ts'
import { useConn } from '../store.ts'
import { NumInput, Stepper, TextInput } from '../ui.tsx'

const uid = () => crypto.getRandomValues(new Uint32Array(2)).join('')
export function Conflict({ selection }: { selection: string[] }) {
  const conn = useConn()
  const { combat, clocks } = conn.state
  const gm = conn.gm
  const [name, setName] = useState('')
  const set = (entries: CombatEntry[], keep = combat.entries[combat.turn]?.id) => {
    const sorted = [...entries].sort((a, b) => b.init - a.init)
    conn.patchState({ 'combat.entries': sorted, 'combat.turn': Math.max(0, sorted.findIndex(e => e.id === keep)) })
  }
  const edit = (id: string, p: Partial<CombatEntry>) => set(combat.entries.map(e => (e.id === id ? { ...e, ...p } : e)))
  const setClock = (id: string, p: Partial<Clock>) => conn.patchState({ clocks: clocks.map(c => (c.id === id ? { ...c, ...p } : c)) })
  const cur = combat.entries[combat.turn]
  const curToken = conn.get('token', cur?.tokenId)?.data
  return (
    <div className="panel">
      <h3>Ordem de ação{combat.active && `, rodada ${combat.round}`}</h3>
      {!combat.entries.length && <p className="empty">{gm ? 'Selecione peças no mapa e adicione à ordem.' : 'Nenhum conflito em andamento.'}</p>}
      <ol className="order">{combat.entries.map((e, i) => (
        <li key={e.id} className={combat.active && i === combat.turn ? 'on' : ''} aria-current={combat.active && i === combat.turn ? 'step' : undefined}>
          {gm ? <NumInput aria-label={`Iniciativa de ${e.name}`} value={e.init} onCommit={init => edit(e.id, { init })} /> : <span>{e.init}</span>}
          <b>{e.name}</b>
          {gm && <><button className="icon" aria-label={e.hidden ? `Mostrar ${e.name} aos jogadores` : `Esconder ${e.name} dos jogadores`} onClick={() => edit(e.id, { hidden: !e.hidden })}>{e.hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
            <button className="icon" aria-label={`Tirar ${e.name}`} onClick={() => set(combat.entries.filter(x => x.id !== e.id))}><Trash2 size={15} /></button></>}
        </li>))}</ol>
      <div className="row">
        {combat.active && (gm || (curToken && conn.ownsToken(curToken))) && <button className="primary" onClick={() => conn.op({ op: 'endTurn' })}>Passar a vez<ChevronRight size={15} /></button>}
        {gm && combat.entries.length > 0 && (combat.active
          ? <button onClick={() => conn.patchState({ combat: { active: false, round: 1, turn: 0, entries: [] } })}>Encerrar</button>
          : <button className="primary" onClick={() => conn.patchState({ 'combat.active': true, 'combat.round': 1, 'combat.turn': 0 })}>Começar</button>)}
      </div>
      {gm && <>
        {selection.length > 0 && <button onClick={() => set([...combat.entries, ...selection.filter(id => !combat.entries.some(e => e.tokenId === id)).flatMap(id => {
          const t = conn.get('token', id)?.data
          return t ? [{ id: uid(), name: t.name, tokenId: id, init: 0, hidden: t.hidden }] : []
        })])}><Plus size={15} />Adicionar {selection.length === 1 ? 'a peça selecionada' : `${selection.length} peças`}</button>}
        <form className="row" onSubmit={e => { e.preventDefault(); if (name.trim()) { set([...combat.entries, { id: uid(), name: name.trim().slice(0, 60), tokenId: null, init: 0, hidden: false }]); setName('') } }}>
          <input aria-label="Nome do participante" placeholder="Outro participante" value={name} onChange={e => setName(e.target.value)} /><button>Adicionar</button></form></>}
      <h3>Objetivos e contagens</h3>
      {!clocks.length && <p className="empty">{gm ? 'Acompanhe objetivos do conflito, ameaças e prazos.' : 'Nada por aqui ainda.'}</p>}
      <ul className="clocks">{clocks.map(c => (
        <li key={c.id}>
          {gm ? <TextInput aria-label="Nome da contagem" value={c.name} maxLength={80} onCommit={v => setClock(c.id, { name: v })} /> : <b>{c.name}</b>}
          <div className="pips" role={gm ? 'group' : 'img'} aria-label={`${c.name}: ${c.value} de ${c.max}`}>{Array.from({ length: c.max }, (_, i) => gm
            ? <button key={i} aria-label={`Marcar ${i + 1}`} className={i < c.value ? 'full' : ''} onClick={() => setClock(c.id, { value: c.value === i + 1 ? i : i + 1 })} />
            : <span key={i} className={i < c.value ? 'full' : ''} />)}</div>
          {gm && <div className="row"><Stepper label="tamanho" min={1} max={30} value={c.max} onChange={max => setClock(c.id, { max, value: Math.min(c.value, max) })} />
            <button className="icon" aria-label={c.hidden ? 'Mostrar aos jogadores' : 'Esconder dos jogadores'} onClick={() => setClock(c.id, { hidden: !c.hidden })}>{c.hidden ? <EyeOff size={15} /> : <Eye size={15} />}</button>
            <button className="icon" aria-label="Apagar contagem" onClick={() => conn.patchState({ clocks: clocks.filter(x => x.id !== c.id) })}><Trash2 size={15} /></button></div>}
        </li>))}</ul>
      {gm && <button onClick={() => conn.patchState({ clocks: [...clocks, { id: uid(), name: 'Novo objetivo', value: 0, max: 4, hidden: true }] })}><Plus size={15} />Nova contagem</button>}
    </div>)
}
