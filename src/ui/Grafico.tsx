// Gráfico de linha em SVG (sem biblioteca). Marca inícios de protocolo e mudanças de dose com linha
// tracejada e, se houver, a meta que a pessoa definiu (linha tracejada horizontal, verde).
import { useEffect, useId, useState } from 'react'
import { dataBr, dataEixo, difDias } from '../dominio/datas.ts'
import { fmtNum } from '../dominio/calculos.ts'
import { t } from '../i18n.ts'
import { vibrar } from './movimento.ts'

export interface Ponto {
  dia: string
  valor: number
}

export interface MarcoGrafico {
  dia: string
  rotulo: string
  tipo?: 'inicio' | 'dose'
}

interface MarcoPosicionado {
  dia: string
  tipo: 'inicio' | 'dose'
  xk: number
  texto?: string
  tx?: number
  ancora?: 'start' | 'end'
  linha: 0 | 1
}

const MAX_MARCOS_VIS = 5

function posicionarMarcos(marcos: MarcoGrafico[], d0: string, d1: string, x: (dia: string) => number, largura: number): { itens: MarcoPosicionado[]; linhasTexto: number } {
  const porDia = new Map<string, MarcoGrafico[]>()
  for (const k of marcos) {
    if (k.dia >= d0 && k.dia <= d1) porDia.set(k.dia, [...(porDia.get(k.dia) ?? []), k])
  }
  const compactados = [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, rs]) => {
      if (rs.length === 1) return { dia, rotulo: rs[0].rotulo, tipo: rs[0].tipo ?? ('inicio' as const) }
      const todasDose = rs.every((r) => r.tipo === 'dose')
      const todasInicio = rs.every((r) => r.tipo !== 'dose')
      const rotulo = todasDose
        ? t('{n} mudanças de dose', { n: rs.length })
        : todasInicio
          ? t('Início de {n} protocolos', { n: rs.length })
          : t('{n} marcos', { n: rs.length })
      return { dia, rotulo, tipo: todasDose ? ('dose' as const) : ('inicio' as const) }
    })
    .slice(-MAX_MARCOS_VIS)

  const ocupados: [number, number][][] = [[], []]
  const out: MarcoPosicionado[] = []
  let linhasTexto = 0

  // Prioriza os marcos mais recentes na alocação de rótulos para evitar sobreposição.
  for (let i = compactados.length - 1; i >= 0; i--) {
    const k = compactados[i]
    const xk = x(k.dia)
    const texto = k.rotulo.length > 22 ? k.rotulo.slice(0, 21) + '…' : k.rotulo
    const larg = texto.length * 7.2 + 4
    const candidatos: { tx: number; ancora: 'start' | 'end'; ini: number; fim: number }[] =
      xk > largura / 2
        ? [
            { tx: xk - 4, ancora: 'end', ini: xk - 4 - larg, fim: xk - 4 },
            { tx: xk + 4, ancora: 'start', ini: xk + 4, fim: xk + 4 + larg },
          ]
        : [
            { tx: xk + 4, ancora: 'start', ini: xk + 4, fim: xk + 4 + larg },
            { tx: xk - 4, ancora: 'end', ini: xk - 4 - larg, fim: xk - 4 },
          ]

    let colocado: Omit<MarcoPosicionado, 'dia' | 'tipo' | 'xk'> | null = null
    for (const linha of [0, 1] as const) {
      for (const c of candidatos) {
        if (c.ini < 4 || c.fim > largura - 4) continue
        const bate = ocupados[linha].some(([a, b]) => c.ini < b + 6 && a < c.fim + 6)
        if (!bate) {
          ocupados[linha].push([c.ini, c.fim])
          colocado = { texto, tx: c.tx, ancora: c.ancora, linha }
          linhasTexto = Math.max(linhasTexto, linha + 1)
          break
        }
      }
      if (colocado) break
    }

    out.push({ dia: k.dia, tipo: k.tipo, xk, ...(colocado ?? { linha: 0 }) })
  }

  return { itens: out.reverse(), linhasTexto }
}

