// AdPilot — Moneda de la cuenta publicitaria. Módulo puro (cliente y servidor).
//
// Meta entrega TODOS los montos (gasto, CPC, valor de compras, presupuestos) en
// la moneda de la cuenta publicitaria, no en dólares. Una cuenta en quetzales
// con "363.56 gastados" gastó Q363.56 (≈ US$47), no US$363.56.
//
// Dos consecuencias:
//  1. Mostrar: cada monto lleva el símbolo de SU cuenta (formatAmount).
//  2. Decidir: los umbrales del motor ("10 gastados antes de decidir", "CPC
//     bajo 0.50") están pensados en dólares y se escalan con moneyScale().

const SYMBOLS: Record<string, string> = {
  USD: '$',
  GTQ: 'Q',
  MXN: 'MX$',
  EUR: '€',
  GBP: '£',
  CAD: 'CA$',
  COP: 'COL$',
  PEN: 'S/',
  CLP: 'CLP$',
  ARS: 'AR$',
  BRL: 'R$',
  HNL: 'L',
  CRC: '₡',
  DOP: 'RD$',
  NIO: 'C$',
  BOB: 'Bs',
  PYG: '₲',
  UYU: '$U',
  PAB: 'B/.',
}

/** Unidades de la moneda por 1 USD, APROXIMADAS. Solo para escalar umbrales. */
const APPROX_PER_USD: Record<string, number> = {
  USD: 1,
  PAB: 1,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.37,
  GTQ: 7.7,
  MXN: 18,
  BRL: 5.5,
  PEN: 3.7,
  BOB: 6.9,
  HNL: 25,
  NIO: 36.7,
  DOP: 60,
  UYU: 40,
  CRC: 510,
  CLP: 950,
  ARS: 1000,
  COP: 4000,
  PYG: 7500,
}

export const DEFAULT_CURRENCY = 'USD'

export function normalizeCurrency(code: string | null | undefined): string {
  const c = (code ?? '').trim().toUpperCase()
  return /^[A-Z]{3}$/.test(c) ? c : DEFAULT_CURRENCY
}

export function currencySymbol(code: string | null | undefined): string {
  const c = normalizeCurrency(code)
  return SYMBOLS[c] ?? `${c} `
}

/**
 * Factor para llevar un umbral pensado en dólares a la moneda de la cuenta.
 * No es un tipo de cambio para convertir dinero del usuario: es una
 * aproximación para que "gastó lo suficiente para decidir" signifique lo mismo
 * en cualquier moneda. Moneda desconocida = 1 (se comporta como dólares).
 */
export function moneyScale(code: string | null | undefined): number {
  return APPROX_PER_USD[normalizeCurrency(code)] ?? 1
}

/** "Q363.56", "$1,204.00", "COL$45,000". */
export function formatAmount(value: number, currency?: string | null, decimals = 2): string {
  const n = Number.isFinite(value) ? value : 0
  const body = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
  return `${n < 0 ? '-' : ''}${currencySymbol(currency)}${body}`
}
