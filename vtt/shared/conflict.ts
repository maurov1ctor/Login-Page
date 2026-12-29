// Conflito de Assimilação: objetivos, ameaças e ativações. Só regras, sem rede nem tela.
export type Sym = 'S' | 'A' | 'P'
export type Points = Record<Sym, number>
export const SYMS: Sym[] = ['P', 'A', 'S']
export const NO_POINTS: Points = { S: 0, A: 0, P: 0 }

/** Custo em Sucessos: `base`, mais `per` por Infectado além do primeiro. `force` é a ameaça que ele neutraliza. */
export interface Goal { id: string; name: string; text: string; main: boolean; base: number; per: number; done: number; hidden: boolean; force?: string }
/** Ativação: ao completar o custo acontece o efeito; `damage` são os d10 de dano. */
export interface Power { id: string; name: string; text: string; cost: Points; paid: Points; damage: number }
/** Quem rola dados no turno do mestre. O primeiro da lista é o próprio Conflito; os outros são Ameaças. */
export interface Force { id: string; name: string; dice: Record<string, number>; powers: Power[]; pool: Points; rolled: boolean; out: boolean; hidden: boolean }
export interface Clash {
  id: string; name: string; text: string; rules: string; people: number
  active: boolean; first: Side; side: Side; round: number; goals: Goal[]; forces: Force[]
}
export type Side = 'infectados' | 'assimilador'

export const goalCost = (g: Goal, people: number) => Math.max(1, g.base + g.per * Math.max(0, people - 1))
export const goalDone = (g: Goal, people: number) => g.done >= goalCost(g, people)
export const activeClash = (list: Clash[] | undefined) => list?.find(c => c.active)

const VALUE: Record<string, number> = { d6: 1, d10: 2, d12: 3 }
export const diceValue = (dice: Record<string, number>) => Object.entries(dice).reduce((t, [d, n]) => t + (VALUE[d] ?? 0) * n, 0)
export const TIERS = ['Iniciantes', 'Intermediários', 'Avançados', 'Épicos']
/** Valor de dados sugerido por nível do grupo: 3 + 1 por Infectado, dobrando, triplicando…; ameaças usam 2. */
export const tierValue = (tier: number, people: number, threat: boolean) => (tier + 1) * ((threat ? 2 : 3) + people)

export class ClashError extends Error {}
const str = (v: unknown, n: number) => String(v ?? '').slice(0, n)
const int = (v: unknown, a: number, b: number) => Math.max(a, Math.min(b, Math.trunc(Number(v)) || 0))
const points = (v: any): Points => ({ S: int(v?.S, 0, 30), A: int(v?.A, 0, 30), P: int(v?.P, 0, 30) })

const newPower = (id: string, name: string, cost: Partial<Points>, damage = 0): Power => ({ id, name, text: '', cost: { ...NO_POINTS, ...cost }, paid: { ...NO_POINTS }, damage })
const newForce = (uid: () => string, name: string, dice: Record<string, number>): Force => ({
  id: uid(), name, dice, pool: { ...NO_POINTS }, rolled: false, out: false, hidden: false,
  // Toda força precisa de uma ativação só de Pressão e uma só de Sucesso
  powers: [newPower(uid(), 'Ataque', { P: 2 }, 1), newPower(uid(), 'Brecha', { S: 3 })],
})
export function newClash(uid: () => string, people: number): Clash {
  const goal = (name: string, base: number, per: number): Goal => ({ id: uid(), name, text: '', main: true, base, per, done: 0, hidden: false })
  return {
    id: uid(), name: 'Novo conflito', text: '', rules: '', people: int(people, 1, 12), active: false, first: 'infectados', side: 'infectados', round: 1,
    goals: [goal('Vencer o conflito', 4, 1), goal('Fuga', 2, 2)],
    forces: [newForce(uid, 'Conflito', { d6: 2, d10: 1, d12: 1 })],
  }
}

export interface Event { type: 'goal' | 'power' | 'start' | 'end'; name: string; text: string; damage?: number; hidden?: boolean }

export function invest(c: Clash, goalId: unknown, n: number): Event[] {
  const g = c.goals.find(x => x.id === goalId)
  if (!g) throw new ClashError('Esse objetivo não existe mais.')
  const before = goalDone(g, c.people)
  g.done = int(g.done + n, 0, 99)
  const force = c.forces.find(f => f.id === g.force)
  if (force) force.out = goalDone(g, c.people)
  return !before && goalDone(g, c.people) ? [{ type: 'goal', name: g.name, text: g.text, hidden: g.hidden }] : []
}

