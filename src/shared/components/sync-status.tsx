'use client'

import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Clock, AlertTriangle } from 'lucide-react'

interface SyncState {
  last_sync: string | null
  stale: boolean
  syncing: boolean
  last_error?: string | null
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
  if (hours < 24) return `hace ${hours} h`
  const days = Math.floor(hours / 24)
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`
}

interface Props {
  onSyncComplete?: () => void
  /** Sincroniza al montar aunque los datos no estén viejos (tras conectar una cuenta o cambiar el token). */
  forceOnMount?: boolean
}

export function SyncStatus({ onSyncComplete, forceOnMount = false }: Props) {
  const [state, setState] = useState<SyncState>({ last_sync: null, stale: true, syncing: false })
  const [isSyncing, setIsSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // El auto-sync corre UNA sola vez por montaje. Si falla (token expirado, etc.)
  // no se reintenta solo: reintentar en bucle golpearía la API de Meta sin parar.
  const autoSyncTried = useRef(false)
  const running = useRef(false)

  // manual = el usuario pulsó el botón. Un sync automático que choca con el
  // límite de frecuencia no es un error que mostrar: los datos ya son recientes.
  async function triggerSync(manual: boolean) {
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
      } else if (!(res.status === 429 && !manual)) {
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
      if (autoSyncTried.current || status.syncing) return

      if (forceOnMount || status.stale) {
        autoSyncTried.current = true
        triggerSync(false)
      } else if (status.last_error) {
        // El último intento (p. ej. el programado de la madrugada) falló.
        setError(status.last_error)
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
    <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
      {error && !syncing && (
        <div role="alert"
          className="flex max-w-md items-start gap-1.5 rounded-2xl border border-amber-500/25 bg-amber-400/10 px-3 py-1.5 text-[11px] leading-snug text-amber-200">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="glass flex items-center gap-2 rounded-full px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[10px] font-medium">
          {syncing ? (
            <>
              <RefreshCw className="h-3 w-3 animate-spin text-blue-300" />
              <span className="text-blue-300">Sincronizando</span>
            </>
          ) : state.last_sync ? (
            <>
              <div className="h-1.5 w-1.5 rounded-full bg-green-400 shadow-[0_0_8px_rgba(34,197,94,0.6)]" />
              <span className="text-zinc-300" title={new Date(state.last_sync).toLocaleString()}>
                Última sincronización: {formatTimeAgo(state.last_sync)}
              </span>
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
            onClick={() => triggerSync(true)}
            title="Sincronizar con Meta"
            aria-label="Sincronizar con Meta"
            className="rounded-full p-1 text-zinc-400 transition-all hover:bg-white/[0.08] hover:text-white"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  )
}
