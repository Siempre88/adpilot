'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Building2, ChevronDown, Loader2, Plus } from 'lucide-react'

export interface ConnectedAccount {
  account_id: string
  account_name: string
  token_status: string
  expires_at: string | null
  is_active: boolean
}

// Cualquier pantalla que conecte o cambie de cuenta dispara este evento para
// que el layout remonte la página activa con los datos de la cuenta nueva.
export const ACCOUNT_CHANGED_EVENT = 'adpilot:account-changed'

export function notifyAccountChanged() {
  window.dispatchEvent(new Event(ACCOUNT_CHANGED_EVENT))
}

export function AccountSwitcher() {
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/settings/meta/accounts')
      .then(r => r.json())
      .then(data => {
        if (!cancelled && data.ok) setAccounts(data.accounts ?? [])
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleChange(accountId: string) {
    setSwitching(true)
    setError(null)
    try {
      const res = await fetch('/api/settings/meta/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        notifyAccountChanged()
        return
      }
      setError(data.message || 'No se pudo cambiar de cuenta')
    } catch {
      setError('Error de conexión')
    }
    setSwitching(false)
  }

  if (loading || accounts.length === 0) return null

  const active = accounts.find(a => a.is_active) ?? accounts[0]

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-[10px] text-amber-300">{error}</span>}

      <div className="glass relative flex items-center gap-2 rounded-full py-1.5 pl-3 pr-2">
        {switching ? (
          <Loader2 className="h-3 w-3 animate-spin text-blue-300" />
        ) : (
          <Building2 className="h-3 w-3 text-zinc-400" />
        )}
        <label htmlFor="account-switcher" className="sr-only">
          Cuenta publicitaria
        </label>
        <select
          id="account-switcher"
          value={active.account_id}
          disabled={switching || accounts.length < 2}
          onChange={e => handleChange(e.target.value)}
          className="max-w-[220px] cursor-pointer appearance-none truncate bg-transparent pr-5 text-[11px] font-medium text-zinc-200 outline-none disabled:cursor-default"
        >
          {accounts.map(a => (
            <option key={a.account_id} value={a.account_id} className="bg-zinc-900 text-zinc-200">
              {a.account_name}
              {a.token_status !== 'active' ? ' (token expirado)' : ''}
            </option>
          ))}
        </select>
        {accounts.length > 1 && (
          <ChevronDown className="pointer-events-none absolute right-2.5 h-3 w-3 text-zinc-500" />
        )}
      </div>

      <Link
        href="/settings#cuentas"
        title="Agregar otra cuenta"
        aria-label="Agregar otra cuenta"
        className="glass rounded-full p-2 text-zinc-400 transition-all hover:text-white"
      >
        <Plus className="h-3 w-3" />
      </Link>
    </div>
  )
}
