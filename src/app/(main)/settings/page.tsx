'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import {
  Settings, CheckCircle2, XCircle, AlertTriangle, Loader2,
  KeyRound, Link2, RefreshCw, Eye, EyeOff, Clock, Target, Building2, Plus,
} from 'lucide-react'
import { notifyAccountChanged, type ConnectedAccount } from '@/shared/components/account-switcher'

type MetaStatus = 'connected' | 'expired' | 'invalid' | 'missing' | null

interface ConnectionState {
  status: MetaStatus
  account_id: string | null
  account_name?: string
  expires?: string | null
  message: string
}

export default function SettingsPage() {
  const [connection, setConnection] = useState<ConnectionState | null>(null)
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [token, setToken] = useState('')
  const [accountId, setAccountId] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)

  // Cuentas conectadas + cuentas del token que aún no están conectadas
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([])
  const [available, setAvailable] = useState<{ account_id: string; name: string }[]>([])
  const [accountsLoading, setAccountsLoading] = useState(true)
  const [busyAccount, setBusyAccount] = useState<string | null>(null)
  const [accountsResult, setAccountsResult] = useState<{ ok: boolean; message: string } | null>(null)

  // Objetivos (metas personalizadas que usa el motor de scoring)
  const [goals, setGoals] = useState({ target_cpa: '', target_roas: '', monthly_budget: '' })
  const [goalsLoading, setGoalsLoading] = useState(true)
  const [savingGoals, setSavingGoals] = useState(false)
  const [goalsResult, setGoalsResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [goalsAreDefault, setGoalsAreDefault] = useState(false)
  const [goalsAccountName, setGoalsAccountName] = useState<string | null>(null)
  const [goalsCurrency, setGoalsCurrency] = useState('USD')

  async function loadStatus() {
    setLoading(true)
    try {
      const res = await fetch('/api/settings/meta')
      const data = await res.json()
      setConnection(data)
    } catch {
      setConnection({ status: 'invalid', account_id: null, message: 'Error al verificar' })
    }
    setLoading(false)
  }

  async function loadAccounts() {
    setAccountsLoading(true)
    try {
      const res = await fetch('/api/settings/meta/accounts?discover=1')
      const data = await res.json()
      if (data.ok) {
        setAccounts(data.accounts ?? [])
        setAvailable(data.available ?? [])
      }
    } catch {
      // la sección queda vacía
    }
    setAccountsLoading(false)
  }

  // Cambia la cuenta que se está viendo en toda la app.
  async function switchAccount(id: string) {
    setBusyAccount(id)
    setAccountsResult(null)
    try {
      const res = await fetch('/api/settings/meta/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: id }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        notifyAccountChanged({ currency: data.currency }) // el layout remonta esta página con la cuenta nueva
        return
      }
      setAccountsResult({ ok: false, message: data.message || 'No se pudo cambiar de cuenta' })
    } catch {
      setAccountsResult({ ok: false, message: 'Error de conexión' })
    }
    setBusyAccount(null)
  }

  // Conecta una cuenta detectada reutilizando el token ya guardado.
  async function connectAvailable(id: string) {
    setBusyAccount(id)
    setAccountsResult(null)
    try {
      const res = await fetch('/api/settings/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: id }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        notifyAccountChanged({ sync: true, currency: data.currency }) // cuenta nueva: traer sus campañas ya
        return
      }
      setAccountsResult({ ok: false, message: data.message || 'No se pudo conectar la cuenta' })
    } catch {
      setAccountsResult({ ok: false, message: 'Error de conexión' })
    }
    setBusyAccount(null)
  }

  async function loadGoals() {
    setGoalsLoading(true)
    try {
      const res = await fetch('/api/settings/goals')
      const data = await res.json()
      setGoals({
        target_cpa: data.target_cpa != null ? String(data.target_cpa) : '',
        target_roas: data.target_roas != null ? String(data.target_roas) : '',
        monthly_budget: data.monthly_budget != null ? String(data.monthly_budget) : '',
      })
      setGoalsAreDefault(Boolean(data.is_default))
      setGoalsAccountName(data.account_name ?? null)
      setGoalsCurrency(data.currency || 'USD')
    } catch {
      // deja los inputs vacíos
    }
    setGoalsLoading(false)
  }

  async function saveGoals() {
    // Cada meta es opcional, pero hace falta al menos una.
    const cpa = goals.target_cpa.trim() ? parseFloat(goals.target_cpa) : null
    const roas = goals.target_roas.trim() ? parseFloat(goals.target_roas) : null
    const budget = goals.monthly_budget.trim() ? parseFloat(goals.monthly_budget) : null
    if (cpa == null && roas == null) {
      setGoalsResult({ ok: false, message: 'Define al menos una meta: costo máximo por conversión o ROAS mínimo' })
      return
    }
    if ((cpa != null && !(cpa > 0)) || (roas != null && !(roas > 0)) || (budget != null && !(budget >= 0))) {
      setGoalsResult({ ok: false, message: 'Los valores deben ser números mayores a 0' })
      return
    }
    setSavingGoals(true)
    setGoalsResult(null)
    try {
      const res = await fetch('/api/settings/goals', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_cpa: cpa, target_roas: roas, monthly_budget: budget }),
      })
      const data = await res.json()
      setGoalsResult({ ok: data.ok, message: data.message })
      if (data.ok) setGoalsAreDefault(false)
    } catch {
      setGoalsResult({ ok: false, message: 'Error al guardar' })
    }
    setSavingGoals(false)
  }

  useEffect(() => { loadStatus(); loadAccounts(); loadGoals() }, [])

  // Con una cuenta ya conectada el token es opcional: se reutiliza el guardado.
  const hasAccounts = accounts.length > 0
  const canSubmit = Boolean(accountId.trim()) && (hasAccounts || Boolean(token.trim()))

  async function handleConnect() {
    if (!canSubmit) {
      setResult({ ok: false, message: hasAccounts ? 'El Account ID es requerido' : 'Token y Account ID son requeridos' })
      return
    }
    setConnecting(true)
    setResult(null)
    try {
      const res = await fetch('/api/settings/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim() || undefined, accountId: accountId.trim() }),
      })
      const data = await res.json()
      setResult({ ok: data.ok, message: data.message })
      if (data.ok) {
        setToken('')
        setAccountId('')
        // La cuenta conectada queda activa: el layout remonta esta página y el
        // selector, y sincroniza de inmediato (cuenta o token nuevos).
        notifyAccountChanged({ sync: true, currency: data.currency })
        return
      }
    } catch {
      setResult({ ok: false, message: 'Error de conexión' })
    }
    setConnecting(false)
  }

  const statusConfig = {
    connected: { icon: CheckCircle2, color: 'text-green-400', bg: 'bg-green-400/10', border: 'border-green-500/20', label: 'Conectado' },
    expired: { icon: AlertTriangle, color: 'text-amber-400', bg: 'bg-amber-400/10', border: 'border-amber-500/20', label: 'Expirado' },
    invalid: { icon: XCircle, color: 'text-red-400', bg: 'bg-red-400/10', border: 'border-red-500/20', label: 'Inválido' },
    missing: { icon: Link2, color: 'text-zinc-400', bg: 'bg-zinc-400/10', border: 'border-zinc-700', label: 'Sin conectar' },
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <Settings className="h-6 w-6 text-zinc-400" />
          Configuración
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500">Conecta y administra tus cuentas de Meta Ads</p>
      </div>

      {/* Connection Status */}
      <div className="glass rounded-2xl p-5">
        <h2 className="mb-4 text-sm font-semibold text-white">Estado de la cuenta activa</h2>

        {loading ? (
          <div className="flex items-center gap-2 py-4">
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
            <span className="text-sm text-zinc-400">Verificando conexión...</span>
          </div>
        ) : connection ? (
          <div className="space-y-3">
            {/* Status badge */}
            {(() => {
              const cfg = statusConfig[connection.status || 'missing']
              const Icon = cfg.icon
              return (
                <div className={cn('flex items-center justify-between rounded-lg border p-4', cfg.border, cfg.bg)}>
                  <div className="flex items-center gap-3">
                    <Icon className={cn('h-5 w-5', cfg.color)} />
                    <div>
                      <p className={cn('text-sm font-bold', cfg.color)}>{cfg.label}</p>
                      <p className="text-xs text-zinc-400">{connection.message}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    {connection.account_id && (
                      <p className="text-xs font-mono text-zinc-300">{connection.account_id}</p>
                    )}
                    {connection.account_name && connection.account_name !== connection.account_id && (
                      <p className="text-[10px] text-zinc-500">{connection.account_name}</p>
                    )}
                    {connection.expires && (
                      <div className="mt-1 flex items-center gap-1 text-[10px] text-zinc-500">
                        <Clock className="h-2.5 w-2.5" />
                        Expira: {new Date(connection.expires).toLocaleDateString()}
                      </div>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* Refresh button */}
            <button onClick={loadStatus}
              className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors">
              <RefreshCw className="h-3 w-3" /> Verificar de nuevo
            </button>
          </div>
        ) : null}
      </div>

      {/* Cuentas conectadas */}
      <div id="cuentas" className="glass scroll-mt-6 rounded-2xl p-5">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
          <Building2 className="h-4 w-4 text-zinc-400" />
          Tus cuentas publicitarias
        </h2>
        <p className="mb-4 text-xs text-zinc-500">
          AdPilot muestra una cuenta a la vez. Cámbiala aquí o desde el selector de arriba; los datos de las demás se conservan.
        </p>

        {accountsLoading ? (
          <div className="flex items-center gap-2 py-3">
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
            <span className="text-sm text-zinc-400">Cargando cuentas...</span>
          </div>
        ) : (
          <div className="space-y-2">
            {accounts.length === 0 && (
              <p className="text-xs text-zinc-500">Aún no hay cuentas conectadas.</p>
            )}

            {accounts.map(a => (
              <div key={a.account_id}
                className={cn('flex items-center justify-between gap-3 rounded-lg border px-4 py-3',
                  a.is_active ? 'border-blue-400/30 bg-blue-400/[0.06]' : 'border-white/[0.08] bg-white/[0.02]')}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{a.account_name}</p>
                  <p className="font-mono text-[10px] text-zinc-500">
                    {a.account_id}
                    {a.token_status !== 'active' && <span className="ml-2 font-sans text-amber-400">token expirado</span>}
                  </p>
                </div>
                {a.is_active ? (
                  <span className="shrink-0 rounded-full bg-blue-400/15 px-2.5 py-1 text-[10px] font-semibold text-blue-300">
                    Viendo ahora
                  </span>
                ) : (
                  <button onClick={() => switchAccount(a.account_id)} disabled={busyAccount !== null}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08] disabled:opacity-50">
                    {busyAccount === a.account_id && <Loader2 className="h-3 w-3 animate-spin" />}
                    Ver esta cuenta
                  </button>
                )}
              </div>
            ))}

            {available.length > 0 && (
              <div className="pt-3">
                <p className="mb-2 text-[11px] font-medium text-zinc-400">
                  Otras cuentas a las que tu token tiene acceso
                </p>
                <div className="space-y-2">
                  {available.map(a => (
                    <div key={a.account_id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-white/[0.12] px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-zinc-200">{a.name}</p>
                        <p className="font-mono text-[10px] text-zinc-500">{a.account_id}</p>
                      </div>
                      <button onClick={() => connectAvailable(a.account_id)} disabled={busyAccount !== null}
                        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50">
                        {busyAccount === a.account_id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                        Conectar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {accountsResult && (
              <div className={cn('rounded-lg px-3 py-2 text-xs',
                accountsResult.ok ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400')}>
                {accountsResult.message}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Connect Form */}
      <div className="glass rounded-2xl p-5">
        <h2 className="mb-1 text-sm font-semibold text-white">
          {hasAccounts ? 'Agregar cuenta o actualizar token' : 'Conectar cuenta de Meta Ads'}
        </h2>
        <p className="mb-4 text-xs text-zinc-500">
          {hasAccounts
            ? 'Para agregar otra cuenta basta su Account ID. Pega un token solo si el actual expiró: se actualiza en todas tus cuentas.'
            : 'Ingresa tu Access Token y Ad Account ID para conectar'}
        </p>

        <div className="space-y-3">
          {/* Token input */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Access Token{hasAccounts && <span className="ml-1 font-normal text-zinc-600">(opcional)</span>}
            </label>
            <div className="relative">
              <input value={token} onChange={e => setToken(e.target.value)}
                type={showToken ? 'text' : 'password'}
                placeholder="EAAYYL8CIY5YB..."
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-3 pr-10 font-mono text-xs text-white placeholder-white/30 outline-none transition-all focus:border-blue-400/50 focus:bg-white/[0.08]" />
              <button onClick={() => setShowToken(!showToken)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300">
                {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <p className="mt-1 text-[10px] text-zinc-600">
              Obtén tu token en developers.facebook.com/tools/explorer
            </p>
          </div>

          {/* Account ID input */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">Ad Account ID</label>
            <input value={accountId} onChange={e => setAccountId(e.target.value)}
              placeholder="act_212677000"
              className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-3 font-mono text-xs text-white placeholder-white/30 outline-none transition-all focus:border-blue-400/50 focus:bg-white/[0.08]" />
            <p className="mt-1 text-[10px] text-zinc-600">
              Formato: act_ seguido de números
            </p>
          </div>

          {/* Result message */}
          {result && (
            <div className={cn('rounded-lg px-3 py-2 text-xs',
              result.ok ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400')}>
              {result.ok ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : <XCircle className="mr-1 inline h-3 w-3" />}
              {result.message}
            </div>
          )}

          {/* Connect button */}
          <button onClick={handleConnect} disabled={connecting || !canSubmit}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed">
            {connecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            {connecting ? 'Conectando...' : hasAccounts ? 'Conectar cuenta' : 'Conectar'}
          </button>
        </div>
      </div>

      {/* Objetivos / Metas */}
      <div className="glass rounded-2xl p-5">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
          <Target className="h-4 w-4 text-zinc-400" />
          Metas de rentabilidad{goalsAccountName ? ` — ${goalsAccountName}` : ''}
        </h2>
        <p className="mb-4 text-xs text-zinc-500">
          Son por cuenta publicitaria: cada negocio tiene su propio margen. AdPilot las usa para decir si una campaña es rentable.
          Escríbelas en la moneda de esta cuenta ({goalsCurrency}).
          {goalsAreDefault && ' Esta cuenta aún no tiene metas, así que AdPilot muestra el costo por conversión pero no afirma si es bueno o malo.'}
        </p>

        {goalsLoading ? (
          <div className="flex items-center gap-2 py-3">
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
            <span className="text-sm text-zinc-400">Cargando objetivos...</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">Costo máximo por conversión ({goalsCurrency})</label>
                <input type="number" min="0" step="0.01" inputMode="decimal"
                  value={goals.target_cpa}
                  onChange={e => setGoals(g => ({ ...g, target_cpa: e.target.value }))}
                  placeholder="15"
                  className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-sm text-white placeholder-white/30 outline-none transition-all focus:border-blue-400/50 focus:bg-white/[0.08]" />
                <p className="mt-1 text-[10px] text-zinc-600">Lo más que puedes pagar por una venta o registro sin perder</p>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">ROAS mínimo (x)</label>
                <input type="number" min="0" step="0.1" inputMode="decimal"
                  value={goals.target_roas}
                  onChange={e => setGoals(g => ({ ...g, target_roas: e.target.value }))}
                  placeholder="2.5"
                  className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-sm text-white placeholder-white/30 outline-none transition-all focus:border-blue-400/50 focus:bg-white/[0.08]" />
                <p className="mt-1 text-[10px] text-zinc-600">Opcional. Solo si Meta mide el valor de tus ventas</p>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">Presupuesto mensual ({goalsCurrency})</label>
                <input type="number" min="0" step="1" inputMode="decimal"
                  value={goals.monthly_budget}
                  onChange={e => setGoals(g => ({ ...g, monthly_budget: e.target.value }))}
                  placeholder="3000"
                  className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-sm text-white placeholder-white/30 outline-none transition-all focus:border-blue-400/50 focus:bg-white/[0.08]" />
                <p className="mt-1 text-[10px] text-zinc-600">Referencia (opcional)</p>
              </div>
            </div>

            {goalsResult && (
              <div className={cn('rounded-lg px-3 py-2 text-xs',
                goalsResult.ok ? 'bg-green-400/10 text-green-400' : 'bg-red-400/10 text-red-400')}>
                {goalsResult.ok ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : <XCircle className="mr-1 inline h-3 w-3" />}
                {goalsResult.message}
              </div>
            )}

            <button onClick={saveGoals} disabled={savingGoals}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed">
              {savingGoals ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Target className="h-3.5 w-3.5" />}
              {savingGoals ? 'Guardando...' : 'Guardar metas'}
            </button>
            <p className="text-[10px] text-zinc-600">Tras guardar, sincroniza (botón de arriba) para que AdPilot recalcule con tus metas.</p>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="glass rounded-2xl p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">Información</h2>
        <div className="space-y-2 text-xs text-zinc-400">
          <p>• El token del Graph API Explorer dura cerca de 1 hora; uno de larga duración, unos 60 días</p>
          <p>• Para no renovarlo nunca, usa un token de usuario del sistema (System User) de tu Business Manager</p>
          <p>• AdPilot te avisa arriba cuando al token le quedan 7 días o menos</p>
          <p>• Tu token nunca se envía al navegador: solo se usa en el servidor</p>
          <p>• Los datos se sincronizan al abrir la app y, si está configurado, una vez al día de forma automática</p>
          <p>• Permisos necesarios: <code className="rounded bg-zinc-800 px-1 text-[10px]">ads_read</code></p>
        </div>
      </div>
    </div>
  )
}
