import { useEffect, useState } from 'react'
import type { Cue } from '../../../shared/types.ts'
import { audioCtx, playSound, SOUNDS } from '../fx.ts'
import type { MapEngine } from '../map.ts'
import { useConn } from '../store.ts'

/** Executa na tela de cada um o que o mestre dispara na Direção. */
export function CueLayer({ engine, volume }: { engine: MapEngine | null; volume: number }) {
  const conn = useConn()
  const [big, setBig] = useState<(Cue & { key: number }) | null>(null)
  const c = conn.cue
  useEffect(() => {
    if (!c) return
    if (c.kind === 'sfx') {
      if (SOUNDS[c.sound]) { const ctx = audioCtx(), g = new GainNode(ctx, { gain: volume }), lim = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 12, attack: 0.002 }); lim.connect(g); g.connect(ctx.destination); playSound(ctx, lim, c.sound); setTimeout(() => g.disconnect(), 8000) }
      else { const a = new Audio(c.sound); a.volume = volume; a.play().catch(() => conn.notify('Clique na tela para liberar o som.')) }
      return
    }
    if (c.kind === 'focus') { if (engine?.sceneId === c.sceneId) engine.focus(c); return }
    if (c.kind === 'shake') {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelector('.stage')?.animate(Array.from({ length: 14 }, (_, i) => ({ transform: `translate(${(i % 2 ? 1 : -1) * (14 - i)}px, ${(i % 3 - 1) * (12 - i * 0.8)}px)` })).concat({ transform: 'none' }), 750)
      return
    }
    setBig(c)
    const t = setTimeout(() => setBig(null), Math.max(5000, 2600 + c.text.length * 65))
    return () => clearTimeout(t)
  }, [c?.key])
  const [trip, setTrip] = useState(false)
  useEffect(() => { if (!conn.travel) return; setTrip(true); const t = setTimeout(() => setTrip(false), 2300); return () => clearTimeout(t) }, [conn.travel?.key])
  const cur = conn.state.curtain
  return <>
    {big?.kind === 'title' && <div key={big.key} className="cue-title" role="status" onClick={() => setBig(null)}><strong>{big.text}</strong>{big.name && <span>{big.name}</span>}</div>}
    {big?.kind === 'speech' && <figure key={big.key} className="cue-speech" role="status" onClick={() => setBig(null)}>{big.img && <img src={big.img} alt="" />}<figcaption>{big.name && <b>{big.name}</b>}<p>{big.text}</p></figcaption></figure>}
    {trip && <div key={conn.travel!.key} className="trip" role="status"><strong>{conn.travel!.name}</strong></div>}
    {cur.on && <div className={`curtain ${conn.gm ? 'mine' : ''}`} role="status"><p>{cur.text || 'A cena já vai começar.'}</p>{conn.gm && <button className="primary" onClick={() => conn.patchState({ 'curtain.on': false })}>Abrir a cortina</button>}</div>}
  </>
}
