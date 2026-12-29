import type { Point, Scene, Wall } from './types.ts'

const HEX = Math.sqrt(3)
type GridScene = Pick<Scene, 'grid'>

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

function toAxial(p: Point, g: Scene['grid']) {
  const r0 = g.size / HEX
  const x = p.x - g.offX, y = p.y - g.offY
  const q = (HEX / 3 * x - y / 3) / r0
  const r = (2 / 3 * y) / r0
  // Arredondamento cúbico
  let rq = Math.round(q), rr = Math.round(r)
  const rs = Math.round(-q - r)
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs + q + r)
  if (dq > dr && dq > ds) rq = -rr - rs
  else if (dr > ds) rr = -rq - rs
  return { q: rq, r: rr }
}
export function hexCenter(q: number, r: number, g: Scene['grid']): Point {
  const r0 = g.size / HEX
  return { x: r0 * HEX * (q + r / 2) + g.offX, y: r0 * 1.5 * r + g.offY }
}

/** Encaixa o centro de uma peça na grade. */
export function snapCenter(p: Point, size: number, s: GridScene): Point {
  const g = s.grid
  if (g.type === 'none') return p
  if (g.type === 'hex') { const a = toAxial(p, g); return hexCenter(a.q, a.r, g) }
  const half = (Math.max(1, Math.round(size)) % 2) / 2 // ímpar: meio da célula; par: vértice
  const one = (v: number, off: number) => (Math.round((v - off) / g.size - half) + half) * g.size + off
  return { x: one(p.x, g.offX), y: one(p.y, g.offY) }
}
export function snapCorner(p: Point, s: GridScene): Point {
  const g = s.grid
  if (g.type !== 'square') return p
  const h = g.size / 2
  return { x: Math.round((p.x - g.offX) / h) * h + g.offX, y: Math.round((p.y - g.offY) / h) * h + g.offY }
}
/** Distância em células. */
export function cells(a: Point, b: Point, s: GridScene): number {
  const g = s.grid
  if (g.type === 'hex') {
    const A = toAxial(a, g), B = toAxial(b, g)
    const dq = A.q - B.q, dr = A.r - B.r
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2
  }
  if (g.type === 'square') return Math.max(Math.round(Math.abs(a.x - b.x) / g.size), Math.round(Math.abs(a.y - b.y) / g.size))
  return dist(a, b) / g.size
}

const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
/** O caminho a→b atravessa (ou termina em cima de) a parede c–d? Cantos contam como parede. */
export function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const from = cross(c, d, a)
  return from !== 0 && from * cross(c, d, b) <= 0 && cross(a, b, c) * cross(a, b, d) <= 0
}
const solid = (w: Wall) => !(w.door && w.open)
export const pathBlocked = (a: Point, b: Point, walls: Wall[]) => walls.some(w => solid(w) && segmentsCross(a, b, w.a, w.b))

/** Névoa manual: a última forma desenhada sobre o ponto decide. */
export function fogReveals(p: Point, fog: Scene['fog']): boolean {
  if (!fog.enabled) return true
  for (let i = fog.shapes.length - 1; i >= 0; i--) {
    const s = fog.shapes[i]
    if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) return s.mode === 'reveal'
  }
  return false
}

export function canSeePoint(from: Point, to: Point, radius: number, walls: Wall[]): boolean {
  return dist(from, to) <= radius && !pathBlocked(from, to, walls)
}

/** Polígono de visão por lançamento de raios até os cantos das paredes. */
export function visionPolygon(o: Point, radius: number, walls: Wall[]): Point[] {
  const segs = walls.filter(solid)
  const angles: number[] = []
  for (let i = 0; i < 72; i++) angles.push((i / 72) * Math.PI * 2)
  for (const w of segs) for (const p of [w.a, w.b]) {
    const a = Math.atan2(p.y - o.y, p.x - o.x)
    angles.push(a - 1e-4, a, a + 1e-4)
  }
  const norm = (a: number) => (a + Math.PI * 4) % (Math.PI * 2)
  return angles.map(norm).sort((a, b) => a - b).map(a => {
    const dx = Math.cos(a), dy = Math.sin(a)
    let t = radius
    for (const { a: p, b: q } of segs) {
      const ex = q.x - p.x, ey = q.y - p.y
      const den = dx * ey - dy * ex
      if (Math.abs(den) < 1e-9) continue
      const hit = ((p.x - o.x) * ey - (p.y - o.y) * ex) / den
      const u = ((p.x - o.x) * dy - (p.y - o.y) * dx) / den
      if (hit >= 0 && u >= 0 && u <= 1 && hit < t) t = hit
    }
    return { x: o.x + dx * t, y: o.y + dy * t }
  })
}

/** Lugares em volta do ponto de chegada, um por peça, sem atravessar paredes nem sair do mapa. */
export function gather(sizes: number[], s: Pick<Scene, 'grid' | 'width' | 'height' | 'walls' | 'spawn' | 'snap'>): Point[] {
  const center = s.spawn ?? { x: s.width / 2, y: s.height / 2 }
  const placed: { p: Point; size: number }[] = []
  for (const size of sizes) {
    let best: Point | null = null
    for (let ring = 0; ring <= 12 && !best; ring++) {
      const n = Math.max(1, ring * 8)
      for (let i = 0; i < n && !best; i++) {
        const a = (i / n) * Math.PI * 2
        const raw = { x: center.x + Math.cos(a) * ring * s.grid.size, y: center.y + Math.sin(a) * ring * s.grid.size }
        const p = s.snap ? snapCenter(raw, size, s) : raw
        const half = (size * s.grid.size) / 2 - 1
        const inside = p.x >= half && p.y >= half && p.x <= s.width - half && p.y <= s.height - half
        const free = placed.every(o => dist(o.p, p) >= ((o.size + size) / 2) * s.grid.size * 0.85)
        if (inside && free && !pathBlocked(center, p, s.walls)) best = p
      }
    }
    placed.push({ p: best ?? center, size })
  }
  return placed.map(o => o.p)
}
