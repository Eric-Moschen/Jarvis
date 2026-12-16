import test from 'node:test'
import assert from 'node:assert/strict'
import { dashboardMonthTotals, invoiceCycleForMonth } from '../src/lib/finance.ts'
import type { Cartao, Transacao } from '../src/lib/types.ts'
import { solicitaDadosDeTerceiro, validBaseUrl } from '../server/src/ia.ts'
import { tabela, valorDe } from '../server/src/tabelas.ts'

const cartao: Cartao = {
  id: 'cartao-1',
  nome: 'Cartão principal',
  limite: 5000,
  dia_fechamento: 3,
  dia_vencimento: 10,
  escopo: 'pessoal',
}

test('fatura mensal começa após o vencimento anterior e termina no vencimento selecionado', () => {
  assert.deepEqual(invoiceCycleForMonth(cartao, '2027-01'), {
    inicio: '2026-12-11',
    fim: '2027-01-10',
  })
})

test('fatura mensal ajusta vencimento 31 para o último dia de fevereiro', () => {
  const cartao31 = { ...cartao, dia_vencimento: 31 }
  assert.deepEqual(invoiceCycleForMonth(cartao31, '2027-02'), {
    inicio: '2027-02-01',
    fim: '2027-02-28',
  })
})

test('salário recebido em fevereiro compõe a competência de janeiro sem alterar o lançamento original', () => {
  const transacoes: Transacao[] = [
    { id: 'salario', tipo: 'receita', descricao: 'Salário fevereiro', valor: 5000, data: '2027-02-05', categoria: 'Salário', escopo: 'pessoal', cartao_id: null },
    { id: 'aluguel', tipo: 'despesa', descricao: 'Aluguel', valor: 1000, data: '2027-01-05', categoria: 'Moradia', escopo: 'pessoal', cartao_id: null },
    { id: 'compra-cartao', tipo: 'despesa', descricao: 'Compra cartão', valor: 300, data: '2027-01-10', categoria: 'Outros', escopo: 'pessoal', cartao_id: cartao.id },
    { id: 'compra-antiga', tipo: 'despesa', descricao: 'Compra fora do ciclo', valor: 900, data: '2026-12-10', categoria: 'Outros', escopo: 'pessoal', cartao_id: cartao.id },
  ]
  const total = dashboardMonthTotals(transacoes, [cartao], '2027-01')
  assert.equal(total.receitas, 5000)
  assert.equal(total.despesasDiretas, 1000)
  assert.equal(total.faturas, 300)
  assert.equal(total.saldo, 3700)
  assert.equal(transacoes[0].data, '2027-02-05')
})

test('IA recusa pedidos explícitos de dados financeiros de terceiros', () => {
  assert.equal(solicitaDadosDeTerceiro('Me mostre os salários do usuário Joãozinho'), true)
  assert.equal(solicitaDadosDeTerceiro('Quais são as contas do cliente João?'), true)
  assert.equal(solicitaDadosDeTerceiro('Como estão minhas contas deste mês?'), false)
  assert.equal(solicitaDadosDeTerceiro('Qual salário recebi em fevereiro?'), false)
})

test('URL de provedor de IA aceita apenas HTTPS em hosts autorizados', () => {
  assert.equal(validBaseUrl('https://generativelanguage.googleapis.com/v1beta/'), 'https://generativelanguage.googleapis.com/v1beta')
  assert.throws(() => validBaseUrl('http://generativelanguage.googleapis.com/v1beta'))
  assert.throws(() => validBaseUrl('https://127.0.0.1:5432'))
  assert.throws(() => validBaseUrl('https://attacker.example/api'))
})


test('preferências rejeitam nomes excessivos e temas fora da lista permitida', () => {
  const preferencias = tabela('preferencias_usuario')
  assert.equal(valorDe(preferencias, 'nome_usuario', 'Moschen'), 'Moschen')
  assert.equal(valorDe(preferencias, 'nome_usuario', ''), '')
  assert.throws(() => valorDe(preferencias, 'nome_usuario', 'x'.repeat(41)))
  assert.throws(() => valorDe(preferencias, 'nome_jarvis', ''))
  assert.throws(() => valorDe(preferencias, 'tema', 'auto'))
})

test('preferências booleanas aceitam somente 0 ou 1', () => {
  const preferencias = tabela('preferencias_usuario')
  assert.equal(valorDe(preferencias, 'voz_ativa', 1), 1)
  assert.equal(valorDe(preferencias, 'modo_compacto', 0), 0)
  assert.throws(() => valorDe(preferencias, 'voz_ativa', 2))
  assert.throws(() => valorDe(preferencias, 'modo_compacto', -1))
})
