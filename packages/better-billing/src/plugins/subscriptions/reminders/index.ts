/** Le workflow qui prévient avant la fin d'un essai, à donner à `workflows`. */
import { z } from 'zod'
import type { Ref } from '../../../core/index.js'
import { sendNotification } from '../../notifications/contract/index.js'
import type { StepContext } from '../../workflows/contract/index.js'
import { defineWorkflow, when } from '../../workflows/contract/index.js'
import {
  getPlanVersion,
  get as getSubscription,
  SubscriptionCancelled,
  SubscriptionPeriodActivated,
} from '../contract/index.js'
import { trialReminderMessage } from '../contract/messages.js'

export interface TrialReminder {
  readonly offsetDays: number
  readonly planVersionId: string
  readonly subscriber: Ref
  readonly subscriptionId: string
}

export interface TrialRemindersOptions {
  /** L'heure d'envoi ; 09:00 UTC si absente. */
  readonly at?: { readonly time: string; readonly timeZone: string }
  readonly message?: typeof trialReminderMessage
  /** Jours avant la fin (négatifs), ou le jour même (0). */
  readonly offsetsDays: readonly number[]
  /** Décidé à l'exécution : `false` saute ce rappel. */
  readonly send?: (reminder: TrialReminder) => boolean | Promise<boolean>
  /** L'adresse du souscripteur ; `undefined` ne prévient personne. */
  readonly to: (subscriber: Ref) => string | undefined | Promise<string | undefined>
}

const oneTrial = z.object({ endsOn: z.string().min(1), subscriptionId: z.string().min(1) })

export const trialRemindersWorkflow = ({
  at,
  message = trialReminderMessage,
  offsetsDays,
  send,
  to,
}: TrialRemindersOptions) => {
  const reminding =
    (offsetDays: number) =>
    async (
      ctx: StepContext,
      { input, key }: { readonly input: z.output<typeof oneTrial>; readonly key: string },
    ) => {
      const { endsOn, subscriptionId } = input
      const subscription = await ctx.use(getSubscription)({ subscriptionId })
      if (!subscription || subscription.cancelledAt) {
        return 'skipped'
      }
      const { planVersionId, subscriber } = subscription
      const reminder = { offsetDays, planVersionId, subscriber, subscriptionId }
      const version = await ctx.use(getPlanVersion)({ planVersionId })
      const address = (await send?.(reminder)) === false ? undefined : await to(subscriber)
      if (!(address && version?.trial)) {
        return 'skipped'
      }
      const { name: planName, trial } = version
      await ctx.use(sendNotification)({
        ...message.compose({ atEnd: trial.atEnd, endsOn, offsetDays, planName }),
        key,
        to: address,
      })
    }

  return defineWorkflow({
    ...(at && { at }),
    id: 'trial-reminders',
    input: oneTrial,
    start: [
      when(SubscriptionPeriodActivated, (_ctx: StepContext, { data }) => {
        const { endsAt, kind, subscriptionId } = data
        const endsOn = endsAt.slice(0, 10)
        return kind === 'trial'
          ? { anchorOn: endsOn, input: { endsOn, subscriptionId }, key: subscriptionId }
          : undefined
      }),
    ],
    steps: offsetsDays.map((offsetDays) => ({
      id: `day${offsetDays < 0 ? '' : '+'}${offsetDays}`,
      offsetDays,
      run: reminding(offsetDays),
    })),
    stop: [
      // Payer ou passer au plan de repli active une période qui n'est plus un essai.
      when(SubscriptionPeriodActivated, (_ctx: StepContext, { data }) =>
        data.kind === 'trial' ? undefined : data.subscriptionId,
      ),
      when(SubscriptionCancelled, (_ctx: StepContext, { data }) => data.subscriptionId),
    ],
    uses: [getSubscription, getPlanVersion, sendNotification],
    version: 1,
  })
}
