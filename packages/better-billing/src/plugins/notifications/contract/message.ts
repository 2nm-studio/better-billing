/** Un message qu'un module métier déclare : il le construit chez lui. */

import type { InferInput, InferOutput, StandardSchema } from '../../../core/index.js'
import { BillingError } from '../../../core/index.js'

export interface EmailContent {
  readonly html?: string | undefined
  readonly subject: string
  readonly text: string
}

export const defineMessage = <
  const Id extends string,
  const Channel extends string,
  Input extends StandardSchema<unknown, unknown>,
>(definition: {
  readonly build: (input: InferOutput<Input>) => EmailContent
  readonly channel: Channel
  readonly id: Id
  readonly input: Input
}) => ({
  ...definition,
  /** Vérifie l'entrée et construit le contenu, à donner à `send`. */
  compose: (input: InferInput<Input>) => {
    const checked = definition.input['~standard'].validate(input)
    if (checked instanceof Promise || checked.issues) {
      throw new BillingError('MESSAGE_INPUT_INVALID', `${definition.id}: invalid input`)
    }
    return {
      channel: definition.channel,
      content: definition.build(checked.value as InferOutput<Input>),
      message: definition.id,
    }
  },
})
