// Freemium na web: grátis tem 1 protocolo ativo (encerrados não contam) e nada que já existe é
// travado, nem o que chega por backup antigo. O plano fica só no aparelho (não vai no backup), e
// planos com validade têm 7 dias de carência offline antes de voltar ao grátis.
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { BancoLocal } from './dados/db.ts'
import { criarRepo } from './dados/repo.ts'
import { aplicarBackup, lerBackup, montarBackup } from './dados/backup.ts'
import type { Protocolo } from './dominio/tipos.ts'
import { ultimos30, type Relatorio } from './dominio/relatorio.ts'
import {
  CARENCIA_OFFLINE_DIAS,
  codigoFormatoValido,
  normalizarCodigo,
  planoAtivo,
  podeCriarProtocolo,
  temAcesso,
  type Plano,
  type Recurso,
} from './plano.ts'

const HOJE = '2026-12-14'
const AGORA = Date.parse('2026-12-14T12:00:00Z')
const DIA = 86_400_000
const prot = (id: string, p: Partial<Protocolo> = {}): Protocolo => ({ id, inicio: '2026-11-01', estado: 'ativo', lembretes: false, criadoEm: '2026-11-01T00:00:00', ...p })
const RECURSOS: Recurso[] = ['protocolos-ilimitados', 'relatorio-completo', 'antes-depois']
const GRATIS: Plano | undefined = undefined
const PAGO: Plano = { tipo: 'anual', em: '2026-12-14T10:00:00Z', validoAte: '2027-12-14T10:00:00Z', codigo: 'MD-ABCD-1234' }

describe('limite de 1 protocolo ativo no grátis e acesso pago', () => {
  it('sem nenhum ativo, cria o primeiro no grátis', () => {
    expect(podeCriarProtocolo(GRATIS, [], HOJE, AGORA)).toBe(true)
  })

  it('com 1 ativo (ou pausado), criar outro pede o Pago', () => {
    expect(podeCriarProtocolo(GRATIS, [prot('a')], HOJE, AGORA)).toBe(false)
    expect(podeCriarProtocolo(GRATIS, [prot('a', { estado: 'pausado' })], HOJE, AGORA)).toBe(false)
  })

  it('encerrados e terminados não contam', () => {
    const fora = [prot('a', { estado: 'encerrado', encerradoEm: '2026-11-30' }), prot('b', { fim: '2026-11-30' })]
    expect(podeCriarProtocolo(GRATIS, fora, HOJE, AGORA)).toBe(true)
  })

  it('com o Pago ativo, cria quantos quiser e libera todos os recursos', () => {
    expect(podeCriarProtocolo(PAGO, [prot('a'), prot('b')], HOJE, AGORA)).toBe(true)
    for (const r of RECURSOS) expect(temAcesso(r, PAGO, AGORA)).toBe(true)
    for (const r of RECURSOS) expect(temAcesso(r, GRATIS, AGORA)).toBe(false)
  })
})

describe('validade e carência offline de 7 dias', () => {
  it('vitalício sempre está ativo', () => {
    expect(planoAtivo({ tipo: 'vitalicio', em: '2026-01-01T00:00:00Z' }, AGORA)).toBe(true)
  })

  it('mantém acesso por 7 dias após validoAte e bloqueia depois disso', () => {
    const vence = new Date(AGORA - 3 * DIA).toISOString()
    expect(planoAtivo({ tipo: 'mensal', em: '2026-11-11T12:00:00Z', validoAte: vence }, AGORA)).toBe(true)

    const venceuMuito = new Date(AGORA - (CARENCIA_OFFLINE_DIAS + 1) * DIA).toISOString()
    expect(planoAtivo({ tipo: 'mensal', em: '2026-11-01T12:00:00Z', validoAte: venceuMuito }, AGORA)).toBe(false)
    expect(temAcesso('relatorio-completo', { tipo: 'mensal', em: '2026-11-01T12:00:00Z', validoAte: venceuMuito }, AGORA)).toBe(false)
  })
})

describe('código de ativação', () => {
  it('padroniza maiúsculas e confere tamanho mínimo de 6 alfanuméricos', () => {
    expect(normalizarCodigo(' md-ab12-cd34 ')).toBe('MD-AB12-CD34')
    expect(codigoFormatoValido('md-ab12-cd34')).toBe(true)
    expect(codigoFormatoValido('12345')).toBe(false)
    expect(codigoFormatoValido('---123---')).toBe(false)
  })
})

describe('quem já usa não perde nada', () => {
  it('protocolos antigos (vários ativos) ficam como estão: só criar um novo pede o Pago', () => {
    const antigos = [prot('a'), prot('b'), prot('c')]
    expect(podeCriarProtocolo(GRATIS, antigos, HOJE, AGORA)).toBe(false)
  })

  it('backup feito antes da mudança: os protocolos voltam todos; o plano e a data do limite do aparelho ficam; plano do arquivo é ignorado', async () => {
    const site = criarRepo(new BancoLocal('plano-site'))
    await site.db.protocolos.bulkAdd([prot('a'), prot('b'), prot('c')])
    // arquivo adulterado tentando trazer o Pago
    const arq = JSON.parse(JSON.stringify(await montarBackup(site, false)))
    arq.tabelas.config.push({ chave: 'plano', valor: { tipo: 'vitalicio', em: '2026-01-01T00:00:00Z' } })
    expect(arq.tabelas.config.some((c: { chave: string }) => c.chave === 'limiteDesde')).toBe(false)

    const app = criarRepo(new BancoLocal('plano-app'))
    await app.setConfig('limiteDesde', '2026-12-01T00:00:00Z')
    await aplicarBackup(app, lerBackup(JSON.stringify(arq)))
    expect((await app.listarProtocolos()).map((p) => p.id).sort()).toEqual(['a', 'b', 'c'])
    expect(await app.getConfig('limiteDesde')).toBe('2026-12-01T00:00:00Z')
    expect(await app.getConfig('plano')).toBeUndefined()

    // quem tinha o Pago no aparelho não perde ao restaurar
    await app.setConfig('plano', { tipo: 'mensal', em: '2026-12-09T00:00:00Z' })
    await aplicarBackup(app, lerBackup(JSON.stringify(arq)))
    expect((await app.getConfig('plano'))?.tipo).toBe('mensal')
  })

  it('o plano e a data do limite não vão no backup', async () => {
    const r = criarRepo(new BancoLocal('plano-local'))
    await r.setConfig('plano', { tipo: 'anual', em: '2026-12-09T00:00:00Z' })
    await r.setConfig('limiteDesde', '2026-12-01T00:00:00Z')
    const chaves = (await montarBackup(r, false)).tabelas.config.map((c) => c.chave)
    expect(chaves).not.toContain('plano')
    expect(chaves).not.toContain('limiteDesde')
  })
})

describe('resumo grátis do relatório', () => {
  it('aderência só dos últimos 30 dias', () => {
    const casas = [
      { dia: '2026-10-01', status: 'perdida' as const },
      { dia: '2026-11-09', status: 'perdida' as const }, // 31 dias antes de 09/12: fora
      { dia: '2026-11-10', status: 'feita' as const },
      { dia: '2026-12-09', status: 'pulada' as const },
    ]
    const r = { ate: '2026-12-09', casas } as unknown as Relatorio
    expect(ultimos30(r)).toEqual({ casas: casas.slice(2), feitas: 1, previstas: 2, percentual: 50 })
  })
})
