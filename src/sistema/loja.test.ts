// Ativação por código e revalidação no servidor: sem URL não chama e devolve erro/mantém local;
// quando o servidor responde, o plano é salvo ou removido conforme o retorno.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { repo } from '../dados/index.ts'
import { ativarCodigo, iniciarLoja, revalidarPlano } from './loja.ts'

const URL_ATIVAR = 'https://exemplo.supabase.co/functions/v1/ativar-codigo'

beforeEach(async () => {
  await repo.delConfig('plano')
  await repo.delConfig('limiteDesde')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('ativação por código na web', () => {
  it('recusa código curto sem chamar a rede', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    vi.stubEnv('VITE_ATIVAR_CODIGO', URL_ATIVAR)
    expect(await ativarCodigo('123')).toEqual({ ok: false, motivo: 'formato' })
    expect(f).not.toHaveBeenCalled()
  })

  it('sem URL configurada, devolve sem-servidor sem chamar fetch', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    vi.stubEnv('VITE_ATIVAR_CODIGO', '')
    expect(await ativarCodigo('MD-ABCD-1234')).toEqual({ ok: false, motivo: 'sem-servidor' })
    expect(f).not.toHaveBeenCalled()
  })

  it('ativa código válido, normaliza e grava o plano localmente', async () => {
    vi.stubEnv('VITE_ATIVAR_CODIGO', URL_ATIVAR)
    const f = vi.fn().mockResolvedValue(
      Response.json({ ok: true, ativo: true, tipo: 'anual', validoAte: '2027-12-14T12:00:00Z' }),
    )
    vi.stubGlobal('fetch', f)

    const r = await ativarCodigo(' md-abcd-1234 ')
    expect(r).toEqual({ ok: true, tipo: 'anual', validoAte: '2027-12-14T12:00:00Z' })
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ codigo: 'MD-ABCD-1234' })

    const salvo = await repo.getConfig('plano')
    expect(salvo?.tipo).toBe('anual')
    expect(salvo?.codigo).toBe('MD-ABCD-1234')
    expect(salvo?.validoAte).toBe('2027-12-14T12:00:00Z')
  })

  it('devolve motivo quando o código está expirado, cancelado ou inválido', async () => {
    vi.stubEnv('VITE_ATIVAR_CODIGO', URL_ATIVAR)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ok: true, ativo: false, motivo: 'expirado' })))
    expect(await ativarCodigo('MD-EXP-1234')).toEqual({ ok: false, motivo: 'expirado' })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ok: true, ativo: false, motivo: 'cancelado' })))
    expect(await ativarCodigo('MD-CAN-1234')).toEqual({ ok: false, motivo: 'cancelado' })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ok: true, ativo: false, motivo: 'invalido' })))
    expect(await ativarCodigo('MD-INV-1234')).toEqual({ ok: false, motivo: 'invalido' })
  })
})

describe('revalidação do plano ao abrir', () => {
  it('se o servidor falhar, mantém o plano local dentro da carência; se responder ativo:false, remove', async () => {
    const futuro = new Date(Date.now() + 10 * 86_400_000).toISOString()
    await repo.setConfig('plano', { tipo: 'mensal', em: '2026-12-01T00:00:00Z', validoAte: futuro, codigo: 'MD-111111' })
    vi.stubEnv('VITE_ATIVAR_CODIGO', URL_ATIVAR)

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('sem rede')))
    expect(await revalidarPlano()).toBeUndefined()
    expect((await repo.getConfig('plano'))?.tipo).toBe('mensal')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ok: true, ativo: false, motivo: 'cancelado' })))
    expect(await revalidarPlano()).toBeNull()
    expect(await repo.getConfig('plano')).toBeUndefined()
  })

  it('iniciarLoja grava limiteDesde na primeira abertura', async () => {
    await iniciarLoja()
    expect(await repo.getConfig('limiteDesde')).toBeTruthy()
  })
})
