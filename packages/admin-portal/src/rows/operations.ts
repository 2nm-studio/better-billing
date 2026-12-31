/** Catalogue, workflows, exécutions, journal et messages des prestataires. */
import { z } from 'zod'
import type { Reading, Row } from '../context.js'
import { keyOf, read, readAll } from '../context.js'

const PRODUCT_STATE = { archived: 'Archivé', draft: 'Brouillon', published: 'Publié' } as const
const FEATURE_TYPE: Readonly<Record<string, string>> = {
  boolean: 'Oui ou non',
  capacity: 'Maximum en même temps',
  consumable: 'Quota qui se dépense',
  value: 'Réglage',
}
const RUN_STATE = { done: 'Terminé', running: 'En cours', stopped: 'Arrêté' } as const
const STEP_STATE = {
  done: 'Faite',
  failed: 'Échouée',
  pending: 'Prévue',
  skipped: 'Sautée',
} as const
const OUTCOME = { done: 'Fait', failed: 'Échoué', refused: 'Refusé' } as const

const product = z.object({
  features: z.array(
    z.object({
      key: z.string(),
      name: z.record(z.string(), z.string()).nullable(),
      type: z.string(),
      unit: z.string().nullable(),
    }),
  ),
  id: z.string(),
  key: z.string(),
  kind: z.enum(['good', 'service']),
  name: z.string(),
  status: z.enum(['draft', 'published', 'archived']),
})
const workflow = z.object({
  id: z.string(),
  start: z.array(z.string()),
  steps: z.array(z.object({ id: z.string(), offsetDays: z.number() })),
  stop: z.array(z.string()),
  version: z.number(),
})
const run = z.object({
  anchorOn: z.string().nullable(),
  createdAt: z.string(),
  key: z.string(),
  status: z.enum(['running', 'done', 'stopped']),
  version: z.number(),
  workflow: z.string(),
})
const steps = z.object({
  steps: z.array(
    z.object({
      attempts: z.number(),
      doneAt: z.string().nullable(),
      dueAt: z.string(),
      error: z.string().nullable(),
      id: z.string(),
      status: z.enum(['pending', 'done', 'skipped', 'failed']),
      step: z.string(),
    }),
  ),
})
const entry = z.object({
  actorId: z.string().nullable(),
  actorType: z.string().nullable(),
  operation: z.string(),
  origin: z.string(),
  outcome: z.enum(['done', 'refused', 'failed']),
  targetId: z.string().nullable(),
  targetType: z.string().nullable(),
  time: z.string(),
})
const ORIGIN: Readonly<Record<string, string>> = {
  application: 'Application',
  caller: 'Personne',
  event: 'Événement',
  external: 'Externe',
  plugin: 'Module',
  task: 'Tâche',
}
const call = z.object({
  error: z.string().nullable(),
  id: z.string(),
  path: z.string(),
  receivedAt: z.string(),
  status: z.string(),
  tries: z.number(),
})
const CALL_STATE: Readonly<Record<string, string>> = {
  done: 'Réussi',
  failed: 'Échoué',
  pending: 'En cours',
  received: 'En cours',
}

/** Le portail est en français : ce nom-là, sinon l'anglais, sinon le premier donné. */
const frenchName = (names: Readonly<Record<string, string>> | null): string | undefined =>
  names?.fr ?? names?.en ?? Object.values(names ?? {})[0]

export const productsOf = async (reading: Reading): Promise<readonly Row[]> => {
  const found = await readAll(
    async (input) =>
      await read(
        reading,
        'catalog.listProducts',
        input,
        z.array(product).or(z.object({ rows: z.array(product) }).transform(({ rows }) => rows)),
      ),
  )
  return found.map((one) => ({
    Nom: one.name,
    Clé: one.key,
    Genre: one.kind === 'good' ? 'Bien' : 'Service',
    État: PRODUCT_STATE[one.status],
    Fonctionnalités: one.features.map((feature) => ({
      Clé: feature.key,
      Nom: frenchName(feature.name),
      'Nom anglais': feature.name?.en,
      Type: FEATURE_TYPE[feature.type] ?? feature.type,
      Unité: feature.unit ?? undefined,
    })),
    _: { id: one.id, key: one.key },
  }))
}