export function Grafico({ pontos, marcos = [], unidade, altura = 170, largura = 340, descricao, meta, interativo = true }: { pontos: Ponto[]; marcos?: MarcoGrafico[]; unidade: string; altura?: number; descricao: string; meta?: number; largura?: number; interativo?: boolean }) {
  const id = useId()
  const gradId = `${id}-grad`
  const [sel, setSel] = useState<number | null>(null)
  const W = largura
  const H = altura
  const ordenados = [...pontos].sort((a, b) => a.dia.localeCompare(b.dia))
  const d0 = ordenados[0]?.dia ?? ''
  const d1 = ordenados[ordenados.length - 1]?.dia ?? ''
  const span = ordenados.length > 0 ? Math.max(1, difDias(d0, d1)) : 1
  const vals = [...ordenados.map((p) => p.valor), ...(meta !== undefined ? [meta] : [])]
  let min = vals.length > 0 ? Math.min(...vals) : 0
  let max = vals.length > 0 ? Math.max(...vals) : 1
  if (max - min < 1) {
    min -= 0.5
    max += 0.5
  }
  const baseE = 42
  const baseD = 10
  const x = (dia: string) => (ordenados.length === 1 ? (baseE + W - baseD) / 2 : baseE + (difDias(d0, dia) / span) * (W - baseE - baseD))
  const { itens: marcosVis, linhasTexto } = ordenados.length > 0 ? posicionarMarcos(marcos, d0, d1, x, W) : { itens: [], linhasTexto: 0 }
  const m = { e: baseE, d: baseD, t: linhasTexto >= 2 ? 42 : linhasTexto === 1 ? 28 : 18, b: 28 }
  const y = (v: number) => m.t + (1 - (v - min) / (max - min)) * (H - m.t - m.b)
  const linha = ordenados.map((p) => `${x(p.dia).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ')
  useEffect(() => setSel(null), [linha])
  if (ordenados.length === 0) return <p className="m-0 py-8 text-center text-sm text-fraco">{t('Sem registros no período.')}</p>
  const baseY = (H - m.b).toFixed(1)
  const areaPoints = `${linha} ${x(d1).toFixed(1)},${baseY} ${x(d0).toFixed(1)},${baseY}`
  const meio = ordenados[Math.floor(ordenados.length / 2)].dia
  const eixo = [...new Set([d0, meio, d1])]
  const ativo = interativo && sel !== null ? ordenados[sel] : undefined
  return (
    <figure className="m-0">
      {ativo && (
        <button
          type="button"
          data-grafico-leitura=""
          onClick={() => setSel(null)}
          className="anima-troca mb-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-linha bg-fundo px-3 py-2 text-left text-sm"
        >
          <span className="font-medium text-fraco">{dataBr(ativo.dia)}</span>
          <span className="font-mono text-base font-semibold text-texto">{fmtNum(ativo.valor, 1)} {unidade}</span>
        </button>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full text-acento" role="img" aria-labelledby={id}>
        <title id={id}>{descricao}</title>
        {ordenados.length > 1 && (
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.13" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
        )}
        {[min, (min + max) / 2, max].map((v) => (
          <g key={v}>
            <line x1={m.e} x2={W - m.d} y1={y(v)} y2={y(v)} className="stroke-linha" strokeWidth="1" />
            <text x={m.e - 6} y={y(v) + 4} textAnchor="end" fontSize="14" className="fill-fraco">{fmtNum(v, 1)}</text>
          </g>
        ))}
        {marcosVis.map((k) => (
          <g key={`${k.dia}-${k.tipo}-${k.texto ?? 'linha'}`}>
            <line
              x1={k.xk}
              x2={k.xk}
              y1={m.t - 4}
              y2={H - m.b}
              className={k.tipo === 'dose' ? 'stroke-acento' : 'stroke-fraco'}
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            {k.texto && k.tx !== undefined && (
              <text
                x={k.tx}
                textAnchor={k.ancora}
                y={k.linha === 0 ? 14 : 29}
                fontSize="13"
                fontWeight="600"
                className={k.tipo === 'dose' ? 'fill-acento' : 'fill-suave'}
              >
                {k.texto}
              </text>
            )}
          </g>
        ))}
        {meta !== undefined && (
          <g>
            <line x1={m.e} x2={W - m.d} y1={y(meta)} y2={y(meta)} className="stroke-ok" strokeWidth="1.5" strokeDasharray="5 4" />
            <text x={W - m.d} y={y(meta) + (y(meta) < m.t + 16 ? 16 : -5)} textAnchor="end" fontSize="13" fontWeight="600" className="fill-ok">{t('Meta')} {fmtNum(meta, 1)} {unidade}</text>
          </g>
        )}
        {ordenados.length > 1 && <polygon key={'a-' + linha} points={areaPoints} fill={`url(#${gradId})`} className="grafico-area" />}
        {ativo && (
          <line
            x1={x(ativo.dia)}
            x2={x(ativo.dia)}
            y1={m.t - 4}
            y2={H - m.b}
            className="stroke-acento/45"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
        )}
        <polyline key={linha} points={linha} pathLength={1} className="grafico-linha" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {ordenados.map((p, i) => {
          const px = x(p.dia)
          const py = y(p.valor)
          const ponto = <circle className="grafico-ponto" cx={px} cy={py} r="4" fill="currentColor" />
          if (!interativo) return <circle key={`${i}-${p.dia}-${p.valor}-${linha}`} className="grafico-ponto" cx={px} cy={py} r="4" fill="currentColor" />
          const alternar = () => {
            vibrar(8)
            setSel((cur) => (cur === i ? null : i))
          }
          return (
            <g
              key={`${i}-${p.dia}-${p.valor}-${linha}`}
              data-grafico-ponto={p.dia}
              role="button"
              tabIndex={0}
              aria-label={`${dataBr(p.dia)}: ${fmtNum(p.valor, 1)} ${unidade}`}
              aria-pressed={sel === i}
              className="cursor-pointer outline-none"
              onClick={alternar}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  alternar()
                }
              }}
            >
              <circle cx={px} cy={py} r="16" fill="transparent" />
              {sel === i && <circle cx={px} cy={py} r="7.5" className="fill-selecionado stroke-acento" strokeWidth="1.5" />}
              {ponto}
            </g>
          )
        })}
        {ordenados.length > 1 && eixo.map((d) => (
          <text key={d} x={x(d)} y={H - 6} textAnchor={d === d0 ? 'start' : d === d1 ? 'end' : 'middle'} fontSize="14" className="fill-fraco">{dataEixo(d)}</text>
        ))}
      </svg>
      <figcaption className="sr-only">{t('Valores em {u}', { u: unidade })}</figcaption>
    </figure>
  )
}
