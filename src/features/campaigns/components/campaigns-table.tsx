'use client'

import { useEffect, useState } from 'react'
import { cn, formatCurrency, formatMoney, formatPercent } from '@/lib/utils'
import {
  ArrowUpDown, Loader2, TrendingUp, Pause, Eye, Palette, Target, Clock,
  Filter, TrendingDown, ExternalLink, Info, AlertTriangle,
} from 'lucide-react'
import type { CampaignClassification, CampaignWithMetrics, RecommendationAction, RecommendationConfidence } from '@/shared/types/database'

const classificationStyles: Record<CampaignClassification, { label: string; className: string }> = {
  winner: { label: 'Ganadora', className: 'bg-green-400/10 text-green-400' },
  healthy: { label: 'Saludable', className: 'bg-emerald-400/10 text-emerald-400' },
  at_risk: { label: 'En Riesgo', className: 'bg-yellow-400/10 text-yellow-400' },
  loser: { label: 'Perdedora', className: 'bg-red-400/10 text-red-400' },
  learning: { label: 'Aprendiendo', className: 'bg-zinc-400/10 text-zinc-400' },
  no_data: { label: 'Sin datos', className: 'bg-zinc-500/10 text-zinc-500' },
  new: { label: 'Nueva', className: 'bg-zinc-400/10 text-zinc-400' },
}

const recIcons: Record<RecommendationAction, typeof TrendingUp> = {
  SCALE: TrendingUp, MONITOR: Eye, PAUSE: Pause,
  REVIEW_CREATIVE: Palette, REVIEW_TARGETING: Target, WAIT: Clock,
  FIX_LANDING: ExternalLink, REDUCE_BUDGET: TrendingDown,
  CHECK_DELIVERY: AlertTriangle,
}

const recColors: Record<RecommendationAction, string> = {
  SCALE: 'text-green-400', MONITOR: 'text-blue-400', PAUSE: 'text-red-400',
  REVIEW_CREATIVE: 'text-purple-400', REVIEW_TARGETING: 'text-orange-400', WAIT: 'text-zinc-400',
  FIX_LANDING: 'text-amber-400', REDUCE_BUDGET: 'text-red-300',
  CHECK_DELIVERY: 'text-amber-400',
}

const confidenceDots: Record<RecommendationConfidence, { dots: number; color: string; label: string }> = {
  high: { dots: 3, color: 'bg-green-400', label: 'Alta' },
  medium: { dots: 2, color: 'bg-yellow-400', label: 'Media' },
  low: { dots: 1, color: 'bg-zinc-500', label: 'Baja' },
}

type SortKey = 'name' | 'total_spend' | 'avg_ctr' | 'avg_cpc' | 'score'

const NO_VALUE = <span className="text-sm text-zinc-600">—</span>

// Sin datos no hay nota: un 0 en rojo se lee como "campaña pésima", y no lo es.
function ScoreBadge({ score, hasScore }: { score: number; hasScore: boolean }) {
  if (!hasScore) {
    return (
      <div title="Sin datos en el periodo"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/40 text-xs font-bold text-zinc-600">
        —
      </div>
    )
  }
  const color = score >= 70 ? 'text-green-400 border-green-500/30 bg-green-400/5'
    : score >= 45 ? 'text-yellow-400 border-yellow-500/30 bg-yellow-400/5'
    : score >= 20 ? 'text-orange-400 border-orange-500/30 bg-orange-400/5'
    : 'text-red-400 border-red-500/30 bg-red-400/5'
  return <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-bold', color)}>{score}</div>
}

function ConfidenceIndicator({ confidence }: { confidence: RecommendationConfidence }) {
  const c = confidenceDots[confidence]
  return (
    <div className="flex items-center gap-1" title={`Confianza: ${c.label}`}>
      {[1, 2, 3].map(d => <div key={d} className={cn('h-1.5 w-1.5 rounded-full', d <= c.dots ? c.color : 'bg-zinc-700')} />)}
    </div>
  )
}

// ─── Filter options ───
const recFilterOptions: { value: RecommendationAction | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'SCALE', label: 'Escalar' },
  { value: 'MONITOR', label: 'Vigilar' },
  { value: 'PAUSE', label: 'Pausar' },
  { value: 'CHECK_DELIVERY', label: 'Sin entrega' },
  { value: 'REVIEW_CREATIVE', label: 'Creativo' },
  { value: 'REVIEW_TARGETING', label: 'Segmentación' },
  { value: 'WAIT', label: 'Esperar' },
]

const scoreFilterOptions = [
  { value: 'ALL', label: 'Todo' },
  { value: '70', label: '70+' },
  { value: '45', label: '45+' },
  { value: 'LOW', label: '<45' },
]

