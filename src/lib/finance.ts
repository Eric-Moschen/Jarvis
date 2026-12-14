import type { Cartao, EscopoFiltro, Transacao } from './types'

const nf = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const brl = (n: number) => nf.format(Number.isFinite(n) ? n : 0)
export const brlCompact = (n: number) =>
  new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

export const pad = (n: number) => String(n).padStart(2, '0')
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayISO = () => toISO(new Date())
export const parseISO = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const monthKey = (iso: string) => iso.slice(0, 7)
export const currentMonthKey = () => todayISO().slice(0, 7)
export const addMonthsKey = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
export const monthLabel = (key: string, short = false) => {
  const [y, m] = key.split('-').map(Number)
  const s = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: short ? 'short' : 'long', year: short ? undefined : 'numeric' })
  return s.replace('.', '')
}
export const fmtDate = (iso: string) => parseISO(iso).toLocaleDateString('pt-BR')
export const daysUntil = (iso: string) =>
  Math.round((parseISO(iso).getTime() - parseISO(todayISO()).getTime()) / 86400000)

export const inScope = (escopo: string, filtro: EscopoFiltro) => filtro === 'todos' || escopo === filtro

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/** Receitas, despesas e saldo de um mês (YYYY-MM). */
export function monthTotals(tx: Transacao[], key: string) {
  const mes = tx.filter((t) => monthKey(t.data) === key)
  const receitas = sum(mes.filter((t) => t.tipo === 'receita').map((t) => t.valor))
  const despesas = sum(mes.filter((t) => t.tipo === 'despesa').map((t) => t.valor))
  return { receitas, despesas, saldo: receitas - despesas }
}

/** Gasto por categoria (só despesas) em um mês. */
export function spendByCategory(tx: Transacao[], key: string) {
  const map = new Map<string, number>()
  for (const t of tx) {
    if (t.tipo !== 'despesa' || monthKey(t.data) !== key) continue
    map.set(t.categoria, (map.get(t.categoria) ?? 0) + t.valor)
  }
  return [...map.entries()].map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor)
}

/** Últimos n meses (inclui o atual), do mais antigo ao mais novo. */
export function lastMonths(n: number) {
  const cur = currentMonthKey()
  return Array.from({ length: n }, (_, i) => addMonthsKey(cur, i - (n - 1)))
}

const clampDay = (y: number, m: number, day: number) => {
  const last = new Date(y, m + 1, 0).getDate()
  return new Date(y, m, Math.min(day, last))
}
const nextDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)

/** Ciclo da fatura aberta de um cartão: inicio e fim (inclusive) e data de vencimento. */
export function invoiceCycle(c: Cartao, today = new Date()) {
  const y = today.getFullYear()
  const m = today.getMonth()
  const closeThis = clampDay(y, m, c.dia_fechamento)
  const t = parseISO(toISO(today))
  let fim: Date
  let inicio: Date
  if (t <= closeThis) {
    fim = closeThis
    inicio = nextDay(clampDay(y, m - 1, c.dia_fechamento))
  } else {
    fim = clampDay(y, m + 1, c.dia_fechamento)
    inicio = nextDay(closeThis)
  }
  const venc =
    c.dia_vencimento > c.dia_fechamento
      ? clampDay(fim.getFullYear(), fim.getMonth(), c.dia_vencimento)
      : clampDay(fim.getFullYear(), fim.getMonth() + 1, c.dia_vencimento)
  return { inicio: toISO(inicio), fim: toISO(fim), vencimento: toISO(venc) }
}

/** Valor da fatura aberta (despesas do cartão dentro do ciclo). */
export function openInvoice(c: Cartao, tx: Transacao[], today = new Date()) {
  const cy = invoiceCycle(c, today)
  const itens = tx.filter((t) => t.cartao_id === c.id && t.tipo === 'despesa' && t.data >= cy.inicio && t.data <= cy.fim)
  return { ...cy, itens, total: sum(itens.map((t) => t.valor)) }
}

/** Limite usado: tudo que foi gasto no cartão desde o início do ciclo atual. */
export function usedLimit(c: Cartao, tx: Transacao[], today = new Date()) {
  const cy = invoiceCycle(c, today)
  return sum(tx.filter((t) => t.cartao_id === c.id && t.tipo === 'despesa' && t.data >= cy.inicio).map((t) => t.valor))
}

