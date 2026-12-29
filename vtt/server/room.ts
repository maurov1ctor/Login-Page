import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import type { WebSocket } from 'ws'
import { parsePool, rollFormula, rollPool } from '../shared/dice.ts'
import { musicPosition, neighborTrack, parseMusicUrl } from '../shared/music.ts'
import { gather } from '../shared/geometry.ts'
import { applyPatch } from '../shared/patch.ts'
import { facesFor, getSystem } from '../shared/systems/index.ts'
import type { Ask, Cue, Doc, DocKind, Member, Message, Role, Roll, Scene, TableState, Token, Track } from '../shared/types.ts'
import type { User } from './auth.ts'
import { all, get, run } from './db.ts'
import * as rules from './rules.ts'

const rng = (sides: number) => randomInt(1, sides + 1)
const uploadUrl = (v: unknown) => (typeof v === 'string' && /^\/uploads\/[a-f0-9]{32}$/.test(v) ? v : null)
// STUN basta na maioria das redes. Para redes fechadas, informe um TURN em ICE_SERVERS (JSON).
const ICE = JSON.parse(process.env.ICE_SERVERS ?? '[{"urls":"stun:stun.l.google.com:19302"}]')
const HISTORY = 200
const MAX_DOCS = 5000
const KINDS: DocKind[] = ['scene', 'token', 'drawing', 'sheet', 'journal']

export const newInvite = () => randomBytes(6).toString('base64url')

export function blankScene(name: string, order = 0): Scene {
  return {
    name, bg: null, color: '#55595c', width: 2100, height: 1400,
    grid: { type: 'square', size: 70, offX: 0, offY: 0, visible: true },
    cellDist: 1.5, cellUnit: 'm', snap: true, fog: { enabled: false, shapes: [] }, vision: false, walls: [], order,
  }
}
export function blankState(name: string, system: string, invite: string): TableState {
  return {
    name, system, invite, activeSceneId: null, clocks: [],
    combat: { active: false, round: 1, turn: 0, entries: [] },
    music: { tracks: [], currentId: null, playing: false, startedAt: 0, position: 0, loop: 'all' },
    settings: { playersMusic: false, faces: null },
    curtain: { on: false, text: '' },
  }
}

interface Client { cid: string; voice: { live: boolean; fx: string } | null; ws: WebSocket; uid: string; name: string; role: Role; sent: Map<string, number>; tokens: number; refill: number }
class Refused extends Error {}
const refuse = (m: string | null) => { if (m) throw new Refused(m) }
const text = (v: unknown, n: number) => String(v ?? '').slice(0, n)

export class Room implements rules.World {
  id: string
  docs = new Map<string, Doc>()
  state: TableState
  private clients = new Set<Client>()
  private rev = 1

  constructor(id: string) {
    this.id = id
    const saved: TableState = JSON.parse(get<{ state: string }>('SELECT state FROM tables WHERE id = ?', id)!.state)
    this.state = { ...blankState('', '', ''), ...saved } // mesas antigas ganham os campos novos
    for (const r of all<{ id: string; kind: DocKind; data: string }>('SELECT id, kind, data FROM docs WHERE table_id = ?', id))
      this.docs.set(r.id, { id: r.id, kind: r.kind, rev: this.rev++, data: JSON.parse(r.data) })
  }
  get empty() { return this.clients.size === 0 }

