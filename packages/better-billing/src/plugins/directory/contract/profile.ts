/** La fiche : la même forme pour une personne et une organisation, mise au propre ici. */
import { z } from 'zod'

const NOT_DIGIT = /\D/gu
const Text = z.string().min(1)
const Shown = z.string().optional()

export const KINDS = ['user', 'organization'] as const
export type Kind = (typeof KINDS)[number]

export const Email = z.object({ address: Text, label: Shown })
export const Phone = z.object({
  /** L'indicatif de la région ou de la ville, là où il se saisit à part : `11`. */
  areaCode: Shown,
  /** L'indicatif du pays : `+237`. */
  countryCode: z.string().regex(/^\+\d{1,4}$/u),
  /** Le poste, derrière un standard. */
  extension: Shown,
  label: Shown,
  number: Text,
})

export const Address = z.object({
  city: Text,
  /** ISO 3166-1 : `CM`. */
  country: Text,
  line1: Text,
  line2: Shown,
  postalCode: Shown,
  region: Shown,
})
export type Address = z.output<typeof Address>

/** Les champs que vos fonctions ou un appel peuvent donner ; tous facultatifs un à un. */
export const profileFields = {
  /** Une adresse sans `line1`, `city` ou `country` est tenue pour absente. */
  address: Address.partial().optional(),
  emails: z.array(Email).optional(),
  firstName: Shown,
  imageUrl: Shown,
  lastName: Shown,
  legalForm: Shown,
  name: Shown,
  /** Un téléphone sans `countryCode` ou sans `number` est tenu pour absent. */
  phones: z.array(Phone.partial()).optional(),
  taxId: Shown,
}
export const ProfileInput = z.object(profileFields)
export type ProfileInput = z.input<typeof ProfileInput>

export const Profile = z.object({
  ...profileFields,
  address: Address.optional(),
  emails: z.array(Email),
  fullName: Text,
  kind: z.enum(KINDS),
  phones: z.array(Phone),
})
export type Profile = z.output<typeof Profile>

const joined = (...parts: (string | undefined)[]): string => parts.filter(Boolean).join(' ')

export const fullNameOf = (kind: Kind, given: ProfileInput): string => {
  const composed =
    kind === 'user' ? joined(given.firstName, given.lastName) : joined(given.name, given.legalForm)
  // Une personne dont vous n'avez qu'un champ de nom : `name`.
  return composed || given.name || ''
}

/** La forme d'une référence quand personne ne l'a dite. */
export const kindOf = (type: string, given: ProfileInput): Kind =>
  KINDS.find((known) => known === type) ??
  (given.firstName || given.lastName ? 'user' : 'organization')

/** Nom complet composé, listes présentes, adresse incomplète retirée. */
export const normalized = <Given extends ProfileInput>(kind: Kind, given: Given) => {
  const { address, ...rest } = given
  const full = Address.safeParse(address)
  return {
    ...rest,
    emails: given.emails ?? [],
    fullName: fullNameOf(kind, given),
    kind,
    phones: (given.phones ?? []).flatMap((phone) => {
      const whole = Phone.safeParse(phone)
      return whole.success ? [whole.data] : []
    }),
    ...(full.success && { address: full.data }),
  }
}

/** Le numéro à composer : l'indicatif puis les chiffres, sans le poste. */
export const dialable = ({ areaCode = '', countryCode, number }: z.output<typeof Phone>): string =>
  `${countryCode}${`${areaCode}${number}`.replaceAll(NOT_DIGIT, '')}`

/** La première adresse de la liste reçoit les envois. */
export const mainEmail = (details: unknown): string | undefined => {
  const found = z.object({ emails: z.array(Email).min(1) }).safeParse(details)
  return found.data?.emails[0]?.address
}
