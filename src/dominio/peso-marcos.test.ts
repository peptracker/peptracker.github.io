import { afterEach, describe, expect, it } from 'vitest'
import { definirIdioma } from '../i18n.ts'
import { marcosDeDose, resumoEvolucaoPeso, type BaseMarcos } from './peso-marcos.ts'
import type { Aplicacao, ItemProtocolo, Protocolo, Substancia } from './tipos.ts'

const sub = (id: string, nome: string): Substancia => ({
  id,
  nome,
  tipo: 'simples',
  origem: 'usuario',
  arquivada: false,
  criadaEm: '2026-10-01T00:00:00',
})

const prot = (id: string, inicio: string, nome?: string): Protocolo => ({
  id,
  nome,
  inicio,
  estado: 'ativo',
  lembretes: false,
  criadoEm: `${inicio}T00:00:00`,
})

const item = (id: string, protocoloId: string, substanciaId: string): ItemProtocolo => ({
  id,
  protocoloId,
  substanciaId,
  doseValor: 2.5,
  doseUnidade: 'mg',
  frequencia: { tipo: 'semana', dias: [1] },
  horarios: ['08:00'],
  ordem: 0,
})

const ap = (dia: string, doseValor: number, mais: Partial<Aplicacao> = {}): Aplicacao => ({
  id: `a-${dia}-${mais.itemId ?? 'i1'}-${doseValor}`,
  protocoloId: 'p1',
  itemId: 'i1',
  substanciaId: 's1',
  dataHora: `${dia}T08:00:00`,
  doseValor,
  doseUnidade: 'mg',
  status: 'feita',
  ...mais,
})

const base = (mais: Partial<BaseMarcos> = {}): BaseMarcos => ({
  subs: new Map([['s1', sub('s1', 'Tirzepatida')]]),
  protocolos: [prot('p1', '2026-10-01')],
  itens: [item('i1', 'p1', 's1')],
  aplicacoes: [],
  ...mais,
})

afterEach(() => definirIdioma('pt'))

describe('resumoEvolucaoPeso', () => {
  it('retorna null com 0 ou 1 pesagem', () => {
    expect(resumoEvolucaoPeso([])).toBeNull()
    expect(resumoEvolucaoPeso([{ dia: '2026-10-01', valor: 84.2 }])).toBeNull()
  })

  it('retorna início, atual e variação total ordenando cronologicamente', () => {
    const r = resumoEvolucaoPeso([
      { dia: '2026-10-15', valor: 81.9 },
      { dia: '2026-10-01', valor: 84.2 },
      { dia: '2026-10-29', valor: 80.5 },
    ])
    expect(r).toEqual({
      inicio: 84.2,
      atual: 80.5,
      variacao: -3.7,
      inicioDia: '2026-10-01',
      atualDia: '2026-10-29',
    })
  })

  it('trata variação positiva e nula sem ruído de ponto flutuante', () => {
    expect(
      resumoEvolucaoPeso([
        { dia: '2026-10-01', valor: 70.1 },
        { dia: '2026-10-10', valor: 70.3 },
      ])?.variacao,
    ).toBe(0.2)
    expect(
      resumoEvolucaoPeso([
        { dia: '2026-10-01', valor: 70.1 },
        { dia: '2026-10-10', valor: 70.1 },
      ])?.variacao,
    ).toBe(0)
  })
})

describe('marcosDeDose', () => {
  it('inclui início de protocolo e mudanças de dose cronológicas das aplicações feitas', () => {
    const b = base({
      aplicacoes: [
        ap('2026-10-15', 5),
        ap('2026-10-01', 2.5),
        ap('2026-10-08', 2.5),
        ap('2026-10-22', 5),
        ap('2026-10-29', 7.5),
      ],
    })
    expect(marcosDeDose(b)).toEqual([
      { dia: '2026-10-01', rotulo: 'Início Tirzepatida', tipo: 'inicio' },
      { dia: '2026-10-15', rotulo: '2,5 mg → 5 mg', tipo: 'dose' },
      { dia: '2026-10-29', rotulo: '5 mg → 7,5 mg', tipo: 'dose' },
    ])
  })

  it('ignora aplicações puladas e registra mudança de unidade', () => {
    const b = base({
      aplicacoes: [
        ap('2026-10-01', 250, { doseUnidade: 'mcg' }),
        ap('2026-10-05', 500, { doseUnidade: 'mcg', status: 'pulada' }),
        ap('2026-10-08', 250, { doseUnidade: 'mcg' }),
        ap('2026-10-12', 0.5, { doseUnidade: 'mg' }),
      ],
    })
    expect(marcosDeDose(b)).toEqual([
      { dia: '2026-10-01', rotulo: 'Início Tirzepatida', tipo: 'inicio' },
      { dia: '2026-10-12', rotulo: '250 mcg → 0,5 mg', tipo: 'dose' },
    ])
  })

  it('não mistura doses de itens/substâncias diferentes', () => {
    const b = base({
      subs: new Map([
        ['s1', sub('s1', 'BPC-157')],
        ['s2', sub('s2', 'TB-500')],
      ]),
      protocolos: [prot('p1', '2026-10-01', 'Recuperação')],
      itens: [item('i1', 'p1', 's1'), item('i2', 'p1', 's2')],
      aplicacoes: [
        ap('2026-10-01', 250, { itemId: 'i1', substanciaId: 's1', doseUnidade: 'mcg' }),
        ap('2026-10-01', 2, { itemId: 'i2', substanciaId: 's2', doseUnidade: 'mg' }),
        ap('2026-10-08', 250, { itemId: 'i1', substanciaId: 's1', doseUnidade: 'mcg' }),
        ap('2026-10-08', 4, { itemId: 'i2', substanciaId: 's2', doseUnidade: 'mg' }),
      ],
    })
    expect(marcosDeDose(b)).toEqual([
      { dia: '2026-10-01', rotulo: 'Início Recuperação', tipo: 'inicio' },
      { dia: '2026-10-08', rotulo: '2 mg → 4 mg', tipo: 'dose' },
    ])
  })

  it('ordena início antes de mudança de dose no mesmo dia e formata em inglês quando idioma = en', () => {
    definirIdioma('en')
    const b = base({
      aplicacoes: [
        { ...ap('2026-10-01', 2.5), dataHora: '2026-10-01T08:00:00' },
        { ...ap('2026-10-01', 5), id: 'a2', dataHora: '2026-10-01T20:00:00' },
      ],
    })
    expect(marcosDeDose(b)).toEqual([
      { dia: '2026-10-01', rotulo: 'Start Tirzepatida', tipo: 'inicio' },
      { dia: '2026-10-01', rotulo: '2.5 mg → 5 mg', tipo: 'dose' },
    ])
  })
})
