/** Le workflow de relance tout prêt, à donner à `workflows`. */

import { z } from 'zod'
import { mainEmail } from '../../directory/contract/profile.js'
import { sendNotification } from '../../notifications/contract/index.js'
import type { StepContext } from '../../workflows/contract/index.js'
import { defineWorkflow, when } from '../../workflows/contract/index.js'
import {
  get as getInvoice,
  InvoiceIssued,
  InvoiceReplaced,
  InvoiceSettled,
  InvoiceVoided,
} from '../contract/index.js'
import { invoiceReminderMessage } from '../contract/messages.js'

export interface RemindersOptions {
  /** L'heure d'envoi ; 09:00 UTC si absente. */
  readonly at?: { readonly time: string; readonly timeZone: string }
  readonly message?: typeof invoiceReminderMessage
  /** Jours avant (négatifs) ou après l'échéance. */
  readonly offsetsDays: readonly number[]
}

const oneInvoice = z.object({ invoiceId: z.string().min(1) })

export const invoiceRemindersWorkflow = ({
  at,
  message = invoiceReminderMessage,
  offsetsDays,
}: RemindersOptions) => {
  // Chaque rappel connaît son jour : le message peut dire « bientôt » ou « en retard ».
  const reminding =
    (offsetDays: number) =>
    async (
      ctx: StepContext,
      { input, key }: { readonly input: z.output<typeof oneInvoice>; readonly key: string },
    ) => {
      const invoice = await ctx.use(getInvoice)({ invoiceId: input.invoiceId })
      const to = mainEmail(invoice.recipient.details)
      const { currency, dueMinor, dueOn, number, status } = invoice
      if (!(to && number && status === 'open')) {
        return 'skipped'
      }
      await ctx.use(sendNotification)({
        ...message.compose({ currency, dueMinor, dueOn, number, offsetDays }),
        key,
        to,
      })
    }
  const stopping = (_ctx: StepContext, { data }: { readonly data: { invoiceId: string } }) =>
    data.invoiceId

  return defineWorkflow({
    ...(at && { at }),
    id: 'invoice-reminders',
    input: oneInvoice,
    start: [
      when(InvoiceIssued, async (ctx: StepContext, { data: { invoiceId } }) => {
        const { dueOn } = await ctx.use(getInvoice)({ invoiceId })
        return dueOn ? { anchorOn: dueOn, input: { invoiceId }, key: invoiceId } : undefined
      }),
    ],
    steps: offsetsDays.map((offsetDays) => ({
      id: `day${offsetDays < 0 ? '' : '+'}${offsetDays}`,
      offsetDays,
      run: reminding(offsetDays),
    })),
    stop: [
      when(InvoiceSettled, stopping),
      when(InvoiceVoided, stopping),
      when(InvoiceReplaced, stopping),
    ],
    uses: [getInvoice, sendNotification],
    version: 1,
  })
}
