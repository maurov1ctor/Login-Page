/** Aplica { "data.instintos.potencia": 3 } em uma cópia. */
export function applyPatch<T extends object>(target: T, patch: Record<string, unknown>): T {
  const copy = structuredClone(target)
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split('.')
    if (keys.length > 6 || keys.some(k => !k || k === '__proto__' || k === 'constructor' || k === 'prototype')) throw new Error('Caminho inválido.')
    let o: any = copy
    for (const k of keys.slice(0, -1)) {
      if (!Object.hasOwn(o, k) || o[k] === null || typeof o[k] !== 'object') o[k] = {}
      o = o[k]
    }
    o[keys.at(-1)!] = value
  }
  return copy
}