  // ---- conexão ----
  join(ws: WebSocket, user: User, role: Role) {
    const c: Client = { cid: randomBytes(8).toString('hex'), voice: null, ws, uid: user.id, name: user.name, role, sent: new Map(), tokens: 60, refill: Date.now() }
    this.clients.add(c)
    ws.on('message', raw => this.receive(c, raw.toString()))
    ws.on('close', () => { this.clients.delete(c); this.presence(); this.voices() })
    const history = all<{ data: string }>('SELECT data FROM messages WHERE table_id = ? ORDER BY ts DESC, rowid DESC LIMIT ?', this.id, HISTORY)
      .reverse().map(r => JSON.parse(r.data) as Message).filter(m => rules.canSeeMessage(m, c))
    this.send(c, { t: 'hello', me: { id: c.uid, name: c.name, role }, cid: c.cid, ice: ICE, now: Date.now(), state: rules.stateFor(this.state, c), messages: history })
    this.syncDocs(c)
    this.send(c, { t: 'ready' })
    this.presence()
    this.voices()
  }
  members(): Member[] {
    const online = new Set([...this.clients].map(c => c.uid))
    return all<{ id: string; name: string; role: Role }>(
      'SELECT u.id, u.name, m.role FROM members m JOIN users u ON u.id = m.user_id WHERE m.table_id = ? ORDER BY m.role DESC, u.name', this.id)
      .map(m => ({ ...m, online: online.has(m.id) }))
  }
  private presence() { this.broadcast({ t: 'members', members: this.members() }) }
  private send(c: Client, msg: unknown) { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)) }
  private voices() {
    const all = [...this.clients], on = all.find(c => c.voice)
    const source = on ? { cid: on.cid, ...on.voice } : null
    const listeners = all.filter(c => c.role === 'jogador').map(c => c.cid)
    for (const c of all) this.send(c, { t: 'voice', source, listeners: c.role === 'mestre' ? listeners : [] })
  }
  private broadcast(msg: unknown, who: (c: Client) => boolean = () => true) {
    const s = JSON.stringify(msg)
    for (const c of this.clients) if (who(c) && c.ws.readyState === 1) c.ws.send(s)
  }
  closeAll(reason: string) { for (const c of this.clients) c.ws.close(4001, reason) }

  /** Envia só a diferença entre o que o cliente já tem e o que ele pode ver agora. */
  private syncDocs(c: Client) {
    const put: Doc[] = []
    const del: string[] = []
    for (const d of this.docs.values()) {
      if (rules.canSee(d, c, this)) {
        if (c.sent.get(d.id) !== d.rev) { put.push(d); c.sent.set(d.id, d.rev) }
      } else if (c.sent.delete(d.id)) del.push(d.id)
    }
    for (const id of c.sent.keys()) if (!this.docs.has(id)) { c.sent.delete(id); del.push(id) }
    if (put.length || del.length) this.send(c, { t: 'docs', put, del })
  }
  private sync() { for (const c of this.clients) this.syncDocs(c) }

  private saveState() {
    run('UPDATE tables SET state = ? WHERE id = ?', JSON.stringify(this.state), this.id)
    for (const c of this.clients) this.send(c, { t: 'state', state: rules.stateFor(this.state, c) })
  }

  // ---- mensagens recebidas ----
  private receive(c: Client, raw: string) {
    const now = Date.now()
    c.tokens = Math.min(60, c.tokens + (now - c.refill) * 0.04) // 40 ações por segundo
    c.refill = now
    if (c.tokens < 1) return
    let m: any
    try { m = JSON.parse(raw) } catch { return }
    c.tokens -= m?.op === 'rtc' ? 0.2 : 1 // abrir uma chamada gera muitas mensagens pequenas
    if (!m || typeof m !== 'object') return
    try {
      this.handle(c, m)
    } catch (e) {
      const known = e instanceof Refused
      if (!known) console.error('[mesa]', m.op, e)
      this.send(c, { t: 'error', message: known ? e.message : 'Não foi possível concluir essa ação.', id: m.id, ref: m.ref })
    }
  }
  private gm(c: Client) { if (c.role !== 'mestre') throw new Refused('Só o mestre pode fazer isso.') }

  private handle(c: Client, m: any) {
    switch (m.op) {
      case 'time': return this.send(c, { t: 'time', sent: m.sent, now: Date.now() })
      case 'create': return this.create(c, m)
      case 'update': return this.update(c, m)
      case 'delete': return this.remove(c, m)
      case 'state': return this.patchState(c, m.patch)
      case 'chat': return this.chat(c, m)
      case 'roll': return this.roll(c, m)
      case 'keep': return this.keep(c, m)
      case 'clearChat':
        this.gm(c)
        run('DELETE FROM messages WHERE table_id = ?', this.id)
        return this.broadcast({ t: 'cleared' })
      case 'music': return this.music(c, m)
      case 'endTurn': return this.endTurn(c)
      case 'show': {
        this.gm(c)
        const d = this.docs.get(m.id)
        if (d?.kind !== 'journal') throw new Refused('Esse item não existe mais.')
        if (!d.data.shared) this.write(d, { ...d.data, shared: true })
        return this.broadcast({ t: 'show', id: d.id })
      }
      case 'eph': { // pings e réguas: não são gravados
        const pts = (Array.isArray(m.points) ? m.points : []).slice(0, 20).map((p: any) => ({ x: Number(p?.x) || 0, y: Number(p?.y) || 0 }))
        const kind = m.kind === 'ping' ? 'ping' : 'ruler'
        // Um mestre preparando outra cena não deve revelar nada na cena dos jogadores.
        return this.broadcast({ t: 'eph', kind, uid: c.uid, name: c.name, points: pts, sceneId: text(m.sceneId, 40) }, o => kind === 'ping' || o !== c)
      }
      case 'travel': return this.travel(c, m)
      case 'voice':
        this.gm(c) // só o mestre transmite; jogadores apenas escutam
        for (const o of this.clients) if (o !== c) o.voice = null
        c.voice = m.on ? { live: !!m.live, fx: text(m.fx, 20) } : null
        return this.voices()
      case 'rtc': {
        if (JSON.stringify(m.data ?? null).length > 20_000) return
        const to = [...this.clients].find(o => o.cid === m.to && (c.voice ? o.role === 'jogador' : c.role === 'jogador' && o.voice))
        return to && this.send(to, { t: 'rtc', from: c.cid, data: m.data })
      }
      case 'voiceNote': {
        this.gm(c)
        const url = uploadUrl(m.url)
        if (!url) throw new Refused('Gravação inválida.')
        return this.post({ uid: c.uid, author: text(m.as, 60).trim() || 'Transmissão', text: '', audio: { url, fx: text(m.fx, 20) } })
      }
      case 'cue': {
        this.gm(c)
        if (!['title', 'speech', 'sfx', 'shake', 'focus'].includes(m.kind)) return
        const cue: Cue = {
          kind: m.kind, text: text(m.text, 400).trim(), name: text(m.name, 60).trim(), img: uploadUrl(m.img), sound: uploadUrl(m.sound) ?? text(m.sound, 20),
          x: Number(m.x) || 0, y: Number(m.y) || 0, sceneId: text(m.sceneId, 40),
        }
        if ((cue.kind === 'title' || cue.kind === 'speech') && !cue.text) throw new Refused('Escreva o texto primeiro.')
        if (cue.kind === 'speech') this.post({ uid: c.uid, author: cue.name || 'Voz', text: cue.text })
        return this.broadcast({ t: 'cue', cue })
      }
      case 'ask': {
        this.gm(c)
        const to = (Array.isArray(m.to) ? m.to : []).map((u: unknown) => text(u, 40))
        const ask: Ask = {
          id: randomUUID(), label: text(m.label, 120).trim() || 'Teste', note: text(m.note, 200).trim(), formula: text(m.formula, 120),
          traits: (Array.isArray(m.traits) ? m.traits : []).slice(0, 4).map((t: unknown) => text(t, 60)),
        }
        const hit = [...this.clients].filter(o => o.role === 'jogador' && (!to.length || to.includes(o.uid)))
        if (!hit.length) throw new Refused('Nenhum jogador conectado para receber o pedido.')
        this.post({ uid: c.uid, author: c.name, system: true, text: `Pediu um teste de ${ask.label} para ${[...new Set(hit.map(o => o.name))].join(', ')}.` })
        for (const o of hit) this.send(o, { t: 'ask', ask })
        return
      }
      case 'invite':
        this.gm(c)
        this.state = { ...this.state, invite: newInvite() }
        run('UPDATE tables SET invite = ? WHERE id = ?', this.state.invite, this.id)
        return this.saveState()
      case 'kick': {
        this.gm(c)
        const uid = text(m.uid, 40)
        if (uid === c.uid) throw new Refused('Você não pode remover a si mesmo.')
        run("DELETE FROM members WHERE table_id = ? AND user_id = ? AND role = 'jogador'", this.id, uid)
        for (const o of this.clients) if (o.uid === uid) o.ws.close(4001, 'Você foi removido desta mesa.')
        return this.presence()
      }
    }
  }

  // ---- documentos ----
  private write(d: Doc, data: any) { this.store(d, data); this.sync() }
  private store(d: Doc, data: any) {
    d.data = data
    d.rev = ++this.rev
    run('INSERT INTO docs VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', d.id, this.id, d.kind, JSON.stringify(data))
  }
  addDoc(kind: DocKind, data: any): Doc {
    const d: Doc = { id: randomUUID(), kind, rev: 0, data }
    this.docs.set(d.id, d)
    this.write(d, data)
    return d
  }
  private create(c: Client, m: any) {
    if (!KINDS.includes(m.kind) || !m.data || typeof m.data !== 'object') throw new Refused('Item inválido.')
    if (this.docs.size >= MAX_DOCS) throw new Refused('Esta mesa chegou ao limite de itens. Apague desenhos ou peças antigas.')
    const kind = m.kind as DocKind
    const data = { ...m.data }
    if (kind === 'drawing' || kind === 'journal') data.by = c.uid
    if (kind === 'sheet') {
      const type = getSystem(this.state.system).sheetTypes.find(t => t.id === data.type)
      if (!type || (type.gmOnly && c.role !== 'mestre')) throw new Refused('Tipo de ficha inválido.')
    }
    refuse(rules.validate(kind, data))
    refuse(rules.denyCreate(kind, data, c, this))
    const d = this.addDoc(kind, data)
    this.send(c, { t: 'created', ref: m.ref, id: d.id })
  }
  private update(c: Client, m: any) {
    const d = this.docs.get(m.id)
    if (!d || !m.patch || typeof m.patch !== 'object') throw new Refused('Esse item não existe mais.')
    const denied = rules.denyUpdate(d, m.patch, c, this)
    if (denied) {
      this.send(c, { t: 'docs', put: rules.canSee(d, c, this) ? [d] : [], del: [] }) // desfaz a prévia no cliente
      throw new Refused(denied)
    }
    const next = applyPatch(d.data, m.patch)
    if (d.kind === 'journal' || d.kind === 'drawing') next.by = d.data.by
    if (d.kind === 'sheet') next.type = d.data.type
    refuse(rules.validate(d.kind, next))
    if (JSON.stringify(next).length > 500_000) throw new Refused('Esse item ficou grande demais.')
    // A peça acompanha nome e retrato da ficha, menos quando o mestre deu outros a ela
    if (d.kind === 'sheet') for (const t of this.docs.values()) {
      if (t.kind !== 'token' || t.data.sheetId !== d.id) continue
      const name = t.data.name === d.data.name ? next.name : t.data.name, img = t.data.img === d.data.img ? next.img : t.data.img
      if (name !== t.data.name || img !== t.data.img) this.store(t, { ...t.data, name, img })
    }
    this.write(d, next)
  }
  private remove(c: Client, m: any) {
    const d = this.docs.get(m.id)
    if (!d) return
    refuse(rules.denyDelete(d, c))
    if (d.kind === 'scene') {
      if (d.id === this.state.activeSceneId) throw new Refused('Esta cena está aberta para os jogadores. Ative outra antes de apagar.')
      for (const o of [...this.docs.values()]) if (o.data.sceneId === d.id) this.drop(o.id)
    }
    this.drop(d.id)
    this.sync()
  }
  private drop(id: string) { this.docs.delete(id); run('DELETE FROM docs WHERE id = ?', id) }

  // ---- estado da mesa ----
  private patchState(c: Client, patch: any) {
    this.gm(c)
    if (!patch || typeof patch !== 'object') return
    const roots = new Set(['name', 'activeSceneId', 'combat', 'clocks', 'settings', 'curtain'])
    if (!Object.keys(patch).every(k => roots.has(k.split('.')[0]))) throw new Refused('Alteração inválida.')
    const next = applyPatch(this.state, patch)
    const n = (v: any) => Number.isFinite(v)
    const ok = typeof next.name === 'string' && next.name.trim().length > 0 && next.name.length <= 80
      && this.docs.get(next.activeSceneId ?? '')?.kind === 'scene'
      && n(next.combat?.round) && n(next.combat.turn) && Array.isArray(next.combat.entries) && next.combat.entries.length <= 200
      && next.combat.entries.every(e => e && typeof e.id === 'string' && typeof e.name === 'string' && n(e.init))
      && Array.isArray(next.clocks) && next.clocks.length <= 50
      && next.clocks.every(k => k && typeof k.id === 'string' && typeof k.name === 'string' && n(k.value) && n(k.max) && k.max >= 1 && k.max <= 50)
      && validFaces(next.settings?.faces)
      && typeof next.curtain?.on === 'boolean' && typeof next.curtain.text === 'string' && next.curtain.text.length <= 200
    if (!ok || JSON.stringify(next).length > 300_000) throw new Refused('Alteração inválida.')
    const sceneChanged = next.activeSceneId !== this.state.activeSceneId
    this.state = next
    this.saveState()
    if (sceneChanged) this.sync()
  }
  /** Abre outra cena para todos e, se pedido, leva as peças dos jogadores ao ponto de chegada. */
  private travel(c: Client, m: any) {
    this.gm(c)
    const target = this.docs.get(m.id) as Doc<Scene> | undefined
    if (target?.kind !== 'scene') throw new Refused('Essa cena não existe mais.')
    const from = this.state.activeSceneId
    if (from === target.id && !m.bring) return
    if (m.bring) {
      const tokens = ([...this.docs.values()] as Doc<Token>[]).filter(d => d.kind === 'token')
      const sheetOf = (t: Token) => (t.sheetId ? this.docs.get(t.sheetId) : undefined)
      const party = tokens.filter(d => d.data.sceneId === from && (d.data.owners.length > 0 || sheetOf(d.data)?.data.owners.length > 0))
      // Quem já tem peça na cena de destino reaproveita a de lá, para não duplicar
      const moving = party.map(d => (from !== target.id && d.data.sheetId && tokens.find(o => o.data.sceneId === target.id && o.data.sheetId === d.data.sheetId)) || d)
      const spots = gather(moving.map(d => d.data.size), target.data)
      moving.forEach((d, i) => this.store(d, { ...d.data, sceneId: target.id, ...spots[i], vision: d.data.vision || (target.data.vision ? 12 : 0) }))
    }
    this.state = { ...this.state, activeSceneId: target.id }
    this.broadcast({ t: 'travel', name: target.data.name })
    this.saveState()
    this.sync()
  }
  private endTurn(c: Client) {
    const { combat } = this.state
    const cur = combat.entries[combat.turn]
    const token = cur?.tokenId ? this.docs.get(cur.tokenId) : undefined
    if (c.role !== 'mestre' && !(token?.kind === 'token' && rules.ownsToken(c, token.data, this))) throw new Refused('Ainda não é o seu turno.')
    if (!combat.active || !combat.entries.length) return
    const last = combat.turn >= combat.entries.length - 1
    this.state = { ...this.state, combat: { ...combat, turn: last ? 0 : combat.turn + 1, round: combat.round + (last ? 1 : 0) } }
    this.saveState()
  }

  // ---- chat e dados ----
  private post(msg: Omit<Message, 'id' | 'ts'>) {
    const m: Message = { ...msg, id: randomUUID(), ts: Date.now() }
    run('INSERT INTO messages VALUES (?,?,?,?)', m.id, this.id, m.ts, JSON.stringify(m))
    this.broadcast({ t: 'message', message: m }, o => rules.canSeeMessage(m, o))
  }
  private author(c: Client, m: any) { return text(m.as, 60).trim() || c.name }

  private chat(c: Client, m: any) {
    const body = text(m.text, 4000).trim()
    if (!body) return
    const cmd = /^\/(\S+)\s*([\s\S]*)$/.exec(body)
    if (!cmd) return this.post({ uid: c.uid, author: this.author(c, m), text: body })
    const [, name, arg] = cmd
    switch (name.toLowerCase()) {
      case 'r': case 'rolar': return this.roll(c, { formula: arg, as: m.as })
      case 'rm': case 'secreto': return this.roll(c, { formula: arg, secret: true, as: m.as })
      case 's': case 'sussurrar': {
        const who = this.members().filter(o => o.id !== c.uid && arg.toLowerCase().startsWith(o.name.toLowerCase()))
          .sort((a, b) => b.name.length - a.name.length)[0]
        const msg = who && arg.slice(who.name.length).trim()
        if (!msg) throw new Refused('Use /s nome da pessoa mensagem.')
        return this.post({ uid: c.uid, author: c.name, to: who.id, text: msg })
      }
      case 'tocar': return arg ? this.music(c, { action: 'add', url: arg, play: true }) : this.music(c, { action: 'play' })
      case 'fila': return this.music(c, { action: 'add', url: arg })
      case 'pausar': return this.music(c, { action: 'pause' })
      case 'pular': return this.music(c, { action: 'next' })
      default: throw new Refused(`Não conheço o comando /${name}. Use /r, /rm, /s, /tocar, /fila, /pausar ou /pular.`)
    }
  }
  private roll(c: Client, m: any) {
    const sys = getSystem(this.state.system)
    let roll: Roll
    const label = text(m.label, 120)
    try {
      if (m.pool || (sys.symbolDice && m.formula && !/^[\s\d+-]*$/.test(m.formula) && !m.numeric && isPool(m.formula, facesFor(sys, this.state.settings)))) {
        const pool = Array.isArray(m.pool) ? m.pool.slice(0, 20).map((p: any) => ({ die: text(p?.die, 6), count: Number(p?.count) || 0 })) : parsePool(m.formula)
        roll = rollPool(pool, facesFor(sys, this.state.settings), Number(m.keep) || sys.symbolDice!.defaultKeep, rng, label, Math.max(0, Math.min(5, Number(m.penalty) || 0)))
        if (roll.penalty && m.penaltyCancel) roll.penaltyCancel = Math.min(5, Math.max(1, Math.trunc(Number(m.penaltyCancel)) || 1))
      } else roll = rollFormula(text(m.formula, 200), rng, label)
    } catch (e) { throw new Refused((e as Error).message) }
    this.post({ uid: c.uid, author: this.author(c, m), text: '', roll, secret: !!m.secret })
  }
  /** Em dados de símbolos, quem rolou escolhe quais dados manter. */
  private keep(c: Client, m: any) {
    const row = get<{ data: string }>('SELECT data FROM messages WHERE id = ? AND table_id = ?', text(m.id, 40), this.id)
    const msg = row && (JSON.parse(row.data) as Message)
    if (!msg?.roll || msg.roll.mode !== 'symbols') return
    if (msg.uid !== c.uid && c.role !== 'mestre') throw new Refused('Só quem rolou escolhe os dados.')
    const keep = Math.max(1, Math.min(msg.roll.dice.length, Math.trunc(Number(m.keep)) || msg.roll.keep!))
    const kept = [...new Set((Array.isArray(m.kept) ? m.kept : []).filter((i: any) => Number.isInteger(i) && i >= 0 && i < msg.roll!.dice.length))] as number[]
    msg.roll.keep = keep
    msg.roll.kept = kept.slice(-keep)
    run('UPDATE messages SET data = ? WHERE id = ?', JSON.stringify(msg), msg.id)
    this.broadcast({ t: 'message', message: msg }, o => rules.canSeeMessage(msg, o))
  }

  // ---- música ----
  private music(c: Client, m: any) {
    if (c.role !== 'mestre' && !this.state.settings.playersMusic) throw new Refused('O mestre não liberou a música para jogadores.')
    const now = Date.now()
    let s = { ...this.state.music }
    const start = (id: string | null) => { s = { ...s, currentId: id, playing: !!id, startedAt: now, position: 0 } }
    switch (m.action) {
      case 'add': {
        const parsed = parseMusicUrl(text(m.url, 1000))
        if (!parsed) throw new Refused('Não reconheci esse link. Cole um link do YouTube, do Spotify ou de um arquivo de áudio.')
        if (s.tracks.length >= 200) throw new Refused('A fila está cheia. Remova alguma faixa.')
        const names = { youtube: 'Vídeo do YouTube', 'youtube-list': 'Playlist do YouTube', spotify: 'Spotify', audio: 'Áudio' }
        const track: Track = { id: randomUUID(), ...parsed, title: text(m.title, 120) || names[parsed.provider], by: c.name }
        s.tracks = [...s.tracks, track]
        if (m.play || !s.currentId) start(track.id)
        if (!m.title) void this.fetchTitle(track)
        break
      }
      case 'remove':
        if (s.currentId === m.id) start(null)
        s.tracks = s.tracks.filter(t => t.id !== m.id)
        break
      case 'play':
        if (m.id && m.id !== s.currentId) { if (s.tracks.some(t => t.id === m.id)) start(m.id) }
        else if (!s.currentId) start(neighborTrack(s, 1))
        else if (!s.playing) s = { ...s, playing: true, startedAt: now - s.position * 1000 }
        break
      case 'pause': s = { ...s, position: musicPosition(s, now), playing: false }; break
      case 'seek': {
        const p = Math.max(0, Math.min(86_400, Number(m.position) || 0))
        s = { ...s, position: p, startedAt: now - p * 1000 }
        break
      }
      case 'next': start(neighborTrack(s, 1)); break
      case 'prev': start(neighborTrack(s, -1) ?? s.currentId); break
      case 'ended': // vários clientes avisam; só o primeiro aviso da faixa vale
        if (m.id !== s.currentId || !s.playing || now - s.startedAt < 3000) return
        start(s.loop === 'one' ? s.currentId : neighborTrack(s, 1))
        break
      case 'loop': s.loop = ['off', 'one', 'all'].includes(m.loop) ? m.loop : 'off'; break
      default: return
    }
    this.state = { ...this.state, music: s }
    this.saveState()
  }
  private async fetchTitle(track: Track) {
    // Hosts fixos: o link do usuário nunca vira o destino da requisição.
    const url = track.provider === 'youtube' ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${track.ref}`)}`
      : track.provider === 'spotify' ? `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${track.ref}`)}`
      : null
    let title = track.provider === 'audio' && track.ref.startsWith('http') ? decodeURIComponent(new URL(track.ref).pathname.split('/').pop()!) : ''
    if (url) try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000) })
      if (r.ok) title = String(((await r.json()) as any).title ?? '')
    } catch { /* sem título: a faixa toca do mesmo jeito */ }
    if (!title || this.empty) return // sala já descarregada: não sobrescrever o banco
    const tracks = this.state.music.tracks.map(t => (t.id === track.id ? { ...t, title: title.slice(0, 120) } : t))
    this.state = { ...this.state, music: { ...this.state.music, tracks } }
    this.saveState()
  }
}

function isPool(formula: string, faces: Record<string, string[]>) {
  try { return parsePool(formula).every(p => faces[p.die]) } catch { return false }
}
function validFaces(f: any) {
  return f === null || f === undefined || (typeof f === 'object' && Object.entries(f).every(([die, list]) =>
    /^d\d{1,3}$/.test(die) && Array.isArray(list) && list.length === Number(die.slice(1)) && list.every(x => typeof x === 'string' && /^[A-Z]{0,8}$/.test(x))))
}
