import { z } from 'zod'
import { contract, createBilling, definePlugin, field } from '../src/core/index.js'

const api = contract('payments', 1)

export const attempts = api.table('payments_attempts', {
  id: field.id(),
  payer: field.string(),
  provider: field.string(),
  state: field.string(),
})
export const AttemptMoved = api.event('AttemptMoved', {
  data: z.object({ attemptId: z.string(), state: z.string() }),
  type: 'payments.attempt.moved',
  version: 1,
})

const attempt = z.object({ attemptId: z.string(), state: z.string() })

export const provider = api.slot('provider', {
  details: z.object({ states: z.array(z.string()).min(1) }),
  lends: {
    getAttempt: {
      input: z.object({ attemptId: z.string() }),
      output: z.object({ payer: z.string() }).nullable(),
    },
    moveAttempt: {
      input: z.object({ attemptId: z.string(), state: z.string() }),
      output: attempt,
    },
    openAttempt: { input: z.object({ payer: z.string() }), output: attempt },
  },
})

export const get = api.query('get', { input: z.string(), output: z.string() })

export const manual = <const Id extends string>(id: Id, states = ['declared', 'confirmed']) =>
  provider.fill(id, {
    commands: {
      confirm: {
        access: {
          action: 'payments.validate',
          concerns: async (ctx, { attemptId }) => {
            const found = await ctx.owner.getAttempt({ attemptId })
            return found ? [{ as: 'payer', ref: { id: found.payer, type: 'user' } }] : null
          },
        },
        handler: (ctx, { attemptId }) => ctx.owner.moveAttempt({ attemptId, state: 'confirmed' }),
        http: true,
        input: z.object({ attemptId: z.string() }),
        output: attempt,
      },
      declare: {
        handler: (ctx, { payer }) => ctx.owner.openAttempt({ payer }),
        input: z.object({ payer: z.string() }),
        output: attempt,
      },
    },
    details: { states },
  })

export const paymentsPlugin = <const Providers extends readonly ReturnType<typeof manual>[]>(
  providers: Providers,
) =>
  definePlugin(api.define([get, AttemptMoved, provider]), {
    lends: {
      provider: {
        getAttempt: async (ctx, { attemptId }) =>
          (await ctx.db.find(attempts, { id: attemptId })) ?? null,
        moveAttempt: async (ctx, { attemptId, state }, instance) => {
          await ctx.transaction(async (tx) => {
            await tx.updateMany(attempts, {
              set: { state },
              where: { id: attemptId },
            })
            await tx.publish(AttemptMoved, { attemptId, state })
          })
          // Après l'écriture : le refus doit tout annuler.
          if (!instance.details.states.includes(state)) {
            throw new Error(`${instance.id} has no state ${state}`)
          }
          return { attemptId, state }
        },
        openAttempt: async (ctx, { payer }, instance) => {
          const [state = ''] = instance.details.states
          const row = await ctx.transaction((tx) =>
            tx.create(attempts, { payer, provider: instance.id, state }),
          )
          return { attemptId: row.id, state }
        },
      },
    },
    queries: { get: { handler: (_ctx, value) => value } },
    slots: { provider: providers },
    tables: [attempts],
  })

/** Jamais appelée : seule la compilation la lit. */
export const refusedByTheCompiler = async () => {
  const billing = createBilling({ plugins: [paymentsPlugin([manual('manual')])] })
  // @ts-expect-error attemptId est attendu
  await billing.payments.manual.confirm({ id: 'x' })
  // @ts-expect-error une opération prêtée n'est pas une fonction de billing
  await billing.payments.moveAttempt({ attemptId: 'x', state: 'y' })
}
