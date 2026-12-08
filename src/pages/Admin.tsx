import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Loader2, ShieldAlert } from 'lucide-react'
import { ai, type AiConfig, type AiSettings, type AiStatus } from '../lib/ai'
import { Button, Card, ErrorNote, Field, PageHeader, inputClass } from '../components/ui'

const DEFAULTS: AiSettings = {
  protocol: 'openai',
  provider: 'OpenAI',
  baseUrl: 'https://api.openai.com/v1',
  textModel: 'gpt-4o-mini',
  imageModel: 'gpt-image-1',
  perVisitorDay: 100,
  totalDay: 1000,
}

export function Admin() {
  const [status, setStatus] = useState<AiStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const loadStatus = useCallback(async () => {
    setLoading(true); setLoadError(null)
    try { setStatus(await ai.status()) }
    catch (e) { setLoadError(e instanceof Error ? e.message : 'Não consegui carregar a configuração.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void loadStatus() }, [loadStatus])

  return <div>
    <PageHeader title="Configurar IA" subtitle="Conecte qualquer provedor compatível com a API Chat Completions." />
    {loading ? <Card className="flex items-center gap-3 text-soft"><Loader2 className="animate-spin text-primary" size={18} /><span className="text-sm">Carregando configuração...</span></Card>
      : loadError ? <div className="space-y-3"><ErrorNote message={loadError} /><Button variant="ghost" onClick={() => void loadStatus()}>Tentar de novo</Button></div>
      : status ? <div className="space-y-6">
        <Card className="flex items-start gap-3">
          <KeyRound size={20} className={status.configured ? 'mt-0.5 text-income' : 'mt-0.5 text-soft'} />
          <div><p className="font-display text-base font-medium text-ink">{status.configured ? 'Provedor configurado' : 'IA não configurada'}</p>
            <p className="mt-1 text-sm text-soft">{status.configured ? `Chave protegida: ${status.hint ?? 'configurada'}` : 'Configure o provedor, modelo e chave de API.'}</p>
            {typeof status.usedToday === 'number' && <p className="mt-2 text-xs text-soft">Mensagens usadas hoje: {status.usedToday}</p>}
          </div>
        </Card>
        {!status.admin ? <Card className="flex items-start gap-3"><ShieldAlert size={20} className="mt-0.5 text-warn" /><p className="text-sm text-soft">Somente os e-mails cadastrados em ADMIN_EMAILS no backend podem alterar a configuração.</p></Card>
          : <ConfigForm status={status} onUpdated={setStatus} />}
      </div> : null}
  </div>
}

function ConfigForm({ status, onUpdated }: { status: AiStatus; onUpdated: (s: AiStatus) => void }) {
  const base = status.settings ?? DEFAULTS
  const [protocol, setProtocol] = useState(base.protocol ?? 'openai')
  const [provider, setProvider] = useState(base.provider)
  const [baseUrl, setBaseUrl] = useState(base.baseUrl)
  const [textModel, setTextModel] = useState(base.textModel)
  const [imageModel, setImageModel] = useState(base.imageModel)
  const [apiKey, setApiKey] = useState('')
  const [perVisitorDay, setPerVisitorDay] = useState(String(base.perVisitorDay))
  const [totalDay, setTotalDay] = useState(String(base.totalDay))
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null); setOk(null)
    if (!status.configured && !apiKey.trim()) return setError('Informe a chave de API do provedor.')
    const pv = Number(perVisitorDay), td = Number(totalDay)
    if (!Number.isInteger(pv) || pv < 1 || !Number.isInteger(td) || td < 1) return setError('Os limites devem ser números inteiros positivos.')
    const payload: AiConfig = { protocol, provider: provider.trim(), baseUrl: baseUrl.trim(), textModel: textModel.trim(), imageModel: imageModel.trim(), perVisitorDay: pv, totalDay: td, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }
    setSaving(true)
    try {
      const result = await ai.saveConfig(payload)
      setApiKey(''); setOk('Configuração salva. A chave permanece somente no servidor.')
      onUpdated({ ...status, configured: result.configured, hint: result.hint, settings: result.settings })
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar a configuração.') }
    finally { setSaving(false) }
  }

  async function remove() {
    if (!window.confirm('Remover a chave e a configuração do provedor?')) return
    setRemoving(true); setError(null); setOk(null)
    try { await ai.removeConfig(); setOk('Configuração removida.'); onUpdated({ ...status, configured: false, hint: null }) }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível remover a configuração.') }
    finally { setRemoving(false) }
  }

  return <Card>
    <h2 className="font-display text-lg font-semibold text-ink">Provedor e credenciais</h2>
    <p className="mt-1 text-sm text-soft">O Jarvis suporta APIs compatíveis com OpenAI Chat Completions, Anthropic Messages e Google Gemini. Provedores adicionais podem usar o protocolo OpenAI compatível.</p>
    <form onSubmit={save} className="mt-4 space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Protocolo/API">
          <select className={inputClass} value={protocol} onChange={e => setProtocol(e.target.value as AiSettings['protocol'])}>
            <option value="openai">OpenAI compatível</option><option value="anthropic">Anthropic Messages</option><option value="gemini">Google Gemini</option>
          </select>
        </Field>
        <Field label="Nome do provedor"><input className={inputClass} value={provider} onChange={e => setProvider(e.target.value)} placeholder="OpenRouter" /></Field>
        <Field label="URL base da API"><input className={inputClass} value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://openrouter.ai/api/v1" spellCheck={false} /></Field>
        <Field label="Modelo de texto"><input className={inputClass} value={textModel} onChange={e => setTextModel(e.target.value)} placeholder="modelo-texto" spellCheck={false} /></Field>
        <Field label="Modelo de imagem (opcional)"><input className={inputClass} value={imageModel} onChange={e => setImageModel(e.target.value)} placeholder="modelo-imagem" spellCheck={false} /></Field>
      </div>
      <Field label={status.configured ? 'Substituir chave de API (deixe em branco para manter)' : 'Chave de API'}>
        <input className={inputClass} type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={status.configured ? 'Chave já protegida no servidor' : 'Cole a chave do provedor'} autoComplete="new-password" spellCheck={false} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Mensagens por usuário/dia"><input className={inputClass} type="number" min="1" value={perVisitorDay} onChange={e => setPerVisitorDay(e.target.value)} /></Field>
        <Field label="Total de mensagens/dia"><input className={inputClass} type="number" min="1" value={totalDay} onChange={e => setTotalDay(e.target.value)} /></Field>
      </div>
      {error && <ErrorNote message={error} />}{ok && <p className="text-sm text-income">{ok}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="danger" onClick={() => void remove()} disabled={!status.configured || saving || removing}>{removing ? 'Removendo...' : 'Remover configuração'}</Button>
        <Button type="submit" disabled={saving || removing}>{saving ? 'Salvando...' : 'Salvar configuração'}</Button>
      </div>
    </form>
  </Card>
}
