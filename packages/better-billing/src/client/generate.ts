/** Du document OpenAPI au fichier d'un autre dépôt : les types et les adresses. */
import type { ClientApi, ClientRoute, HttpMethod } from './index.js'

type Schema = boolean | { readonly [keyword: string]: unknown }

interface Content {
  readonly content?: { readonly 'application/json'?: { readonly schema?: Schema } }
}

interface Operation {
  readonly operationId: string
  readonly parameters?: readonly { name: string; required?: boolean; schema: Schema }[]
  readonly requestBody?: Content
  readonly responses: { readonly '200'?: Content }
  /** Appelée par un service extérieur, jamais par un client. */
  readonly 'x-billing-incoming'?: boolean
}

export interface Description {
  readonly components?: { readonly schemas?: Readonly<Record<string, Schema>> }
  readonly paths: Readonly<Record<string, Readonly<Record<string, Operation>>>>
}

interface Found extends ClientRoute {
  readonly name: string
  readonly operation: Operation
}

/** L'adresse entière, telle que le serveur la sert : un plugin peut être n'importe où. */
const operationsOf = ({ paths }: Description): readonly Found[] =>
  Object.entries(paths).flatMap(([path, methods]) =>
    Object.entries(methods)
      .filter(([, operation]) => !operation['x-billing-incoming'])
      .map(([method, operation]) => ({
        method: method.toUpperCase() as HttpMethod,
        name: operation.operationId,
        operation,
        path,
      })),
  )

export const apiOf = (document: Description): ClientApi =>
  Object.fromEntries(
    operationsOf(document).map(({ method, name, path }) => [name, { method, path }]),
  )

const REF = '#/components/schemas/'
const UNSAFE = /[^a-zA-Z0-9]+(?<next>[a-zA-Z0-9])?/gu

const typeName = (schema: string): string =>
  `S_${schema.replaceAll(UNSAFE, (_found, next = '') => next.toUpperCase())}`

const quoted = (value: unknown): string => JSON.stringify(value)

const union = (types: readonly string[]): string => [...new Set(types)].join(' | ') || 'never'

const objectOf = (schema: Exclude<Schema, boolean>): string => {
  const properties = (schema.properties ?? {}) as Readonly<Record<string, Schema>>
  const required = new Set((schema.required ?? []) as readonly string[])
  const fields = Object.entries(properties).map(
    ([name, value]) => `${quoted(name)}${required.has(name) ? '' : '?'}: ${typeOf(value)}`,
  )
  const extra = schema.additionalProperties as Schema | undefined
  const written = fields.length > 0 ? `{ ${fields.join('; ')} }` : ''
  if (typeof extra === 'object') {
    const record = `Record<string, ${typeOf(extra)}>`
    return written ? `${written} & ${record}` : record
  }
  return written || `Record<string, ${extra === false ? 'never' : 'unknown'}>`
}

const arrayOf = (schema: Exclude<Schema, boolean>): string => {
  const tuple = schema.prefixItems as readonly Schema[] | undefined
  if (tuple) {
    return `[${tuple.map(typeOf).join(', ')}]`
  }
  return `Array<${typeOf((schema.items ?? true) as Schema)}>`
}

const SIMPLE: Readonly<Record<string, string>> = {
  boolean: 'boolean',
  integer: 'number',
  null: 'null',
  number: 'number',
  string: 'string',
}

const typeOf = (schema: Schema): string => {
  if (typeof schema === 'boolean') {
    return schema ? 'unknown' : 'never'
  }
  const { $ref, allOf, anyOf, oneOf, type } = schema
  if (typeof $ref === 'string') {
    return typeName($ref.slice(REF.length))
  }
  if ('const' in schema) {
    return quoted(schema.const)
  }
  if (Array.isArray(schema.enum)) {
    return union(schema.enum.map(quoted))
  }
  const variants = (anyOf ?? oneOf) as readonly Schema[] | undefined
  if (variants) {
    return union(variants.map(typeOf))
  }
  if (Array.isArray(allOf)) {
    return allOf.map((part: Schema) => `(${typeOf(part)})`).join(' & ')
  }
  if (Array.isArray(type)) {
    return union(type.map((name: string) => typeOf({ ...schema, type: name })))
  }
  if (type === 'array') {
    return arrayOf(schema)
  }
  if (type === 'object') {
    return objectOf(schema)
  }
  return SIMPLE[String(type)] ?? 'unknown'
}

/** Les paramètres d'adresse et le corps forment une seule entrée. */
const inputOf = ({ parameters = [], requestBody }: Operation): string => {
  const address = objectOf({
    properties: Object.fromEntries(parameters.map(({ name, schema }) => [name, schema])),
    required: parameters.filter(({ required }) => required).map(({ name }) => name),
  })
  const body = requestBody?.content?.['application/json']?.schema
  if (body === undefined) {
    return parameters.length > 0 ? address : 'Record<string, never>'
  }
  return parameters.length > 0 ? `${address} & ${typeOf(body)}` : typeOf(body)
}

interface Tree {
  [name: string]: Tree | Operation
}

const isOperation = (node: Tree | Operation): node is Operation => 'operationId' in node

const treeOf = (found: readonly Found[]): Tree => {
  const root: Tree = {}
  for (const { name, operation } of found) {
    const owners = name.split('.')
    const last = owners.pop() ?? name
    let node = root
    for (const owner of owners) {
      node[owner] ??= {}
      node = node[owner] as Tree
    }
    node[last] = operation
  }
  return root
}

const membersOf = (tree: Tree, indent: string): string =>
  Object.entries(tree)
    .map(([name, node]) => {
      if (!isOperation(node)) {
        return `${indent}${quoted(name)}: {\n${membersOf(node, `${indent}  `)}\n${indent}}`
      }
      const output = node.responses['200']?.content?.['application/json']?.schema ?? true
      return `${indent}${name}(input: ${inputOf(node)}): Promise<${typeOf(output)}>`
    })
    .join('\n')

export const generate = (document: Description): string => {
  const found = [...operationsOf(document)].sort((a, b) => a.name.localeCompare(b.name))
  const shared = Object.entries(document.components?.schemas ?? {}).map(
    ([name, schema]) => `type ${typeName(name)} = ${typeOf(schema)}`,
  )
  const routes = found.map(
    ({ method, name, path }) =>
      `  ${quoted(name)}: { method: ${quoted(method)}, path: ${quoted(path)} },`,
  )
  return [
    '// Généré par `better-billing client` : ne pas modifier, relancer la commande.',
    ...shared,
    `export const api = {\n${routes.join('\n')}\n} as const`,
    `export interface Api {\n${membersOf(treeOf(found), '  ')}\n}`,
    '',
  ].join('\n\n')
}
