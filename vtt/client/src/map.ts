import { cells, dist, fogReveals, hexCenter, snapCenter, snapCorner, visionPolygon } from '../../shared/geometry.ts'
import type { Doc, Drawing, FogShape, Point, Scene, Token, Wall } from '../../shared/types.ts'
import type { TableConn } from './store.ts'

export type Tool = 'select' | 'ruler' | 'ping' | 'free' | 'line' | 'rect' | 'circle' | 'text' | 'erase' | 'reveal' | 'hide' | 'wall' | 'door' | 'spawn'
export const STATUS: Record<string, string> = {
  Caído: '#c9b38a', Sangrando: '#e2674a', Atordoado: '#e8c95c', Infectado: '#9fc46a', Escondido: '#8ea6dc', Inconsciente: '#b9a0cf', Morto: '#1a1a1a',
}
type Drag =
  | { t: 'pan'; sx: number; sy: number; tx: number; ty: number; moved: boolean }
  | { t: 'tokens'; from: Point; now: Point; ids: string[]; lead: string; moved: boolean }
  | { t: 'marquee' | 'shape'; from: Point; now: Point; points: Point[] }

const box = (a: Point, b: Point) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })

export class MapEngine {
  sceneId: string | null = null
  tool: Tool = 'select'
  color = '#e8c95c'
  selection = new Set<string>()
  onSelect: () => void = () => {}
  onSpawn: () => void = () => {}
  onOpen: (sheetId: string) => void = () => {}
  private cv: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private conn: TableConn
  private fogCv = document.createElement('canvas')
  private visCv = document.createElement('canvas')
  private view = { x: 0, y: 0, z: 1 }
  private dpr = 1
  private drag: Drag | null = null
  private touches = new Map<number, Point>()
  private pinch: { d: number; mid: Point } | null = null
  private images = new Map<string, HTMLImageElement>()
  private shown = new Map<string, Point>() // posição animada das peças
  private frame = 0
  private lastEph = 0
  private fitted: string | null = null
  private space = false
  private soil: { color: string; fill: CanvasPattern } | null = null
  private stop: (() => void)[] = []
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(cv: HTMLCanvasElement, conn: TableConn) {
    this.cv = cv
    this.g = cv.getContext('2d')!
    this.conn = conn
    const on = (t: EventTarget, e: string, f: (e: any) => void, o?: AddEventListenerOptions) => { t.addEventListener(e, f, o); this.stop.push(() => t.removeEventListener(e, f, o)) }
    on(cv, 'pointerdown', this.down)
    on(cv, 'pointermove', this.move)
    on(cv, 'pointerup', this.up)
    on(cv, 'pointercancel', this.cancel)
    on(cv, 'wheel', this.wheel, { passive: false })
    on(cv, 'dblclick', this.dbl)
    on(cv, 'contextmenu', e => e.preventDefault())
    on(cv, 'keydown', this.key)
    on(cv, 'keyup', e => { if (e.key === ' ') this.space = false })
    on(cv, 'blur', () => { this.space = false })
    const ro = new ResizeObserver(() => this.resize())
    ro.observe(cv)
    this.stop.push(() => ro.disconnect(), conn.subscribe(() => this.paint()))
    this.resize()
  }
  destroy() { this.stop.forEach(f => f()); cancelAnimationFrame(this.frame) }
  get scene(): Scene | undefined { return this.conn.get('scene', this.sceneId)?.data }

