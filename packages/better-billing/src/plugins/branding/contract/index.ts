/** Les pièces publiques de la marque. Aucune table : c'est de la configuration. */
import { z } from 'zod'
import { contract } from '../../../core/index.js'

export const brandingApi = contract('branding', 1, {
  title: 'Marque',
  description: 'Un nom, un logo et des couleurs pour tous les portails.',
})

/** `#rgb` ou `#rrggbb` : la couleur finit dans une feuille de style. */
const colour = z.string().regex(/^#(?:[0-9a-f]{3}){1,2}$/iu, 'a hexadecimal colour')

export const brand = z.object({
  logo: z.string().optional(),
  name: z.string().min(1),
  primary: colour.optional(),
  /** Calculée depuis `primary` quand elle manque. */
  secondary: colour.optional(),
})
export type Brand = z.infer<typeof brand>

const ref = z.object({ id: z.string().min(1), type: z.string().min(1) })

export const getBrand = brandingApi.query('get', {
  title: 'Lire la marque',
  input: z.object({ payer: ref.optional(), portal: z.string().min(1), target: ref.optional() }),
  output: brand,
})
