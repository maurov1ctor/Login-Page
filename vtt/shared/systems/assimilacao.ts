import type { Json } from '../types.ts'
import type { RpgSystem } from './types.ts'

// Módulo de fã. Traz só a estrutura da ficha e a mecânica; nenhum texto do livro.
export const INSTINTOS = {
  influencia: 'Influência', percepcao: 'Percepção', potencia: 'Potência',
  reacao: 'Reação', resolucao: 'Resolução', sagacidade: 'Sagacidade',
}
export const CONHECIMENTOS = {
  biologia: 'Biologia', erudicao: 'Erudição', engenharia: 'Engenharia',
  geografia: 'Geografia', medicina: 'Medicina', seguranca: 'Segurança',
}
export const PRATICAS = {
  armas: 'Armas', atletismo: 'Atletismo', expressao: 'Expressão',
  furtividade: 'Furtividade', manufaturas: 'Manufaturas', sobrevivencia: 'Sobrevivência',
}
/** Do nível 6 ao 1. `perde` são Sucessos; `anula` é quanta Adaptação cancela a perda. */
export const NIVEIS_SAUDE = [
  { nome: 'Saudável', perde: 0, anula: 0 }, { nome: 'Escoriação', perde: 0, anula: 0 },
  { nome: 'Laceração', perde: 1, anula: 1 }, { nome: 'Ferimentos', perde: 1, anula: 1 },
  { nome: 'Debilitação', perde: 2, anula: 1 }, { nome: 'Incapacitação', perde: 2, anula: 2 },
]
/** Categorias de Assimilação e o símbolo que paga por elas. */
export const TIPOS_ASSIMILACAO = [['evolutiva', 'Evolutiva', 'S'], ['adaptativa', 'Adaptativa', 'A'], ['inoportuna', 'Inoportuna', 'P'], ['singular', 'Singular', '']] as const
export const CABO_TOTAL = 10

const each = (keys: object, v: number) => Object.fromEntries(Object.keys(keys).map(k => [k, v]))

export interface Saude { porNivel: number; max: number; nivel: number; nome: string; penalidade: number; anula: number; resta: number }
export function saude(data: Json): Saude {
  const porNivel = 1 + (Number(data.instintos?.potencia) || 0) + (Number(data.instintos?.resolucao) || 0)
  const max = porNivel * 6
  const dano = Math.max(0, Math.min(max, Number(data.dano) || 0))
  const nivel = 6 - Math.floor(dano / porNivel) // 0 = morto
  const n = NIVEIS_SAUDE[6 - nivel] ?? { nome: 'Morto', perde: 0, anula: 0 }
  return { porNivel, max, nivel, resta: max - dano, nome: n.nome, penalidade: n.perde, anula: n.anula }
}

export const assimilacao: RpgSystem = {
  id: 'assimilacao',
  name: 'Assimilação RPG',
  summary: 'Dados de símbolos, saúde em seis níveis e cabo de guerra.',
  sheetTypes: [{ id: 'infectado', label: 'Infectado' }, { id: 'ameaca', label: 'Ameaça', gmOnly: true }],
  newSheet: type => ({
    instintos: each(INSTINTOS, 1),
    conhecimentos: each(CONHECIMENTOS, 0),
    praticas: each(PRATICAS, 0),
    dano: 0,
    notas: '',
    caracteristicas: [],
    assimilacoes: [],
    ...(type === 'infectado' && {
      geracao: '', evento: '', ocupacao: '', usadas: {}, espacos: 0,
      propositos: { pessoal1: '', pessoal2: '', coletivo: '' },
      cabo: { assimilacao: 1, pontosDeterminacao: 9, pontosAssimilacao: 1 },
      inventario: [],
    }),
  }),
  bars: (_type, data) => {
    const s = saude(data)
    return [{ label: 'Saúde', value: s.resta, max: s.max, color: '#e2674a' }]
  },
  symbolDice: {
    defaultKeep: 1,
    symbols: [
      { key: 'S', name: 'Sucesso', color: '#e2674a' },
      { key: 'A', name: 'Adaptação', color: '#d9a441' },
      { key: 'P', name: 'Pressão', color: '#8ea6dc' },
    ],
    // Tabela de conversão do livro, pág. 43. O mestre pode ajustar em Mesa > Faces dos dados.
    faces: {
      d6: ['', '', 'P', 'P', 'AP', 'S'],
      d10: ['', '', 'P', 'P', 'AP', 'S', 'SS', 'SA', 'SAP', 'SSP'],
      d12: ['', '', 'P', 'P', 'AP', 'S', 'SS', 'SA', 'SAP', 'SSP', 'SAAP', 'PP'],
    },
  },
  quickDice: ['d6', 'd10', 'd12'],
  traits: [
    { id: 'instintos', label: 'Instintos', die: 'd6', slot: 'instinto', items: INSTINTOS },
    { id: 'conhecimentos', label: 'Conhecimentos', die: 'd10', slot: 'aptidao', items: CONHECIMENTOS },
    { id: 'praticas', label: 'Práticas', die: 'd10', slot: 'aptidao', items: PRATICAS },
  ],
  penalty: data => { const s = saude(data); return { perde: s.penalidade, anula: s.anula } },
}
