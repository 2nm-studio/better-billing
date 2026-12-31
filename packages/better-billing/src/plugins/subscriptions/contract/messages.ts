/** Les messages des abonnements : remplaçables, comme ceux des factures. */
import { z } from 'zod'
import { defineMessage } from '../../notifications/contract/index.js'
import { trialEnd } from './schemas.js'

export const trialMessageInput = z.object({
  atEnd: trialEnd,
  endsOn: z.string(),
  /** Jours avant (négatif) la fin de l'essai. */
  offsetDays: z.number(),
  planName: z.string(),
})

export const trialReminderMessage = defineMessage({
  build: ({ atEnd, endsOn, planName }) => ({
    subject: `Votre essai de ${planName} se termine bientôt`,
    text: `L'essai de ${planName} se termine le ${endsOn}. ${
      atEnd === 'charge'
        ? 'Réglez la première période pour le garder.'
        : 'Souscrivez pour le garder.'
    }`,
  }),
  channel: 'email',
  id: 'subscriptions.trial-reminder',
  input: trialMessageInput,
})
