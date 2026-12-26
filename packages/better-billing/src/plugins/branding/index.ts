/** `branding` : la marque déclarée une fois, lue par les portails. */
import type { MountOptions } from '../../core/index.js'
import { definePlugin } from '../../core/index.js'
import type { Brand } from './contract/index.js'
import { brandingApi, brand as brandSchema, getBrand } from './contract/index.js'
import { secondaryOf } from './internal/color.js'

export type { Brand } from './contract/index.js'

interface Asked {
  readonly payer?: { readonly id: string; readonly type: string } | undefined
  /** Le portail qui demande : `checkout`, plus tard `admin`. */
  readonly portal: string
  readonly target?: { readonly id: string; readonly type: string } | undefined
}

export interface BrandingOptions extends MountOptions {
  /** Fixe, ou selon l'appel : une autre par clinique, par exemple. */
  readonly brand: Brand | ((asked: Asked) => Brand | Promise<Brand>)
}

export const branding = ({ basePath, brand, relativePath }: BrandingOptions) =>
  definePlugin(brandingApi.define([getBrand]), {
    basePath,
    relativePath,
    queries: {
      get: {
        handler: async (_ctx, asked) => {
          const declared = brandSchema.parse(
            typeof brand === 'function' ? await brand(asked) : brand,
          )
          const { primary, secondary = primary && secondaryOf(primary) } = declared
          return { ...declared, ...(secondary && { secondary }) }
        },
      },
    },
  })
