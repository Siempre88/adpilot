import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { DEFAULT_CURRENCY, formatAmount, normalizeCurrency } from '@/lib/currency'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// ─── Moneda de pantalla (SOLO navegador) ───
// La moneda de la cuenta activa. La fija el layout (main) antes de pintar las
// páginas y la recuerda en localStorage para la siguiente visita. Es estado de
// UI del navegador: en el servidor NO se usa (ahí varias requests comparten
// módulo); los servicios reciben la moneda de forma explícita.
const CURRENCY_STORAGE_KEY = 'adpilot:currency'
let displayCurrency = DEFAULT_CURRENCY

export function getDisplayCurrency(): string {
  return displayCurrency
}

export function setDisplayCurrency(code: string | null | undefined): string {
  displayCurrency = normalizeCurrency(code)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, displayCurrency)
    } catch {}
  }
  return displayCurrency
}

/** Recupera la moneda recordada (para no mostrar "$" un instante en una cuenta en otra moneda). */
export function restoreDisplayCurrency(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(CURRENCY_STORAGE_KEY)
      if (saved) displayCurrency = normalizeCurrency(saved)
    } catch {}
  }
  return displayCurrency
}

/** Monto con el símbolo de la moneda indicada o, si no se indica, de la cuenta activa. */
export function formatCurrency(value: number, currency?: string | null): string {
  return formatAmount(value, currency ?? displayCurrency)
}

// Monto con el código de moneda explícito ("USD 2,094.00"). Se usa donde
// confundir la moneda cambia la conclusión (ingresos, valor por compra).
export function formatMoney(value: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      minimumFractionDigits: 2,
    }).format(value)
  } catch {
    return `${currency} ${value.toFixed(2)}`
  }
}

export function formatPercent(value: number): string {
  return `${value.toFixed(2)}%`
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

export function formatRoas(value: number): string {
  return `${value.toFixed(1)}x`
}
