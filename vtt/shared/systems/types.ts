import type { FaceTable } from '../dice.ts'
import type { Json } from '../types.ts'

export interface Bar { label: string; value: number; max: number; color: string }
export interface SymbolDef { key: string; name: string; color: string }

/**
 * Contrato de um sistema de RPG. Para adicionar outro:
 *  1. crie shared/systems/<id>.ts com este formato e registre em index.ts;
 *  2. crie a ficha em client/src/sheets/ e registre em client/src/sheets/index.ts.
 */
export interface RpgSystem {
  id: string
  name: string
  summary: string
  sheetTypes: { id: string; label: string; gmOnly?: boolean }[]
  newSheet(type: string): Json
  /** Barras exibidas sob a peça no mapa. */
  bars(type: string, data: Json): Bar[]
  /** Dados de símbolos; ausente em sistemas só numéricos. */
  symbolDice?: { faces: FaceTable; symbols: SymbolDef[]; defaultKeep: number }
  quickDice: string[]
  /** Grupos de traços que formam um teste. Um teste usa até um traço de cada grupo exclusivo. */
  traits?: { id: string; label: string; die: string; slot: string; items: Record<string, string> }[]
  /** Sucessos perdidos pelo estado do personagem; com `escolha`, o jogador decide o símbolo e nada é descontado sozinho. */
  penalty?(data: Json): { perde: number; escolha: boolean }
}
