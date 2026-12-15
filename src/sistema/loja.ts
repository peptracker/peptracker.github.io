// Pagamento na web e ativação por código (sem conta/login).
// Os preços vêm do app; o pagamento acontece fora (Pix/cartão) e o servidor só confirma o código.
import { repo } from '../dados/index.ts'
import { idioma, locale } from '../i18n.ts'
import {
  PRECOS_WEB,
  codigoFormatoValido,
  normalizarCodigo,
  planoAtivo,
  type Plano,
  type TipoPlano,
} from '../plano.ts'

export type Precos = Record<TipoPlano, { valor: number; moeda: 'BRL' | 'USD' }>

export function precosAtuais(): Precos {
  const moeda = idioma() === 'en' ? 'USD' : 'BRL'
  const p = PRECOS_WEB[moeda]
  return {
    mensal: { valor: p.mensal, moeda },
    anual: { valor: p.anual, moeda },
    vitalicio: { valor: p.vitalicio, moeda },
  }
}

export function fmtPreco(valor: number, moeda: string): string {
  return new Intl.NumberFormat(locale(), { style: 'currency', currency: moeda }).format(valor)
}

function envStr(chave: string): string | undefined {
  const v = (import.meta.env[chave] as string | undefined)?.trim()
  return v || undefined
}

export function linkCheckout(tipo: TipoPlano): string | undefined {
  const mapa: Record<TipoPlano, string> = {
    mensal: 'VITE_CHECKOUT_MENSAL',
    anual: 'VITE_CHECKOUT_ANUAL',
    vitalicio: 'VITE_CHECKOUT_VITALICIO',
  }
  return envStr(mapa[tipo])
}

export function linkGerenciar(): string | undefined {
  return envStr('VITE_GERENCIAR_PLANO')
}

export type MotivoErroAtivacao = 'formato' | 'invalido' | 'expirado' | 'cancelado' | 'rede' | 'sem-servidor'

export type ResultadoAtivacao =
  | { ok: true; tipo: TipoPlano; validoAte?: string }
  | { ok: false; motivo: MotivoErroAtivacao }

interface RespostaServidor {
  ok?: boolean
  ativo?: boolean
  tipo?: TipoPlano
  validoAte?: string
  motivo?: string
}

function ehTipoValido(t: unknown): t is TipoPlano {
  return t === 'mensal' || t === 'anual' || t === 'vitalicio'
}

/** Valida um código digitado no servidor e grava o plano localmente se ativo. */
export async function ativarCodigo(codigoBruto: string): Promise<ResultadoAtivacao> {
  if (!codigoFormatoValido(codigoBruto)) return { ok: false, motivo: 'formato' }
  const url = envStr('VITE_ATIVAR_CODIGO')
  if (!url) return { ok: false, motivo: 'sem-servidor' }
  const codigo = normalizarCodigo(codigoBruto)
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ codigo }),
    })
    const d = (await r.json()) as RespostaServidor
    if (r.ok && d.ok && d.ativo && ehTipoValido(d.tipo)) {
      const novo: Plano = {
        tipo: d.tipo,
        em: new Date().toISOString(),
        ...(d.validoAte ? { validoAte: d.validoAte } : {}),
        codigo,
      }
      await repo.setConfig('plano', novo)
      return { ok: true, tipo: d.tipo, validoAte: d.validoAte }
    }
    if (r.ok && d.ok && d.ativo === false) {
      const motivo = d.motivo === 'expirado' || d.motivo === 'cancelado' ? d.motivo : 'invalido'
      return { ok: false, motivo }
    }
    return { ok: false, motivo: 'rede' }
  } catch {
    return { ok: false, motivo: 'rede' }
  }
}

/**
 * Revalida o código salvo ao abrir ou quando o usuário toca em "Verificar plano".
 * Retorna o tipo ativo, null se sem plano/expirado/cancelado, ou undefined se offline/sem servidor.
 */
export async function revalidarPlano(): Promise<TipoPlano | null | undefined> {
  const atual = await repo.getConfig('plano')
  if (!atual) return null
  if (!atual.codigo) {
    if (planoAtivo(atual)) return atual.tipo
    await repo.delConfig('plano')
    return null
  }
  const url = envStr('VITE_ATIVAR_CODIGO')
  if (!url) return undefined
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ codigo: atual.codigo }),
    })
    const d = (await r.json()) as RespostaServidor
    if (r.ok && d.ok && d.ativo && ehTipoValido(d.tipo)) {
      await repo.setConfig('plano', {
        tipo: d.tipo,
        em: new Date().toISOString(),
        ...(d.validoAte ? { validoAte: d.validoAte } : {}),
        codigo: atual.codigo,
      })
      return d.tipo
    }
    if (r.ok && d.ok && d.ativo === false) {
      await repo.delConfig('plano')
      return null
    }
    return undefined
  } catch {
    // offline ou servidor indisponível: preserva o plano local durante a carência de 7 dias
    if (!planoAtivo(atual)) {
      await repo.delConfig('plano')
      return null
    }
    return undefined
  }
}

/** Ao abrir o app: grava quando o limite entrou (1ª vez) e revalida o plano salvo. */
export async function iniciarLoja(): Promise<void> {
  if (!(await repo.getConfig('limiteDesde'))) await repo.setConfig('limiteDesde', new Date().toISOString())
  await revalidarPlano()
}