/** Soma meses a uma data ISO, ajustando o dia para o último do mês quando necessário (31/01 + 1 = 28/02). */
export function addMonthsISO(iso: string, delta: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const target = new Date(y, m - 1 + delta, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(Math.min(d, last))}`
}

export const MAX_PARCELAS = 120

export interface Parcela {
  num: number
  total: number
  valor: number
  data: string
}

/**
 * Gera as parcelas de um valor.
 * modo 'total': divide o valor em n parcelas; os centavos que sobram vão para as primeiras
 *   (R$ 100 em 3x = 33,34 + 33,33 + 33,33), e a soma sempre fecha exatamente no total.
 * modo 'parcela': o valor informado é o de cada parcela (total = valor x n).
 * Datas mensais a partir da primeira, mantendo o dia (ou o último dia do mês).
 */
export function gerarParcelas(valor: number, n: number, primeiraData: string, modo: 'total' | 'parcela' = 'total'): Parcela[] {
  const qtd = Math.round(n)
  if (!Number.isFinite(valor) || valor <= 0) throw new Error('Informe um valor maior que zero.')
  if (!Number.isFinite(qtd) || qtd < 1 || qtd > MAX_PARCELAS) throw new Error(`O número de parcelas vai de 1 a ${MAX_PARCELAS}.`)
  if (!/^\d{4}-\d{2}-\d{2}/.test(primeiraData)) throw new Error('Escolha a data da primeira parcela.')
  const cents = Math.round(valor * 100)
  let valores: number[]
  if (modo === 'parcela') {
    valores = Array.from({ length: qtd }, () => cents)
  } else {
    if (cents < qtd) throw new Error('O valor é pequeno demais para esse número de parcelas.')
    const base = Math.floor(cents / qtd)
    const resto = cents - base * qtd
    valores = Array.from({ length: qtd }, (_, i) => base + (i < resto ? 1 : 0))
  }
  return valores.map((c, i) => ({ num: i + 1, total: qtd, valor: c / 100, data: addMonthsISO(primeiraData, i) }))
}

/** Texto curto de parcela, ex.: "3/12". */
export const parcelaLabel = (p: { parcela_num?: number | null; parcelas_total?: number | null }) =>
  p.parcela_num && p.parcelas_total && p.parcelas_total > 1 ? `${p.parcela_num}/${p.parcelas_total}` : null

export function percent(value: number, total: number) {
  if (total <= 0) return 0
  return Math.max(0, Math.min(100, (value / total) * 100))
}


/**
 * Ciclo de fatura atribuído a um mês de referência: do dia seguinte ao fechamento
 * do mês anterior até o fechamento do mês selecionado (inclusive).
 */
export function invoiceCycleForMonth(c: Cartao, key: string) {
  const [year, month] = key.split('-').map(Number)
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Competência de fatura inválida.')
  }
  // A fatura é identificada pelo mês do vencimento: começa no dia seguinte
  // ao vencimento anterior e termina no vencimento da competência selecionada.
  const vencimentoAtual = clampDay(year, month - 1, c.dia_vencimento)
  const vencimentoAnterior = clampDay(year, month - 2, c.dia_vencimento)
  const inicio = nextDay(vencimentoAnterior)
  return { inicio: toISO(inicio), fim: toISO(vencimentoAtual) }
}

/** Compras no cartão atribuídas ao ciclo de fechamento do mês informado. */
export function invoiceTotalForMonth(c: Cartao, tx: Transacao[], key: string) {
  const cycle = invoiceCycleForMonth(c, key)
  const itens = tx.filter((t) => t.cartao_id === c.id && t.tipo === 'despesa' && t.data >= cycle.inicio && t.data <= cycle.fim)
  return { ...cycle, itens, total: sum(itens.map((t) => t.valor)) }
}

/**
 * Resultado gerencial do mês. O salário é lançado na data real do recebimento,
 * mas receitas cuja descrição começa com "Salário" são atribuídas ao mês anterior.
 * Compras no cartão são contabilizadas no ciclo de fechamento, sem duplicar as
 * despesas já lançadas no extrato. Nenhuma conta é quitada ou alterada.
 */
export function dashboardMonthTotals(tx: Transacao[], cards: Cartao[], key: string) {
  const next = addMonthsKey(key, 1)
  const normal = tx.filter((t) => monthKey(t.data) === key)
  const salary = tx.filter((t) =>
    t.tipo === 'receita' &&
    monthKey(t.data) === next &&
    /^sal[aá]rio/i.test(t.descricao.trim()),
  )
  const receitas = sum(normal.filter((t) => t.tipo === 'receita' && !/^sal[aá]rio/i.test(t.descricao.trim())).map((t) => t.valor)) +
    sum(salary.map((t) => t.valor))
  const despesasDiretas = sum(normal.filter((t) => t.tipo === 'despesa' && !t.cartao_id).map((t) => t.valor))
  const faturas = cards.reduce((total, card) => total + invoiceTotalForMonth(card, tx, key).total, 0)
  const despesas = despesasDiretas + faturas
  return { receitas, despesas, saldo: receitas - despesas, despesasDiretas, faturas, salarioMesSeguinte: sum(salary.map((t) => t.valor)) }
}
