// Vos propres messages, et la messagerie simulée qu'on peut casser.
import { defineMessage } from '@2nm-studio/better-billing/notifications/contract'
import { z } from 'zod'
import type { Mailer } from './billing.js'
import { billing } from './billing.js'
import type { Done, Input } from './factures.js'
import { writeJson } from './store.js'

/** Un message à vous : son nom, son canal, ce qu'il lui faut, ce qu'il écrit. */
const appointment = defineMessage({
  build: ({ day }) => ({
    subject: 'Votre rendez-vous',
    text: `Votre rendez-vous est confirmé pour ${day} à 9 h.`,
  }),
  channel: 'email',
  id: 'clinic.appointment',
  input: z.object({ day: z.string() }),
})

export const messageActions: Record<string, (input: Input) => Promise<Done>> = {
  mailer: ({ mode = 'up' }) => {
    writeJson('mailer.json', mode satisfies Mailer)
    const said = { down: 'en panne', refuses: 'refuse l’adresse', up: 'fonctionne' }[mode]
    return Promise.resolve({ message: `La messagerie ${said}.` })
  },
  send: async ({ key = crypto.randomUUID() }) => {
    try {
      await billing.notifications.send({
        ...appointment.compose({ day: 'lundi' }),
        key,
        to: 'awa@example.com',
      })
    } catch (error) {
      return { key, message: error instanceof Error ? error.message : String(error) }
    }
    return { key, message: 'Demande d’envoi faite : voyez l’état ci-dessous.' }
  },
}

export const messageState = async (key: string) => await billing.notifications.get({ key })
