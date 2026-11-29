// AdPilot — Scoring: ¿la campaña sigue entregando?
// Meta no devuelve fila para un día sin impresiones, así que el motor, que
// suma "los días con datos", no nota que una campaña se detuvo: una ganadora
// que dejó de gastar hace 3 días seguía saliendo "Escalar".
// Aquí se mide el hueco entre el último día con entrega y hoy. Funciones puras.

/** Días completos sin entrega a partir de los cuales se avisa. */
export const NO_DELIVERY_MIN_DAYS = 2

export interface DeliveryInfo {
  /** Último día (YYYY-MM-DD) con impresiones dentro de la ventana, o null. */
  lastDeliveryDate: string | null
  /** Días COMPLETOS sin entrega después de ese día (hoy no cuenta: va a medias). */
  idleDays: number
  /** effective_status de Meta (ACTIVE, WITH_ISSUES, PAUSED...). */
  effectiveStatus?: string | null
}

interface DatedRow {
  date: string
  impressions?: number | string | null
  spend?: number | string | null
}

/** Fecha de hoy (YYYY-MM-DD) en la zona horaria de la cuenta publicitaria. */
export function todayInTimezone(timezone: string | null | undefined, now: Date = new Date()): string {
  try {
    // en-CA formatea como YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
  } catch {
    return now.toISOString().split('T')[0]
  }
}

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000)
}

export function deliveryInfo(
  rows: DatedRow[],
  today: string,
  effectiveStatus?: string | null
): DeliveryInfo {
  let last: string | null = null
  for (const r of rows) {
    const delivered = (Number(r.impressions) || 0) > 0 || (Number(r.spend) || 0) > 0
    if (delivered && (!last || r.date > last)) last = r.date
  }
  if (!last) return { lastDeliveryDate: null, idleDays: 0, effectiveStatus }

  const gap = dayNumber(today) - dayNumber(last)
  return {
    lastDeliveryDate: last,
    idleDays: Number.isFinite(gap) ? Math.max(0, gap - 1) : 0,
    effectiveStatus,
  }
}

/** true si Meta dice que la campaña debería estar entregando. */
export function shouldBeDelivering(effectiveStatus: string | null | undefined): boolean {
  if (!effectiveStatus) return true
  return ['ACTIVE', 'WITH_ISSUES', 'IN_PROCESS'].includes(effectiveStatus.toUpperCase())
}

export function stoppedDelivering(info: DeliveryInfo | undefined): info is DeliveryInfo {
  return Boolean(
    info &&
      info.lastDeliveryDate &&
      info.idleDays >= NO_DELIVERY_MIN_DAYS &&
      shouldBeDelivering(info.effectiveStatus)
  )
}

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

/** '2026-11-26' → '26 de noviembre'. */
export function spanishDate(date: string): string {
  const [, month, day] = date.split('-').map(Number)
  if (!month || !day || !MONTHS[month - 1]) return date
  return `${day} de ${MONTHS[month - 1]}`
}
