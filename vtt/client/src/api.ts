import type { Role } from '../../shared/types.ts'
export interface User { id: string; name: string; kind: Role }
export interface TableInfo { id: string; name: string; system: string; role: Role; gm: string; people: number; cover: string | null }
export interface Asset { id: string; name: string; mime: string; size: number }

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(`/api${path}`, {
      method, headers: method === 'GET' ? {} : { 'x-mesa': '1' },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    })
  } catch { throw new Error('Sem conexão com o servidor. Verifique sua internet e tente de novo.') }
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.error ?? 'Algo deu errado. Tente de novo.')
  return data
}
export const uploadFile = async (tableId: string, f: File) =>
  (await api<{ asset: Asset }>('POST', `/tables/${tableId}/assets?name=${encodeURIComponent(f.name)}`, f)).asset

export function go(path: string) { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')) }
