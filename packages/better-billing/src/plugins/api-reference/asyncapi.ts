/** Le document AsyncAPI des événements, calculé depuis le registre. */
import type { EventDefinition, MountOptions, Registry } from '../../core/index.js'
import { contract, definePlugin } from '../../core/index.js'
import type { DocumentOptions, Json } from './shared.js'
import { embedded, infoOf, jsonPage, TARGET, tagName } from './shared.js'

export interface AsyncApiOptions extends DocumentOptions, MountOptions {
  /** Choisit les événements décrits ; tous par défaut. */
  readonly include?: ((event: EventDefinition) => boolean) | undefined
}

const DESCRIPTION =
  "Ces événements restent **dans** l'application : la bibliothèque ne les envoie pas dehors."

const text = { type: 'string' }

/** Les champs communs à tous les messages. */
const ENVELOPE = {
  properties: {
    authid: text,
    authtype: text,
    causationid: text,
    datacontenttype: { const: 'application/json' },
    id: text,
    source: text,
    specversion: { const: '1.0' },
    subject: text,
    time: { format: 'date-time', type: 'string' },
    type: text,
  },
  required: ['datacontenttype', 'id', 'source', 'specversion', 'time', 'type'],
  type: 'object',
}

const documentOf = (registry: Registry, options: AsyncApiOptions): Json => {
  const { include = () => true } = options
  const events = [...registry.events.values()].filter(include)
  const schemas: Record<string, unknown> = { CloudEvent: ENVELOPE }
  const channels: Record<string, Json> = {}
  const messages: Record<string, Json> = {}
  const operations: Record<string, Json> = {}
  for (const event of events) {
    const { data, description, eventVersion, name, plugin, tag, title } = event
    const key = `${plugin}.${name}`
    const type = `${event.type}.v${eventVersion}`
    // Deux versions d'un même événement gardent chacune leur opération.
    const id = key in messages ? `${key}.v${eventVersion}` : key
    messages[id] = {
      contentType: 'application/cloudevents+json',
      name: type,
      payload: {
        allOf: [
          { $ref: '#/components/schemas/CloudEvent' },
          {
            properties: {
              data: embedded(data['~standard'].jsonSchema.output(TARGET), `${id}.data`, schemas),
              type: { const: type },
            },
            required: ['data'],
            type: 'object',
          },
        ],
      },
      title: title ?? name,
    }
    channels[type] = {
      address: type,
      title: title ?? name,
      messages: { [id]: { $ref: `#/components/messages/${id}` } },
    }
    operations[id] = {
      action: 'send',
      channel: { $ref: `#/channels/${type}` },
      description,
      messages: [{ $ref: `#/channels/${type}/messages/${id}` }],
      summary: title ?? name,
      tags: [{ name: tagName(plugin, tag) }],
    }
  }
  return {
    asyncapi: '3.0.0',
    channels,
    components: { messages, schemas },
    info: { ...infoOf(options), description: DESCRIPTION },
    operations,
  }
}

export const asyncapi = (options: AsyncApiOptions = {}) =>
  definePlugin(contract('asyncapi', 1, { title: 'Document AsyncAPI' }).define([]), {
    basePath: options.basePath,
    relativePath: options.relativePath,
    pages: {
      document: {
        action: 'asyncapi.document',
        respond: ({ registry }) => jsonPage(documentOf(registry, options)),
      },
    },
  })
