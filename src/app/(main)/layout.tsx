'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { PlanProvider } from '@/shared/lib/plan-context'
import { SyncStatus } from '@/shared/components/sync-status'
import { AccountSwitcher, ACCOUNT_CHANGED_EVENT } from '@/shared/components/account-switcher'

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
  //  - accountVersion: al cambiar/conectar cuenta (página + selector + sync,
  //    para que SyncStatus sincronice la cuenta nueva si está desactualizada).
  const [dataVersion, setDataVersion] = useState(0)
  const [accountVersion, setAccountVersion] = useState(0)

  useEffect(() => {
    const onAccountChanged = () => setAccountVersion(v => v + 1)
    window.addEventListener(ACCOUNT_CHANGED_EVENT, onAccountChanged)
    return () => window.removeEventListener(ACCOUNT_CHANGED_EVENT, onAccountChanged)
  }, [])

  return (
    <PlanProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 min-w-0">
          <div className="mx-auto max-w-7xl px-6 py-8">
            <div key={`bar-${accountVersion}`} className="mb-4 flex flex-wrap items-center justify-end gap-2">
              <AccountSwitcher />
              <SyncStatus onSyncComplete={() => setDataVersion(v => v + 1)} />
            </div>
            <div key={`page-${accountVersion}-${dataVersion}`}>{children}</div>
          </div>
        </main>
      </div>
    </PlanProvider>
  )
}
