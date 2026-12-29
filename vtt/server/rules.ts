// Quem vê e quem altera o quê. Funções puras: é aqui que a regra "o jogador não enxerga
// o que o mestre escondeu" é garantida, sem depender do navegador.
import { canSeePoint, fogReveals, pathBlocked } from '../shared/geometry.ts'
import type { Doc, DocKind, Drawing, Journal, Message, Role, Scene, Sheet, TableState, Token } from '../shared/types.ts'

export interface Viewer { uid: string; role: Role }
export interface World { docs: Map<string, Doc>; state: TableState }

export const FIELDS: Record<DocKind, Record<string, (v: any) => boolean>> = (() => {
  const str = (n: number) => (v: any) => typeof v === 'string' && v.length <= n
  const num = (a: number, b: number) => (v: any) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b
  const bool = (v: any) => typeof v === 'boolean'
  const img = (v: any) => v === null || (typeof v === 'string' && /^\/uploads\/[a-f0-9]{32}$/.test(v))
  const color = (v: any) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
  const list = (n: number, item: (v: any) => boolean) => (v: any) => Array.isArray(v) && v.length <= n && v.every(item)
  const coord = num(-100_000, 100_000)
  const point = (v: any) => v && coord(v.x) && coord(v.y)
  const obj = (v: any) => v !== null && typeof v === 'object' && !Array.isArray(v)
  return {
    scene: {
      name: str(80), bg: img, color, width: num(100, 20_000), height: num(100, 20_000),
      grid: v => obj(v) && ['square', 'hex', 'none'].includes(v.type) && num(10, 1000)(v.size) && coord(v.offX) && coord(v.offY) && bool(v.visible),
      spawn: v => v === null || Boolean(point(v)), ambience: v => obj(v) && str(20)(v.effect) && str(20)(v.tint) && num(0, 1)(v.intensity) && bool(v.sound), cellDist: num(0.01, 10_000), cellUnit: str(12), snap: bool, vision: bool, order: num(-1e12, 1e12),
      fog: v => obj(v) && bool(v.enabled) && list(2000, s => obj(s) && ['reveal', 'hide'].includes(s.mode) && [s.x, s.y, s.w, s.h].every(coord))(v.shapes),
      walls: list(3000, w => obj(w) && point(w.a) && point(w.b)),
    },
    token: {
      sceneId: str(40), name: str(80), img, color, x: coord, y: coord, size: num(0.25, 30), rotation: num(-360, 360),
      hidden: bool, sheetId: v => v === null || str(40)(v), owners: list(50, str(40)), vision: num(0, 500), status: list(20, str(24)),
    },
    drawing: {
      sceneId: str(40), type: v => ['free', 'line', 'rect', 'circle', 'text'].includes(v), points: list(2000, point),
      color, width: num(1, 60), text: str(300), by: str(40),
    },
    sheet: { type: str(30), name: str(80), img, owners: list(50, str(40)), shared: bool, data: obj },
    journal: { title: str(120), body: str(50_000), img, shared: bool, by: str(40) },
  }
})()

const REQUIRED: Record<DocKind, string[]> = {
  scene: ['name', 'color', 'width', 'height', 'grid', 'fog', 'walls'],
  token: ['sceneId', 'name', 'color', 'x', 'y', 'size', 'owners', 'status', 'vision', 'hidden'],
  drawing: ['sceneId', 'type', 'points', 'color', 'width'],
  sheet: ['type', 'name', 'owners', 'data', 'shared'],
  journal: ['title', 'body', 'shared'],
}

export function validate(kind: DocKind, data: any): string | null {
  for (const k of REQUIRED[kind]) if (!(k in data)) return `Falta o campo ${k}.`
  for (const [k, v] of Object.entries(data)) {
    const check = Object.hasOwn(FIELDS[kind], k) ? FIELDS[kind][k] : null
    if (!check || !check(v)) return `Valor inválido em ${k}.`
  }
  return null
}

export function ownsToken(v: Viewer, t: Token, w: World): boolean {
  if (v.role === 'mestre' || t.owners.includes(v.uid)) return true
  const sheet = t.sheetId ? (w.docs.get(t.sheetId) as Doc<Sheet> | undefined) : undefined
  return sheet?.kind === 'sheet' && sheet.data.owners.includes(v.uid)
}

