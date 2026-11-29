// Mesmo jeito de usar do 1dollar Database (db.from('tabela').select()...), mas falando com o servidor local.
import { chamar } from './api'

type Row = Record<string, any>
type Filter = { column: string; op: string; value: unknown }

class Query<T extends Row = Row> implements PromiseLike<T[]> {
  private action: 'select' | 'insert' | 'update' | 'delete' | 'count' = 'select'
  private columns: string[] | undefined
  private values: unknown
  private where: Filter[] = []
  private orderBy: { column: string; desc: boolean }[] = []
  private max: number | undefined
  private skip: number | undefined

  constructor(private table: string) {}

  select(columns?: string) {
    this.action = 'select'
    this.columns = columns && columns.trim() !== '*' ? columns.split(',').map((c) => c.trim()).filter(Boolean) : undefined
    return this
  }
  insert(values: Partial<T> | Partial<T>[]) {
    this.action = 'insert'
    this.values = values
    return this
  }
  update(values: Partial<T>) {
    this.action = 'update'
    this.values = values
    return this
  }
  delete() {
    this.action = 'delete'
    return this
  }
  private filter(column: string, op: string, value: unknown) {
    this.where.push({ column, op, value })
    return this
  }
  eq(column: string, value: unknown) { return this.filter(column, 'eq', value) }
  neq(column: string, value: unknown) { return this.filter(column, 'neq', value) }
  gt(column: string, value: unknown) { return this.filter(column, 'gt', value) }
  gte(column: string, value: unknown) { return this.filter(column, 'gte', value) }
  lt(column: string, value: unknown) { return this.filter(column, 'lt', value) }
  lte(column: string, value: unknown) { return this.filter(column, 'lte', value) }
  like(column: string, value: string) { return this.filter(column, 'like', value) }
  ilike(column: string, value: string) { return this.filter(column, 'ilike', value) }
  in(column: string, values: unknown[]) { return this.filter(column, 'in', values) }
  isNull(column: string) { return this.filter(column, 'is', null) }
  notNull(column: string) { return this.filter(column, 'isNot', null) }
  order(column: string, options: { desc?: boolean } = {}) {
    this.orderBy.push({ column, desc: !!options.desc })
    return this
  }
  limit(n: number) {
    this.max = n
    return this
  }
  offset(n: number) {
    this.skip = n
    return this
  }
  async first(): Promise<T | null> {
    this.max = 1
    const rows = await this.run()
    return rows[0] ?? null
  }
  async count(): Promise<number> {
    this.action = 'count'
    const r = await chamar<{ count: number }>('POST', '/db/' + encodeURIComponent(this.table), this.body())
    return r.count
  }
  private body() {
    return { action: this.action, columns: this.columns, values: this.values, where: this.where, order: this.orderBy, limit: this.max, offset: this.skip }
  }
  private async run(): Promise<T[]> {
    const r = await chamar<{ data: T[] }>('POST', '/db/' + encodeURIComponent(this.table), this.body())
    return r.data ?? []
  }
  then<A = T[], B = never>(ok?: ((v: T[]) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return this.run().then(ok, fail)
  }
}

export const db = { from: <T extends Row = Row>(table: string) => new Query<T>(table) }
