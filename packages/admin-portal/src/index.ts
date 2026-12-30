/** Le portail d'administration : un plugin qui ne fait que montrer et appeler. */
import { brand, getBrand } from '@2nm-studio/better-billing/branding/contract'
import { contract, definePlugin } from '@2nm-studio/better-billing/core'
import { searchProfiles } from '@2nm-studio/better-billing/directory/contract'
import { z } from 'zod'
import { backAddress, refusalPage } from './refused.js'
import { render } from './server.js'

const adminApi = contract('admin', 1, {
  title: 'Administration',
  description: 'Le portail de votre équipe.',
})

/** La marque n'est pas ouverte à tous : le portail la prête à qui peut l'ouvrir. */
const getAdminBrand = adminApi.query('brand', { input: z.object({}), output: brand })

/** Les sections qu'on peut retirer, et leur nom dans les écrans. */
const SCREENS = {
  audit: 'journal',
  calls: 'messages',
  customers: 'clients',
  invoices: 'factures',
  payments: 'paiements',
  products: 'catalogue',
  quotes: 'devis',
  runs: 'parcours',
  subscriptions: 'abonnements',
} as const

export type Section = keyof typeof SCREENS

export interface AdminPortalOptions {
  /** Où mène « Retour à l'application » ; `/` sinon, `false` retire le bouton. */
  readonly backUrl?: false | string
  /** `false` retire une section : ni écran, ni lien. */
  readonly modules?: Partial<Readonly<Record<Section, boolean>>>
  /** L'adresse sous `basePath` ; `/admin` sinon. */
  readonly relativePath?: string
  /** `false` le retire. */
  readonly subtitle?: false | string
  /** Le nom de la marque sinon ; `false` le retire. */
  readonly title?: false | string
}

export const adminPortal = ({
  backUrl = '/',
  modules = {},
  relativePath,
  subtitle,
  title,
}: AdminPortalOptions = {}) => {
  const back = backAddress(backUrl)
  const hidden = Object.entries(SCREENS).flatMap(([section, screen]) =>
    modules[section as Section] === false ? [screen] : [],
  )
  return definePlugin(adminApi.define([getAdminBrand]), {
    ...(relativePath && { relativePath }),
    queries: {
      brand: {
        access: { action: 'admin.open' },
        handler: async (ctx) => await ctx.use(getBrand)({ portal: 'admin' }),
      },
    },
    pages: {
      app: {
        action: 'admin.open',
        path: '*',
        refused: async (ctx, { status }) => {
          const { logo, name, primary } = await ctx.use(getBrand)({ portal: 'admin' })
          return refusalPage({
            backUrl: back,
            logo,
            name: title === false ? '' : (title ?? name),
            primary,
            status,
          })
        },
        serve: async (served) =>
          await render(
            {
              actions: new Map(
                served.registry.actions.map(({ action, operation }) => [operation, action]),
              ),
              billing: served.billing,
              titles: new Map(
                served.registry.actions.flatMap(({ operation, title: named }) =>
                  named ? [[operation, named] as const] : [],
                ),
              ),
              backUrl: back,
              hidden,
              subtitle,
              title,
            },
            served,
          ),
      },
    },
    requires: [getBrand, searchProfiles],
  })
}
