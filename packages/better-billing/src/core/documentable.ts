/** Un plugin qui démarre est un plugin que la documentation saura décrire. */
import { CompositionError } from './errors.js'
import type { Plugin } from './plugin.js'
import type { StandardSchema } from './schema.js'

const TARGET = { target: 'draft-2020-12' } as const

type Side = 'input' | 'output'

const check = (schema: StandardSchema<unknown, unknown>, side: Side, where: string): void => {
  try {
    schema['~standard'].jsonSchema[side](TARGET)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new CompositionError('SCHEMA_UNDOCUMENTABLE', `${where}: ${reason}`, { cause: error })
  }
}

export const checkDocumentable = (plugins: readonly Plugin[]): void => {
  for (const piece of plugins.flatMap((plugin) => plugin.contract.pieces)) {
    if (piece.kind === 'slot' || piece.kind === 'repository') {
      continue
    }
    const name = `${piece.plugin}.${piece.name}`
    const tags = plugins.find(({ contract }) => contract.id === piece.plugin)?.contract.tags
    if (piece.tag && !Object.hasOwn(tags ?? {}, piece.tag)) {
      throw new CompositionError('TAG_UNKNOWN', `${name}: ${piece.tag}`)
    }
    if (piece.kind === 'event') {
      // `data` est ce que le schéma rend, enregistré tel quel.
      check(piece.data, 'output', `${name} data`)
    } else {
      check(piece.input, 'input', `${name} input`)
      check(piece.output, 'output', `${name} output`)
    }
  }
  for (const plugin of plugins) {
    for (const filler of Object.values(plugin.slots).flatMap((fillers) => fillers ?? [])) {
      const provided = [...Object.entries(filler.commands), ...Object.entries(filler.queries)]
      for (const [operation, { input, output }] of provided) {
        const name = `${plugin.contract.id}.${filler.id}.${operation}`
        check(input, 'input', `${name} input`)
        check(output, 'output', `${name} output`)
      }
    }
  }
}
