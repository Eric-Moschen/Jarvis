import { useEffect, useState } from 'react'
import { Check, Loader2, Palette, Settings2, Volume2 } from 'lucide-react'
import { Button, Card, ErrorNote, Field, PageHeader, inputClass } from '../components/ui'
import { usePreferences, type Tema } from '../lib/PreferencesContext'

export function Configuracoes() {
  const prefs = usePreferences()
  const [nome, setNome] = useState(prefs.nome_jarvis)
  const [nomeUsuario, setNomeUsuario] = useState(prefs.nome_usuario)
  const [tema, setTema] = useState<Tema>(prefs.tema)
  const [voz, setVoz] = useState(prefs.voz_ativa)
  const [compacto, setCompacto] = useState(prefs.modo_compacto)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)

  useEffect(() => {
    setNome(prefs.nome_jarvis); setNomeUsuario(prefs.nome_usuario); setTema(prefs.tema); setVoz(prefs.voz_ativa); setCompacto(prefs.modo_compacto)
  }, [prefs.nome_jarvis, prefs.nome_usuario, prefs.tema, prefs.voz_ativa, prefs.modo_compacto])

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null); setSalvo(false); setSaving(true)
    try {
      await prefs.salvar({ nome_jarvis: nome.trim(), nome_usuario: nomeUsuario.trim(), tema, voz_ativa: voz, modo_compacto: compacto })
      setSalvo(true)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar suas preferências.')
    } finally { setSaving(false) }
  }

  return <div>
    <PageHeader title="Configurações" subtitle="Personalize sua experiência no Jarvis." />
    <form onSubmit={salvar} className="space-y-5">
      <Card>
        <div className="mb-4 flex items-center gap-2"><Settings2 size={19} className="text-primary" /><h2 className="font-display text-lg font-semibold text-ink">Assistente</h2></div>
        <Field label="Como a IA deve chamar você?" hint="Opcional. Esse nome será usado apenas como forma de tratamento nas respostas.">
          <input className={inputClass} maxLength={40} value={nomeUsuario} onChange={e => setNomeUsuario(e.target.value)} placeholder="Ex.: Moschen" autoComplete="nickname" />
        </Field>
        <div className="mt-4" />
        <Field label="Nome do assistente" hint="Esse nome será usado na interface e nas respostas da IA.">
          <input className={inputClass} maxLength={40} value={nome} onChange={e => setNome(e.target.value)} placeholder="Jarvis" />
        </Field>
        <label className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-line p-3">
          <span><span className="block text-sm font-medium text-ink">Respostas por voz</span><span className="text-xs text-soft">Permite leitura em voz alta das respostas.</span></span>
          <input type="checkbox" checked={voz} onChange={e => setVoz(e.target.checked)} className="h-4 w-4 accent-sky-400" />
        </label>
      </Card>
      <Card>
        <div className="mb-4 flex items-center gap-2"><Palette size={19} className="text-primary" /><h2 className="font-display text-lg font-semibold text-ink">Aparência</h2></div>
        <Field label="Tema">
          <select className={inputClass} value={tema} onChange={e => setTema(e.target.value as Tema)}>
            <option value="dark">Escuro</option><option value="light">Claro</option><option value="system">Seguir sistema</option>
          </select>
        </Field>
        <label className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-line p-3">
          <span><span className="block text-sm font-medium text-ink">Interface compacta</span><span className="text-xs text-soft">Reduz espaçamentos em telas compatíveis.</span></span>
          <input type="checkbox" checked={compacto} onChange={e => setCompacto(e.target.checked)} className="h-4 w-4 accent-sky-400" />
        </label>
      </Card>
      {erro && <ErrorNote message={erro} />}
      {salvo && <p className="flex items-center gap-2 text-sm text-income"><Check size={16} /> Preferências salvas.</p>}
      <div className="flex justify-end"><Button type="submit" disabled={saving || prefs.carregando}>{saving ? <Loader2 size={16} className="animate-spin" /> : <Volume2 size={16} />} Salvar preferências</Button></div>
    </form>
  </div>
}
