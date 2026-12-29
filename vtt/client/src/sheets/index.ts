import type { ComponentType } from 'react'
import type { Doc, Sheet } from '../../../shared/types.ts'
import { AssimilacaoSheet } from './Assimilacao.tsx'
import { GenericSheet } from './Generic.tsx'

export interface SheetProps { doc: Doc<Sheet>; edit: boolean; set: (path: string, value: unknown) => void }
/** Ficha de cada sistema, por id. */
export const SHEETS: Record<string, ComponentType<SheetProps>> = { assimilacao: AssimilacaoSheet, generico: GenericSheet }
