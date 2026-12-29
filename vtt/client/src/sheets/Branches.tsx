import { memo } from 'react'

const S = 260
type Seg = [number, number, number, number, number]
/** Um galho que sobe pela borda esquerda a partir do canto de baixo; os outros cantos são espelhos. */
function grow(seed: number, level: number) {
  let s = seed % 2147483647 || 7
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  const out: Seg[] = []
  const limb = (x: number, y: number, a: number, w: number, steps: number, depth: number, hug: boolean) => {
    const w0 = w
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 0.6
      if (hug) a += (-Math.PI / 2 + (12 - x) * 0.03 - a) * 0.35
      const nx = x + Math.cos(a) * 11, ny = y + Math.sin(a) * 11
      out.push([x, y, nx, ny, w]); x = nx; y = ny; w = Math.max(1.1, w0 * (1 - (i + 1) / steps))
      if (depth < 3 && i > 0 && r() < (hug ? 0.4 : 0.26)) limb(x, y, a + (hug ? 1 : r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), w * 0.65, 2 + Math.round(r() * 2 + level * 0.18), depth + 1, false)
    }
  }
  limb(-4, S + 4, -Math.PI / 2 + 0.2, 6 + level * 0.5, 10 + level, 0, true)
  limb(-4, S - 4, -0.25, 4 + level * 0.4, 6 + level, 1, false)
  return out
}
/** Galhos nas bordas da ficha, mais longos e grossos conforme a Assimilação sobe (0 a 10). */
export const Branches = memo(function Branches({ seed, level }: { seed: string; level: number }) {
  const n = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 11)
  return <div className="branches" aria-hidden>{['bl', 'tr', 'br'].map((c, i) => <svg key={c} className={c} viewBox={`0 0 ${S} ${S}`}>
    {grow(n + i * 7919, level).map(([x, y, X, Y, w], k) => <line key={k} x1={x.toFixed(1)} y1={y.toFixed(1)} x2={X.toFixed(1)} y2={Y.toFixed(1)} strokeWidth={w.toFixed(1)} />)}</svg>)}</div>
})
