// Seletor visual de local de aplicação (vista de frente), reutilizando os polígonos de
// dominio/musculos.ts e o mapeamento de lado/região de dominio/locais.ts.
import { FRENTE } from '../dominio/musculos.ts'
import { ladoDoPoligono, lerLocal, type Lado, type Regiao } from '../dominio/locais.ts'
import { t, tSe } from '../i18n.ts'
import { vibrar } from './movimento.ts'

type RegiaoFrente = Exclude<Regiao, 'gluteo'>

const MUSCULO_REGIAO: Record<string, RegiaoFrente> = {
  abs: 'abdomen',
  obliques: 'abdomen',
  quadriceps: 'coxa',
  'front-deltoids': 'braco',
}

const LOCAL_POR_ZONA: Record<`${RegiaoFrente}-${Lado}`, string> = {
  'abdomen-E': 'Abdômen esq.',
  'abdomen-D': 'Abdômen dir.',
  'coxa-E': 'Coxa esq.',
  'coxa-D': 'Coxa dir.',
  'braco-E': 'Braço esq.',
  'braco-D': 'Braço dir.',
}

/** Alvos clicáveis (>= 44×44 px) alinhados aos polígonos no contêiner 200×200 (SVG 100×200 centralizado em x=50). */
const ZONAS: { local: string; estilo: string }[] = [
  { local: 'Braço dir.', estilo: 'left-[16px] top-[22px] h-[44px] w-[64px]' },
  { local: 'Braço esq.', estilo: 'right-[16px] top-[22px] h-[44px] w-[64px]' },
  { local: 'Abdômen dir.', estilo: 'left-[56px] top-[66px] h-[44px] w-[44px]' },
  { local: 'Abdômen esq.', estilo: 'right-[56px] top-[66px] h-[44px] w-[44px]' },
  { local: 'Coxa dir.', estilo: 'left-[54px] top-[110px] h-[46px] w-[46px]' },
  { local: 'Coxa esq.', estilo: 'right-[54px] top-[110px] h-[46px] w-[46px]' },
]

const PULSO_CENTRO: Record<string, readonly [number, number]> = {
  'Braço dir.': [22, 42],
  'Braço esq.': [78, 42],
  'Abdômen dir.': [44, 86],
  'Abdômen esq.': [56, 86],
  'Coxa dir.': [42, 134],
  'Coxa esq.': [58, 134],
}

function combinaLocal(alvo: { regiao: Regiao | null; lado: Lado | null } | null, regiao: RegiaoFrente, lado: Lado): boolean {
  return alvo !== null && alvo.regiao === regiao && (!alvo.lado || alvo.lado === lado)
}

export function MapaCorpo({
  valor,
  ultimo,
  aoMudar,
}: {
  valor: string | undefined
  ultimo?: string
  aoMudar: (local: string) => void
}) {
  const sel = valor ? lerLocal(valor) : null
  const ult = ultimo ? lerLocal(ultimo) : null
  const pulso = valor ? PULSO_CENTRO[valor] : undefined
  const escolher = (local: string) => {
    vibrar(10)
    aoMudar(local)
  }

  return (
    <div role="group" aria-label={t('Mapa corporal para escolher o local da aplicação')} className="flex flex-col items-center gap-1 rounded-xl border border-linha bg-sup px-3 py-2.5">
      <div className="relative h-[200px] w-[200px]">
        <span aria-hidden="true" className="pointer-events-none absolute top-1 left-2 text-xs font-medium text-fraco">{t('Dir.')}</span>
        <span aria-hidden="true" className="pointer-events-none absolute top-1 right-2 text-xs font-medium text-fraco">{t('Esq.')}</span>
        <svg viewBox="0 0 100 200" width="100" height="200" aria-hidden="true" className="mx-auto block">
          {FRENTE.flatMap(([musculo, pols]) =>
            pols.map((pontos, k) => {
              const regiao = MUSCULO_REGIAO[musculo]
              const lado = ladoDoPoligono(pontos, 'frente')
              const zona = regiao ? LOCAL_POR_ZONA[`${regiao}-${lado}`] : undefined
              const selecionado = regiao ? combinaLocal(sel, regiao, lado) : false
              const foiUltimo = regiao ? combinaLocal(ult, regiao, lado) : false

              let classe = 'fill-sup2 stroke-sup'
              let largura = 0.5
              let opacidade = 1
              if (selecionado) {
                classe = 'fill-selecionado stroke-acento'
                largura = 1.7
              } else if (foiUltimo) {
                classe = 'fill-aviso-fundo stroke-aviso'
                largura = 1.4
                opacidade = 0.75
              } else if (regiao) {
                classe = 'fill-linha stroke-borda'
                largura = 0.75
              }

              return (
                <polygon
                  key={`${musculo}-${k}`}
                  points={pontos}
                  className={zona ? `${classe} mapa-zona` : classe}
                  strokeWidth={largura}
                  strokeOpacity={opacidade}
                  strokeLinejoin="round"
                  onClick={zona ? () => escolher(zona) : undefined}
                />
              )
            }),
          )}
          {pulso && (
            <circle
              key={`pulso-${valor}`}
              cx={pulso[0]}
              cy={pulso[1]}
              r="9"
              className="mapa-pulso pointer-events-none fill-none stroke-acento"
              strokeWidth="1.6"
            />
          )}
        </svg>
        {ZONAS.map((z) => (
          <button
            key={z.local}
            type="button"
            aria-label={tSe(z.local)}
            aria-pressed={valor === z.local}
            onClick={() => escolher(z.local)}
            className={`absolute ${z.estilo} cursor-pointer rounded-lg bg-transparent transition-colors hover:bg-acento/10 focus-visible:outline-2 focus-visible:outline-acento`}
          />
        ))}
      </div>
      <span className="text-center text-xs text-fraco">
        {t('Frente')} · {t('esq./dir. = lado da pessoa')}
      </span>
    </div>
  )
}
