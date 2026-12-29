import { memo } from 'react'

/** Curvas de nível geradas a partir de uma semente. A cor vem do tema. */
export const Topo = memo(function Topo({ seed, w = 1600, h = 900 }: { seed: string; w?: number; h?: number }) {
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7) || 7
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  const hills = Array.from({ length: 16 }, () => ({ x: r() * w, y: r() * h, q: (0.1 + r() * 0.2) * w, k: r() < 0.35 ? -0.8 : 1 }))
  const z = (x: number, y: number) => hills.reduce((t, m) => t + m.k * Math.exp(-((x - m.x) ** 2 + (y - m.y) ** 2) / (m.q * m.q)), 0)
  const step = w / 90, cols = 91, rows = Math.ceil(h / step) + 1
  const v = Array.from({ length: rows }, (_, j) => Array.from({ length: cols }, (_, i) => z(i * step, j * step)))
  const path = (level: number) => {
    let d = ''
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], pts: string[] = []
      for (let e = 0; e < 4; e++) {
        const [ax, ay] = c[e], [bx, by] = c[(e + 1) % 4], a = v[ay][ax] - level, b = v[by][bx] - level
        if (a < 0 !== b < 0) { const k = a / (a - b); pts.push(`${((ax + (bx - ax) * k) * step).toFixed(1)} ${((ay + (by - ay) * k) * step).toFixed(1)}`) }
      }
      for (let p = 0; p + 1 < pts.length; p += 2) d += `M${pts[p]}L${pts[p + 1]}`
    }
    return d
  }
  return <svg className="topo" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden>{Array.from({ length: 13 }, (_, i) => <path key={i} d={path(-0.6 + i * 0.24)} strokeWidth={i % 4 ? 1 : 2} vectorEffect="non-scaling-stroke" />)}</svg>
})
