/** La description d'un workflow : quand partir, quoi faire, quand s'arrêter. */
import type { CloudEvent, Context, EventDefinition, Operation } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'
import type { InferInput, InferOutput, StandardSchema } from '../../../core/schema.js'

export type Dependency = Operation | EventDefinition

/** Ce qu'une étape et un `when` peuvent faire : appeler ce qui est déclaré, lire l'heure. */
export interface StepContext<Uses = Dependency> {
  readonly now: () => Date
  readonly use: Context<Uses>['use']
}

/** Formes stockées : `when` et `defineWorkflow` vérifient les types précis. */
export interface When<Result = unknown> {
  readonly event: EventDefinition
  readonly read: (context: never, event: never) => Result | Promise<Result>
}

export const when = <E extends EventDefinition, Result, Received = StepContext>(
  event: E,
  read: (context: Received, event: CloudEvent<InferOutput<E['data']>>) => Result | Promise<Result>,
): When<Result> => ({ event, read })

/** Le parcours à créer ; rien si l'événement ne concerne pas ce workflow. */
export interface Start<Input = unknown> {
  readonly anchorOn?: string | undefined
  readonly input: Input
  readonly key: string
}

export interface Step {
  readonly description?: string
  readonly id: string
  readonly offsetDays: number
  /** Rend `'skipped'` quand il n'y avait rien à faire. */
  readonly run: (context: never, values: never) => unknown
  readonly title?: string
}

/** Une étape telle que l'application l'écrit. */
export interface TypedStep<Input> extends Step {
  readonly run: (
    context: StepContext,
    values: { readonly input: Input; readonly key: string },
  ) => unknown
}

export interface Workflow<
  Id extends string = string,
  Schema extends StandardSchema<unknown, unknown> = StandardSchema<unknown, unknown>,
  Uses extends readonly Dependency[] = readonly Dependency[],
> {
  readonly at: { readonly time: string; readonly timeZone: string }
  readonly id: Id
  readonly input: Schema
  readonly prepare: (start: Start<InferInput<Schema>>) => {
    anchorOn?: string
    input: Record<string, unknown>
    key: string
    workflow: Id
  }
  readonly start: readonly When<Start | undefined>[]
  readonly steps: readonly Step[]
  readonly stop: readonly When<string | undefined>[]
  readonly uses: Uses | readonly []
  readonly version: number
}

const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/u

const invalid = (id: string, problem: string) =>
  new BillingError('WORKFLOW_INVALID', `workflow ${id} ${problem}`)

/** Le schéma répond tout de suite : une définition n'attend rien pour vérifier. */
export const parse = (id: string, schema: StandardSchema<unknown, unknown>, value: unknown) => {
  const result = schema['~standard'].validate(value)
  if (result instanceof Promise || result.issues) {
    throw new BillingError('WORKFLOW_INPUT_INVALID', `input of workflow ${id} is invalid`)
  }
  return result.value
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const defineWorkflow = <
  const Id extends string,
  Schema extends StandardSchema<unknown, unknown>,
  const Uses extends readonly Dependency[] = readonly [],
>(definition: {
  readonly at?: { readonly time: string; readonly timeZone: string }
  readonly id: Id
  readonly input: Schema
  readonly start?: readonly When<Start<InferInput<Schema>> | undefined>[]
  readonly steps: readonly TypedStep<InferOutput<Schema>>[]
  readonly stop?: readonly When<string | undefined>[]
  readonly uses?: Uses
  readonly version: number
}): Workflow<Id, Schema, Uses> => {
  const { at = { time: '09:00', timeZone: 'UTC' }, id, input, steps, version } = definition
  if (new Set(steps.map((step) => step.id)).size !== steps.length) {
    throw invalid(id, 'has two steps with the same id')
  }
  if (steps.some((step) => step.title && step.description)) {
    throw invalid(id, 'gives a step both a title and a description')
  }
  if (!(TIME.test(at.time) && Number.isInteger(version) && version > 0)) {
    throw invalid(id, 'has a wrong time or version')
  }
  // Un fuseau inconnu se voit au démarrage, pas la nuit du premier rappel.
  new Intl.DateTimeFormat('en-US', { timeZone: at.timeZone }).resolvedOptions()

  const uses: Uses | readonly [] = definition.uses ?? ([] as const)

  return Object.freeze({
    at,
    id,
    input,
    prepare: ({ anchorOn, input: given, key }: Start<InferInput<Schema>>) => {
      parse(id, input, given)
      if (!isRecord(given)) {
        throw new BillingError('WORKFLOW_INPUT_INVALID', `input of workflow ${id} is not an object`)
      }
      return { ...(anchorOn && { anchorOn }), input: given, key, workflow: id }
    },
    start: definition.start ?? [],
    steps,
    stop: definition.stop ?? [],
    uses,
    version,
  })
}
