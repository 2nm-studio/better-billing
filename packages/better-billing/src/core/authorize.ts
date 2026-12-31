/** Les types de `authorize`, déduits des plugins installés. */
import type { NoResource, Ref } from './access.js'
import type { Schemas } from './contract.js'
import type { Plugin } from './plugin.js'
import type { InferOutput } from './schema.js'

type Resource<Rule> = Rule extends { readonly resource: (...args: never[]) => infer Loaded }
  ?
      | Exclude<Awaited<Loaded>, NoResource | null | undefined>
      | (NoResource extends Awaited<Loaded> ? undefined : never)
  : undefined

/** Un nom élargi à `string` ne distinguerait plus rien : il est écarté. */
type ActionName<Rule, Default extends string> = Rule extends { readonly action: infer Given }
  ? Given extends string
    ? string extends Given
      ? never
      : Given
    : Default
  : Default

type Input<Operation> = Operation extends { readonly input: Schemas['input'] }
  ? InferOutput<Operation['input']>
  : undefined

type Variants<Rules, Operations, Prefix extends string> = {
  [Name in keyof Rules & string]: Guarded<Rules[Name]> extends infer Rule extends object
    ? ActionName<Rule, `${Prefix}.${Name}`> extends infer Action
      ? Action extends string
        ? {
            readonly action: Action
            readonly input: Input<Name extends keyof Operations ? Operations[Name] : never>
            readonly resource: Resource<Rule>
          }
        : never
      : never
    : never
}[keyof Rules & string]

/** Une page publique ne demande aucun droit : elle n'ajoute pas d'action. */
type Guarded<Rule> = Rule extends { readonly public: true } ? never : Rule

type Ruled<Rules, Key extends string> = Rules extends { readonly [K in Key]: infer Found }
  ? Found
  : unknown

type Named<Pieces> = {
  readonly [X in Extract<Pieces, { readonly name: string }> as X extends { readonly name: infer N }
    ? N & string
    : never]: X
}

type OwnVariants<P> =
  P extends Plugin<infer Id, number, infer Pieces>
    ? P extends { readonly rules?: infer Rules }
      ?
          | Variants<Ruled<NonNullable<Rules>, 'commands'>, Named<Pieces>, Id>
          | Variants<Ruled<NonNullable<Rules>, 'queries'>, Named<Pieces>, Id>
          | Variants<Ruled<NonNullable<Rules>, 'pages'>, Named<never>, Id>
      : never
    : never

type FillerVariants<F, Id extends string> = F extends {
  readonly rules?: infer Rules
  readonly shape?: infer Calls
}
  ?
      | Variants<Ruled<NonNullable<Rules>, 'commands'>, NonNullable<Calls>, Id>
      | Variants<Ruled<NonNullable<Rules>, 'queries'>, NonNullable<Calls>, Id>
  : never

type ProviderVariants<P> =
  P extends Plugin<infer Id, number, never, string, never, infer Fillers>
    ? FillerVariants<Fillers, Id>
    : P extends { readonly contract: { readonly id: infer Id extends string } }
      ? P extends Plugin<string, number, infer _Pieces, string, infer _Added, infer Fillers>
        ? FillerVariants<Fillers, Id>
        : never
      : never

/** Une demande par action : tester `action` donne leur type à `input` et `resource`. */
export type AuthorizeRequest<Plugins extends readonly Plugin[], Billing = unknown> = (
  | OwnVariants<Plugins[number]>
  | ProviderVariants<Plugins[number]>
) & { readonly billing: Billing; readonly caller: Ref }
