/** Titres, descriptions et tags : ce que les documents reprendront (BB-15). */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { contract, createBilling, definePlugin } from '../src/core/index.js'
import { testBilling } from './kit/index.js'

const nothing = z.object({})

const shopApi = contract('shop', 1, {
  description: 'Vendre **en ligne**.',
  tags: { quotes: { description: 'Avant la facture.', title: 'Devis' } },
  title: 'Boutique',
})
const createQuote = shopApi.command('createQuote', {
  description: 'Un brouillon.',
  input: nothing,
  output: nothing,
  tag: 'quotes',
  title: 'Créer un devis',
})
const Quoted = shopApi.event('Quoted', {
  data: nothing,
  tag: 'quotes',
  title: 'Devis émis',
  type: 'shop.quoted',
  version: 1,
})

const shop = () =>
  definePlugin(shopApi.define([createQuote, Quoted]), {
    commands: { createQuote: { handler: () => ({}) } },
  })

describe('titles, descriptions and tags', () => {
  it('keeps what the plugin declared, readable from the registry', async () => {
    const kit = await testBilling({ plugins: [shop()] })
    const { $registry } = kit.billing

    expect($registry.contracts.get('shop')).toStrictEqual({
      description: 'Vendre **en ligne**.',
      tags: { quotes: { description: 'Avant la facture.', title: 'Devis' } },
      title: 'Boutique',
      version: 1,
    })
    expect($registry.operations.get('shop.createQuote')).toMatchObject({
      tag: 'quotes',
      title: 'Créer un devis',
    })
    expect([...$registry.events.values()]).toMatchObject([{ tag: 'quotes', title: 'Devis émis' }])
    await kit.close()
  })

  it('refuses a tag the plugin never declared', () => {
    const api = contract('shop', 1)
    // @ts-expect-error aucun tag déclaré
    const ghost = api.command('ghost', { input: nothing, output: nothing, tag: 'ghost' })
    const plugin = () =>
      definePlugin(api.define([ghost]), { commands: { ghost: { handler: () => ({}) } } })

    expect(() => createBilling({ plugins: [plugin()] })).toThrow('TAG_UNKNOWN: shop.ghost: ghost')
  })
})
