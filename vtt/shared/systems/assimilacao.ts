import type { Json } from '../types.ts'
import type { RpgSystem } from './types.ts'

// Módulo de fã. Traz só a estrutura da ficha e a mecânica; nenhum texto do livro.
export const INSTINTOS = {
  reacao: 'Reação', percepcao: 'Percepção', sagacidade: 'Sagacidade',
  potencia: 'Potência', influencia: 'Influência', resolucao: 'Resolução',
}
export const CONHECIMENTOS = {
  agrario: 'Agrário', biologico: 'Biológico', exato: 'Exato',
  medicina: 'Medicina', social: 'Social', artistico: 'Artístico',
}
export const PRATICAS = {
  esportivas: 'Esportivas', ferramentas: 'Ferramentas', oficios: 'Ofícios',
  armas: 'Armas', veiculos: 'Veículos', infiltracao: 'Infiltração',
}
/** Do nível 5 ao 0. `perde` são Sucessos; com `escolha`, pode ser Adaptação no lugar. */
export const NIVEIS_SAUDE: { nome: string; perde: number; escolha?: boolean }[] = [
  { nome: 'Saudável', perde: 0 }, { nome: 'Ferido', perde: 0 }, { nome: 'Nível 3', perde: 1, escolha: true },
  { nome: 'Nível 2', perde: 1 }, { nome: 'Nível 1', perde: 2 }, { nome: 'Morto', perde: 0 },
]
export const CABO_TOTAL = 10

const each = (keys: object, v: number) => Object.fromEntries(Object.keys(keys).map(k => [k, v]))

export interface Saude { porNivel: number; max: number; nivel: number; nome: string; penalidade: number; escolha: boolean; resta: number }
export function saude(data: Json): Saude {
  const porNivel = 1 + (Number(data.instintos?.potencia) || 0) + (Number(data.instintos?.resolucao) || 0)
  const max = porNivel * 5
  const dano = Math.max(0, Math.min(max, Number(data.dano) || 0))
  const nivel = 5 - Math.floor(dano / porNivel)
  const n = NIVEIS_SAUDE[5 - nivel]
  return { porNivel, max, nivel, resta: max - dano, nome: n.nome, penalidade: n.perde, escolha: !!n.escolha }
}

export const assimilacao: RpgSystem = {
  id: 'assimilacao',
  name: 'Assimilação RPG',
  summary: 'Dados de símbolos, saúde de 5 a 0 e cabo de guerra.',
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
      geracao: '', evento: '', posicao: '', valores: {},
      propositos: { pessoal1: '', pessoal2: '', coletivo: '', coletivo2: '' },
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
    // d6 conferido em fontes públicas; d10 e d12 precisam ser conferidos no livro.
    // O mestre ajusta tudo em Mesa > Faces dos dados.
    faces: {
      d6: ['', '', 'P', 'AP', 'AP', 'S'],
      d10: ['', '', 'P', 'AP', 'AP', 'S', 'SS', 'SA', 'SAP', 'SSP'],
      d12: ['', '', 'P', 'AP', 'AP', 'S', 'SS', 'SA', 'SAP', 'SSP', 'SAAP', 'SSPP'],
    },
  },
  quickDice: ['d6', 'd10', 'd12'],
  traits: [
    { id: 'instintos', label: 'Instintos', die: 'd6', slot: 'instinto', items: INSTINTOS },
    { id: 'conhecimentos', label: 'Conhecimentos', die: 'd10', slot: 'aptidao', items: CONHECIMENTOS },
    { id: 'praticas', label: 'Práticas', die: 'd10', slot: 'aptidao', items: PRATICAS },
  ],
  penalty: data => { const s = saude(data); return { perde: s.penalidade, escolha: s.escolha } },
}
