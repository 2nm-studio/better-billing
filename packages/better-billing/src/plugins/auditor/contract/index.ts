/** Les pièces publiques du journal : sa table et ses deux lectures. */
import { z } from 'zod'
import { contract, field } from '../../../core/index.js'

export const auditorApi = contract('auditor', 1, {
  title: 'Auditor',
  description: 'Qui a fait quoi, sur quel objet, avec quel résultat.',
})

const KINDS = ['command', 'query', 'task', 'listener', 'page', 'webhook'] as const
const EFFECTS = ['read', 'write', 'money'] as const
const ORIGINS = ['application', 'caller', 'plugin', 'event', 'task', 'provider'] as const
const OUTCOMES = ['done', 'refused', 'failed'] as const

const metadata = z.record(z.string(), z.unknown())

export const auditEntries = auditorApi.table('billing_audit_entries', {
  actionId: field.string({ index: true }),
  actorId: field.string({ index: true }).optional(),
  actorType: field.string().optional(),
  effect: field.enum(EFFECTS),
  errorCode: field.string().optional(),
  id: field.id(),
  kind: field.enum(KINDS),
  metadata: field.json(metadata).optional(),
  operation: field.string({ index: true }),
  origin: field.enum(ORIGINS),
  outcome: field.enum(OUTCOMES),
  targetId: field.string({ index: true }).optional(),
  targetType: field.string().optional(),
  time: field.timestamp({ index: true }),
})

const Text = z.string().min(1)

const entry = z.object({
  actionId: z.string(),
  actorId: z.string().nullable(),
  actorType: z.string().nullable(),
  effect: z.enum(EFFECTS),
  errorCode: z.string().nullable(),
  id: z.string(),
  kind: z.enum(KINDS),
  metadata: metadata.nullable(),
  operation: z.string(),
  origin: z.enum(ORIGINS),
  outcome: z.enum(OUTCOMES),
  targetId: z.string().nullable(),
  targetType: z.string().nullable(),
  time: z.string(),
})
export type AuditEntry = z.output<typeof entry>

export const getAuditEntry = auditorApi.query('get', {
  title: 'Lire une entrée du journal',
  input: z.object({ id: Text }),
  output: entry.nullable(),
})

export const listAuditEntries = auditorApi.query('list', {
  title: 'Lister le journal',
  input: z.object({
    actionId: Text.optional(),
    actorId: Text.optional(),
    actorType: Text.optional(),
    /** Depuis cet instant, compris. */
    from: z.iso.datetime().optional(),
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).default(0),
    operation: Text.optional(),
    outcome: z.enum(OUTCOMES).optional(),
    targetId: Text.optional(),
    targetType: Text.optional(),
    /** Jusqu'à cet instant, exclu. */
    to: z.iso.datetime().optional(),
  }),
  output: z.array(entry),
})

/** Une action notée au journal. Publié seulement si `auditor` le demande. */
export const AuditRecorded = auditorApi.event('AuditRecorded', {
  title: 'Action notée',
  data: z.object({
    actionId: z.string(),
    actorId: z.string().nullable(),
    actorType: z.string().nullable(),
    effect: z.enum(EFFECTS),
    errorCode: z.string().nullable(),
    kind: z.enum(KINDS),
    operation: z.string(),
    origin: z.enum(ORIGINS),
    outcome: z.enum(OUTCOMES),
    targetId: z.string().nullable(),
    targetType: z.string().nullable(),
    time: z.string(),
  }),
  type: 'billing.audit.recorded',
  version: 1,
})
