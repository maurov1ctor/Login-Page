import { memo } from 'react'

const W = 240, H = 240
/** Ramos que avançam das bordas para dentro conforme a Assimilação sobe (0 a 10). */
export const Overgrowth = memo(function Overgrowth({ seed, level }: { seed: string; level: number }) {
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 11) || 11
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  // Sorteia sempre os 30 ramos, para que os que já existem não mudem de lugar ao crescer
  const stems = Array.from({ length: 30 }, (_, i) => {
    const side = [0, 2, 1, 3][i % 4], k = r()
    let [x, y, a] = side === 0 ? [k * W, H, -Math.PI / 2] : side === 1 ? [k * W, 0, Math.PI / 2] : side === 2 ? [0, k * H, 0] : [W, k * H, Math.PI]
    const turn = r() < 0.5 ? -1 : 1, steps = 3 + Math.round(r() * 3 + level * 0.9)
    let d = `M${x} ${y}`
    const leaves: { x: number; y: number; a: number; q: number }[] = []
    for (let n = 0; n < 16; n++) {
      a += turn * (0.05 + r() * 0.2) + (r() - 0.5) * 0.3
      const q = 3.5 + r() * 3.5, flip = n % 2 ? 1 : -1
      if (n >= steps) continue
      x += Math.cos(a) * 9; y += Math.sin(a) * 9
      d += `L${x.toFixed(1)} ${y.toFixed(1)}`
      leaves.push({ x: x + Math.cos(a + flip * 1.1) * q, y: y + Math.sin(a + flip * 1.1) * q, a: ((a + flip * 0.9) * 180) / Math.PI, q })
    }
    return { d, leaves }
  }).slice(0, level * 3)
  return <svg className="overgrowth" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>{stems.map((t, i) => <g key={i} className={i % 3 ? '' : 'deep'}><path d={t.d} />{t.leaves.map((l, n) => <ellipse key={n} cx={l.x} cy={l.y} rx={l.q} ry={l.q * 0.45} transform={`rotate(${l.a.toFixed(0)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})`} />)}</g>)}</svg>
})
