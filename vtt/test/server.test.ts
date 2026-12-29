import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'

const PORT = 4100 + (process.pid % 800)
const URL_ = `http://localhost:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'mesa-'))
let proc: ReturnType<typeof spawn>

before(async () => {
  proc = spawn('node', ['server/index.ts'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir }, stdio: ['ignore', 'ignore', 'inherit'] })
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${URL_}/healthz`)).ok) return } catch { /* subindo */ }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('servidor não subiu')
})
after(() => { proc.kill(); rmSync(dir, { recursive: true, force: true }) })

async function call(method: string, path: string, cookie = '', body?: any) {
  const raw = body instanceof Uint8Array
  const r = await fetch(URL_ + path, { method, headers: { cookie, ...(method !== 'GET' && { 'x-mesa': '1' }) }, body: raw ? body as any : body && JSON.stringify(body) })
  return { status: r.status, body: await r.json().catch(() => null) as any, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
}
const user = (login: string, kind: string) => call('POST', '/api/register', '', { name: login, login, password: 'senha-forte', kind })

class Conn {
  ws: WebSocket
  docs = new Map<string, any>(); msgs: any[] = []; state: any; me: any; closed = 0
  private waiters: (() => void)[] = []
  constructor(table: string, cookie: string) {
    this.ws = new WebSocket(`ws://localhost:${PORT}/ws/${table}`, { headers: { cookie } })
    this.ws.on('close', c => { this.closed = c; this.wake() })
    this.ws.on('message', raw => {
      const m = JSON.parse(raw.toString())
      this.msgs.push(m)
      if (m.state) this.state = m.state
      if (m.me) this.me = m.me
      if (m.t === 'docs') { m.put.forEach((d: any) => this.docs.set(d.id, d)); m.del.forEach((id: string) => this.docs.delete(id)) }
      this.wake()
    })
  }
  private wake() { this.waiters.splice(0).forEach(f => f()) }
  op(o: any) { this.ws.send(JSON.stringify(o)) }
  async until<T>(f: () => T, what: string): Promise<NonNullable<T>> {
    const end = Date.now() + 3000
    for (;;) {
      const v = f()
      if (v) return v as NonNullable<T>
      if (Date.now() > end) throw new Error(`tempo esgotado: ${what}`)
      await Promise.race([new Promise<void>(r => this.waiters.push(r)), new Promise(r => setTimeout(r, 200))])
    }
  }
  /** Garante que tudo enviado antes já foi processado. */
  async flush() { const sent = Math.random(); this.op({ op: 'time', sent }); await this.until(() => this.msgs.some(m => m.t === 'time' && m.sent === sent), 'flush') }
  async create(kind: string, data: any) { const ref = String(Math.random()); this.op({ op: 'create', kind, data, ref }); return (await this.until(() => this.msgs.find(m => m.ref === ref), `criar ${kind}`)).id as string }
  async refused(o: any) { const n = this.msgs.filter(m => m.t === 'error').length; this.op(o); await this.until(() => this.msgs.filter(m => m.t === 'error').length > n, `recusa de ${JSON.stringify(o)}`) }
}
const token = (sceneId: string, x: number, more = {}) => ({ sceneId, name: 'T', img: null, color: '#aabbcc', x, y: 105, size: 1, rotation: 0, hidden: false, sheetId: null, owners: [], vision: 0, status: [], ...more })

test('mesa completa: mestre e jogador', async () => {
  const gmC = (await user('mestra', 'mestre')).cookie, plC = (await user('ana', 'jogador')).cookie, outC = (await user('bia', 'jogador')).cookie
  assert.equal((await user('ana', 'jogador')).status, 409)
  assert.equal((await call('POST', '/api/login', '', { login: 'ana', password: 'errada-1' })).status, 401)
  assert.equal((await call('POST', '/api/tables', plC, { name: 'x', system: 'assimilacao' })).status, 403, 'jogador não cria mesa')
  assert.equal((await fetch(`${URL_}/api/logout`, { method: 'POST', headers: { cookie: gmC } })).status, 403, 'exige cabeçalho próprio')
  const id = (await call('POST', '/api/tables', gmC, { name: 'Colapso', system: 'assimilacao' })).body.id

  const gm = new Conn(id, gmC)
  await gm.until(() => gm.msgs.some(m => m.t === 'ready'), 'mestre entrou')
  assert.equal((await call('POST', '/api/join', plC, { code: 'errado' })).status, 404)
  assert.equal((await call('POST', '/api/join', plC, { code: `${URL_}/convite/${gm.state.invite}` })).body.id, id)
  const pl = new Conn(id, plC)
  await pl.until(() => pl.msgs.some(m => m.t === 'ready'), 'jogador entrou')
  assert.equal(pl.me.role, 'jogador')
  assert.equal(pl.state.invite, null, 'jogador não recebe o convite')
  const out = new Conn(id, outC)
  await out.until(() => out.closed, 'intruso barrado')
  assert.equal(out.closed, 4001)
  assert.equal(out.msgs.length, 0)

  // Peças ocultas, névoa e visão
  const scene = gm.state.activeSceneId
  const enemy = await gm.create('token', token(scene, 315, { hidden: true }))
  await pl.flush()
  assert.ok(!pl.docs.has(enemy), 'peça oculta não chega ao jogador')
  gm.op({ op: 'update', id: enemy, patch: { hidden: false } })
  await pl.until(() => pl.docs.has(enemy), 'peça revelada')
  gm.op({ op: 'update', id: scene, patch: { 'fog.enabled': true } })
  await pl.until(() => !pl.docs.has(enemy), 'névoa esconde')
  gm.op({ op: 'update', id: scene, patch: { 'fog.enabled': false, vision: true, walls: [{ a: { x: 210, y: 0 }, b: { x: 210, y: 700 }, door: true, open: false }] } })
  const sheet = await pl.create('sheet', { type: 'infectado', name: 'Lia', img: null, owners: [pl.me.id], shared: false, data: { instintos: { potencia: 1 } } })
  const mine = await pl.create('token', token(scene, 105, { sheetId: sheet }))
  await pl.refused({ op: 'update', id: mine, patch: { vision: 50 } })
  gm.op({ op: 'update', id: mine, patch: { vision: 10 } })
  await gm.flush(); await pl.flush()
  assert.ok(!pl.docs.has(enemy), 'porta fechada bloqueia a visão')
  await pl.refused({ op: 'update', id: mine, patch: { x: 315 } })
  gm.op({ op: 'update', id: scene, patch: { walls: [{ a: { x: 210, y: 0 }, b: { x: 210, y: 700 }, door: true, open: true }] } })
  await pl.until(() => pl.docs.has(enemy), 'porta aberta revela')
  pl.op({ op: 'update', id: mine, patch: { x: 175 } })
  await gm.until(() => gm.docs.get(mine)?.data.x === 175, 'movimento chega ao mestre')

  // Permissões
  await pl.refused({ op: 'update', id: enemy, patch: { x: 1 } })
  await pl.refused({ op: 'delete', id: enemy })
  await pl.refused({ op: 'update', id: sheet, patch: { owners: [] } })
  await pl.refused({ op: 'update', id: sheet, patch: { 'data.__proto__.x': 1 } })
  await pl.refused({ op: 'state', patch: { name: 'hack' } })
  await pl.refused({ op: 'create', kind: 'sheet', data: { type: 'ameaca', name: 'x', img: null, owners: [pl.me.id], shared: false, data: {} } })
  await pl.refused({ op: 'music', action: 'add', url: 'https://youtu.be/dQw4w9WgXcQ' })
  pl.op({ op: 'update', id: sheet, patch: { 'data.instintos.potencia': 3 } })
  await gm.until(() => gm.docs.get(sheet)?.data.data.instintos.potencia === 3, 'ficha sincroniza')
  const secretSheet = await gm.create('sheet', { type: 'ameaca', name: 'Fera', img: null, owners: [], shared: false, data: {} })
  const note = await pl.create('journal', { title: 'Meu diário', body: 'segredo', img: null, shared: false })
  const hand = await gm.create('journal', { title: 'Mapa rasgado', body: 'x', img: null, shared: false })
  await pl.flush(); await gm.flush()
  assert.ok(!pl.docs.has(secretSheet) && !pl.docs.has(hand) && !gm.docs.has(note))
  gm.op({ op: 'show', id: hand })
  await pl.until(() => pl.docs.has(hand) && pl.msgs.some(m => m.t === 'show'), 'documento mostrado')

  // Dados: a rolagem secreta não vaza
  pl.op({ op: 'roll', pool: [{ die: 'd6', count: 2 }, { die: 'd10', count: 1 }], keep: 1, label: 'Percepção' })
  const roll = await gm.until(() => gm.msgs.find(m => m.message?.roll)?.message, 'rolagem')
  assert.equal(roll.roll.dice.length, 3)
  pl.op({ op: 'keep', id: roll.id, kept: [0, 2, 99] })
  await gm.until(() => gm.msgs.some(m => m.message?.id === roll.id && m.message.roll.kept.join() === '2'), 'dado mantido')
  gm.op({ op: 'chat', text: '/rm 1d20' })
  gm.op({ op: 'chat', text: '/s ana corre' })
  await pl.until(() => pl.msgs.some(m => m.message?.text === 'corre'), 'sussurro')
  assert.ok(!pl.msgs.some(m => m.message?.secret))
  gm.op({ op: 'chat', text: '/r 2d6+1d10' })
  await pl.until(() => pl.msgs.some(m => m.message?.uid === gm.me.id && m.message.roll?.mode === 'symbols'), '/r usa os símbolos')

  // Iniciativa oculta e música
  gm.op({ op: 'state', patch: { combat: { active: true, round: 1, turn: 0, entries: [{ id: 'a', name: 'Emboscada', tokenId: null, init: 9, hidden: true }, { id: 'b', name: 'Lia', tokenId: mine, init: 5, hidden: false }] } } })
  await pl.until(() => pl.state.combat.active, 'combate')
  assert.deepEqual([pl.state.combat.entries.length, pl.state.combat.turn], [1, -1])
  await pl.refused({ op: 'endTurn' })
  gm.op({ op: 'music', action: 'add', url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Tema' })
  await pl.until(() => pl.state.music.playing && pl.state.music.tracks[0].ref === 'dQw4w9WgXcQ', 'música toca para todos')

  // Arquivos
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])
  const asset = (await call('POST', `/api/tables/${id}/assets?name=a.png`, gmC, png)).body.asset
  assert.equal((await call('POST', `/api/tables/${id}/assets?name=a.png`, gmC, new TextEncoder().encode('<svg onload=x>'))).status, 415)
  const see = (c: string) => fetch(`${URL_}/uploads/${asset.id}`, { headers: { cookie: c } }).then(r => r.status)
  assert.deepEqual([await see(plC), await see(outC), await see('')], [200, 404, 404])
  assert.equal((await call('GET', `/api/tables/${id}/assets`, plC)).body.assets.length, 0)

  gm.op({ op: 'kick', uid: pl.me.id })
  await pl.until(() => pl.closed === 4001, 'removido')
  gm.ws.close()
})

test('direção de cena e voz', async () => {
  const gmC = (await user('dire', 'mestre')).cookie, plC = (await user('caio', 'jogador')).cookie
  const id = (await call('POST', '/api/tables', gmC, { name: 'Palco', system: 'assimilacao' })).body.id
  const gm = new Conn(id, gmC)
  await gm.until(() => gm.msgs.some(m => m.t === 'ready'), 'mestre')
  await gm.refused({ op: 'ask', label: 'x', traits: [] }) // ninguém para responder
  await call('POST', '/api/join', plC, { code: gm.state.invite })
  const pl = new Conn(id, plC)
  await pl.until(() => pl.msgs.some(m => m.t === 'ready'), 'jogador')
  for (const op of [{ op: 'cue', kind: 'title', text: 'oi' }, { op: 'ask', label: 'x' }, { op: 'voiceNote', url: '/uploads/' + 'a'.repeat(32) }, { op: 'state', patch: { 'curtain.on': true } }]) await pl.refused(op)
  gm.op({ op: 'cue', kind: 'speech', name: 'Velho', text: 'Corram.', img: 'https://evil/x.png' })
  const cue = (await pl.until(() => pl.msgs.find(m => m.t === 'cue'), 'fala')).cue
  assert.equal(cue.img, null, 'só imagens da mesa')
  gm.op({ op: 'ask', to: [pl.me.id], label: 'Reação', traits: ['instintos.reacao'] })
  assert.deepEqual((await pl.until(() => pl.msgs.find(m => m.t === 'ask'), 'pedido')).ask.traits, ['instintos.reacao'])
  gm.op({ op: 'state', patch: { curtain: { on: true, text: 'Intervalo' } } })
  await pl.until(() => pl.state.curtain?.on, 'cortina')
  // Troca de cena leva o grupo e não traz as ameaças
  const first = gm.state.activeSceneId, sc = gm.docs.get(first).data
  const sh = await pl.create('sheet', { type: 'infectado', name: 'Noa', img: null, owners: [pl.me.id], shared: false, data: {} })
  const hero = await pl.create('token', token(first, 105, { sheetId: sh })), foe = await gm.create('token', token(first, 385))
  await gm.until(() => gm.docs.get(hero), 'peça')
  gm.op({ op: 'update', id: hero, patch: { name: 'Noa' } })
  await pl.until(() => pl.docs.get(hero)?.data.name === 'Noa', 'nome igual ao da ficha')
  pl.op({ op: 'update', id: sh, patch: { name: 'Noa Lima' } })
  await gm.until(() => gm.docs.get(hero).data.name === 'Noa Lima', 'peça acompanha a ficha')
  const next = await gm.create('scene', { ...sc, name: 'Metrô', order: Date.now() / 1000, vision: true, spawn: { x: 735, y: 735 } })
  await pl.refused({ op: 'travel', id: next, bring: true })
  gm.op({ op: 'travel', id: next, bring: true })
  await pl.until(() => pl.state.activeSceneId === next && pl.docs.get(hero)?.data.sceneId === next, 'grupo chegou')
  assert.deepEqual([pl.docs.get(hero).data.x, pl.docs.get(hero).data.y], [735, 735])
  assert.equal(pl.docs.get(hero).data.vision, 12)
  assert.ok(!pl.docs.has(foe) && !pl.docs.has(first))
  // Voz de mão única: o mestre transmite, o jogador só responde à ligação
  const cid = (c: Conn) => c.msgs.find(m => m.t === 'hello').cid
  await pl.refused({ op: 'voice', on: true, live: true, fx: 'radio' })
  pl.op({ op: 'rtc', to: cid(gm), data: 'cedo' })
  gm.op({ op: 'voice', on: true, live: true, fx: 'radio' })
  assert.deepEqual((await pl.until(() => pl.msgs.find(m => m.t === 'voice' && m.source), 'no ar')).source, { cid: cid(gm), live: true, fx: 'radio' })
  assert.ok(gm.msgs.some(m => m.t === 'voice' && m.listeners.includes(cid(pl))))
  assert.ok(pl.msgs.filter(m => m.t === 'voice').every(m => !m.listeners.length))
  gm.op({ op: 'rtc', to: cid(pl), data: 'oferta' })
  await pl.until(() => pl.msgs.some(m => m.t === 'rtc' && m.data === 'oferta'), 'oferta')
  pl.op({ op: 'rtc', to: cid(gm), data: 'resposta' })
  await gm.until(() => gm.msgs.some(m => m.t === 'rtc'), 'resposta')
  assert.deepEqual(gm.msgs.filter(m => m.t === 'rtc').map(m => m.data), ['resposta'])
  pl.ws.close()
  await gm.until(() => gm.msgs.findLast(m => m.t === 'voice').listeners.length === 0, 'saiu')
  gm.ws.close()
})