/** Aplica uma ação do mestre na lista (que é alterada) e devolve o que aconteceu. */
export function clashAction(list: Clash[], m: any, uid: () => string): Event[] {
  if (m.action === 'add') {
    if (list.length >= 40) throw new ClashError('Limite de 40 conflitos. Apague algum.')
    list.push(newClash(uid, m.people))
    return []
  }
  const c = list.find(x => x.id === m.id)
  if (!c) throw new ClashError('Esse conflito não existe mais.')
  const find = <T extends { id: string }>(items: T[], id: unknown): T => {
    const x = items.find(i => i.id === id)
    if (!x) throw new ClashError('Isso não existe mais no conflito.')
    return x
  }
  const p = m.patch ?? {}
  const has = (k: string) => Object.hasOwn(p, k)
  switch (m.action) {
    case 'remove': list.splice(list.indexOf(c), 1); return []
    case 'copy': {
      if (list.length >= 40) throw new ClashError('Limite de 40 conflitos. Apague algum.')
      list.push(reset({ ...structuredClone(c), id: uid(), name: str(`${c.name} (cópia)`, 80) }))
      return []
    }
    case 'edit':
      if (has('name')) c.name = str(p.name, 80)
      if (has('text')) c.text = str(p.text, 2000)
      if (has('rules')) c.rules = str(p.rules, 2000)
      if (has('people')) c.people = int(p.people, 1, 12)
      return []
    case 'start':
      for (const o of list) o.active = false
      reset(c)
      c.first = c.side = m.first === 'assimilador' ? 'assimilador' : 'infectados'
      c.active = true
      return [{ type: 'start', name: c.name, text: c.text }]
    case 'end': c.active = false; return [{ type: 'end', name: c.name, text: '' }]
    case 'next':
      c.side = c.side === 'infectados' ? 'assimilador' : 'infectados'
      if (c.side === c.first) c.round++
      // Pontos sem uso não passam para o turno seguinte; o que foi investido fica
      for (const f of c.forces) { f.pool = { ...NO_POINTS }; f.rolled = false }
      return []
    case 'invest': return invest(c, m.goal, int(m.n, -99, 99))
    case 'addGoal':
      if (c.goals.length >= 20) throw new ClashError('Limite de 20 objetivos.')
      c.goals.push({ id: uid(), name: 'Novo objetivo', text: '', main: !!m.main, base: 4, per: 0, done: 0, hidden: false })
      return []
    case 'dropGoal': c.goals = c.goals.filter(g => g.id !== m.goal); return []
    case 'editGoal': {
      const g = find(c.goals, m.goal)
      if (has('name')) g.name = str(p.name, 80)
      if (has('text')) g.text = str(p.text, 1000)
      if (has('base')) g.base = int(p.base, 1, 60)
      if (has('per')) g.per = int(p.per, 0, 20)
      if (has('main')) g.main = !!p.main
      if (has('hidden')) g.hidden = !!p.hidden
      return []
    }
    case 'addForce': {
      if (c.forces.length >= 10) throw new ClashError('Limite de 9 ameaças.')
      const f = newForce(uid, 'Nova ameaça', { d6: 1, d10: 1, d12: 0 })
      c.forces.push(f)
      c.goals.push({ id: uid(), name: 'Neutralizar a ameaça', text: '', main: false, base: 4, per: 0, done: 0, hidden: false, force: f.id })
      return []
    }
    case 'dropForce':
      if (c.forces[0].id === m.force) throw new ClashError('O próprio conflito não pode ser removido.')
      c.forces = c.forces.filter(f => f.id !== m.force)
      c.goals = c.goals.filter(g => g.force !== m.force)
      return []
  }
  const f = find(c.forces, m.force)
  switch (m.action) {
    case 'editForce':
      if (has('name')) f.name = str(p.name, 80)
      if (has('hidden')) f.hidden = !!p.hidden
      if (has('out')) f.out = !!p.out
      if (has('dice')) f.dice = { d6: int(p.dice?.d6, 0, 20), d10: int(p.dice?.d10, 0, 20), d12: int(p.dice?.d12, 0, 20) }
      return []
    case 'addPower':
      if (f.powers.length >= 20) throw new ClashError('Limite de 20 ativações.')
      f.powers.push(newPower(uid(), 'Nova ativação', { P: 2 }))
      return []
    case 'dropPower': f.powers = f.powers.filter(x => x.id !== m.power); return []
    case 'editPower': {
      const x = find(f.powers, m.power)
      if (has('name')) x.name = str(p.name, 80)
      if (has('text')) x.text = str(p.text, 1000)
      if (has('damage')) x.damage = int(p.damage, 0, 20)
      if (has('cost')) {
        const cost = points(p.cost)
        if (SYMS.some(s => cost[s])) { x.cost = cost; for (const s of SYMS) x.paid[s] = Math.min(x.paid[s], cost[s]) }
      }
      return []
    }
    case 'pay': { // investe o que couber
      const x = find(f.powers, m.power)
      let moved = 0
      for (const s of SYMS) {
        const n = Math.min(f.pool[s], x.cost[s] - x.paid[s])
        f.pool[s] -= n; x.paid[s] += n; moved += n
      }
      if (!moved) throw new ClashError('Não há pontos que sirvam nessa ativação.')
      if (SYMS.some(s => x.paid[s] < x.cost[s])) return []
      x.paid = { ...NO_POINTS }
      return [{ type: 'power', name: x.name, text: x.text, damage: x.damage }]
    }
    case 'unpay': {
      const x = find(f.powers, m.power), s = SYMS.find(k => k === m.sym)
      if (s && x.paid[s] > 0) { x.paid[s]--; f.pool[s]++ }
      return []
    }
  }
  throw new ClashError('Ação desconhecida.')
}
function reset(c: Clash): Clash {
  c.active = false; c.round = 1
  for (const g of c.goals) g.done = 0
  for (const f of c.forces) { f.pool = { ...NO_POINTS }; f.rolled = false; f.out = false; for (const p of f.powers) p.paid = { ...NO_POINTS } }
  return c
}

/** O que os jogadores recebem: só o conflito em andamento, sem ativações, dados ou itens escondidos. */
export function clashesForPlayers(list: Clash[]): Clash[] {
  const c = activeClash(list)
  if (!c) return []
  const shown = c.forces.filter((f, i) => i > 0 && !f.hidden)
  const secret = new Set(c.forces.filter(f => f.hidden).map(f => f.id))
  return [{
    ...c, goals: c.goals.filter(g => !g.hidden && !(g.force && secret.has(g.force))),
    forces: shown.map(f => ({ id: f.id, name: f.name, out: f.out, hidden: false, rolled: false, dice: {}, powers: [], pool: { ...NO_POINTS } })),
  }]
}
