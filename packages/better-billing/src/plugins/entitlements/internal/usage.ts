/** Prendre, réserver, confirmer, rendre : chaque opération laisse ses lignes. */
import type { Context, QueryContext, Ref, Row, TransactionWriter } from '../../../core/index.js'
import { consumptions, counters } from '../repository/tables.js'
import { take } from './domain/allowance.js'
import { refusal } from './errors.js'
import type { Asked, Counted } from './holdings.js'
import { standing } from './holdings.js'
import { same } from './rows.js'

type Line = Row<(typeof consumptions)['fields']>

/** Une opération ne touche que quelques compteurs. */
const LINES = 100

const linesOf = async (tx: TransactionWriter, operationKey: string): Promise<readonly Line[]> =>
  await tx.list(consumptions, {
    limit: LINES,
    sortBy: { direction: 'asc', field: 'position' },
    where: { operationKey },
  })

interface Taking extends Asked {
  readonly amount: number
  readonly feature: string
  readonly operationKey: string
}

const total = (lines: readonly Line[]): number => lines.reduce((sum, { amount }) => sum + amount, 0)

/** Rejouer la même opération redit sa réponse ; en changer le contenu est refusé. */
const replay = (lines: readonly Line[], input: Taking) => {
  const [first] = lines
  const beneficiary = input.beneficiary ?? null
  const identical =
    first &&
    same(first.customer, input.customer) &&
    first.asked === input.amount &&
    first.productKey === input.product &&
    first.featureKey === input.feature &&
    (first.beneficiary && beneficiary
      ? same(first.beneficiary, beneficiary)
      : first.beneficiary === beneficiary)
  if (!(first && identical)) {
    throw refusal('OPERATION_CONFLICT', input.operationKey)
  }
  return { amount: total(lines), operationKey: input.operationKey, status: first.status }
}

const addTo = async (tx: TransactionWriter, bucket: Counted, amount: number): Promise<string> => {
  const found = await tx.find(counters, { counterKey: bucket.key })
  if (!found) {
    const { feature, key, scope } = bucket
    const row = await tx.create(counters, { counterKey: key, feature, scope, used: amount })
    return row.id
  }
  await tx.updateMany(counters, {
    set: { used: found.used + amount },
    where: { id: found.id },
  })
  return found.id
}

const giveBack = async (tx: TransactionWriter, counterId: string, amount: number) => {
  const found = await tx.find(counters, { id: counterId })
  if (found && amount > 0) {
    await tx.updateMany(counters, {
      set: { used: found.used - amount },
      where: { id: counterId },
    })
  }
}

const countedFor = async (tx: TransactionWriter, input: Taking, at: string) => {
  const found = await standing(tx, input, at, true)
  const name = `${input.product}.${input.feature}`
  if (found.needsSeat) {
    throw refusal('SEAT_REQUIRED', name)
  }
  if (!found.type) {
    throw refusal('NOT_ENTITLED', name)
  }
  if (found.type === 'boolean' || found.type === 'value') {
    throw refusal('NOT_COUNTED', name)
  }
  return { buckets: found.buckets, type: found.type }
}

const write = async (ctx: Context, input: Taking, status: 'reserved' | 'used') => {
  const at = ctx.now().toISOString()
  const { amount, beneficiary, customer, feature, operationKey, product } = input
  return await ctx.transaction(async (tx) => {
    const prior = await linesOf(tx, operationKey)
    if (prior.length > 0) {
      return replay(prior, input)
    }
    const { buckets, type } = await countedFor(tx, input, at)
    const taken = take(buckets, amount)
    if (!taken) {
      throw refusal('LIMIT_REACHED', `${product}.${feature}`)
    }
    const written = await Promise.all(
      taken.map(async (line, position) => {
        const bucket = buckets.find(({ key }) => key === line.key)
        if (!bucket) {
          throw refusal('NOT_ENTITLED', line.key)
        }
        const counterId = await addTo(tx, bucket, line.amount)
        return {
          amount: line.amount,
          asked: amount,
          beneficiary: beneficiary ?? null,
          counterId,
          createdAt: at,
          customer,
          featureKey: feature,
          lineKey: `${operationKey}|${counterId}`,
          operationKey,
          position,
          productKey: product,
          status,
          type,
        }
      }),
    )
    if (written.length > 0) {
      await tx.createMany(consumptions, written)
    }
    return { amount, operationKey, status }
  })
}

export const consume = async (ctx: Context, input: Taking) => await write(ctx, input, 'used')
export const reserve = async (ctx: Context, input: Taking) => await write(ctx, input, 'reserved')

const known = async (tx: TransactionWriter, operationKey: string): Promise<readonly Line[]> => {
  const lines = await linesOf(tx, operationKey)
  if (lines.length === 0) {
    throw refusal('OPERATION_NOT_FOUND', operationKey)
  }
  return lines
}

/** Garde ce qui a été utilisé d'une réservation et rend le reste. */
export const confirm = async (
  ctx: Context,
  { amount, operationKey }: { readonly amount: number; readonly operationKey: string },
) =>
  await ctx.transaction(async (tx) => {
    const lines = await known(tx, operationKey)
    const held = lines.filter(({ status }) => status === 'reserved')
    const done = { amount, operationKey, status: 'used' } as const
    if (held.length === 0) {
      if (lines.every(({ status }) => status === 'used') && total(lines) === amount) {
        return done
      }
      throw refusal('OPERATION_CONFLICT', operationKey)
    }
    if (amount > total(held)) {
      throw refusal('AMOUNT_TOO_HIGH', operationKey)
    }
    let wanted = amount
    const kept = held.map((line) => {
      const used = Math.min(wanted, line.amount)
      wanted -= used
      return { line, used }
    })
    await Promise.all(
      kept.map(async ({ line, used }) => {
        await giveBack(tx, line.counterId, line.amount - used)
        await tx.updateMany(consumptions, {
          set: { amount: used, status: 'used' },
          where: { id: line.id },
        })
      }),
    )
    return done
  })

/** Une réservation se rend ; ce qui est consommé, seulement pour une capacité. */
export const release = async (ctx: Context, { operationKey }: { readonly operationKey: string }) =>
  await ctx.transaction(async (tx) => {
    const lines = await known(tx, operationKey)
    const held = lines.filter(({ status }) => status !== 'released')
    const returned = held.filter(({ status, type }) => status === 'reserved' || type === 'capacity')
    if (held.length > 0 && returned.length === 0) {
      throw refusal('OPERATION_CONFLICT', `${operationKey}: a consumable is not returned`)
    }
    await Promise.all(
      returned.map(async ({ amount, counterId, id }) => {
        await giveBack(tx, counterId, amount)
        await tx.updateMany(consumptions, { set: { status: 'released' }, where: { id } })
      }),
    )
    return { amount: total(returned), operationKey, status: 'released' } as const
  })

export const customerOf = async (ctx: QueryContext, operationKey: string): Promise<Ref | null> =>
  (await ctx.db.find(consumptions, { lineKey: { starts_with: `${operationKey}|` } }))?.customer ??
  null
