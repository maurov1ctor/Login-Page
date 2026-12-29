import { useEffect, useRef } from 'react'
import type { Ambience } from '../../shared/types.ts'
import { audioCtx, weatherSound } from './fx.ts'

export const WEATHER: Record<string, string> = { nenhum: 'Limpo', chuva: 'Chuva', neblina: 'Neblina', esporos: 'Esporos', cinzas: 'Cinzas', vagalumes: 'Vaga-lumes' }
export const TINTS: Record<string, { name: string; css: string }> = {
  nenhuma: { name: 'Dia', css: '' }, tarde: { name: 'Entardecer', css: '#e9a35c' }, noite: { name: 'Noite', css: '#3f5c9c' }, toxico: { name: 'Tóxico', css: '#a9c94a' }, alerta: { name: 'Alerta', css: '#d4553f' },
}
export const NO_AMBIENCE: Ambience = { effect: 'nenhum', tint: 'nenhuma', intensity: 0.5, sound: true }

/** Clima sobre o mapa. Fica por cima de tudo e nunca recebe cliques. */
export function Atmosphere({ a, volume }: { a: Ambience; volume: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext('2d')!
    if (a.effect === 'nenhum') { g.clearRect(0, 0, cv.width, cv.height); return }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0, H = 0, raf = 0, last = performance.now()
    const size = () => { W = cv.width = cv.clientWidth; H = cv.height = cv.clientHeight }
    const ro = new ResizeObserver(size); ro.observe(cv); size()
    const n = Math.round({ chuva: 420, neblina: 16, esporos: 130, cinzas: 170, vagalumes: 46 }[a.effect]! * (0.3 + a.intensity))
    const ps = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: 0.35 + Math.random() * 0.65, s: Math.random() * 7 }))
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000
      last = now
      g.clearRect(0, 0, W, H)
      if (a.effect === 'chuva') { g.strokeStyle = '#cfe3ea'; g.lineWidth = 1.2 }
      for (const p of ps) {
        const x = p.x * W, y = p.y * H
        if (a.effect === 'chuva') { g.globalAlpha = 0.14 + p.z * 0.25; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5 * p.z, y + 26 * p.z); g.stroke(); p.y += dt * (1.1 + p.z); p.x -= dt * 0.12 }
        else if (a.effect === 'neblina') {
          const r = (0.22 + p.z * 0.3) * W, f = g.createRadialGradient(x, y, 0, x, y, r)
          f.addColorStop(0, `rgba(214,226,214,${0.1 + a.intensity * 0.16})`); f.addColorStop(1, 'rgba(214,226,214,0)')
          g.globalAlpha = 1; g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); p.x += dt * 0.012 * p.z
        } else if (a.effect === 'vagalumes') {
          g.globalAlpha = Math.max(0, Math.sin(t * 1.4 + p.s * 3)) ** 2; g.fillStyle = '#e8f29a'; g.shadowColor = '#d6ee5a'; g.shadowBlur = 14
          g.beginPath(); g.arc(x, y, 1.6 + p.z * 1.6, 0, 7); g.fill(); g.shadowBlur = 0
          p.x += Math.sin(t * 0.7 + p.s) * dt * 0.02; p.y += Math.cos(t * 0.5 + p.s * 2) * dt * 0.02
        } else {
          const ash = a.effect === 'cinzas'
          g.globalAlpha = 0.25 + p.z * 0.5; g.fillStyle = ash ? '#d8d4cb' : '#d9e58c'
          g.beginPath(); ash ? g.ellipse(x, y, 2.6 * p.z, 1.2 * p.z, t + p.s, 0, 7) : g.arc(x, y, 1 + p.z * 2.2, 0, 7); g.fill()
          p.y += dt * (ash ? 0.05 : -0.022) * p.z; p.x += Math.sin(t * 0.6 + p.s) * dt * 0.025
        }
        if (p.y > 1.05) p.y = -0.05; if (p.y < -0.05) p.y = 1.05; if (p.x < -0.3) p.x = 1.05; if (p.x > 1.3) p.x = -0.28
      }
      g.globalAlpha = 1
      if (!calm) raf = requestAnimationFrame(draw)
    }
    draw(last)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [a.effect, a.intensity])
  const out = useRef<GainNode>(null)
  useEffect(() => {
    if (!a.sound || !['chuva', 'neblina', 'cinzas'].includes(a.effect)) return
    const ctx = audioCtx(), g = (out.current = new GainNode(ctx, { gain: volume }))
    g.connect(ctx.destination)
    const stop = weatherSound(ctx, g, a.effect, a.intensity)
    return () => { stop(); setTimeout(() => g.disconnect(), 2200) }
  }, [a.effect, a.intensity, a.sound])
  useEffect(() => { if (out.current) out.current.gain.value = volume }, [volume])
  const tint = TINTS[a.tint]?.css
  return <div className="atmosphere" aria-hidden><div className="tint" style={{ background: tint || '#fff', opacity: tint ? 0.25 + a.intensity * 0.5 : 0 }} /><canvas ref={ref} /></div>
}
