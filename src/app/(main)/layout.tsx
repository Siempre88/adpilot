'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { PlanProvider } from '@/shared/lib/plan-context'
import { SyncStatus } from '@/shared/components/sync-status'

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
  // Cada sync exitoso cambia la key y remonta la página activa, para que
  // vuelva a pedir sus datos (las páginas cargan con fetch en useEffect).
  const [syncVersion, setSyncVersion] = useState(0)

  return (
    <PlanProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 min-w-0">
          <div className="mx-auto max-w-7xl px-6 py-8">
            <div className="mb-4 flex justify-end">
              <SyncStatus onSyncComplete={() => setSyncVersion(v => v + 1)} />
            </div>
            <div key={syncVersion}>{children}</div>
          </div>
        </main>
      </div>
    </PlanProvider>
  )
}
