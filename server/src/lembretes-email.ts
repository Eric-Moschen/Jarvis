import crypto from 'node:crypto'
import { Router } from 'express'
import type { Banco } from './database.js'
import { config } from './config.js'

const TIME_ZONE = 'America/Sao_Paulo'
const erro = (status: number, message: string) => Object.assign(new Error(message), { status })

function dataLocalISO(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}
function adicionarDias(iso: string, dias: number): string {
  const d = new Date(iso + 'T12:00:00.000Z')
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}
function escaparHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}
function segredoValido(recebido: string | undefined, esperado: string): boolean {
  if (!recebido) return false
  const a = Buffer.from(recebido)
  const b = Buffer.from(esperado)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function rotasLembretesEmail(banco: Banco) {
  const r = Router()

  r.get('/due-reminders', async (req, res, next) => {
    try {
      const secret = config.cronSecret
      const resendKey = config.resendApiKey
      const remetente = config.resendFromEmail
      if (!secret || secret.length < 32) throw erro(503, 'CRON_SECRET não está configurado corretamente.')
      if (!resendKey || !remetente) throw erro(503, 'Configure RESEND_API_KEY e RESEND_FROM_EMAIL no servidor.')
      if (!segredoValido(req.header('authorization')?.replace(/^Bearer\\s+/i, ''), secret)) {
        return res.status(401).json({ error: 'Não autorizado.' })
      }

      const hoje = dataLocalISO()
      const daquiDoisDias = adicionarDias(hoje, 2)
      const contas = await banco.query(
        `SELECT c.id, c.user_id, c.descricao, c.vencimento, u.email
         FROM contas c
         INNER JOIN usuarios u ON u.id = c.user_id
         WHERE c.tipo = 'pagar' AND c.status = 'pendente'
           AND c.vencimento IN (?, ?) AND u.email IS NOT NULL AND u.email <> ''`,
        [daquiDoisDias, hoje],
      )

      let enviados = 0
      let ignorados = 0
      for (const conta of contas) {
        // Revalida o status antes do envio para não avisar uma conta paga após a consulta inicial.
        const [aindaPendente] = await banco.query(
          "SELECT id FROM contas WHERE id = ? AND user_id = ? AND tipo = 'pagar' AND status = 'pendente' AND vencimento = ?",
          [conta.id, conta.user_id, conta.vencimento],
        )
        if (!aindaPendente) { ignorados++; continue }

        const tipo = String(conta.vencimento) === hoje ? 'due_today' : 'due_soon'
        const [claim] = await banco.query(
          `INSERT INTO email_reminders (id, user_id, conta_id, reminder_type, due_date, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (conta_id, reminder_type, due_date) DO NOTHING
           RETURNING id`,
          [crypto.randomUUID(), conta.user_id, conta.id, tipo, conta.vencimento, new Date().toISOString()],
        )
        if (!claim) { ignorados++; continue }

        const descricao = escaparHtml(conta.descricao)
        const vencimento = new Date(String(conta.vencimento) + 'T12:00:00').toLocaleDateString('pt-BR', { timeZone: TIME_ZONE })
        const hojeVence = tipo === 'due_today'
        const assunto = hojeVence ? 'Conta vence hoje' : 'Conta vence em 2 dias'
        const texto = hojeVence
          ? `Lembrete Jarvis: a conta "${String(conta.descricao)}" vence hoje (${vencimento}). Se já foi paga, atualize o status no Jarvis.`
          : `Lembrete Jarvis: a conta "${String(conta.descricao)}" vence em 2 dias (${vencimento}).`
        const html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033"><h2>${assunto}</h2><p>A conta <strong>${descricao}</strong> ${hojeVence ? 'vence hoje' : 'vence em 2 dias'} (${vencimento}).</p><p>${hojeVence ? 'Se já foi paga, atualize o status no Jarvis.' : 'Acesse o Jarvis para consultar os detalhes.'}</p><p style="color:#64748b;font-size:12px">Este aviso não contém valores financeiros. Você recebeu porque há uma conta pendente cadastrada em sua conta Jarvis.</p></div>`

        try {
          const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { authorization: `Bearer ${resendKey}`, 'content-type': 'application/json' },
            body: JSON.stringify({ from: remetente, to: [String(conta.email)], subject: assunto, text: texto, html }),
            signal: AbortSignal.timeout(15000),
            redirect: 'error',
          })
          if (!response.ok) {
            await banco.query('DELETE FROM email_reminders WHERE id = ?', [claim.id])
            console.error('[email-reminder] Resend recusou envio; HTTP', response.status)
            continue
          }
          await banco.query('UPDATE email_reminders SET sent_at = ? WHERE id = ?', [new Date().toISOString(), claim.id])
          enviados++
        } catch (e) {
          await banco.query('DELETE FROM email_reminders WHERE id = ?', [claim.id])
          console.error('[email-reminder] Falha temporária no envio:', e instanceof Error ? e.name : 'erro desconhecido')
        }
      }

      res.json({ ok: true, date: hoje, processed: contas.length, sent: enviados, skipped: ignorados })
    } catch (e) { next(e) }
  })

  return r
}