  private resize() {
    this.dpr = Math.min(2, devicePixelRatio || 1)
    for (const c of [this.cv, this.fogCv, this.visCv]) { c.width = Math.max(1, this.cv.clientWidth * this.dpr); c.height = Math.max(1, this.cv.clientHeight * this.dpr) }
    this.paint()
  }
  paint() { if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw() }) }
  fit() {
    const s = this.scene
    if (!s || !this.cv.clientWidth) return
    const z = Math.min(this.cv.clientWidth / s.width, this.cv.clientHeight / s.height) * 0.94
    this.view = { z, x: (this.cv.clientWidth - s.width * z) / 2, y: (this.cv.clientHeight - s.height * z) / 2 }
    this.paint()
  }
  zoom(f: number, at: Point = { x: this.cv.clientWidth / 2, y: this.cv.clientHeight / 2 }) {
    const z = Math.max(0.05, Math.min(6, this.view.z * f)), k = z / this.view.z
    this.view = { z, x: at.x - (at.x - this.view.x) * k, y: at.y - (at.y - this.view.y) * k }
    this.paint()
  }
  toWorld(clientX: number, clientY: number): Point {
    const r = this.cv.getBoundingClientRect()
    return { x: (clientX - r.left - this.view.x) / this.view.z, y: (clientY - r.top - this.view.y) / this.view.z }
  }
  center(): Point { return { x: (this.cv.clientWidth / 2 - this.view.x) / this.view.z, y: (this.cv.clientHeight / 2 - this.view.y) / this.view.z } }
  select(ids: string[]) { this.selection = new Set(ids); this.onSelect(); this.paint() }

  private tokens(): Doc<Token>[] {
    return this.conn.list('token').filter(t => t.data.sceneId === this.sceneId).sort((a, b) => b.data.size - a.data.size)
  }
  private hit(p: Point) {
    const s = this.scene
    return s && this.tokens().reverse().find(t => dist(p, t.data) <= Math.max(t.data.size * s.grid.size / 2, 14 / this.view.z))
  }
  private wallAt(p: Point, only?: (w: Wall) => boolean) {
    const r = 10 / this.view.z
    return this.scene?.walls.findIndex(w => {
      const l = dist(w.a, w.b) || 1
      const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * (w.b.x - w.a.x) + (p.y - w.a.y) * (w.b.y - w.a.y)) / l ** 2))
      return (!only || only(w)) && dist(p, { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t }) <= r
    }) ?? -1
  }
  private eph(kind: 'ping' | 'ruler', points: Point[], force = false) {
    const now = performance.now()
    if (!force && now - this.lastEph < 70) return
    this.lastEph = now
    this.conn.op({ op: 'eph', kind, points, sceneId: this.sceneId })
  }

  // ---- entrada ----
  private down = (e: PointerEvent) => {
    this.cv.focus({ preventScroll: true })
    this.cv.setPointerCapture(e.pointerId)
    const at = { x: e.clientX, y: e.clientY }
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, at)
      if (this.touches.size === 2) { this.cancelDrag(); const [a, b] = [...this.touches.values()]; this.pinch = { d: dist(a, b), mid: mid(a, b) }; return }
      if (this.touches.size > 2) return
    }
    const s = this.scene
    const p = this.toWorld(e.clientX, e.clientY)
    const pan = () => { this.drag = { t: 'pan', sx: e.clientX, sy: e.clientY, tx: this.view.x, ty: this.view.y, moved: false } }
    if (!s || e.button !== 0 || this.space) return pan()
    if (e.altKey || this.tool === 'ping') return this.eph('ping', [p], true)
    const { conn } = this
    if (this.tool === 'select') {
      const t = this.hit(p)
      if (t) {
        if (e.shiftKey) { const n = new Set(this.selection); n.delete(t.id) || n.add(t.id); this.select([...n]) }
        else if (!this.selection.has(t.id)) this.select([t.id])
        const ids = [...this.selection].filter(id => { const d = conn.get('token', id); return d && conn.ownsToken(d.data) })
        if (ids.includes(t.id)) this.drag = { t: 'tokens', from: p, now: p, ids, lead: t.id, moved: false }
        return
      }
      if (e.shiftKey) { this.drag = { t: 'marquee', from: p, now: p, points: [] }; return }
      const door = conn.gm ? this.wallAt(p, w => !!w.door) : -1
      if (door >= 0) return conn.update(this.sceneId!, { walls: s.walls.map((w, i) => (i === door ? { ...w, open: !w.open } : w)) })
      return pan()
    }
    if (this.tool === 'erase') {
      const w = conn.gm ? this.wallAt(p) : -1
      if (w >= 0) return conn.update(this.sceneId!, { walls: s.walls.filter((_, i) => i !== w) })
      const r = 10 / this.view.z
      const d = conn.list('drawing').reverse().find(d => d.data.sceneId === this.sceneId && (conn.gm || d.data.by === conn.me.id) && drawingHit(d.data, p, r))
      if (d) conn.remove(d.id)
      return
    }
    if (this.tool === 'spawn') { conn.update(this.sceneId!, { spawn: s.snap ? snapCenter(p, 1, s) : p }); return this.onSpawn() }
    if (this.tool === 'text') {
      const text = prompt('Texto no mapa:')?.trim().slice(0, 300)
      if (text) void conn.create('drawing', { sceneId: this.sceneId!, type: 'text', points: [p], color: this.color, width: 4, text })
      return
    }
    const from = this.anchor(p, e)
    this.drag = { t: 'shape', from, now: from, points: [from] }
  }
  private anchor(p: Point, e: { ctrlKey: boolean }) {
    const s = this.scene!
    if (e.ctrlKey || !s.snap) return p
    if (this.tool === 'ruler' || this.tool === 'circle') return snapCenter(p, 1, s)
    return ['reveal', 'hide', 'wall', 'door', 'rect'].includes(this.tool) ? snapCorner(p, s) : p
  }
  private move = (e: PointerEvent) => {
    if (this.touches.has(e.pointerId)) {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.pinch && this.touches.size >= 2) {
        const [a, b] = [...this.touches.values()], m = mid(a, b), d = dist(a, b), r = this.cv.getBoundingClientRect()
        this.view.x += m.x - this.pinch.mid.x; this.view.y += m.y - this.pinch.mid.y
        this.zoom(d / (this.pinch.d || 1), { x: m.x - r.left, y: m.y - r.top })
        this.pinch = { d, mid: m }
        return
      }
    }
    const d = this.drag
    const p = this.toWorld(e.clientX, e.clientY)
    if (!d) { if (this.tool === 'select') this.cv.style.cursor = this.hit(p) ? 'pointer' : ''; return }
    if (d.t === 'pan') {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) d.moved = true
      this.view.x = d.tx + e.clientX - d.sx; this.view.y = d.ty + e.clientY - d.sy
    } else if (d.t === 'tokens') {
      d.now = p
      if (dist(d.from, p) * this.view.z > 4) d.moved = true
    } else {
      d.now = d.t === 'shape' ? this.anchor(p, e) : p
      if (d.t === 'shape' && this.tool === 'free' && dist(p, d.points.at(-1)!) * this.view.z > 3 && d.points.length < 1990) d.points.push(p)
      if (d.t === 'shape' && this.tool === 'ruler') this.eph('ruler', [d.from, d.now])
    }
    this.paint()
  }
  private up = (e: PointerEvent) => {
    this.touches.delete(e.pointerId)
    if (this.pinch) { if (this.touches.size < 2) this.pinch = null; return }
    const d = this.drag, s = this.scene
    this.drag = null
    if (!d || !s) return
    if (d.t === 'pan') { if (!d.moved && e.button === 0 && this.tool === 'select') this.select([]) }
    else if (d.t === 'tokens') {
      if (d.moved) for (const [id, to] of this.targets(d, e.ctrlKey)) { this.conn.update(id, { x: to.x, y: to.y }) }
    } else if (d.t === 'marquee') {
      const b = box(d.from, d.now)
      this.select(this.tokens().filter(t => t.data.x >= b.x && t.data.x <= b.x + b.w && t.data.y >= b.y && t.data.y <= b.y + b.h).map(t => t.id))
    } else this.finishShape(d.from, d.now, d.points)
    this.paint()
  }
  private cancel = (e: PointerEvent) => { this.touches.delete(e.pointerId); this.pinch = null; this.cancelDrag() }
  private cancelDrag() { if (this.drag && this.tool === 'ruler') this.eph('ruler', [], true); this.drag = null; this.paint() }

  private finishShape(a: Point, b: Point, points: Point[]) {
    const { conn, tool } = this, s = this.scene!, sceneId = this.sceneId!
    if (tool === 'ruler') return this.eph('ruler', [], true)
    if (dist(a, b) * this.view.z < 4 && points.length < 3) return
    if (tool === 'reveal' || tool === 'hide') {
      const shape: FogShape = { mode: tool, ...box(a, b) }
      // Retângulos totalmente cobertos pelo novo não mudam mais nada
      const kept = s.fog.shapes.filter(o => !(o.x >= shape.x && o.y >= shape.y && o.x + o.w <= shape.x + shape.w && o.y + o.h <= shape.y + shape.h))
      return conn.update(sceneId, { fog: { enabled: true, shapes: [...kept, shape] } })
    }
    if (tool === 'wall' || tool === 'door') return conn.update(sceneId, { walls: [...s.walls, tool === 'door' ? { a, b, door: true, open: false } : { a, b }] })
    void conn.create('drawing', { sceneId, type: tool as Drawing['type'], points: tool === 'free' ? points : [a, b], color: this.color, width: 5 })
  }
  private targets(d: Extract<Drag, { t: 'tokens' }>, free: boolean): [string, Point][] {
    const s = this.scene!, lead = this.conn.get('token', d.lead)?.data
    if (!lead) return []
    const raw = { x: lead.x + d.now.x - d.from.x, y: lead.y + d.now.y - d.from.y }
    const to = s.snap && !free ? snapCenter(raw, lead.size, s) : raw
    const dx = to.x - lead.x, dy = to.y - lead.y
    return d.ids.flatMap(id => { const t = this.conn.get('token', id)?.data; return t ? [[id, { x: t.x + dx, y: t.y + dy }] as [string, Point]] : [] })
  }
  private wheel = (e: WheelEvent) => {
    e.preventDefault()
    const r = this.cv.getBoundingClientRect()
    this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), { x: e.clientX - r.left, y: e.clientY - r.top })
  }
  private dbl = (e: MouseEvent) => {
    const t = this.tool === 'select' && this.hit(this.toWorld(e.clientX, e.clientY))
    if (t && this.conn.get('sheet', t.data.sheetId)) this.onOpen(t.data.sheetId!)
  }
  private key = (e: KeyboardEvent) => {
    if (e.key === ' ') { this.space = true; return e.preventDefault() }
    if (e.key === 'Escape') { this.cancelDrag(); return this.select([]) }
    if (e.key === '0') return this.fit()
    if (e.key === '+' || e.key === '=') return this.zoom(1.2)
    if (e.key === '-') return this.zoom(1 / 1.2)
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
    const s = this.scene
    if (step && s) {
      e.preventDefault()
      for (const id of this.selection) {
        const t = this.conn.get('token', id)?.data
        if (t && this.conn.ownsToken(t)) {
          const dy = s.grid.type === 'hex' ? s.grid.size * 0.87 : s.grid.size
          const to = { x: t.x + step[0] * s.grid.size, y: t.y + step[1] * dy }
          this.conn.update(id, s.snap ? { ...snapCenter(to, t.size, s) } : to)
        }
      }
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.conn.gm) { for (const id of this.selection) this.conn.remove(id); this.select([]) }
    if (e.key.toLowerCase() === 'd' && (e.ctrlKey || e.metaKey) && this.conn.gm) { e.preventDefault(); this.duplicate() }
  }
  duplicate() {
    const s = this.scene
    if (s) for (const id of this.selection) { const t = this.conn.get('token', id)?.data; if (t) void this.conn.create('token', { ...t, x: t.x + s.grid.size }) }
  }

  // ---- desenho ----
  private img(src: string | null) {
    if (!src) return null
    let i = this.images.get(src)
    if (!i) { i = new Image(); i.onload = () => this.paint(); i.src = src; this.images.set(src, i) }
    return i.complete && i.naturalWidth ? i : null
  }
  /** Chão de mata para cenas sem mapa: folhagem e musgo derivados da cor escolhida. */
  private ground(color: string) {
    if (this.soil?.color === color) return this.soil.fill
    const n = 700, c = document.createElement('canvas'), g = c.getContext('2d')!
    c.width = c.height = n
    g.fillStyle = color; g.fillRect(0, 0, n, n)
    let s = 7
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647
    const blob = (x: number, y: number, q: number, f: string) => { g.fillStyle = f; for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { g.beginPath(); g.ellipse(x + dx, y + dy, q, q * 0.72, q, 0, 7); g.fill() } }
    for (let i = 0; i < 60; i++) {
      const x = r() * n, y = r() * n, q = 60 + r() * 130, rgb = r() < 0.55 ? '8,28,22' : '214,228,150'
      for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
        const f = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, q)
        f.addColorStop(0, `rgba(${rgb},.13)`); f.addColorStop(1, `rgba(${rgb},0)`)
        g.fillStyle = f; g.fillRect(x + dx - q, y + dy - q, q * 2, q * 2)
      }
    }
    for (let i = 0; i < 900; i++) blob(r() * n, r() * n, 1 + r() * 4, r() < 0.5 ? '#0a1f1830' : '#dbe89a22')
    g.lineWidth = 1.6
    for (let i = 0; i < 420; i++) { const x = r() * n, y = r() * n, l = 5 + r() * 11, a = r() * 6.3; g.strokeStyle = r() < 0.5 ? '#cfe08a2e' : '#0a1f1838'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.6) * l * 1.6, y + Math.sin(a + 0.6) * l * 1.6); g.stroke() }
    this.soil = { color, fill: this.g.createPattern(c, 'repeat')! }
    return this.soil.fill
  }
  /** Leva a câmera até um ponto. */
  focus(p: Point) {
    const from = { ...this.view }, z = Math.max(this.view.z, 0.9), W = this.cv.clientWidth, H = this.cv.clientHeight
    const to = { z, x: W / 2 - p.x * z, y: H / 2 - p.y * z }, t0 = performance.now(), ms = this.calm ? 1 : 700
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - (1 - k) ** 3
      this.view = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e }
      this.paint()
      if (k < 1) requestAnimationFrame(step)
    }
    step()
  }
  private world(g: CanvasRenderingContext2D) { const k = this.dpr; g.setTransform(this.view.z * k, 0, 0, this.view.z * k, this.view.x * k, this.view.y * k) }

  private draw() {
    const { g, cv, conn } = this
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, cv.width, cv.height)
    const s = this.scene
    if (!s) return
    if (this.fitted !== this.sceneId) { this.fitted = this.sceneId; this.shown.clear(); this.fit() }
    let again = false
    const px = 1 / this.view.z
    this.world(g)
    g.save(); g.shadowColor = '#000a'; g.shadowBlur = 40 * this.dpr; g.fillStyle = '#0d1f1a'; g.fillRect(0, 0, s.width, s.height); g.restore()
    g.save()
    g.beginPath(); g.rect(0, 0, s.width, s.height); g.clip()
    g.fillStyle = s.bg ? s.color : this.ground(s.color); g.fillRect(0, 0, s.width, s.height)
    const bg = this.img(s.bg)
    if (bg) g.drawImage(bg, 0, 0, s.width, s.height)
    this.grid(s, px)
    for (const d of conn.list('drawing')) if (d.data.sceneId === this.sceneId) this.drawing(d.data)
    this.fog(s)
    g.restore()

    if (conn.gm) this.walls(s, px)
    if (conn.gm && s.spawn) { // ponto de chegada: só o mestre vê
      const { x, y } = s.spawn, r = s.grid.size * 0.42
      g.fillStyle = '#f3cc5c33'; g.strokeStyle = '#f3cc5c'; g.lineWidth = 2.5 * px; g.setLineDash([7 * px, 5 * px])
      g.beginPath(); g.arc(x, y, r * 2.4, 0, 7); g.fill(); g.stroke(); g.setLineDash([])
      g.beginPath(); g.moveTo(x - r * 0.35, y + r * 0.8); g.lineTo(x - r * 0.35, y - r * 0.9); g.lineTo(x + r * 0.65, y - r * 0.45); g.lineTo(x - r * 0.35, y); g.fillStyle = '#f3cc5c'; g.fill(); g.stroke()
      this.label('Chegada do grupo', x, y + r * 2.4 + 12 * px, px, '#f3cc5c')
    }
    const ghost = this.drag?.t === 'tokens' && this.drag.moved ? new Map(this.targets(this.drag, false)) : null
    const alive = new Set<string>()
    for (const t of this.tokens()) {
      alive.add(t.id)
      const goal = t.data
      let at = this.shown.get(t.id)
      if (!at || this.calm) at = { x: goal.x, y: goal.y }
      else if (dist(at, goal) > 0.5) { at = { x: at.x + (goal.x - at.x) * 0.25, y: at.y + (goal.y - at.y) * 0.25 }; again = true }
      else at = { x: goal.x, y: goal.y }
      this.shown.set(t.id, at)
      this.token(t, at, s, px)
      const g2 = ghost?.get(t.id)
      if (g2) { g.save(); g.globalAlpha = 0.6; this.token(t, g2, s, px); g.restore() }
    }
    for (const id of this.shown.keys()) if (!alive.has(id)) this.shown.delete(id)
    if (ghost && this.drag?.t === 'tokens') { const lead = conn.get('token', this.drag.lead)?.data; if (lead) this.measure(lead, ghost.get(this.drag.lead)!, s, px, '#e6ecd6') }

    const d = this.drag
    if (d?.t === 'marquee') { const b = box(d.from, d.now); g.fillStyle = '#d5dfc033'; g.strokeStyle = '#d5dfc0'; g.lineWidth = px; g.fillRect(b.x, b.y, b.w, b.h); g.strokeRect(b.x, b.y, b.w, b.h) }
    if (d?.t === 'shape') {
      if (this.tool === 'ruler') this.measure(d.from, d.now, s, px, '#e6ecd6')
      else if (this.tool === 'wall' || this.tool === 'door') this.segment({ a: d.from, b: d.now, door: this.tool === 'door' }, px)
      else if (this.tool === 'reveal' || this.tool === 'hide') { const b = box(d.from, d.now); g.fillStyle = this.tool === 'reveal' ? '#e8c95c55' : '#0009'; g.fillRect(b.x, b.y, b.w, b.h) }
      else {
        this.drawing({ sceneId: '', by: '', type: this.tool as Drawing['type'], points: this.tool === 'free' ? d.points : [d.from, d.now], color: this.color, width: 5 })
        if (this.tool !== 'free') this.measure(d.from, d.now, s, px, this.color, true)
      }
    }
    const now = performance.now()
    for (const [k, e] of conn.eph) {
      if (e.sceneId !== this.sceneId) continue
      if (e.kind === 'ruler') { if (now - e.at > 8000) conn.eph.delete(k); else if (e.points[1]) this.measure(e.points[0], e.points[1], s, px, '#8ea6dc', false, e.name); continue }
      const t = (now - e.at) / 1800
      if (t >= 1) { conn.eph.delete(k); continue }
      again = true
      const p = e.points[0]
      g.strokeStyle = '#e8c95c'; g.lineWidth = 4 * px; g.globalAlpha = 1 - t
      for (const o of this.calm ? [0.5] : [t, (t * 2) % 1]) { g.beginPath(); g.arc(p.x, p.y, (8 + o * 46) * px, 0, 7); g.stroke() }
      this.label(e.name, p.x, p.y - 34 * px, px, '#e8c95c')
      g.globalAlpha = 1
    }
    if (again) this.paint()
  }

  private grid(s: Scene, px: number) {
    const { g } = this, { type, size, offX, offY, visible } = s.grid
    if (!visible || type === 'none' || size * this.view.z < 6) return
    g.strokeStyle = '#06120e55'; g.lineWidth = px; g.beginPath()
    if (type === 'square') {
      for (let x = ((offX % size) + size) % size; x <= s.width; x += size) { g.moveTo(x, 0); g.lineTo(x, s.height) }
      for (let y = ((offY % size) + size) % size; y <= s.height; y += size) { g.moveTo(0, y); g.lineTo(s.width, y) }
    } else {
      const r0 = size / Math.sqrt(3)
      for (let r = -1 - Math.ceil(offY / (r0 * 1.5)); r * r0 * 1.5 + offY < s.height + size; r++)
        for (let q = Math.floor((-offX / size) - r / 2) - 1; ; q++) {
          const c = hexCenter(q, r, s.grid)
          if (c.x > s.width + size) break
          for (let i = 0; i < 4; i++) { const a = Math.PI / 3 * i - Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](c.x + r0 * Math.cos(a), c.y + r0 * Math.sin(a)) }
        }
    }
    g.stroke()
  }
  private fog(s: Scene) {
    const { g, conn } = this
    const eyes = this.tokens().filter(t => t.data.vision > 0 && (conn.gm ? this.selection.has(t.id) : conn.ownsToken(t.data)))
    const vision = s.vision && (!conn.gm || eyes.length > 0)
    const alpha = conn.gm ? 0.5 : 1
    const layer = (cv: HTMLCanvasElement, cut: (c: CanvasRenderingContext2D) => void) => {
      const c = cv.getContext('2d')!
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'
      c.fillStyle = '#0d1512'; c.clearRect(0, 0, cv.width, cv.height); c.fillRect(0, 0, cv.width, cv.height)
      this.world(c); cut(c)
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = alpha; g.drawImage(cv, 0, 0); g.restore()
    }
    if (s.fog.enabled) layer(this.fogCv, c => {
      for (const f of s.fog.shapes) { c.globalCompositeOperation = f.mode === 'reveal' ? 'destination-out' : 'source-over'; c.fillRect(f.x, f.y, f.w, f.h) }
    })
    if (vision) layer(this.visCv, c => {
      c.globalCompositeOperation = 'destination-out'
      for (const { data: t } of eyes) {
        const r = t.vision * s.grid.size
        const fade = c.createRadialGradient(t.x, t.y, r * 0.75, t.x, t.y, r)
        fade.addColorStop(0, '#000'); fade.addColorStop(1, '#0000')
        c.fillStyle = fade; c.beginPath()
        visionPolygon(t, r, s.walls).forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p.x, p.y))
        c.fill()
      }
    })
  }
  private segment(w: Wall, px: number) {
    const { g } = this
    g.lineCap = 'round'; g.lineWidth = 6 * px; g.strokeStyle = '#0d1512aa'
    const path = () => { g.beginPath(); g.moveTo(w.a.x, w.a.y); g.lineTo(w.b.x, w.b.y); g.stroke() }
    path()
    g.lineWidth = 3 * px; g.strokeStyle = w.door ? (w.open ? '#9fc46a' : '#d9a441') : '#e6ecd6'
    if (w.door && w.open) g.setLineDash([6 * px, 8 * px])
    path(); g.setLineDash([])
    if (w.door) { const m = mid(w.a, w.b); g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(m.x, m.y, 7 * px, 0, 7); g.fill() }
  }
  private walls(s: Scene, px: number) { for (const w of s.walls) this.segment(w, px) }

  private drawing(d: Drawing) {
    const { g } = this, [a, b = a] = d.points
    if (!a) return
    g.strokeStyle = d.color; g.lineWidth = d.width; g.lineCap = g.lineJoin = 'round'; g.beginPath()
    if (d.type === 'text') { g.fillStyle = d.color; g.font = '700 30px "Atkinson Hyperlegible", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top'; g.lineWidth = 5; g.strokeStyle = '#0d1512'; g.strokeText(d.text ?? '', a.x, a.y); g.fillText(d.text ?? '', a.x, a.y); return }
    if (d.type === 'rect') { const r = box(a, b); g.rect(r.x, r.y, r.w, r.h) }
    else if (d.type === 'circle') g.arc(a.x, a.y, dist(a, b), 0, Math.PI * 2)
    else d.points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y))
    if (d.type === 'rect' || d.type === 'circle') { g.fillStyle = d.color + '33'; g.fill() }
    g.stroke()
  }
  private token(doc: Doc<Token>, at: Point, s: Scene, px: number) {
    const { g, conn } = this, t = doc.data, r = t.size * s.grid.size / 2 * 0.92
    g.save()
    if (t.hidden) g.globalAlpha *= 0.5
    g.translate(at.x, at.y)
    const im = this.img(t.img)
    g.save(); g.translate(0, r * 0.12); g.fillStyle = '#06120e66'; g.beginPath(); g.arc(0, 0, r * 1.06, 0, 7); g.fill(); g.restore()
    g.save(); g.rotate(t.rotation * Math.PI / 180)
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = t.color; g.fill()
    if (im) { g.clip(); const k = Math.max(2 * r / im.naturalWidth, 2 * r / im.naturalHeight); g.drawImage(im, -im.naturalWidth * k / 2, -im.naturalHeight * k / 2, im.naturalWidth * k, im.naturalHeight * k) }
    g.restore()
    if (!im) { g.fillStyle = '#16211d'; g.font = `700 ${r * 0.8}px "Bricolage Grotesque Variable", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.name.split(/\s+/).slice(0, 2).map(w => w[0] ?? '').join('').toUpperCase(), 0, r * 0.05) }
    const turn = conn.state.combat.active && conn.state.combat.entries[conn.state.combat.turn]?.tokenId === doc.id
    g.lineWidth = Math.max(r * 0.09, 2 * px); g.strokeStyle = turn ? '#e8c95c' : t.color; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke()
    if (this.selection.has(doc.id)) { g.lineWidth = 3 * px; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, 0, r + 4 * px, 0, 7); g.stroke() }
    t.status.forEach((name, i) => {
      if (name === 'Morto') { g.strokeStyle = '#e2674a'; g.lineWidth = r * 0.16; g.beginPath(); g.moveTo(-r * 0.6, -r * 0.6); g.lineTo(r * 0.6, r * 0.6); g.moveTo(r * 0.6, -r * 0.6); g.lineTo(-r * 0.6, r * 0.6); g.stroke(); return }
      const a = -Math.PI / 2 + i * 0.6, x = Math.cos(a) * r, y = Math.sin(a) * r, q = Math.max(r * 0.2, 6 * px)
      g.fillStyle = STATUS[name] ?? '#d5dfc0'; g.strokeStyle = '#16211d'; g.lineWidth = 1.5 * px; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.stroke()
      g.fillStyle = '#16211d'; g.font = `700 ${q * 1.3}px "Atkinson Hyperlegible", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name[0], x, y + q * 0.08)
    })
    const sheet = conn.get('sheet', t.sheetId)?.data
    let y = r + 5 * px
    if (sheet) for (const b of conn.system.bars(sheet.type, sheet.data)) {
      const w = r * 1.7, h = Math.max(6 * px, r * 0.13)
      g.fillStyle = '#0d1512'; g.fillRect(-w / 2 - px, y - px, w + 2 * px, h + 2 * px)
      g.fillStyle = b.color; g.fillRect(-w / 2, y, w * Math.max(0, Math.min(1, b.value / (b.max || 1))), h)
      y += h + 3 * px
    }
    if (r * this.view.z > 14) this.label(t.name, 0, y + 9 * px, px, '#e6ecd6')
    g.restore()
  }
  private label(text: string, x: number, y: number, px: number, color: string) {
    const { g } = this
    g.font = `700 ${13 * px}px "Atkinson Hyperlegible", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
    g.lineWidth = 4 * px; g.strokeStyle = '#0d1512dd'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y)
  }
  private measure(a: Point, b: Point, s: Scene, px: number, color: string, only = false, who = '') {
    const { g } = this
    if (!only) { g.lineCap = 'round'; for (const [w, c] of [[6, '#0d1512aa'], [3, color]] as const) { g.strokeStyle = c; g.lineWidth = w * px; g.setLineDash([10 * px, 8 * px]); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke() } g.setLineDash([]) }
    const n = only ? dist(a, b) / s.grid.size : cells(a, b, s)
    const v = (n * s.cellDist).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
    this.label(`${who ? who + ': ' : ''}${v} ${s.cellUnit}`, b.x, b.y - 20 * px, px * 1.15, color)
  }
  /** Para avisar o jogador quando ele não enxerga nada. */
  blind() {
    const s = this.scene
    return !!s && !this.conn.gm && ((s.vision && !this.tokens().some(t => t.data.vision > 0 && this.conn.ownsToken(t.data)))
      || (s.fog.enabled && !s.fog.shapes.some(f => f.mode === 'reveal' && fogReveals({ x: f.x + f.w / 2, y: f.y + f.h / 2 }, s.fog))))
  }
}
const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
function drawingHit(d: Drawing, p: Point, r: number) {
  const [a, b = a] = d.points
  if (d.type === 'circle') return dist(a, p) <= dist(a, b) + r
  if (d.type === 'rect') { const q = box(a, b); return p.x >= q.x - r && p.x <= q.x + q.w + r && p.y >= q.y - r && p.y <= q.y + q.h + r }
  if (d.type === 'text') return p.x >= a.x - r && p.x <= a.x + (d.text?.length ?? 1) * 17 && p.y >= a.y - r && p.y <= a.y + 34
  return d.points.some((q, i) => {
    const o = d.points[i - 1]
    if (!o) return dist(q, p) <= r + d.width
    const l = dist(o, q) || 1, t = Math.max(0, Math.min(1, ((p.x - o.x) * (q.x - o.x) + (p.y - o.y) * (q.y - o.y)) / l ** 2))
    return dist(p, { x: o.x + (q.x - o.x) * t, y: o.y + (q.y - o.y) * t }) <= r + d.width
  })
}
