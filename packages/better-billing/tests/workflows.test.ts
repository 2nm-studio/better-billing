import { afterEach, describe, expect, it } from 'vitest'
import { createBilling } from '../src/core/index.js'
import type { WorkflowDriver } from '../src/plugins/workflows/index.js'
import { defineWorkflow, workflows } from '../src/plugins/workflows/index.js'
import { noDatabase } from './fixtures.js'
import { testBilling, testClock } from './kit/index.js'
import { bills, outbox } from './workflows-fixtures.js'

const DUE = '2027-01-31'
const close: (() => Promise<void>)[] = []

afterEach(async () => {
  await Promise.all(close.splice(0).map((one) => one()))
})

const shop = async (driver?: WorkflowDriver, today = '2027-01-10T12:00:00Z') => {
  const box = outbox()
  const clock = testClock(today)
  const kit = await testBilling({
    clock,
    plugins: [bills(), workflows([box.reminders, box.nudge], { driver })],
  })
  close.push(kit.close)
  const { billing } = kit
  /** Avance l'horloge, puis laisse passer la tâche. */
  const at = async (instant: string) => {
    clock.set(instant)
    await billing.$runTask('workflows.advance')
  }
  const run = async (key: string, workflow = 'bill-reminders') =>
    await billing.workflows.getRun({ key, workflow })
  const statuses = async (key: string) => (await run(key))?.steps.map(({ status }) => status)
  return { ...box, ...kit, at, run, statuses }
}

