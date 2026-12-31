/** Le document OpenAPI des fonctions ouvertes en HTTP, calculé depuis le registre. */
import type { MountOptions, PublishedAddress, PublishedRoute, Registry } from '../../core/index.js'
import { contract, definePlugin } from '../../core/index.js'
import type { DocumentOptions, Json } from './shared.js'
import { embedded, infoOf, jsonPage, TARGET, tagName, tagTree } from './shared.js'

export interface OpenApiOptions extends DocumentOptions, MountOptions {
  /** Choisit les fonctions décrites ; toutes par défaut. */
  readonly include?: ((route: PublishedRoute) => boolean) | undefined
  /** Comment votre application reconnaît l'appelant (`securitySchemes`). */
  readonly security?: Readonly<Record<string, Json>> | undefined
}

const PATH_PARAM = /\{(?<name>[^}]+)\}/gu
const WITH_BODY = new Set(['PATCH', 'POST', 'PUT'])

const ERROR = { $ref: '#/components/schemas/Error' }
const json = (schema: unknown) => ({ 'application/json': { schema } })

const REFUSALS = {
  '400': 'Entrée refusée',
  '401': 'Aucun appelant',
  '403': 'Origine inconnue',
  '404': 'Introuvable, ou accès refusé',
  '415': 'Envoyez du JSON',
  '422': 'Refus métier',
  '500': 'Erreur interne',
}

const refusalsFor = (method: string): Json =>
  Object.fromEntries(
    Object.entries(REFUSALS)
      // Seule une écriture vérifie l'origine et le type du contenu.
      .filter(([status]) => WITH_BODY.has(method) || method === 'DELETE' || status !== '415')
      .filter(([status]) => method !== 'GET' || status !== '403')
      .map(([status, description]) => [status, { content: json(ERROR), description }]),
  )

interface ObjectSchema {
  readonly properties?: Readonly<Record<string, Json>>
  readonly required?: readonly string[]
}

/** Chaque prestataire a son sous-groupe, même seul : ses fonctions ne sont pas celles du plugin. */
const grouped = (routes: readonly PublishedRoute[]): readonly PublishedRoute[] =>
  routes.map((route) => (route.instance ? { ...route, tag: route.instance } : route))

const operationOf = (route: PublishedRoute, schemas: Record<string, unknown>): Json => {
  const { description, input, method, operation, output, path, plugin, tag, title } = route
  const source = input['~standard'].jsonSchema.input(TARGET)
  const { properties = {}, required = [] } = source as ObjectSchema
  const inPath = new Set([...path.matchAll(PATH_PARAM)].map((found) => found.groups?.name))
  const remaining = Object.fromEntries(
    Object.entries(properties).filter(([name]) => !inPath.has(name)),
  )
  const body = WITH_BODY.has(method)
  const parameters = Object.entries(properties)
    .filter(([name]) => inPath.has(name) || !body)
    .map(([name, schema]) => ({
      in: inPath.has(name) ? 'path' : 'query',
      name,
      required: inPath.has(name) || required.includes(name),
      schema: embedded(schema, `${operation}.${name}`, schemas),
    }))
  const sent = {
    ...source,
    properties: remaining,
    required: required.filter((name) => !inPath.has(name)),
  }
  const result = output['~standard'].jsonSchema.output(TARGET)
  return {
    description,
    operationId: operation,
    parameters: parameters.length > 0 ? parameters : undefined,
    requestBody: body
      ? { content: json(embedded(sent, `${operation}.input`, schemas)), required: true }
      : undefined,
    responses: {
      '200': {
        content: json(embedded(result, `${operation}.output`, schemas)),
        description: 'Réponse',
      },
      ...refusalsFor(method),
    },
    summary: title ?? operation,
    tags: [tagName(plugin, tag)],
  }
}

/** Appelée par le service : pas d'appelant, c'est la signature qui fait foi. */
const addressOf = ({
  description,
  group,
  path,
  plugin,
  title,
}: PublishedAddress): Record<string, Json> => ({
  post: {
    ...(description ? { description } : {}),
    // L'adresse entière : deux points peuvent finir par le même mot.
    operationId: `${plugin}.receive${path.replaceAll('/', '.')}`,
    responses: {
      '200': { description: 'Reçu' },
      '401': { description: 'Appel refusé' },
      '404': { description: 'Adresse inconnue' },
      '500': { description: 'Erreur interne' },
    },
    security: [],
    summary: title,
    tags: [tagName(plugin, group)],
    'x-billing-incoming': true,
  },
})

const documentOf = (registry: Registry, options: OpenApiOptions): Json => {
  const { include = () => true, security } = options
  const routes = grouped(registry.routes.filter(include))
  const schemas: Record<string, unknown> = {
    Error: {
      properties: { code: { type: 'string' }, message: { type: 'string' } },
      required: ['code', 'message'],
      type: 'object',
    },
  }
  const paths: Record<string, Record<string, Json>> = {}
  for (const route of [...routes].sort((a, b) => a.path.localeCompare(b.path))) {
    paths[route.path] = {
      ...paths[route.path],
      [route.method.toLowerCase()]: operationOf(route, schemas),
    }
  }
  for (const received of registry.addresses) {
    paths[received.path] = addressOf(received)
  }
  return {
    components: { schemas, securitySchemes: security },
    info: infoOf(options),
    // 3.2 : la hiérarchie des tags (`parent`) est dans la norme.
    openapi: '3.2.0',
    paths,
    security: security && Object.keys(security).map((name) => ({ [name]: [] })),
    tags: tagTree(registry.contracts, [
      ...routes,
      ...registry.addresses.map(({ group, plugin }) => ({ plugin, tag: group })),
    ]),
  }
}

export const openapi = (options: OpenApiOptions = {}) =>
  definePlugin(contract('openapi', 1, { title: 'Document OpenAPI' }).define([]), {
    basePath: options.basePath,
    relativePath: options.relativePath,
    pages: {
      document: {
        action: 'openapi.document',
        respond: ({ registry }) => jsonPage(documentOf(registry, options)),
      },
    },
  })
