/** Le drapeau d'un code ISO : ses deux lettres en « indicateurs régionaux ». */
export const flagOf = (country: string): string =>
  String.fromCodePoint(
    ...[...country.toUpperCase()].map((letter) => 127_397 + letter.charCodeAt(0)),
  )
