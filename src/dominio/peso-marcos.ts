// Resumo de evolução do peso e marcos cronológicos de protocolo/dose (puros e testados).
// Os marcos são estritamente factuais: combinam inícios de protocolo e mudanças de dose registradas
// nas aplicações feitas, sem sugerir nem inferir relação de causa.
import type { Base } from '../dados/index.ts'
import { fmtDose } from './calculos.ts'
import { diaDe } from './datas.ts'
import { nomeProtocolo } from './nomes.ts'
import type { UnidadeDose } from './tipos.ts'
import { t } from '../i18n.ts'

export interface PontoPeso {
  dia: string
  valor: number
}

export interface ResumoEvolucaoPeso {
  inicio: number
  atual: number
  variacao: number
  inicioDia: string
  atualDia: string
}

export interface MarcoDose {
  dia: string
  rotulo: string
  tipo: 'inicio' | 'dose'
}

export type BaseMarcos = Pick<Base, 'protocolos' | 'itens' | 'aplicacoes' | 'subs'>

/** Resumo entre a primeira e a última pesagem (retorna null quando há menos de 2 pesagens). */
export function resumoEvolucaoPeso(serie: readonly PontoPeso[]): ResumoEvolucaoPeso | null {
  if (serie.length < 2) return null
  const ordenados = [...serie].sort((a, b) => a.dia.localeCompare(b.dia))
  const primeiro = ordenados[0]
  const ultimo = ordenados[ordenados.length - 1]
  const bruto = Math.round((ultimo.valor - primeiro.valor) * 1e4) / 1e4
  const variacao = Object.is(bruto, -0) ? 0 : bruto
  return {
    inicio: primeiro.valor,
    atual: ultimo.valor,
    variacao,
    inicioDia: primeiro.dia,
    atualDia: ultimo.dia,
  }
}

function compararDataHora(a: string, b: string): number {
  const ta = Date.parse(a)
  const tb = Date.parse(b)
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb
  return a.localeCompare(b)
}

/**
 * Marcos para o gráfico: inícios de protocolo + mudanças de dose registradas em aplicações feitas
 * (em ordem cronológica por item/substância, ex.: "2,5 mg → 5 mg").
 */
export function marcosDeDose(base: BaseMarcos): MarcoDose[] {
  const marcos: MarcoDose[] = base.protocolos.map((p) => ({
    dia: p.inicio,
    rotulo: t('Início {nome}', { nome: nomeProtocolo(p, base.itens, base.subs) }),
    tipo: 'inicio',
  }))

  const feitas = base.aplicacoes
    .filter((a) => a.status === 'feita' && Number.isFinite(a.doseValor) && a.doseValor > 0)
    .sort((a, b) => compararDataHora(a.dataHora, b.dataHora))

  const ultimaPorChave = new Map<string, { valor: number; unidade: UnidadeDose }>()
  for (const a of feitas) {
    const chave = a.itemId || a.substanciaId || a.protocoloId
    const anterior = ultimaPorChave.get(chave)
    if (!anterior) {
      ultimaPorChave.set(chave, { valor: a.doseValor, unidade: a.doseUnidade })
      continue
    }
    if (anterior.valor !== a.doseValor || anterior.unidade !== a.doseUnidade) {
      const d = new Date(a.dataHora)
      if (!Number.isNaN(d.getTime())) {
        marcos.push({
          dia: diaDe(d),
          rotulo: `${fmtDose(anterior.valor, anterior.unidade)} → ${fmtDose(a.doseValor, a.doseUnidade)}`,
          tipo: 'dose',
        })
      }
      ultimaPorChave.set(chave, { valor: a.doseValor, unidade: a.doseUnidade })
    }
  }

  return marcos.sort((a, b) => a.dia.localeCompare(b.dia) || (a.tipo === b.tipo ? 0 : a.tipo === 'inicio' ? -1 : 1))
}
