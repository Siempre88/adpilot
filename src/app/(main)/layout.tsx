'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { PlanProvider } from '@/shared/lib/plan-context'
import { SyncStatus } from '@/shared/components/sync-status'
import {
  AccountSwitcher,
  ACCOUNT_CHANGED_EVENT,
  type AccountChangedDetail,
} from '@/shared/components/account-switcher'
import { getDisplayCurrency, restoreDisplayCurrency, setDisplayCurrency } from '@/lib/utils'

// Sidebar uses usePathname + usePlan (client-only hooks)
// Loading it with ssr:false prevents hydration mismatch
const Sidebar = dynamic(
  () => import('@/shared/components/sidebar').then(m => m.Sidebar),
  { ssr: false }
)

export default function MainLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Las páginas cargan sus datos con fetch en useEffect, así que para
  // refrescarlas se remontan cambiando la key:
  //  - dataVersion: tras un sync exitoso (solo la página).
  //  - account.version: al cambiar/conectar cuenta (página + selector + sync).
  //    Si la cuenta se acaba de conectar o cambió el token, forceSync obliga a
  //    sincronizar ya; si solo se cambió de cuenta, SyncStatus sincroniza solo
  //    cuando los datos de esa cuenta están viejos.
  //  - currency: la moneda de la cuenta activa. formatCurrency() la lee de un
  //    valor de módulo, así que al cambiar hay que volver a pintar la página.
  const [dataVersion, setDataVersion] = useState(0)
  const [account, setAccount] = useState({ version: 0, forceSync: false })
  // Arranca con la moneda recordada de la última visita, para no mostrar "$"
  // un instante en una cuenta que está en quetzales.
  const [currency, setCurrency] = useState(() => restoreDisplayCurrency())

  useEffect(() => {
    const onAccountChanged = (event: Event) => {
      const detail = (event as CustomEvent<AccountChangedDetail>).detail
      // La moneda se fija ANTES de remontar, para que la página nueva ya la use.
      if (detail?.currency) setCurrency(setDisplayCurrency(detail.currency))
      setAccount(prev => ({ version: prev.version + 1, forceSync: Boolean(detail?.sync) }))
    }
    window.addEventListener(ACCOUNT_CHANGED_EVENT, onAccountChanged)
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, onAccountChanged)
  }, [])

  // Confirma la moneda con el servidor: al entrar, al cambiar de cuenta y tras
  // cada sync (el primer sync de una cuenta es el que trae su moneda real).
  useEffect(() => {
    let cancelled = false
    fetch('/api/settings/meta/accounts')
      .then(r => r.json())
      .then(data => {
        if (cancelled || !data?.ok || !data.active_currency) return
        if (data.active_currency !== getDisplayCurrency()) {
          setCurrency(setDisplayCurrency(data.active_currency))
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [account.version, dataVersion])

  return (
    <PlanProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 min-w-0">
          <div className="mx-auto max-w-7xl px-6 py-8">
            <div key={`bar-${account.version}`} className="mb-4 flex flex-wrap items-center justify-end gap-2">
              <AccountSwitcher />
              <SyncStatus forceOnMount={account.forceSync} onSyncComplete={() => setDataVersion(v => v + 1)} />
            </div>
            <div key={`page-${account.version}-${dataVersion}-${currency}`}>{children}</div>
          </div>
        </main>
      </div>
    </PlanProvider>
  )
}
