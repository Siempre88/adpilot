'use client'

import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Clock, AlertTriangle } from 'lucide-react'

interface SyncState {
  last_sync: string | null
  stale: boolean
  syncing: boolean
}

async function fetchStatus(): Promise<SyncState | null> {
  try {
    const res = await fetch('/api/sync/status')
    if (!res.ok) return null
    return (await res.json()) as SyncState
  } catch {
    return null
  }
}

function formatTimeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `hace ${hours}h`
  return `hace ${Math.floor(hours / 24)}d`
}

export function SyncStatus({ onSyncComplete }: { onSyncComplete?: () => void }) {
  const [state, setState] = useState<SyncState>({ last_sync: null, stale: true, syncing: false })
  const [isSyncing, setIsSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // El auto-sync corre UNA sola vez por montaje. Si falla (token expirado, etc.)
  // no se reintenta solo: reintentar en bucle golpearía la API de Meta sin parar.
  const autoSyncTried = useRef(false)
  const running = useRef(false)

  async function triggerSync() {
    if (running.current) return
    running.current = true
    setIsSyncing(true)
    setError(null)

    try {
      const res = await fetch('/api/sync', { method: 'POST' })
      const data = await res.json().catch(() => null)
      const status = await fetchStatus()
      if (status) setState(status)

      if (res.ok && data?.ok) {
        onSyncComplete?.()
      } else {
        setError(data?.error || 'No se pudo sincronizar')
      }
    } catch {
      setError('Error de conexión al sincronizar')
    }

    running.current = false
    setIsSyncing(false)
  }

  useEffect(() => {
    let cancelled = false
    fetchStatus().then(status => {
      if (cancelled || !status) return
      setState(status)
      if (status.stale && !status.syncing && !autoSyncTried.current) {
        autoSyncTried.current = true
        triggerSync()
      }
    })
    return () => {
      cancelled = true
    }
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const syncing = state.syncing || isSyncing

  return (
    <div className="glass flex items-center gap-2 rounded-full px-3 py-1.5" title={error ?? undefined}>
      <div className="flex items-center gap-1.5 text-[10px] font-medium">
        {syncing ? (
          <>
            <RefreshCw className="h-3 w-3 animate-spin text-blue-300" />
            <span className="text-blue-300">Sincronizando</span>
          </>
        ) : error ? (
          <>
            <AlertTriangle className="h-3 w-3 text-amber-400" />
            <span className="max-w-[260px] truncate text-amber-300">{error}</span>
          </>
        ) : state.last_sync ? (
          <>
            <div className="h-1.5 w-1.5 rounded-full bg-green-400 shadow-[0_0_8px_rgba(34,197,94,0.6)]" />
            <span className="text-zinc-300">Actualizado {formatTimeAgo(state.last_sync)}</span>
          </>
        ) : (
          <>
            <Clock className="h-3 w-3 text-zinc-500" />
            <span className="text-zinc-500">Sin sincronizar</span>
          </>
        )}
      </div>

      {!syncing && (
        <button
          onClick={triggerSync}
          title="Sincronizar con Meta"
          aria-label="Sincronizar con Meta"
          className="rounded-full p-1 text-zinc-400 transition-all hover:bg-white/[0.08] hover:text-white"
        >
          <RefreshCw className="h-3 w-3" />
        </button>
      )}
    </div>
  )
}