describe('workflows', () => {
  it('plans a run from an event and sends each reminder on its day', async () => {
    const { at, billing, run, sent } = await shop()
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })

    const planned = await run('F-7')
    expect(planned?.steps.map(({ dueAt }) => dueAt)).toStrictEqual([
      '2027-01-28T08:00:00.000Z',
      '2027-02-01T08:00:00.000Z',
      '2027-02-07T08:00:00.000Z',
    ])
    await at('2027-01-28T07:59:00Z')
    expect(sent).toStrictEqual([])
    await at('2027-01-28T08:00:00Z')
    await at('2027-02-01T08:00:00Z')
    await at('2027-02-07T08:00:00Z')

    expect(sent).toStrictEqual(['F-7:before-due', 'F-7:overdue', 'F-7:last-call'])
    await expect(run('F-7')).resolves.toMatchObject({ status: 'done' })
  })

  it('stops when the bill is paid', async () => {
    const { at, billing, run, sent, statuses } = await shop()
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })
    await billing.bills.pay({ billId: 'F-7' })
    await at('2027-03-01T00:00:00Z')

    expect(sent).toStrictEqual([])
    await expect(run('F-7')).resolves.toMatchObject({ status: 'stopped' })
    await expect(statuses('F-7')).resolves.toStrictEqual(['skipped', 'skipped', 'skipped'])
  })

  it('keeps one run per workflow and key', async () => {
    const { billing, reminders } = await shop()
    const request = reminders.prepare({ anchorOn: DUE, input: { billId: 'F-7' }, key: 'F-7' })

    const first = await billing.workflows.start(request)
    await expect(billing.workflows.start(request)).resolves.toStrictEqual({
      created: false,
      runId: first.runId,
    })
    await expect(billing.workflows.listRuns({ limit: 10 })).resolves.toHaveLength(1)
  })

  it('skips a step already past when the run starts', async () => {
    const { billing, statuses } = await shop(undefined, '2027-01-30T12:00:00Z')
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })

    await expect(statuses('F-7')).resolves.toStrictEqual(['skipped', 'pending', 'pending'])
  })

  it('sends only the last due step after a long stop', async () => {
    const { at, billing, sent, statuses } = await shop()
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })
    await at('2027-02-07T12:00:00Z')

    expect(sent).toStrictEqual(['F-7:last-call'])
    await expect(statuses('F-7')).resolves.toStrictEqual(['skipped', 'skipped', 'done'])
  })

  it('retries a failed step, then gives it up when the next one is due', async () => {
    const { at, billing, events, failing, sent, statuses } = await shop()
    failing.add('before-due')
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })
    await at('2027-01-28T08:00:00Z')
    await expect(statuses('F-7')).resolves.toStrictEqual(['pending', 'pending', 'pending'])

    failing.clear()
    await at('2027-01-28T08:15:00Z')
    expect(sent).toStrictEqual(['F-7:before-due'])

    failing.add('overdue')
    await at('2027-02-01T08:00:00Z')
    await at('2027-02-07T08:00:00Z')

    await expect(statuses('F-7')).resolves.toStrictEqual(['done', 'failed', 'done'])
    const written = await events()
    expect(written.filter(({ type }) => type === 'billing.workflow.failed.v1')).toHaveLength(1)
  })

  it('gives up the last step a week after its date', async () => {
    const { at, billing, failing, run, statuses } = await shop()
    failing.add('last-call')
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })
    await at('2027-02-07T08:00:00Z')
    await at('2027-02-14T09:00:00Z')

    await expect(statuses('F-7')).resolves.toStrictEqual(['skipped', 'skipped', 'failed'])
    await expect(run('F-7')).resolves.toMatchObject({ status: 'done' })
  })

  it('runs a step once when two passes overlap', async () => {
    const { billing, sent, set } = await (async () => {
      const made = await shop()
      return { ...made, set: made.at }
    })()
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })
    await set('2027-01-11T00:00:00Z')
    await Promise.all([set('2027-01-28T08:00:00Z'), billing.$runTask('workflows.advance')])

    expect(sent).toStrictEqual(['F-7:before-due'])
  })

  it('runs a step of zero days before start answers', async () => {
    const { billing, nudge, sent } = await shop()
    await billing.workflows.start(
      nudge.prepare({ input: { billId: 'F-7' }, key: 'F-7:2027-01-10' }),
    )

    expect(sent).toStrictEqual(['F-7:now'])
  })

  it('stops a run by hand', async () => {
    const { billing, run } = await shop()
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })
    const target = { key: 'F-7', workflow: 'bill-reminders' }

    await expect(billing.workflows.stop(target)).resolves.toStrictEqual({ stopped: true })
    await expect(billing.workflows.stop(target)).resolves.toStrictEqual({ stopped: false })
    await expect(run('F-7')).resolves.toMatchObject({ status: 'stopped' })
  })

  it('asks a driver to wake each step, and ignores a wake-up too early or too late', async () => {
    const wakeUps: { runAt: Date; stepId: string }[] = []
    const { billing, sent } = await shop({
      schedule: (wakeUp) => {
        wakeUps.push(wakeUp)
        return Promise.resolve()
      },
    })
    await billing.bills.issue({ billId: 'F-7', dueOn: DUE })

    expect(wakeUps.map(({ runAt }) => runAt.toISOString())).toStrictEqual([
      '2027-01-28T08:00:00.000Z',
      '2027-02-01T08:00:00.000Z',
      '2027-02-07T08:00:00.000Z',
    ])
    const stepId = wakeUps[0]?.stepId ?? ''
    await expect(billing.workflows.runStep({ stepId })).resolves.toStrictEqual({
      outcome: 'ignored',
    })
    await billing.bills.pay({ billId: 'F-7' })
    await expect(billing.workflows.runStep({ stepId })).resolves.toStrictEqual({
      outcome: 'ignored',
    })
    expect(sent).toStrictEqual([])
  })

  it('refuses an unknown workflow and a wrong input', async () => {
    const { billing } = await shop()

    await expect(
      billing.workflows.start({ input: {}, key: 'k', workflow: 'never' }),
    ).rejects.toMatchObject({ code: 'WORKFLOW_UNKNOWN' })
    await expect(
      billing.workflows.start({ input: {}, key: 'k', workflow: 'bill-nudge' }),
    ).rejects.toMatchObject({ code: 'WORKFLOW_INPUT_INVALID' })
  })

  it('describes its definitions without their code', async () => {
    const { billing } = await shop()
    const [reminders] = await billing.workflows.describe({})

    expect(reminders).toStrictEqual({
      id: 'bill-reminders',
      start: ['test.bill.issued.v1'],
      steps: [
        { id: 'before-due', offsetDays: -3, title: 'Avant échéance' },
        { id: 'overdue', offsetDays: 1 },
        { id: 'last-call', offsetDays: 7 },
      ],
      stop: ['test.bill.paid.v1'],
      version: 1,
    })
  })

  it('refuses to compose without a used plugin, and a definition that is wrong', () => {
    const { reminders } = outbox()
    expect(() =>
      // @ts-expect-error `bills` manque : la composition est aussi refusée à la compilation.
      createBilling({ database: noDatabase, plugins: [workflows([reminders])] }),
    ).toThrow('DEPENDENCY_MISSING')
    const step = { id: 'one', offsetDays: 0, run: () => undefined }
    expect(() =>
      defineWorkflow({ id: 'twice', input: reminders.input, steps: [step, step], version: 1 }),
    ).toThrow('two steps')
  })
})
