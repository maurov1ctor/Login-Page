import type { RpgSystem } from './types.ts'

export const generico: RpgSystem = {
  id: 'generico',
  name: 'Genérico',
  summary: 'Ficha livre com campos, recursos e fórmulas. Serve para qualquer sistema.',
  sheetTypes: [{ id: 'personagem', label: 'Personagem' }, { id: 'npc', label: 'PNJ', gmOnly: true }],
  newSheet: () => ({
    recursos: [{ nome: 'Vida', atual: 10, max: 10 }],
    campos: [{ nome: 'Atributo', valor: 0, formula: '1d20+@Atributo' }],
    notas: '',
  }),
  bars: (_type, data) => (data.recursos ?? []).slice(0, 2).map((r: any, i: number) => ({
    label: String(r.nome), value: Number(r.atual) || 0, max: Number(r.max) || 1, color: i ? '#8ea6dc' : '#e2674a',
  })),
  quickDice: ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'],
}