export const workflowsOf = async (reading: Reading): Promise<readonly Row[]> => {
  const found = (await read(reading, 'workflows.describe', {}, z.array(workflow))) ?? []
  return found.map((one) => ({
    Workflow: one.id,
    Version: one.version,
    Départ: one.start.join(', '),
    Arrêt: one.stop.join(', '),
    Étapes: one.steps.map((step) => ({ Titre: step.id, Jours: step.offsetDays })),
    _: { id: one.id },
  }))
}

export const runsOf = async (
  reading: Reading,
  numbers: ReadonlyMap<string, string>,
): Promise<readonly Row[]> => {
  const found = await readAll((input) => read(reading, 'workflows.listRuns', input, z.array(run)))
  return await Promise.all(
    found.map(async (one) => {
      const detail = await read(
        reading,
        'workflows.getRun',
        { key: one.key, workflow: one.workflow },
        steps,
      )
      return {
        Workflow: one.workflow,
        Clé: numbers.get(one.key) ?? one.key,
        Version: one.version,
        Référence: one.anchorOn ?? undefined,
        État: RUN_STATE[one.status],
        Création: one.createdAt.slice(0, 10),
        Étapes: (detail?.steps ?? []).map((step) => ({
          Étape: step.step,
          Échéance: step.dueAt.slice(0, 10),
          État: STEP_STATE[step.status],
          Essais: step.attempts,
          Date: step.doneAt?.slice(0, 10),
          Erreur: step.error ?? undefined,
        })),
        _: {
          key: one.key,
          stepId: detail?.steps.find(({ status }) => status === 'pending' || status === 'failed')
            ?.id,
          workflow: one.workflow,
        },
      }
    }),
  )
}

/** Le numéro ou le nom derrière la cible ; rien quand elle n'a qu'un identifiant technique. */
const objectOf = (
  reading: Reading,
  numbers: ReadonlyMap<string, string>,
  { targetId, targetType }: z.output<typeof entry>,
): string => {
  if (!(targetId && targetType)) {
    return ''
  }
  const number = numbers.get(targetId)
  const name = reading.nameOf({ id: targetId, type: targetType })
  return number ?? (name === targetId ? '' : name)
}

/** Les plus récentes seulement : le journal ne se charge pas en entier. */
export const journalOf = async (
  reading: Reading,
  numbers: ReadonlyMap<string, string>,
): Promise<readonly Row[]> => {
  const found = await readAll((input) => read(reading, 'auditor.list', input, z.array(entry)))
  return found.map((one) => ({
    Date: one.time.slice(0, 10),
    Auteur:
      one.actorId && one.actorType
        ? reading.nameOf({ id: one.actorId, type: one.actorType })
        : (ORIGIN[one.origin] ?? one.origin),
    Action: reading.titles?.get(one.operation) ?? one.operation,
    Objet: objectOf(reading, numbers, one),
    Résultat: OUTCOME[one.outcome],
    Origine: ORIGIN[one.origin] ?? one.origin,
    _: { key: keyOf({ id: one.targetId ?? '', type: one.operation }) },
  }))
}

export const messagesOf = async (reading: Reading): Promise<readonly Row[]> => {
  const found = await readAll((input) => read(reading, 'webhooks.listCalls', input, z.array(call)))
  return found.map((one) => ({
    Prestataire: one.path,
    Référence: one.id.slice(-8),
    Date: one.receivedAt.slice(0, 10),
    Essais: one.tries,
    État: CALL_STATE[one.status] ?? one.status,
    Erreur: one.error ?? undefined,
    _: { id: one.id },
  }))
}
