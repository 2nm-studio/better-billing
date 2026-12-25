// Notch Pay **simulé**, pour voir la page : aucun appel réseau. Le vrai prestataire n'est pas écrit.
import { paymentProvider } from '@2nm-studio/better-billing/payments/contract'
import { z } from 'zod'

const METHODS = [
  { id: 'orange_money_cm', label: 'Orange Money', logo: '/logos/orange-money.png' },
  { id: 'mtn_momo_cm', label: 'MTN MoMo', logo: '/logos/mtn-momo.png' },
]

export const notchPayDemo = paymentProvider.fill('notchpay', {
  commands: {
    confirm: {
      access: { action: 'payments.validate', concerns: () => null },
      handler: (ctx, { attemptId }) =>
        ctx.owner.moveAttempt({ attemptId, providerStatus: 'complete' }),
      input: z.object({ attemptId: z.string() }),
      output: z.object({ attemptId: z.string() }),
      title: 'Simuler la confirmation sur le téléphone',
    },
  },
  details: {
    checkout: {
      options: () =>
        METHODS.map(({ id, label, logo }) => ({
          country: 'CM',
          family: 'mobile_money' as const,
          fields: [{ label: `Numéro ${label}`, name: 'phone' }],
          instructions: {
            format: 'text' as const,
            value: 'Vous recevrez une demande sur votre téléphone. Validez-la avec votre code.',
          },
          label,
          logo,
          method: id,
          via: 'via Notch Pay',
          viaLogo: '/logos/notchpay.png',
        })),
      start: () => ({ providerStatus: 'processing', reference: `demo-${crypto.randomUUID()}` }),
    },
    currencies: ['XAF'],
    states: { complete: 'succeeded', processing: 'processing' },
  },
})
