// Freemium na web: responde "tem Pago?". Regras puras (testadas em plano.test.ts); cobrança e
// ativação por código ficam em sistema/loja.ts.
import { estadoEfetivo } from './dominio/agenda.ts'
import type { Protocolo } from './dominio/tipos.ts'

export type TipoPlano = 'mensal' | 'anual' | 'vitalicio'

/** Último status do plano guardado no aparelho (sem ele: grátis). `em` = última verificação. */
export interface Plano {
  tipo: TipoPlano
  em: string
  validoAte?: string
  codigo?: string
}

export type Recurso = 'protocolos-ilimitados' | 'relatorio-completo' | 'antes-depois'

/** Dias após o vencimento em que o aparelho ainda mantém o Pago offline caso não consiga validar. */
export const CARENCIA_OFFLINE_DIAS = 7

/** Valores de referência na web (BRL para pt, USD para en). */
export const PRECOS_WEB = {
  BRL: { mensal: 14.9, anual: 89.9, vitalicio: 199.9 },
  USD: { mensal: 3.99, anual: 24.99, vitalicio: 59.99 },
} as const

const DIA_MS = 86_400_000

/** Padroniza o código digitado (maiúsculas, sem espaços, mantendo letras, números e hífen). */
export function normalizarCodigo(texto: string): string {
  return texto.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
}

/** Confere se o código tem pelo menos 6 letras ou números. */
export function codigoFormatoValido(texto: string): boolean {
  return normalizarCodigo(texto).replace(/-/g, '').length >= 6
}

/** O plano guardado no aparelho dá acesso ao Pago neste momento? */
export function planoAtivo(plano: Plano | undefined, agoraMs = Date.now()): boolean {
  if (!plano) return false
  if (plano.tipo === 'vitalicio' || !plano.validoAte) return true
  const fim = Date.parse(plano.validoAte)
  return !Number.isNaN(fim) && agoraMs <= fim + CARENCIA_OFFLINE_DIAS * DIA_MS
}

/** Os recursos pagos ficam liberados enquanto o plano estiver ativo. */
export function temAcesso(recurso: Recurso, plano: Plano | undefined, agoraMs = Date.now()): boolean {
  void recurso // hoje os três recursos pagos seguem a mesma regra
  return planoAtivo(plano, agoraMs)
}

/** Protocolos que contam no limite: os não encerrados (pausado conta; encerrado ou terminado não). */
export function ativos(protocolos: Protocolo[], hoje: string): number {
  return protocolos.filter((p) => estadoEfetivo(p, hoje) !== 'encerrado').length
}

/**
 * Só CRIAR (novo ou duplicar) passa pelo limite de 1 ativo. Os protocolos que já existem (de antes do
 * limite, de um backup antigo ou de quando a pessoa tinha o Pago) nunca são travados: ver, registrar,
 * editar, pausar e encerrar seguem livres, mesmo que sejam vários.
 */
export function podeCriarProtocolo(plano: Plano | undefined, protocolos: Protocolo[], hoje: string, agoraMs = Date.now()): boolean {
  return temAcesso('protocolos-ilimitados', plano, agoraMs) || ativos(protocolos, hoje) === 0
}
