import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countSymbols, parsePool, rollFormula, rollPool } from '../shared/dice.ts'
import { canSeePoint, cells, fogReveals, gather, pathBlocked, snapCenter, visionPolygon } from '../shared/geometry.ts'
import { musicPosition, neighborTrack, parseMusicUrl } from '../shared/music.ts'
import { assimilacao, saude } from '../shared/systems/assimilacao.ts'

const seq = (...v: number[]) => () => v.shift()!

test('fórmulas numéricas', () => {
  assert.equal(rollFormula('2d6+3', seq(4, 5)).total, 12)
  assert.equal(rollFormula('2d20kh1 + 5 - 1d4', seq(3, 17, 2)).total, 20)
  assert.equal(rollFormula('2d20kl1', seq(3, 17)).total, 3)
  for (const bad of ['', 'abc', '2d6 3d', '999d6', '1d1', '2d6++3', '1d6(2)']) assert.throws(() => rollFormula(bad, () => 1), bad)
})
test('dados de símbolos', () => {
  const r = rollPool(parsePool('2d6+1d12'), assimilacao.symbolDice!.faces, 1, seq(1, 6, 12), 'x', 1)
  assert.deepEqual(r.dice.map(d => d.face), ['', 'S', 'PP'])
  assert.deepEqual(countSymbols(r.dice), { S: 1, P: 2 })
  assert.throws(() => rollPool([{ die: 'd8', count: 1 }], assimilacao.symbolDice!.faces, 1, () => 1))
  for (const [die, f] of Object.entries(assimilacao.symbolDice!.faces)) assert.equal(f.length, Number(die.slice(1)))
})
test('saúde: seis níveis de 1 + Potência + Resolução', () => {
  const d = (dano: number) => saude({ instintos: { potencia: 2, resolucao: 1 }, dano })
  assert.deepEqual([d(0).nivel, d(3).nivel, d(4).nivel, d(24).nivel], [6, 6, 5, 0])
  assert.deepEqual([4, 8, 12, 16, 20].map(n => [d(n).penalidade, d(n).anula]), [[0, 0], [1, 1], [1, 1], [2, 1], [2, 2]])
})
test('faces somam os símbolos que o livro informa', () => {
  const soma = (die: string) => countSymbols(assimilacao.symbolDice!.faces[die].map(face => ({ die, value: 1, face })))
  assert.deepEqual(soma('d6'), { P: 3, A: 1, S: 1 })
  assert.deepEqual(soma('d10'), { P: 5, A: 3, S: 7 })
  assert.deepEqual(soma('d12'), { P: 8, A: 5, S: 8 })
})
test('links de música', () => {
  const p = (u: string) => { const r = parseMusicUrl(u); return r && `${r.provider}:${r.ref}` }
  assert.equal(p('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDabc'), 'youtube:dQw4w9WgXcQ')
  assert.equal(p('youtu.be/dQw4w9WgXcQ?si=x'), 'youtube:dQw4w9WgXcQ')
  assert.equal(p('https://music.youtube.com/watch?v=dQw4w9WgXcQ'), 'youtube:dQw4w9WgXcQ')
  assert.equal(p('https://www.youtube.com/playlist?list=PL1234567890ab'), 'youtube-list:PL1234567890ab')
  assert.equal(p('https://open.spotify.com/intl-pt/track/4uLU6hMCjMI75M1A2tKUQC?si=1'), 'spotify:track/4uLU6hMCjMI75M1A2tKUQC')
  assert.equal(p('https://site.com/a/tema.mp3'), 'audio:https://site.com/a/tema.mp3')
  for (const bad of ['javascript:alert(1)', 'https://evil.com/watch?v=dQw4w9WgXcQ', 'http://site.com/a.mp3', 'oi']) assert.equal(p(bad), null, bad)
})
test('fila e posição', () => {
  const m = { tracks: [{ id: 'a' }, { id: 'b' }], currentId: 'b', playing: true, startedAt: 1000, position: 0, loop: 'off' } as any
  assert.equal(musicPosition(m, 6000), 5)
  assert.equal(neighborTrack(m, 1), null)
  assert.equal(neighborTrack({ ...m, loop: 'all' }, 1), 'a')
})
const grid = { type: 'square', size: 70, offX: 0, offY: 0, visible: true } as const
test('grade', () => {
  assert.deepEqual(snapCenter({ x: 80, y: 10 }, 1, { grid }), { x: 105, y: 35 })
  assert.deepEqual(snapCenter({ x: 80, y: 60 }, 2, { grid }), { x: 70, y: 70 })
  assert.equal(cells({ x: 35, y: 35 }, { x: 245, y: 105 }, { grid }), 3)
  const hex = { grid: { ...grid, type: 'hex' as const } }
  const s = snapCenter({ x: 200, y: 150 }, 1, hex)
  const again = snapCenter(s, 1, hex)
  assert.ok(Math.hypot(s.x - again.x, s.y - again.y) < 1e-6)
})
test('paredes, portas e névoa', () => {
  const w = { a: { x: 50, y: 0 }, b: { x: 50, y: 100 } }
  const [A, B] = [{ x: 0, y: 50 }, { x: 100, y: 50 }]
  assert.ok(pathBlocked(A, B, [w]))
  assert.ok(pathBlocked(A, { x: 50, y: 50 }, [w]), 'não pode parar em cima da parede')
  assert.ok(pathBlocked({ x: 0, y: 100 }, { x: 100, y: 100 }, [w]), 'não vaza pelo canto')
  assert.ok(!pathBlocked(A, B, [{ ...w, door: true, open: true }]))
  assert.ok(!canSeePoint(A, B, 500, [w]))
  assert.ok(Math.max(...visionPolygon(A, 500, [w]).filter(p => Math.abs(p.y - 50) < 5 && p.x > 0).map(p => p.x)) <= 50.01)
  const fog = { enabled: true, shapes: [{ mode: 'reveal', x: 0, y: 0, w: 100, h: 100 }, { mode: 'hide', x: 0, y: 0, w: 20, h: 20 }] } as any
  assert.deepEqual([fogReveals({ x: 50, y: 50 }, fog), fogReveals({ x: 10, y: 10 }, fog), fogReveals({ x: 200, y: 1 }, fog)], [true, false, false])
})
test('chegada do grupo: sem sobrepor, sem atravessar parede, dentro do mapa', () => {
  const s = { grid, width: 700, height: 700, snap: true, spawn: { x: 105, y: 105 }, walls: [{ a: { x: 210, y: 0 }, b: { x: 210, y: 700 } }] }
  const ps = gather([1, 1, 1, 2, 1, 1], s)
  assert.deepEqual(ps[0], s.spawn)
  assert.equal(new Set(ps.map(p => `${p.x},${p.y}`)).size, 6)
  assert.ok(ps.every(p => p.x > 0 && p.x < 210 && p.y > 0))
})
