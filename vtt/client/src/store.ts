import { createContext, useContext, useSyncExternalStore } from 'react'
import { applyPatch } from '../../shared/patch.ts'
import { getSystem } from '../../shared/systems/index.ts'
import type { Ask, Cue, Doc, DocKind, Journal, Member, Message, Role, Scene, Sheet, TableState, Token } from '../../shared/types.ts'

import { Voice } from './voice.ts'

export interface Eph { kind: 'ping' | 'ruler'; uid: string; name: string; points: { x: number; y: number }[]; sceneId: string; at: number }
type Kinds = { scene: Scene; token: Token; sheet: Sheet; journal: Journal; drawing: import('../../shared/types.ts').Drawing }

/** Conexão com a mesa. O servidor é a fonte da verdade; aqui só há prévias otimistas. */
export class TableConn {
  id: string
  docs = new Map<string, Doc>()
  state!: TableState
  me!: { id: string; name: string; role: Role }
  members: Member[] = []
  messages: Message[] = []
  status: 'connecting' | 'ready' | 'lost' | 'closed' = 'connecting'
  closedReason = ''
  toast: { text: string; key: number } | null = null
  shown: { id: string; key: number } | null = null
  eph = new Map<string, Eph>()
  cue: (Cue & { key: number }) | null = null
  asks: Ask[] = []
  travel: { name: string; key: number } | null = null
  cid = ''
  ice: RTCIceServer[] = []
  voice = new Voice(this)
  /** Última mensagem recebida ao vivo (não vinda do histórico). */
  fresh: Message | null = null
  private ws!: WebSocket
  private version = 0
  private subs = new Set<() => void>()
  private refs = new Map<string, { ok: (id: string) => void; fail: (e: Error) => void }>()
  private offset = 0
  private bestRtt = Infinity
  private retry = 0
  private timer = 0
  private dead = false

  constructor(id: string) { this.id = id; this.connect() }
  private connect() {
    this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${this.id}`)
    this.ws.onmessage = e => this.receive(JSON.parse(e.data))
    this.ws.onclose = e => {
      if (this.dead) return
      if (e.code === 4001) { this.status = 'closed'; this.closedReason = e.reason; return this.emit() }
      this.status = 'lost'
      this.timer = window.setTimeout(() => this.connect(), Math.min(15_000, 500 * 2 ** this.retry++))
      this.emit()
    }
  }
  destroy() { this.dead = true; this.voice.destroy(); clearTimeout(this.timer); this.ws.close() }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  snapshot = () => this.version
  touch() { this.emit() }
  private emit() { this.version++; this.subs.forEach(f => f()) }

  private receive(m: any) {
    switch (m.t) {
      case 'hello':
        this.cid = m.cid; this.ice = m.ice
        this.me = m.me; this.state = m.state; this.messages = m.messages
        this.docs = new Map(); this.bestRtt = Infinity; this.offset = m.now - Date.now()
        for (let i = 0; i < 4; i++) setTimeout(() => this.op({ op: 'time', sent: performance.now() }), i * 400)
        return
      case 'ready': this.status = 'ready'; this.retry = 0; this.voice.reconnected(); break
      case 'voice': this.voice.sync(m.source, m.listeners); break
      case 'rtc': this.voice.signal(m.from, m.data); return
      case 'cue': this.cue = { ...m.cue, key: performance.now() }; break
      case 'travel': this.travel = { name: m.name, key: performance.now() }; break
      case 'ask': this.asks = [...this.asks, m.ask]; break
      case 'time': {
        const rtt = performance.now() - m.sent
        if (rtt < this.bestRtt) { this.bestRtt = rtt; this.offset = m.now + rtt / 2 - Date.now() }
        return
      }
      case 'docs': {
        const next = new Map(this.docs)
        for (const d of m.put) next.set(d.id, d)
        for (const id of m.del) next.delete(id)
        this.docs = next
        break
      }
      case 'state': this.state = m.state; break
      case 'members': this.members = m.members; break
      case 'message': {
        const i = this.messages.findIndex(x => x.id === m.message.id)
        this.messages = i < 0 ? [...this.messages.slice(-400), m.message] : this.messages.with(i, m.message)
        this.fresh = m.message
        break
      }
      case 'cleared': this.messages = []; break
      case 'created': this.refs.get(m.ref)?.ok(m.id); this.refs.delete(m.ref); return
      case 'show': this.shown = { id: m.id, key: Date.now() }; break
      case 'error': this.refs.get(m.ref)?.fail(new Error(m.message)); this.refs.delete(m.ref); return this.notify(m.message)
      case 'eph':
        if (m.points.length) this.eph.set(m.uid + m.kind, { ...m, at: performance.now() })
        else this.eph.delete(m.uid + m.kind)
        break
    }
    this.emit()
  }
  notify(text: string) { this.toast = { text, key: Date.now() }; this.emit() }
  now() { return Date.now() + this.offset }
  op(o: any) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)) }

  get gm() { return this.me.role === 'mestre' }
  get system() { return getSystem(this.state.system) }
  get<K extends DocKind>(kind: K, id: string | null | undefined): Doc<Kinds[K]> | undefined {
    const d = id ? this.docs.get(id) : undefined
    return d?.kind === kind ? d : undefined
  }
  list<K extends DocKind>(kind: K): Doc<Kinds[K]>[] { return [...this.docs.values()].filter(d => d.kind === kind) }
  create<K extends DocKind>(kind: K, data: Partial<Kinds[K]>): Promise<string> {
    const ref = Math.random().toString(36).slice(2)
    const made = new Promise<string>((ok, fail) => { this.refs.set(ref, { ok, fail }); this.op({ op: 'create', kind, data, ref }) })
    made.catch(() => {}) // a recusa já aparece como aviso na tela
    return made
  }
  update(id: string, patch: Record<string, unknown>) {
    const d = this.docs.get(id)
    if (!d) return
    if (this.status !== 'ready') return this.notify('Sem conexão: a alteração não foi salva.')
    this.docs = new Map(this.docs).set(id, { ...d, data: applyPatch(d.data, patch) })
    this.op({ op: 'update', id, patch })
    this.emit()
  }
  remove(id: string) { this.op({ op: 'delete', id }) }
  patchState(patch: Record<string, unknown>) {
    this.state = applyPatch(this.state, patch)
    this.op({ op: 'state', patch })
    this.emit()
  }
  ownsSheet(s: Sheet) { return this.gm || s.owners.includes(this.me.id) }
  ownsToken(t: Token) {
    const s = this.get('sheet', t.sheetId)
    return this.gm || t.owners.includes(this.me.id) || !!s?.data.owners.includes(this.me.id)
  }
}

export const ConnContext = createContext<TableConn>(null!)
/** Assina a mesa: o componente é redesenhado a cada mudança. */
export function useConn() {
  const c = useContext(ConnContext)
  useSyncExternalStore(c.subscribe, c.snapshot)
  return c
}
