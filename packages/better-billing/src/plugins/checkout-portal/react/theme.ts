/** Les variables CSS d'une marque : une couleur suffit, la seconde s'en déduit. */
import type { Brand } from '../contract/index.js'

const DARK_TEXT = '#14141a'
const LIGHT_TEXT = '#ffffff'

/** Luminance relative (WCAG) d'une couleur `#rgb` ou `#rrggbb`. */
const luminance = (hex: string): number => {
  const digits = hex.slice(1)
  const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) => {
    const channel = Number.parseInt(full.slice(at, at + 2), 16) / 255
    return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export const themeOf = (brand: Brand): Record<string, string> => {
  const { primary, secondary = primary } = brand
  if (!(primary && secondary)) {
    return {}
  }
  // Au-delà de ce seuil, le texte sombre contraste mieux que le blanc.
  const onLight = luminance(primary) > 0.18 ? DARK_TEXT : LIGHT_TEXT
  return {
    // En thème sombre, la couleur est éclaircie pour rester lisible.
    '--bb-accent': `light-dark(${primary}, color-mix(in oklab, ${primary} 60%, white))`,
    '--bb-on-accent': `light-dark(${onLight}, ${DARK_TEXT})`,
    '--bb-secondary': secondary,
    '--bb-tint': 'color-mix(in oklab, var(--bb-secondary) 8%, var(--bb-ground))',
  }
}