export function canSee(d: Doc, v: Viewer, w: World): boolean {
  if (d.kind === 'journal') return (d.data as Journal).shared || d.data.by === v.uid
  if (v.role === 'mestre') return true
  const active = w.state.activeSceneId
  switch (d.kind) {
    case 'scene': return d.id === active
    case 'drawing': return (d.data as Drawing).sceneId === active
    case 'sheet': return d.data.shared || d.data.owners.includes(v.uid)
    case 'token': {
      const t = d.data as Token
      if (t.sceneId !== active) return false
      if (ownsToken(v, t, w)) return true
      const scene = w.docs.get(t.sceneId)?.data as Scene | undefined
      if (!scene || t.hidden || !fogReveals(t, scene.fog)) return false
      if (!scene.vision) return true
      for (const o of w.docs.values()) {
        if (o.kind !== 'token') continue
        const eye = o.data as Token
        if (eye.sceneId === active && eye.vision > 0 && ownsToken(v, eye, w)
          && canSeePoint(eye, t, eye.vision * scene.grid.size, scene.walls)) return true
      }
      return false
    }
  }
}

const PLAYER_TOKEN_FIELDS = new Set(['x', 'y', 'rotation', 'status'])

/** null = permitido; texto = motivo da recusa. */
export function denyUpdate(d: Doc, patch: Record<string, unknown>, v: Viewer, w: World): string | null {
  const keys = Object.keys(patch)
  if (d.kind === 'journal' && !canSee(d, v, w)) return 'Você não pode editar este item.'
  if (v.role === 'mestre') return null
  if (d.kind === 'token') {
    if (d.data.sceneId !== w.state.activeSceneId || !ownsToken(v, d.data, w)) return 'Essa peça não é sua.'
    if (!keys.every(k => PLAYER_TOKEN_FIELDS.has(k))) return 'Só o mestre altera isso na peça.'
    const to = { x: Number(patch.x ?? d.data.x), y: Number(patch.y ?? d.data.y) }
    const scene = w.docs.get(d.data.sceneId)?.data as Scene
    if (pathBlocked(d.data, to, scene.walls)) return 'Há uma parede no caminho.'
    return null
  }
  if (d.kind === 'sheet') {
    if (!d.data.owners.includes(v.uid)) return 'Essa ficha não é sua.'
    return keys.every(k => k === 'name' || k === 'img' || k === 'shared' || k === 'data' || k.startsWith('data.')) ? null : 'Só o mestre altera isso na ficha.'
  }
  if (d.kind === 'journal') return d.data.by === v.uid && keys.every(k => ['title', 'body', 'img'].includes(k)) ? null : 'Você não pode editar este item.'
  return 'Só o mestre pode alterar isso.'
}

export function denyCreate(kind: DocKind, data: any, v: Viewer, w: World): string | null {
  if (kind !== 'scene' && 'sceneId' in data && w.docs.get(data.sceneId)?.kind !== 'scene') return 'Essa cena não existe mais.'
  if (v.role === 'mestre') return null
  if (kind === 'sheet') return data.owners.length === 1 && data.owners[0] === v.uid ? null : 'A ficha precisa ser sua.'
  if (kind === 'journal') return data.shared ? 'Só o mestre compartilha no diário.' : null
  if (kind === 'drawing') return data.sceneId === w.state.activeSceneId ? null : 'Essa cena não está aberta.'
  if (kind === 'token') {
    const s = data.sheetId ? w.docs.get(data.sheetId) : null
    return data.sceneId === w.state.activeSceneId && s?.kind === 'sheet' && s.data.owners.includes(v.uid) && !data.vision
      ? null : 'Você só pode colocar no mapa peças das suas fichas.'
  }
  return 'Só o mestre pode criar isso.'
}

export function denyDelete(d: Doc, v: Viewer): string | null {
  if (d.kind === 'journal') return d.data.by === v.uid || (v.role === 'mestre' && d.data.shared) ? null : 'Você não pode apagar este item.'
  if (v.role === 'mestre') return null
  return d.kind === 'drawing' && d.data.by === v.uid ? null : 'Só o mestre pode apagar isso.'
}

export const canSeeMessage = (m: Message, v: Viewer) =>
  m.uid === v.uid || (m.to ? m.to === v.uid : !m.secret || v.role === 'mestre')

export function stateFor(s: TableState, v: Viewer): TableState {
  if (v.role === 'mestre') return s
  const current = s.combat.entries[s.combat.turn]?.id
  const entries = s.combat.entries.filter(e => !e.hidden)
  return {
    ...s, invite: null,
    clocks: s.clocks.filter(c => !c.hidden),
    combat: { ...s.combat, entries, turn: entries.findIndex(e => e.id === current) },
  }
}
