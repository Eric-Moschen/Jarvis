// POST /api/db/:tabela: o mesmo formato de pedido do 1dollar Database, mas com o banco local.
// Toda consulta leva "user_id = usuário logado": ninguém lê, altera ou apaga dado de outra pessoa.
import { Router } from 'express'
import type { Banco, Linha } from './database.js'
import { exigeLogin(banco), type ReqLogada } from './auth.js'
import { ErroDados, aplicarRegras, coluna, linhaParaGravar, tabela, valorDe } from './tabelas.js'

const MAX_LINHAS = 1000
const MAX_INSERCAO = 500

type Filtro = { column: unknown; op: unknown; value: unknown }

export function rotasDados(banco: Banco) {
  const r = Router()

  r.post('/:tabela', exigeLogin(banco), async (req, res, next) => {
    try {
      const userId = (req as ReqLogada).userId
      const nome = req.params.tabela
      const t = tabela(nome)
      const corpo = req.body ?? {}
      const acao = corpo.action

      // WHERE: sempre começa pelo dono.
      const params: unknown[] = [userId]
      const partes: string[] = ['user_id = ?']
      const filtros: Filtro[] = Array.isArray(corpo.where) ? corpo.where : []
      if (filtros.length > 30) throw new ErroDados('Filtros demais.')
      for (const f of filtros) {
        const col = coluna(t, f.column)
        switch (f.op) {
          case 'eq':
            if (f.value === null) partes.push(`${col} IS NULL`)
            else partes.push(`${col} = ?`), params.push(valorDe(t, col, f.value))
            break
          case 'neq':
            if (f.value === null) partes.push(`${col} IS NOT NULL`)
            else partes.push(`(${col} <> ? OR ${col} IS NULL)`), params.push(valorDe(t, col, f.value))
            break
          case 'gt':
          case 'gte':
          case 'lt':
          case 'lte': {
            const op = { gt: '>', gte: '>=', lt: '<', lte: '<=' }[f.op]
            partes.push(`${col} ${op} ?`)
            params.push(valorDe(t, col, f.value))
            break
          }
          case 'like':
          case 'ilike':
            if (typeof f.value !== 'string' || f.value.length > 200) throw new ErroDados('Busca inválida.')
            if (f.op === 'ilike') partes.push(banco.dialeto === 'postgres' ? `${col}::text ILIKE ?` : `lower(${col}) LIKE lower(?)`)
            else partes.push(banco.dialeto === 'postgres' ? `${col}::text LIKE ?` : `${col} LIKE ?`)
            params.push(f.value)
            break
          case 'in': {
            if (!Array.isArray(f.value) || f.value.length > MAX_LINHAS) throw new ErroDados('Lista inválida.')
            if (f.value.length === 0) {
              partes.push('1 = 0')
              break
            }
            partes.push(`${col} IN (${f.value.map(() => '?').join(', ')})`)
            for (const v of f.value) params.push(valorDe(t, col, v))
            break
          }
          case 'is':
            partes.push(`${col} IS NULL`)
            break
          case 'isNot':
            partes.push(`${col} IS NOT NULL`)
            break
          default:
            throw new ErroDados('Filtro inválido.')
        }
      }
      const where = 'WHERE ' + partes.join(' AND ')

      if (acao === 'select' || acao === 'count') {
        if (acao === 'count') {
          const [l] = await banco.query(`SELECT COUNT(*) AS n FROM ${nome} ${where}`, params)
          return res.json({ count: Number(l?.n ?? 0) })
        }
        const cols = Array.isArray(corpo.columns) && corpo.columns.length ? corpo.columns.map((c: unknown) => coluna(t, c)).join(', ') : '*'
        const ordem = (Array.isArray(corpo.order) ? corpo.order : [])
          .slice(0, 5)
          .map((o: { column: unknown; desc?: unknown }) => `${coluna(t, o.column)} ${o.desc ? 'DESC' : 'ASC'}`)
        const limite = Math.min(Math.max(Number.isInteger(corpo.limit) ? corpo.limit : MAX_LINHAS, 0), MAX_LINHAS)
        const pulo = Math.max(Number.isInteger(corpo.offset) ? corpo.offset : 0, 0)
        const sql = `SELECT ${cols} FROM ${nome} ${where}${ordem.length ? ' ORDER BY ' + ordem.join(', ') : ''} LIMIT ${limite} OFFSET ${pulo}`
        const linhas = await banco.query(sql, params)
        return res.json({ data: linhas.map(semDono) })
      }

      if (acao === 'insert') {
        const lista = Array.isArray(corpo.values) ? corpo.values : [corpo.values]
        if (lista.length === 0 || lista.length > MAX_INSERCAO) throw new ErroDados('Quantidade de linhas inválida.')
        const criadas = await banco.transacao(async (q) => {
          const out: Linha[] = []
          for (const v of lista) {
            const linha = linhaParaGravar(t, v, true)
            linha.user_id = userId
            await aplicarRegras(banco, q, nome, userId, linha)
            const cols = Object.keys(linha)
            const rows = await q(
              `INSERT INTO ${nome} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING *`,
              cols.map((c) => linha[c]),
            )
            out.push(...rows)
          }
          return out
        })
        return res.json({ data: criadas.map(semDono) })
      }

      if (acao === 'update' || acao === 'delete') {
        if (filtros.length === 0) throw new ErroDados('Informe qual registro alterar.')
        if (acao === 'delete') {
          const linhas = await banco.query(`DELETE FROM ${nome} ${where} RETURNING *`, params)
          return res.json({ data: linhas.map(semDono) })
        }
        const linhas = await banco.transacao(async (q) => {
          const linha = linhaParaGravar(t, corpo.values, false)
          await aplicarRegras(banco, q, nome, userId, linha)
          const cols = Object.keys(linha)
          if (cols.length === 0) throw new ErroDados('Nada para alterar.')
          return q(`UPDATE ${nome} SET ${cols.map((c) => `${c} = ?`).join(', ')} ${where} RETURNING *`, [...cols.map((c) => linha[c]), ...params])
        })
        return res.json({ data: linhas.map(semDono) })
      }

      throw new ErroDados('Ação inválida.')
    } catch (e) {
      next(e)
    }
  })

  return r
}

// O site recebe o user_id do próprio usuário (igual à 1dollar); nunca vem linha de outro.
const semDono = (l: Linha) => l
