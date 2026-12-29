import type { Settings } from '../types.ts'
import { assimilacao } from './assimilacao.ts'
import { generico } from './generico.ts'
import type { RpgSystem } from './types.ts'

export const SYSTEMS: RpgSystem[] = [assimilacao, generico]
export const getSystem = (id: string): RpgSystem => SYSTEMS.find(s => s.id === id) ?? generico
export const facesFor = (sys: RpgSystem, settings: Settings) => settings.faces ?? sys.symbolDice?.faces ?? {}