const confFilterOptions: { value: RecommendationConfidence | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'Toda' },
  { value: 'high', label: 'Alta' },
  { value: 'medium', label: 'Media' },
  { value: 'low', label: 'Baja' },
]

export function CampaignsTable({ maxCampaigns }: { maxCampaigns?: number } = {}) {
  const [campaigns, setCampaigns] = useState<CampaignWithMetrics[]>([])
  const [loading, setLoading] = useState(true)
  const [sortKey, setSortKey] = useState<SortKey>('score')
  const [sortAsc, setSortAsc] = useState(false)
  const [days, setDays] = useState<number>(7)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showFilters, setShowFilters] = useState(false)
  // Por defecto solo se listan campañas con entrega en el periodo. Las demás
  // (terminadas, pausadas, publicaciones antiguas) quedan tras un filtro.
  const [showInactive, setShowInactive] = useState(false)

  // Filters
  const [recFilter, setRecFilter] = useState<RecommendationAction | 'ALL'>('ALL')
  const [scoreFilter, setScoreFilter] = useState('ALL')
  const [confFilter, setConfFilter] = useState<RecommendationConfidence | 'ALL'>('ALL')

  useEffect(() => {
    setLoading(true)
    fetch(`/api/campaigns?days=${days}`)
      .then(r => r.json())
      .then(data => { setCampaigns(data.campaigns || []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [days])

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc)
    else { setSortKey(key); setSortAsc(false) }
  }

  const withData = campaigns.filter(c => c.has_data !== false)
  const inactiveCount = campaigns.length - withData.length
  const visible = showInactive ? campaigns : withData

  // Apply plan limit
  const planLimited = maxCampaigns ? visible.slice(0, maxCampaigns) : visible

  // Apply filters
  let filtered = planLimited
  if (recFilter !== 'ALL') filtered = filtered.filter(c => c.recommendation?.action === recFilter)
  if (scoreFilter === '70') filtered = filtered.filter(c => c.score >= 70)
  else if (scoreFilter === '45') filtered = filtered.filter(c => c.score >= 45)
  else if (scoreFilter === 'LOW') filtered = filtered.filter(c => c.score < 45)
  if (confFilter !== 'ALL') filtered = filtered.filter(c => c.recommendation?.confidence === confFilter)

  const sorted = [...filtered].sort((a, b) => {
    const aVal = a[sortKey]; const bVal = b[sortKey]
    if (typeof aVal === 'string') return sortAsc ? aVal.localeCompare(bVal as string) : (bVal as string).localeCompare(aVal)
    return sortAsc ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number)
  })

  const activeFilters = [recFilter !== 'ALL', scoreFilter !== 'ALL', confFilter !== 'ALL'].filter(Boolean).length

  function SortHeader({ label, sortKeyName }: { label: string; sortKeyName: SortKey }) {
    return (
      <button onClick={() => handleSort(sortKeyName)}
        className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-zinc-400 hover:text-white transition-colors">
        {label}
        <ArrowUpDown className={cn('h-3 w-3', sortKey === sortKeyName ? 'text-blue-400' : 'text-zinc-600')} />
      </button>
    )
  }

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-blue-400" /></div>

  return (
    <div>
      {/* Controls row */}
      <div className="mb-4 flex items-center justify-between">
        {/* Time filter */}
        <div className="flex items-center gap-2">
          {[{ value: 1, label: 'Hoy' }, { value: 3, label: '3 días' }, { value: 7, label: '7 días' },
            { value: 14, label: '14 días' },
          ].map(d => (
            <button key={String(d.value)} onClick={() => setDays(d.value)}
              className={cn('rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                days === d.value ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
              {d.label}
            </button>
          ))}
        </div>

        {/* Filter toggle */}
        <button onClick={() => setShowFilters(!showFilters)}
          className={cn('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
            showFilters || activeFilters > 0 ? 'bg-blue-600/20 text-blue-400' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
          <Filter className="h-3.5 w-3.5" />
          Filtros{activeFilters > 0 && ` (${activeFilters})`}
        </button>
      </div>

      {/* Filters panel */}
      {showFilters && (
        <div className="mb-4 glass rounded-2xl p-4">
          <div className="grid grid-cols-3 gap-4">
            {/* Recommendation filter */}
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Decisión</p>
              <div className="flex flex-wrap gap-1.5">
                {recFilterOptions.map(o => (
                  <button key={o.value} onClick={() => setRecFilter(o.value)}
                    className={cn('rounded-md px-2 py-1 text-[10px] font-medium transition-colors',
                      recFilter === o.value ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            {/* Score filter */}
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Score</p>
              <div className="flex flex-wrap gap-1.5">
                {scoreFilterOptions.map(o => (
                  <button key={o.value} onClick={() => setScoreFilter(o.value)}
                    className={cn('rounded-md px-2 py-1 text-[10px] font-medium transition-colors',
                      scoreFilter === o.value ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            {/* Confidence filter */}
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Confianza</p>
              <div className="flex flex-wrap gap-1.5">
                {confFilterOptions.map(o => (
                  <button key={o.value} onClick={() => setConfFilter(o.value)}
                    className={cn('rounded-md px-2 py-1 text-[10px] font-medium transition-colors',
                      confFilter === o.value ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Count */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-zinc-500">
          {sorted.length} {sorted.length === 1 ? 'campaña' : 'campañas'}
          {showInactive ? '' : ' con actividad en el periodo'}
        </p>
        {inactiveCount > 0 && (
          <button onClick={() => setShowInactive(v => !v)}
            className="text-xs text-zinc-400 underline-offset-2 transition-colors hover:text-white hover:underline">
            {showInactive ? 'Ocultar las que no tienen actividad' : `Mostrar ${inactiveCount} sin actividad`}
          </button>
        )}
      </div>

      {sorted.length === 0 && (
        <div className="mb-3 rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-6 text-center text-sm text-zinc-400">
          Ninguna campaña tuvo entrega en este periodo.
          {inactiveCount > 0 && !showInactive && ' Puedes ver las demás con "Mostrar sin actividad".'}
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-zinc-800">
        <table className="w-full">
          <thead>
            <tr className="border-b border-zinc-800 bg-zinc-900/80">
              <th className="px-3 py-3 text-center"><SortHeader label="Score" sortKeyName="score" /></th>
              <th className="px-4 py-3 text-left"><SortHeader label="Campaña" sortKeyName="name" /></th>
              <th className="px-4 py-3 text-left"><span className="text-xs font-medium uppercase tracking-wider text-zinc-400">Decisión</span></th>
              <th className="px-3 py-3 text-center"><span className="text-xs font-medium uppercase tracking-wider text-zinc-400">Conf.</span></th>
              <th className="px-4 py-3 text-right"><SortHeader label="Gasto" sortKeyName="total_spend" /></th>
              <th className="px-4 py-3 text-right"><SortHeader label="CTR" sortKeyName="avg_ctr" /></th>
              <th className="px-4 py-3 text-right"><SortHeader label="CPC" sortKeyName="avg_cpc" /></th>
              <th className="px-4 py-3 text-right"><span className="text-xs font-medium uppercase tracking-wider text-zinc-400">Resultado</span></th>
              <th className="px-4 py-3 text-right"><span className="text-xs font-medium uppercase tracking-wider text-zinc-400">Costo / resultado</span></th>
              <th className="px-4 py-3 text-right"><span className="text-xs font-medium uppercase tracking-wider text-zinc-400" title="Ingresos que reporta tu píxel divididos entre el gasto">Retorno (ROAS)</span></th>
            </tr>
          </thead>
          <tbody>
            {sorted.map(c => {
              const style = classificationStyles[c.classification]
              const rec = c.recommendation
              const RecIcon = rec ? recIcons[rec.action] : Eye
              const recColor = rec ? recColors[rec.action] : 'text-zinc-400'
              const isExp = expanded === c.id
              const hasData = c.has_data !== false
              const hasScore = hasData && c.classification !== 'no_data'
              const undecided = c.classification === 'learning' || c.classification === 'new'
              const hasDelivery = c.total_impressions > 0

              return (
                <tr key={c.id} onClick={() => setExpanded(isExp ? null : c.id)}
                  className={cn('border-b border-zinc-800/50 cursor-pointer transition-colors',
                    isExp ? 'bg-zinc-800/40' : 'hover:bg-zinc-800/20')}>
                  <td className="px-3 py-3 text-center"><div className="flex justify-center"><ScoreBadge score={c.score} hasScore={hasScore} /></div></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="max-w-[200px] truncate text-sm font-medium text-white">{c.name}</span>
                      <span className={cn('whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium', style.className)}>{style.label}</span>
                    </div>
                    {c.objective_label && (
                      <p className="mt-0.5 text-[10px] text-zinc-500">Objetivo: {c.objective_label}</p>
                    )}
                    {isExp && rec && hasScore && (
                      <div className="mt-2 rounded-lg border border-zinc-700/50 bg-zinc-900/80 p-3 space-y-2.5">
                        {/* 1. Recommendation + Confidence */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <RecIcon className={cn('h-4 w-4', recColor)} />
                            <span className={cn('text-xs font-bold', recColor)}>{rec.label}</span>
                            <span className={cn('rounded-full px-2 py-0.5 text-[9px] font-medium', style.className)}>{style.label}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <ConfidenceIndicator confidence={rec.confidence} />
                            <span className="text-[10px] text-zinc-500">confianza {confidenceDots[rec.confidence].label.toLowerCase()}</span>
                          </div>
                        </div>
                        {/* 2. Explanation */}
                        {rec.explanation && (
                          <>
                            <div>
                              <p className={cn('text-[11px] font-semibold', recColor)}>{rec.explanation.headline}</p>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">{rec.explanation.reason}</p>
                            </div>
                            {/* 3. Trigger metrics */}
                            <div className="flex flex-wrap gap-1.5">
                              {rec.explanation.trigger_metrics.map((m, i) => (
                                <span key={i} className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-mono text-zinc-500">{m}</span>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {!hasScore ? (
                      <span className="text-xs text-zinc-600">Sin datos</span>
                    ) : undecided ? (
                      <div className="flex items-center gap-1.5" title="Con pocas horas o poco gasto no se recomienda ninguna acción">
                        <Clock className="h-3.5 w-3.5 text-zinc-400" />
                        <span className="text-xs font-medium text-zinc-400">Aún sin datos suficientes</span>
                      </div>
                    ) : rec && (
                      <div className="flex items-center gap-1.5">
                        <RecIcon className={cn('h-3.5 w-3.5', recColor)} />
                        <span className={cn('text-xs font-medium', recColor)}>{rec.label}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-center">
                    {rec && hasScore && !undecided && <div className="flex justify-center"><ConfidenceIndicator confidence={rec.confidence} /></div>}
                  </td>
                  <td className="px-4 py-3 text-right text-sm text-white">{hasDelivery || c.total_spend > 0 ? formatCurrency(c.total_spend) : NO_VALUE}</td>
                  <td className="px-4 py-3 text-right">
                    {hasDelivery ? (
                      <span className={cn('text-sm', c.avg_ctr >= 1.5 ? 'text-green-400' : c.avg_ctr >= 0.8 ? 'text-yellow-400' : 'text-red-400')}>
                        {formatPercent(c.avg_ctr)}
                      </span>
                    ) : NO_VALUE}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {c.total_clicks > 0 ? (
                      <span className={cn('text-sm', c.avg_cpc <= 1.5 ? 'text-green-400' : c.avg_cpc <= 3 ? 'text-yellow-400' : 'text-red-400')}>
                        {formatCurrency(c.avg_cpc)}
                      </span>
                    ) : NO_VALUE}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!hasDelivery ? NO_VALUE : c.result_count == null ? (
                      <span className="text-xs text-zinc-500" title="El objetivo de esta campaña no tiene un resultado comparable">No aplica</span>
                    ) : (
                      <div>
                        <p className="text-sm text-white">{c.result_count}</p>
                        <p className="text-[10px] text-zinc-500">{c.result_label}</p>
                      </div>
                    )}
                    {hasDelivery && c.measures_conversions === false && (
                      <p className="mt-0.5 text-[10px] text-zinc-600">no mide conversiones</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {hasDelivery && c.cost_per_result != null ? (
                      <div>
                        <p className="text-sm text-white">{formatCurrency(c.cost_per_result)}</p>
                        <p className="text-[10px] text-zinc-500">por {c.result_unit}</p>
                        {c.profitability_unknown && (
                          <p className="mt-0.5 text-[10px] text-amber-400" title="Define tu costo máximo por conversión en Configuración">
                            falta tu meta de costo
                          </p>
                        )}
                      </div>
                    ) : NO_VALUE}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {hasDelivery && c.has_revenue ? (
                      <div title="Calculado con el valor de compra que envía tu píxel. Si ese valor está en otra moneda, el retorno es incorrecto.">
                        <p className={cn('text-sm font-semibold', c.roas >= 2 ? 'text-green-400' : c.roas >= 1 ? 'text-yellow-400' : 'text-red-400')}>
                          {c.roas.toFixed(1)}x
                        </p>
                        <p className="text-[10px] text-zinc-500">ingresos {formatMoney(c.total_conversion_value, c.currency)}</p>
                        {c.avg_conversion_value != null && (
                          <p className="text-[10px] text-zinc-500">{formatMoney(c.avg_conversion_value, c.currency)} por {c.result_unit ?? 'conversión'}</p>
                        )}
                      </div>
                    ) : hasDelivery && c.measures_conversions ? (
                      <span className="text-[10px] text-zinc-600" title="Meta no reporta el valor de las conversiones de esta campaña">sin valor de venta</span>
                    ) : NO_VALUE}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-zinc-500">
        <Info className="mt-0.5 h-3 w-3 shrink-0" />
        <p>
          La nota y la decisión se calculan con los últimos 7 días y según el objetivo de cada campaña.
          El retorno usa el valor de compra que envía tu píxel, leído en la moneda de la cuenta publicitaria:
          si el píxel manda el precio en otra moneda, el retorno sale inflado o reducido.
          Los borradores no aparecen: Meta no entrega por su API las campañas sin publicar.
        </p>
      </div>
    </div>
  )
}
