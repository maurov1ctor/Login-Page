import type { Roll, RolledDie } from './types.ts'

/** Devolve um inteiro em [1, lados]. O servidor injeta um gerador criptográfico. */
export type Rng = (sides: number) => number
export type FaceTable = Record<string, string[]>
export interface PoolPart { die: string; count: number }

const MAX_DICE = 100

/**
 * Fórmulas numéricas: 2d20kh1 + 5 - 1d4
 * kh/kl = manter maiores/menores.
 */
export function rollFormula(input: string, rng: Rng, label = ''): Roll {
  const src = input.replace(/\s+/g, '').toLowerCase()
  if (!src || src.length > 120) throw new Error('Fórmula vazia ou longa demais.')
  const re = /([+-]?)(?:(\d*)d(\d+|%)(?:(kh|kl)(\d+))?|(\d+))/y
  const dice: RolledDie[] = []
  let total = 0
  let pos = 0
  while (pos < src.length) {
    re.lastIndex = pos
    const m = re.exec(src)
    if (!m || (pos > 0 && !m[1])) throw new Error(`Não entendi a fórmula "${input}". Exemplo: 2d6+3`)
    pos = re.lastIndex
    const sign = m[1] === '-' ? -1 : 1
    if (m[6] !== undefined) {
      total += sign * Number(m[6])
      continue
    }
    const count = m[2] ? Number(m[2]) : 1
    const sides = m[3] === '%' ? 100 : Number(m[3])
    if (count < 1 || dice.length + count > MAX_DICE) throw new Error(`Role entre 1 e ${MAX_DICE} dados por vez.`)
    if (sides < 2 || sides > 1000) throw new Error('Os dados precisam ter de 2 a 1000 lados.')
    const group: RolledDie[] = Array.from({ length: count }, () => ({ die: `d${sides}`, value: rng(sides) }))
    if (m[4]) {
      const keep = Math.min(count, Number(m[5]))
      const sorted = [...group].sort((a, b) => (m[4] === 'kh' ? b.value - a.value : a.value - b.value))
      sorted.slice(keep).forEach(d => { d.dropped = true })
    }
    total += sign * group.reduce((s, d) => s + (d.dropped ? 0 : d.value), 0)
    dice.push(...group)
  }
  return { mode: 'numeric', label, formula: input.trim(), dice, total }
}

/** Dados de símbolos: cada face é um texto como "SAP" (uma letra por símbolo). */
export function rollPool(pool: PoolPart[], faces: FaceTable, keep: number, rng: Rng, label = '', penalty = 0): Roll {
  const dice: RolledDie[] = []
  const parts = pool.filter(p => p.count > 0)
  for (const { die, count } of parts) {
    const table = faces[die]
    if (!table) throw new Error(`Este sistema não usa ${die}.`)
    if (!Number.isInteger(count) || dice.length + count > MAX_DICE) throw new Error(`Role no máximo ${MAX_DICE} dados por vez.`)
    for (let i = 0; i < count; i++) {
      const value = rng(table.length)
      dice.push({ die, value, face: table[value - 1] })
    }
  }
  if (!dice.length) throw new Error('Escolha pelo menos um dado.')
  const max = Math.max(1, Math.min(dice.length, Math.trunc(keep) || 1))
  return {
    mode: 'symbols', label, dice, penalty, keep: max,
    kept: dice.length <= max ? dice.map((_, i) => i) : [], // sem escolha a fazer
    formula: parts.map(p => `${p.count}${p.die}`).join(' + '),
  }
}

/** "2d6+1d10" → partes de uma parada de dados de símbolos. */
export function parsePool(input: string): PoolPart[] {
  return input.toLowerCase().split('+').map(s => {
    const m = /^\s*(\d*)\s*(d\d+)\s*$/.exec(s)
    if (!m) throw new Error(`Não entendi "${input}". Exemplo: 2d6+1d10`)
    return { die: m[2], count: m[1] ? Number(m[1]) : 1 }
  })
}

export function countSymbols(dice: RolledDie[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const d of dice) for (const c of d.face ?? '') out[c] = (out[c] ?? 0) + 1
  return out
}
