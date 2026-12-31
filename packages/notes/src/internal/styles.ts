import { noteStyle } from '../contract/index.js'

export const plain = noteStyle.fill('plain', { apply: (text) => text })
export const shout = noteStyle.fill('shout', { apply: (text) => text.toLocaleUpperCase('fr') })
