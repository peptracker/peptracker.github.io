// Calculadora avulsa (/estoque/calculadora): converte dose e diluição para unidades na seringa
// sem alterar o Estoque nem exigir protocolo. Permite iniciar um protocolo com os números digitados
// passando por /novo (respeitando o GuardaPago do freemium).
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { calcularSeringa, erroNumero, lerNumero } from '../dominio/calculos.ts'
import type { UnidadeDose } from '../dominio/tipos.ts'
import { SO_CONVERTE } from '../dominio/unidades.ts'
import { t, tSe } from '../i18n.ts'
import { Cabecalho, Chips, Tela } from '../ui/base.tsx'
import { useVoltar } from '../ui/navegar.ts'
import { ResultadosSeringa } from './calculadora-seringa.tsx'
import { BotaoPago, usePodeCriar } from './pago.tsx'

const UNIDADES_CALC: UnidadeDose[] = ['mg', 'mcg', 'mL', 'unidades']

export function CalculadoraRapida() {
  const nav = useNavigate()
  const voltarOu = useVoltar()
  const podeCriar = usePodeCriar()

  const [doseTxt, setDoseTxt] = useState('')
  const [unidade, setUnidade] = useState<UnidadeDose>('mcg')
  const [mgTxt, setMgTxt] = useState('')
  const [mlTxt, setMlTxt] = useState('')

  const doseTrim = doseTxt.trim()
  const doseNum = doseTrim ? lerNumero(doseTrim) : null
  const erroDose = doseTrim
    ? doseNum === null
      ? erroNumero(doseTxt, t('Digite só o número (ex.: 2,5).'))
      : !(doseNum > 0)
        ? t('Precisa ser maior que zero.')
        : null
    : null

  const c = calcularSeringa({
    mgFrasco: mgTxt,
    diluenteMl: mlTxt,
    dose: doseTxt,
    unidade,
    blend: false,
  })

  let falta: string | null = null
  if (c.falta === 'dose' && !erroDose) {
    falta =
      mgTxt.trim() || mlTxt.trim()
        ? t('Digite a dose e escolha a unidade acima para ver a conta.')
        : t('Preencha a dose, os mg do frasco e os mL de água para ver a conta.')
  } else if (c.falta === 'frasco' && !c.erros.mgFrasco && !c.erros.diluenteMl) {
    falta = t('Preencha quanto tem no frasco (mg) e quanto de água você colocou (mL) para ver a conta.')
  }

  const criarProtocolo = () => {
    const qs = new URLSearchParams()
    if (mgTxt.trim() && !c.erros.mgFrasco) qs.set('calcMg', mgTxt.trim())
    if (mlTxt.trim() && !c.erros.diluenteMl) qs.set('calcMl', mlTxt.trim())
    if (doseTrim && !erroDose) qs.set('dose', doseTrim)
    qs.set('un', unidade)
    nav(`/novo?${qs.toString()}`)
  }

  return (
    <Tela className="min-h-dvh">
      <Cabecalho titulo={t('Calculadora rápida')} voltar={() => voltarOu('/estoque')} />
      <p className="m-0 text-sm leading-relaxed text-fraco">
        {t('Converta uma dose para unidades na seringa sem mexer no Estoque nem nos protocolos.')}
      </p>

      <label className="rotulo text-sm">
        {t('Dose')}
        <input
          className="campo h-14 text-xl"
          inputMode="decimal"
          placeholder={t('Digite o número')}
          value={doseTxt}
          aria-invalid={!!erroDose}
          aria-describedby={erroDose ? 'calc-rapida-erro-dose' : undefined}
          onChange={(e) => setDoseTxt(e.target.value)}
        />
      </label>
      {erroDose && <p id="calc-rapida-erro-dose" role="alert" className="m-0 text-sm font-medium text-erro">{erroDose}</p>}

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-sm font-medium text-fraco">{t('Unidade')}</legend>
        <Chips rotulo={t('Unidade')} opcoes={UNIDADES_CALC.map((u) => ({ v: u, t: tSe(u) }))} valor={unidade} aoMudar={setUnidade} />
      </fieldset>

      <div className="grid grid-cols-2 items-end gap-3">
        <label className="rotulo text-sm">
          {t('No frasco (mg)')}
          <input
            className="campo"
            inputMode="decimal"
            placeholder={t('Ex.: 5')}
            value={mgTxt}
            aria-invalid={!!c.erros.mgFrasco}
            aria-describedby={c.erros.mgFrasco ? 'calc-rapida-erro-mg' : undefined}
            onChange={(e) => setMgTxt(e.target.value)}
          />
        </label>
        <label className="rotulo text-sm">
          {t('Água que você pôs (mL)')}
          <input
            className="campo"
            inputMode="decimal"
            placeholder={t('Ex.: 2')}
            value={mlTxt}
            aria-invalid={!!c.erros.diluenteMl}
            aria-describedby={c.erros.diluenteMl ? 'calc-rapida-erro-ml' : undefined}
            onChange={(e) => setMlTxt(e.target.value)}
          />
        </label>
      </div>
      {c.erros.mgFrasco && <p id="calc-rapida-erro-mg" role="alert" className="m-0 text-sm font-medium text-erro">{t('Frasco (mg):')} {c.erros.mgFrasco}</p>}
      {c.erros.diluenteMl && <p id="calc-rapida-erro-ml" role="alert" className="m-0 text-sm font-medium text-erro">{t('Água (mL):')} {c.erros.diluenteMl}</p>}

      <section aria-label={t('Resultado')} className="card flex flex-col gap-3 p-4">
        <ResultadosSeringa c={c} dose={doseNum} doseUnidade={unidade} falta={falta} />
        <p data-so-converte="" className="m-0 text-sm leading-snug font-medium text-fraco">{SO_CONVERTE()}</p>
      </section>

      <div className="mt-auto flex flex-col gap-2 pt-2">
        {podeCriar === false ? (
          <BotaoPago motivo="protocolo" className="btn-secundario">
            {t('Criar protocolo com esta conta')}
          </BotaoPago>
        ) : (
          <button type="button" className="btn-primario" disabled={c.unidadesExatas === null} onClick={criarProtocolo}>
            {t('Criar protocolo com esta conta')}
          </button>
        )}
      </div>
    </Tela>
  )
}
