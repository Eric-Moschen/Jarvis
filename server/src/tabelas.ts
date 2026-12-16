// Lista fechada das tabelas e colunas que o site pode usar, com o tipo de cada coluna.
// Qualquer nome fora daqui é recusado: é isso que impede injeção de SQL por nome de coluna.
import crypto from 'node:crypto'
import type { Banco } from './database.js'

type Tipo = 'texto' | 'numero' | 'inteiro' | 'data' | 'uuid' | 'momento'

interface Tabela {
  /** Coluna que identifica a linha. */
  chave: string
  colunas: Record<string, Tipo>
  /** Colunas que o servidor controla e o navegador nunca grava. */
  protegidas: string[]
  /** O servidor gera um uuid em "id" quando não vier um válido. */
  geraId: boolean
}

const comum = { user_id: 'texto', criado_em: 'momento' } as const
const parcelas = { grupo_parcela: 'uuid', parcela_num: 'inteiro', parcelas_total: 'inteiro', comprovante_path: 'texto' } as const

export const TABELAS: Record<string, Tabela> = {
  perfis: {
    chave: 'user_id',
    colunas: { ...comum, tipo: 'texto', nome_empresa: 'texto' },
    protegidas: ['user_id', 'criado_em'],
    geraId: false,
  },
  preferencias_usuario: {
    chave: 'user_id',
    colunas: { ...comum, nome_jarvis: 'texto', nome_usuario: 'texto', tema: 'texto', voz_ativa: 'inteiro', modo_compacto: 'inteiro', atualizado_em: 'momento' },
    protegidas: ['user_id', 'criado_em'],
    geraId: false,
  },
  cartoes: {
    chave: 'id',
    colunas: { id: 'uuid', ...comum, nome: 'texto', limite: 'numero', dia_fechamento: 'inteiro', dia_vencimento: 'inteiro', escopo: 'texto' },
    protegidas: ['user_id', 'criado_em'],
    geraId: true,
  },
  transacoes: {
    chave: 'id',
    colunas: {
      id: 'uuid', ...comum, tipo: 'texto', descricao: 'texto', valor: 'numero', data: 'data', categoria: 'texto',
      escopo: 'texto', cartao_id: 'uuid', ...parcelas,
    },
    protegidas: ['user_id', 'criado_em'],
    geraId: true,
  },
  contas: {
    chave: 'id',
    colunas: {
      id: 'uuid', ...comum, tipo: 'texto', descricao: 'texto', valor: 'numero', vencimento: 'data', categoria: 'texto',
      escopo: 'texto', status: 'texto', pago_em: 'data', ...parcelas,
    },
    protegidas: ['user_id', 'criado_em'],
    geraId: true,
  },
  orcamentos: {
    chave: 'id',
    colunas: { id: 'uuid', ...comum, categoria: 'texto', limite: 'numero', escopo: 'texto' },
    protegidas: ['user_id', 'criado_em'],
    geraId: true,
  },
  metas: {
    chave: 'id',
    colunas: { id: 'uuid', ...comum, nome: 'texto', valor_alvo: 'numero', valor_atual: 'numero', prazo: 'data', escopo: 'texto' },
    protegidas: ['user_id', 'criado_em'],
    geraId: true,
  },
  investimentos: {
    chave: 'id',
    colunas: {
      id: 'uuid', ...comum, nome: 'texto', tipo: 'texto', valor_investido: 'numero', valor_atual: 'numero', data: 'data', escopo: 'texto',
    },
    protegidas: ['user_id', 'criado_em'],
    geraId: true,
  },
}

