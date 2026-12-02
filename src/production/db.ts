import { supabase } from './supabase'

const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '') + '/api'
async function send(body: { table: string; [key: string]: unknown }) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('Entre na sua conta para continuar.')
  const res = await fetch(API + '/db/' + encodeURIComponent(body.table), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Falha ao acessar os dados.'), { status: res.status })
  return data
}

type Row = Record<string, any>
type Filter = { column: string; op: string; value: unknown }
class Query<T extends Row> implements PromiseLike<T[]> {
  private body: { table: string; action: string; columns?: string[]; where: Filter[]; order: { column: string; desc?: boolean }[]; limit?: number; offset?: number; values?: unknown }
  constructor(table: string) { this.body = { table, action: 'select', where: [], order: [] } }
  private filter(column: string, op: string, value: unknown) { this.body.where.push({ column, op, value }); return this }
  select(columns?: string) { this.body.action = 'select'; if (columns) this.body.columns = columns.split(',').map(c => c.trim()).filter(Boolean); return this }
  insert(values: Partial<T> | Partial<T>[]) { this.body.action = 'insert'; this.body.values = values; return this }
  update(values: Partial<T>) { this.body.action = 'update'; this.body.values = values; return this }
  delete() { this.body.action = 'delete'; return this }
  eq(c: string, v: unknown) { return this.filter(c, 'eq', v) }
  neq(c: string, v: unknown) { return this.filter(c, 'neq', v) }
  gt(c: string, v: unknown) { return this.filter(c, 'gt', v) }
  gte(c: string, v: unknown) { return this.filter(c, 'gte', v) }
  lt(c: string, v: unknown) { return this.filter(c, 'lt', v) }
  lte(c: string, v: unknown) { return this.filter(c, 'lte', v) }
  like(c: string, v: string) { return this.filter(c, 'like', v) }
  ilike(c: string, v: string) { return this.filter(c, 'ilike', v) }
  in(c: string, v: unknown[]) { return this.filter(c, 'in', v) }
  isNull(c: string) { return this.filter(c, 'is', null) }
  notNull(c: string) { return this.filter(c, 'isNot', null) }
  order(c: string, o: { desc?: boolean } = {}) { this.body.order.push({ column: c, desc: o.desc }); return this }
  limit(n: number) { this.body.limit = n; return this }
  offset(n: number) { this.body.offset = n; return this }
  async first(): Promise<T | null> { this.body.limit = 1; return (await this)[0] ?? null }
  async count(): Promise<number> { const { count } = await send({ ...this.body, action: 'count', order: [] }); return count }
  then<A = T[], B = never>(done?: ((rows: T[]) => A | PromiseLike<A>) | null, failed?: ((e: any) => B | PromiseLike<B>) | null) {
    return send(this.body).then((r) => r.data as T[]).then(done, failed)
  }
}
export const db = { from: <T extends Row = Row>(table: string) => new Query<T>(table) }
