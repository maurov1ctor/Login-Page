import type { PoolPart } from '../dice.ts'
import type { Json, Settings } from '../types.ts'
import { assimilacao } from './assimilacao.ts'
import { generico } from './generico.ts'
import type { RpgSystem } from './types.ts'

export const SYSTEMS: RpgSystem[] = [assimilacao, generico]
export const getSystem = (id: string): RpgSystem => SYSTEMS.find(s => s.id === id) ?? generico
export const facesFor = (sys: RpgSystem, settings: Settings) => settings.faces ?? sys.symbolDice?.faces ?? {}

/** Monta a parada de dados a partir de traços como "instintos.percepcao". */
export function traitPool(sys: RpgSystem, data: Json, traits: string[]): PoolPart[] {
  return traits.flatMap(path => {
    const [g, k] = path.split('.')
    const group = sys.traits?.find(t => t.id === g && Object.hasOwn(t.items, k))
    return group ? [{ die: group.die, count: Math.max(0, Number(data[g]?.[k]) || 0) }] : []
  })
}
export const traitLabel = (sys: RpgSystem, traits: string[]) => traits.map(p => {
  const [g, k] = p.split('.')
  return sys.traits?.find(t => t.id === g)?.items[k]
}).filter(Boolean).join(' + ')