export class ErroDados extends Error {
  status = 400
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/

export function tabela(nome: unknown): Tabela {
  if (typeof nome !== 'string' || !Object.hasOwn(TABELAS, nome)) throw new ErroDados('Tabela não encontrada.')
  return TABELAS[nome]
}

export function coluna(t: Tabela, nome: unknown): string {
  if (typeof nome !== 'string' || !Object.hasOwn(t.colunas, nome)) throw new ErroDados('Coluna inválida.')
  return nome
}

/** Confere e converte um valor para o tipo da coluna. Lança erro amigável se não servir. */
export function valorDe(t: Tabela, col: string, v: unknown): unknown {
  if (v === null || v === undefined) return null
  const tipo = t.colunas[col]
  switch (tipo) {
    case 'texto':
      if (typeof v !== 'string') throw new ErroDados('Dados inválidos.')
      if (v.length > 2000) throw new ErroDados('Texto muito longo.')
      if ((col === 'nome_jarvis' || col === 'nome_usuario') && v.length > 40) throw new ErroDados('O nome deve ter até 40 caracteres.')
      if (col === 'nome_jarvis' && !v.trim()) throw new ErroDados('Informe um nome para o assistente.')
      if (col === 'tema' && !['dark', 'light', 'system'].includes(v)) throw new ErroDados('Tema inválido.')
      return v
    case 'numero': {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
      if (typeof n !== 'number' || !Number.isFinite(n)) throw new ErroDados('Valor inválido.')
      return Math.round(n * 100) / 100
    }
    case 'inteiro': {
      const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
      if (typeof n !== 'number' || !Number.isInteger(n)) throw new ErroDados('Número inválido.')
      if ((col === 'voz_ativa' || col === 'modo_compacto') && n !== 0 && n !== 1) throw new ErroDados('Preferência inválida.')
      return n
    }
    case 'data': {
      if (typeof v !== 'string' || !DATA.test(v)) throw new ErroDados('Data inválida.')
      const d = new Date(v + 'T00:00:00Z')
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new ErroDados('Data inválida.')
      return v
    }
    case 'uuid':
      if (typeof v !== 'string' || !UUID.test(v)) throw new ErroDados('Identificador inválido.')
      return v.toLowerCase()
    case 'momento':
      if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) throw new ErroDados('Data inválida.')
      return v
  }
}

/** Monta a linha a gravar: só colunas conhecidas e não protegidas, com tipos conferidos. */
export function linhaParaGravar(t: Tabela, valores: unknown, inserindo: boolean): Record<string, unknown> {
  if (!valores || typeof valores !== 'object' || Array.isArray(valores)) throw new ErroDados('Dados inválidos.')
  const linha: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(valores as Record<string, unknown>)) {
    if (!Object.hasOwn(t.colunas, k)) throw new ErroDados('Coluna inválida: ' + k.slice(0, 40))
    if (t.protegidas.includes(k)) continue
    if (k === 'id' && !inserindo) continue
    if (k === 'id' && (typeof v !== 'string' || !UUID.test(v))) continue
    linha[k] = valorDe(t, k, v)
  }
  if (inserindo && t.geraId && !linha.id) linha.id = crypto.randomUUID()
  return linha
}

/**
 * Regras de negócio que o navegador não pode decidir:
 * 1. Conta só Pessoal ou só Empresa: tudo é gravado nesse escopo, mesmo que o site mande outro.
 * 2. Um lançamento só pode usar cartão do próprio usuário.
 */
export async function aplicarRegras(banco: Banco, q: Banco['query'], nomeTabela: string, userId: string, linha: Record<string, unknown>) {
  const t = TABELAS[nomeTabela]
  if ('escopo' in t.colunas) {
    const [perfil] = await q('SELECT tipo FROM perfis WHERE user_id = ?', [userId])
    if (perfil?.tipo === 'pessoal' || perfil?.tipo === 'empresa') linha.escopo = perfil.tipo
  }
  if (nomeTabela === 'transacoes' && linha.cartao_id) {
    const [c] = await q('SELECT id FROM cartoes WHERE id = ? AND user_id = ?', [linha.cartao_id, userId])
    if (!c) throw new ErroDados('Cartão inválido.')
  }
  void banco
}
