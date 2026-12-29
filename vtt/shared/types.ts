// Tipos usados pelo servidor e pelo cliente.
export type Role = 'mestre' | 'jogador'
export type Json = Record<string, any>
export interface Point { x: number; y: number }

export type DocKind = 'scene' | 'token' | 'drawing' | 'sheet' | 'journal'
export interface Doc<T = any> { id: string; kind: DocKind; rev: number; data: T }

export interface Wall { a: Point; b: Point; door?: boolean; open?: boolean }
export interface FogShape { mode: 'reveal' | 'hide'; x: number; y: number; w: number; h: number }
export interface Scene {
  name: string
  bg: string | null
  color: string
  width: number
  height: number
  grid: { type: 'square' | 'hex' | 'none'; size: number; offX: number; offY: number; visible: boolean }
  cellDist: number
  cellUnit: string
  snap: boolean
  fog: { enabled: boolean; shapes: FogShape[] }
  vision: boolean
  walls: Wall[]
  order: number
  ambience?: Ambience
  spawn?: Point | null // onde o grupo aparece ao chegar
}
export interface Ambience { effect: string; tint: string; intensity: number; sound: boolean }
export interface Token {
  sceneId: string
  name: string
  img: string | null
  color: string
  x: number // centro, em pixels da cena
  y: number
  size: number // em células
  rotation: number
  hidden: boolean
  sheetId: string | null
  owners: string[]
  vision: number // alcance em células; 0 = não enxerga
  status: string[]
}
export interface Drawing {
  sceneId: string
  type: 'free' | 'line' | 'rect' | 'circle' | 'text'
  points: Point[]
  color: string
  width: number
  text?: string
  by: string
}
export interface Sheet {
  type: string
  name: string
  img: string | null
  owners: string[]
  shared: boolean
  data: Json
}
export interface Journal { title: string; body: string; img: string | null; shared: boolean; by: string }

export interface CombatEntry { id: string; name: string; tokenId: string | null; init: number; hidden: boolean }
export interface Combat { active: boolean; round: number; turn: number; entries: CombatEntry[] }
export interface Clock { id: string; name: string; value: number; max: number; hidden: boolean }

export type Provider = 'youtube' | 'youtube-list' | 'spotify' | 'audio'
export interface Track { id: string; provider: Provider; ref: string; title: string; by: string }
export interface Music {
  tracks: Track[]
  currentId: string | null
  playing: boolean
  startedAt: number // relógio do servidor (ms)
  position: number // segundos, quando pausado
  loop: 'off' | 'one' | 'all'
}

export interface Settings {
  playersMusic: boolean
  faces: Record<string, string[]> | null // tabela de faces ajustada pelo mestre
}
export interface TableState {
  name: string
  system: string
  invite: string | null
  activeSceneId: string | null
  combat: Combat
  clocks: Clock[]
  music: Music
  settings: Settings
  curtain: { on: boolean; text: string }
}
export interface Member { id: string; name: string; role: Role; online: boolean }

export interface RolledDie { die: string; value: number; face?: string; dropped?: boolean }
export interface Roll {
  mode: 'symbols' | 'numeric'
  label: string
  formula: string
  dice: RolledDie[]
  total?: number
  keep?: number
  kept?: number[]
  penalty?: number
}
export interface Message {
  id: string
  uid: string
  author: string
  ts: number
  text: string
  roll?: Roll
  secret?: boolean // só o autor e o mestre
  to?: string | null // sussurro
  system?: boolean
  audio?: { url: string; fx: string } // mensagem de voz
}

/** Momento de cena disparado pelo mestre. Não é gravado. */
export interface Cue {
  kind: 'title' | 'speech' | 'sfx' | 'shake' | 'focus'
  text: string
  name: string
  img: string | null
  sound: string // nome do som sintetizado ou /uploads/...
  x: number
  y: number
  sceneId: string
}
/** Pedido de teste do mestre. */
export interface Ask { id: string; label: string; traits: string[]; formula: string; note: string }
export interface VoicePeer { cid: string; uid: string; name: string; muted: boolean; fx: string }
