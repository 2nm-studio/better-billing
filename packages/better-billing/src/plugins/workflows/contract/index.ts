import { z } from 'zod'
import { contract, field } from '../../../core/index.js'

export const workflowsApi = contract('workflows', 1, {
  title: 'Workflows',
  description: 'Des suites d’actions qui attendent et reprennent.',
})

export const RUN_STATUSES = ['running', 'done', 'stopped'] as const
export const STEP_STATUSES = ['pending', 'done', 'skipped', 'failed'] as const

export const WorkflowInput = z.record(z.string(), z.unknown())

export const runsTable = workflowsApi.table(
  'billing_workflow_runs',
  {
    anchorOn: field.date().optional(),
    createdAt: field.timestamp(),
    id: field.id(),
    input: field.json(WorkflowInput),
    key: field.string(),
    status: field.enum(RUN_STATUSES, { index: true }),
    version: field.integer(),
    workflow: field.string(),
  },
  { indexes: [{ fields: ['workflow', 'key'], unique: true }] },
)

export const stepsTable = workflowsApi.table(
  'billing_workflow_steps',
  {
    attempts: field.integer(),
    doneAt: field.timestamp().optional(),
    dueAt: field.timestamp({ index: true }),
    error: field.string().optional(),
    id: field.id(),
    lockedUntil: field.timestamp().optional(),
    runId: field.string({ index: true }),
    status: field.enum(STEP_STATUSES, { index: true }),
    step: field.string(),
  },
  { indexes: [{ fields: ['runId', 'step'], unique: true }] },
)

const Name = z.string().min(1).max(100)
const Key = z.string().min(1).max(255)
const Target = z.object({ key: Key, workflow: Name })

export const StartInput = z.object({
  anchorOn: z.iso.date().optional(),
  input: WorkflowInput,
  key: Key,
  workflow: Name,
})

const Run = z.object({
  anchorOn: z.string().nullable(),
  createdAt: z.string(),
  id: z.string(),
  key: z.string(),
  status: z.enum(RUN_STATUSES),
  version: z.number(),
  workflow: z.string(),
})

const Step = z.object({
  attempts: z.number(),
  doneAt: z.string().nullable(),
  dueAt: z.string(),
  error: z.string().nullable(),
  id: z.string(),
  status: z.enum(STEP_STATUSES),
  step: z.string(),
})

export const startWorkflow = workflowsApi.command('start', {
  title: 'Démarrer un workflow',
  input: StartInput,
  output: z.object({ created: z.boolean(), runId: z.string() }),
})
export const stopWorkflow = workflowsApi.command('stop', {
  title: 'Arrêter un workflow',
  input: Target,
  output: z.object({ stopped: z.boolean() }),
})
export const runStep = workflowsApi.command('runStep', {
  title: 'Exécuter l’étape suivante',
  input: z.object({ stepId: z.string().min(1) }),
  output: z.object({
    message: z.string().optional(),
    outcome: z.enum(['done', 'skipped', 'ignored', 'failed']),
  }),
})
export const getRun = workflowsApi.query('getRun', {
  title: 'Lire une exécution',
  input: Target,
  output: Run.extend({ steps: z.array(Step) }).nullable(),
})
export const listRuns = workflowsApi.query('listRuns', {
  title: 'Lister les exécutions',
  input: z.object({
    limit: z.number().int().positive().max(200),
    offset: z.number().int().min(0).optional(),
    status: z.enum(RUN_STATUSES).optional(),
  }),
  output: z.array(Run),
})
export const describeWorkflows = workflowsApi.query('describe', {
  title: 'Décrire les workflows',
  input: z.object({}),
  output: z.array(
    z.object({
      id: z.string(),
      start: z.array(z.string()),
      steps: z.array(
        z.object({
          description: z.string().optional(),
          id: z.string(),
          offsetDays: z.number(),
          title: z.string().optional(),
        }),
      ),
      stop: z.array(z.string()),
      version: z.number(),
    }),
  ),
})

export const WorkflowRunFailed = workflowsApi.event('WorkflowRunFailed', {
  title: 'Workflow en échec',
  data: z.object({
    error: z.string(),
    key: z.string(),
    runId: z.string(),
    step: z.string(),
    workflow: z.string(),
  }),
  type: 'billing.workflow.failed',
  version: 1,
})

/** Ici, et non dans `internal/` : un autre plugin peut fournir un workflow tout prêt. */
export type {
  Start,
  Step,
  StepContext,
  TypedStep,
  When,
  Workflow,
} from './definition.js'
export { defineWorkflow, when } from './definition.js'
