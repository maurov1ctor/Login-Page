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
/** Do nível 6 (inteiro) ao 1. */
export const NIVEIS_SAUDE = ['Saudável', 'Escoriado', 'Lacerado', 'Ferido', 'Debilitado', 'Incapacitado']
export const CABO_TOTAL = 10

const each = (keys: object, v: number) => Object.fromEntries(Object.keys(keys).map(k => [k, v]))

export interface Saude { porNivel: number; max: number; nivel: number; nome: string; penalidade: number; resta: number }
export function saude(data: Json): Saude {
  const porNivel = 1 + (Number(data.instintos?.potencia) || 0) + (Number(data.instintos?.resolucao) || 0)
  const max = porNivel * 6
  const dano = Math.max(0, Math.min(max, Number(data.dano) || 0))
  const nivel = 6 - Math.floor(dano / porNivel) // 0 = todos os níveis perdidos
  return {
    porNivel, max, nivel, resta: max - dano,
    nome: nivel > 0 ? NIVEIS_SAUDE[6 - nivel] : 'Sem saúde',
    penalidade: nivel >= 5 ? 0 : nivel >= 3 ? 1 : 2,
  }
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
      geracao: '', evento: '', ocupacao: '',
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
  penalty: data => saude(data).penalidade,
}
