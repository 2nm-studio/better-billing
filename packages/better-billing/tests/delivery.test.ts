/** Envoyer la facture et le reçu, puis relancer (BB-13). */

import { afterEach, describe, expect, it } from 'vitest'
import { directory } from '../src/plugins/directory/index.js'
import { invoiceMessageInput } from '../src/plugins/invoicing/contract/messages.js'
import type { DocumentRenderer, DocumentStorage } from '../src/plugins/invoicing/index.js'
import { invoicing } from '../src/plugins/invoicing/index.js'
import { invoiceRemindersWorkflow } from '../src/plugins/invoicing/reminders/index.js'
import { defineMessage } from '../src/plugins/notifications/contract/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { workflows } from '../src/plugins/workflows/index.js'
import { settings, stay } from './invoicing/settings.js'
import { testBilling, testClock } from './kit/index.js'
import { engine } from './notifications-fixtures.js'

const EMAIL = 'awa@example.com'
const NOW = '2027-01-15T08:00:00.000Z'
const LATER = '2027-01-15T09:00:00.000Z'

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

/** Le « PDF » est la donnée reçue par le gabarit. */
const fakeRenderer = () => {
  const template = { format: 'jsx' as const, value: 'any', version: 'default-1' }
  const renderer: DocumentRenderer & { broken: boolean } = {
    broken: false,
    defaults: {
      'credit-note': template,
      'debit-note': template,
      invoice: template,
      quote: template,
      receipt: template,
      refund: template,
    },
    format: 'jsx',
    render: (_template, data) =>
      renderer.broken
        ? Promise.reject(new Error('renderer down'))
        : Promise.resolve(new TextEncoder().encode(JSON.stringify(data))),
  }
  return renderer
}

const memory = (): DocumentStorage => {
  const files = new Map<string, Uint8Array>()
  return {
    get: (key) => Promise.resolve(files.get(key)),
    put: (key, bytes) => {
      files.set(key, bytes)
      return Promise.resolve()
    },
  }
}

/** L'annuaire des essais : la même fiche pour toute référence. */
const known = (profile: {
  readonly emails?: readonly { readonly address: string }[]
  readonly name: string
}) => {
  const source = { get: () => Promise.resolve(profile), kind: 'user' as const }
  return directory({ patient: source, user: source })
}
const AWA = { emails: [{ address: EMAIL }], name: 'Awa' }

interface Given {
  readonly answers?: Parameters<typeof engine>
  readonly documents?: boolean
  readonly options?: Parameters<typeof invoicing>[0]
  readonly profile?: Parameters<typeof known>[0]
}

const start = async ({
  answers = [],
  documents = true,
  options = {},
  profile = AWA,
}: Given = {}) => {
  const clock = testClock(NOW)
  const mail = engine(...answers)
  const renderer = fakeRenderer()
  const kit = await testBilling({
    clock,
    plugins: [
      notifications({ channels: [mail.email], from: 'facturation@clinique.example' }),
      known(profile),
      invoicing({
        ...settings,
        ...(documents && { renderers: [renderer], storage: memory() }),
        delivery: {},
        ...options,
      }),
    ],
  })
  closers.push(kit.close)
  const later = async (instant = LATER) => {
    clock.set(instant)
    await kit.billing.$processEvents()
    await kit.billing.$processEvents()
  }
  const ids = () => mail.received.map(({ message }) => message)
  return { ...kit, ids, later, received: mail.received, renderer }
}

const issued = { ...stay, dueOn: '2027-01-31', idempotencyKey: 'a' }
const paying = (invoiceId: string, amountMinor: number) => ({
  amountMinor,
  currency: 'XAF',
  idempotencyKey: 'p',
  invoiceId,
  paymentId: 'MP-1',
})

describe('sending an invoice and its receipt', () => {
  it('sends the invoice with the very file that was kept', async () => {
    const { billing, received } = await start()
    const { invoiceId, number } = await billing.invoicing.issue(issued)
    const file = await billing.invoicing.getDocument({ id: invoiceId, type: 'invoice' })

    expect(received).toHaveLength(1)
    expect(received[0]).toMatchObject({
      attachments: [{ content: file.base64, contentType: 'application/pdf', name: file.fileName }],
      message: 'invoicing.invoice-issued',
      to: EMAIL,
    })
    expect(received[0]?.content.subject).toContain(number)
  })

  it('sends the receipt when the money is recorded', async () => {
    const { billing, ids, received } = await start()
    const { dueMinor, invoiceId } = await billing.invoicing.issue(issued)
    await billing.invoicing.recordPayment(paying(invoiceId, dueMinor))

    expect(ids()).toStrictEqual(['invoicing.invoice-issued', 'invoicing.receipt-issued'])
    expect(received[1]?.attachments).toHaveLength(1)
  })

  it('sends nothing without the delivery option', async () => {
    const { billing, received } = await start({ options: { delivery: undefined } })
    await billing.invoicing.issue(issued)

    expect(received).toHaveLength(0)
  })

  it('does not start without notifications', async () => {
    await expect(
      testBilling({ plugins: [invoicing({ ...settings, delivery: {} })] }),
    ).rejects.toMatchObject({ code: 'DEPENDENCY_MISSING' })
  })

  it('sends nothing to someone without an address', async () => {
    const { billing, received } = await start({
      profile: { name: 'Awa' },
    })
    await billing.invoicing.issue(issued)

    expect(received).toHaveLength(0)
  })

  it('sends without a file when no document is configured', async () => {
    const { billing, received } = await start({ documents: false })
    await billing.invoicing.issue(issued)

    expect(received).toHaveLength(1)
    expect(received[0]?.attachments).toBeUndefined()
  })

  it('waits for the file, then sends once', async () => {
    const { billing, later, received, renderer } = await start()
    renderer.broken = true
    await billing.invoicing.issue(issued)
    expect(received).toHaveLength(0)

    renderer.broken = false
    await later()

    expect(received).toHaveLength(1)
    expect(received[0]?.attachments).toHaveLength(1)
  })

  it('tries again after an outage, under the same key', async () => {
    const { billing, later, received } = await start({
      answers: [new Error('503')],
      documents: false,
    })
    await billing.invoicing.issue(issued)
    await later()

    expect(received).toHaveLength(2)
    expect(received[1]?.key).toBe(received[0]?.key)
  })

  it('tries again after an outage when the file exists, without producing it twice', async () => {
    const { billing, events, later, received } = await start({ answers: [new Error('503')] })
    await billing.invoicing.issue(issued)
    await later()

    expect(received).toHaveLength(2)
    expect(received[1]?.attachments).toStrictEqual(received[0]?.attachments)
    const produced = await events()
    expect(produced.filter(({ type }) => type === 'billing.document.produced.v1')).toHaveLength(1)
  })

  it('does not send again when a new copy of the file is produced', async () => {
    const { billing, received } = await start()
    const { invoiceId } = await billing.invoicing.issue(issued)
    await billing.invoicing.produceDocument({ id: invoiceId, type: 'invoice' })

    expect(received).toHaveLength(1)
  })

  it('does not send an invoice voided in the meantime', async () => {
    const { billing, later, received } = await start({ answers: [new Error('503')] })
    const { invoiceId } = await billing.invoicing.issue(issued)
    await billing.invoicing.void({ invoiceId })
    await later()

    expect(received).toHaveLength(1)
  })

  it('does not send an invoice paid in the meantime, but sends the receipt', async () => {
    const { billing, ids, later, renderer } = await start()
    renderer.broken = true
    const { dueMinor, invoiceId } = await billing.invoicing.issue(issued)
    await billing.invoicing.recordPayment(paying(invoiceId, dueMinor))
    renderer.broken = false
    await later()

    expect(ids()).toStrictEqual(['invoicing.receipt-issued'])
  })

  it('takes the message of the application instead of its own', async () => {
    const mine = defineMessage({
      build: ({ number }: { number: string }) => ({ subject: 'Bonjour', text: number }),
      channel: 'email',
      id: 'invoicing.invoice-issued',
      input: invoiceMessageInput,
    })
    const { billing, received } = await start({
      options: { delivery: { messages: { invoiceIssued: mine } } },
    })
    await billing.invoicing.issue(issued)

    expect(received[0]?.content.subject).toBe('Bonjour')
  })
})

describe('the variables of a template', () => {
  it('can be written for each document, from what is left to pay', async () => {
    const asked: unknown[] = []
    const { billing } = await start({
      options: {
        variables: (context) => {
          asked.push(context)
          return Promise.resolve({ payment: `Reste ${context.amountMinor} ${context.currency}` })
        },
      },
    })
    const { dueMinor, invoiceId } = await billing.invoicing.issue(issued)

    const file = await billing.invoicing.getDocument({ id: invoiceId, type: 'invoice' })

    expect(Buffer.from(file.base64 ?? '', 'base64').toString()).toContain(`Reste ${dueMinor} XAF`)
    expect(asked[0]).toMatchObject({
      documentType: 'invoice',
      recipient: issued.recipient.ref,
    })
  })
})

describe('the ready-made reminders', () => {
  const reminding = async (
    profile: Parameters<typeof known>[0] = AWA,
    options: Partial<Parameters<typeof invoiceRemindersWorkflow>[0]> = {},
  ) => {
    const clock = testClock(NOW)
    const mail = engine()
    const kit = await testBilling({
      clock,
      plugins: [
        notifications({ channels: [mail.email], from: 'facturation@clinique.example' }),
        known(profile),
        invoicing(settings),
        workflows([invoiceRemindersWorkflow({ offsetsDays: [-3, 1, 7], ...options })]),
      ],
    })
    closers.push(kit.close)
    const at = async (instant: string) => {
      clock.set(instant)
      await kit.billing.$runTask('workflows.advance')
    }
    const run = async (key: string) =>
      await kit.billing.workflows.getRun({ key, workflow: 'invoice-reminders' })
    return { ...kit, at, received: mail.received, run }
  }

  it('reminds on each date, with what is left to pay', async () => {
    const { at, billing, received } = await reminding()
    const { dueMinor, number } = await billing.invoicing.issue(issued)
    await at('2027-01-28T10:00:00Z')
    await at('2027-02-01T10:00:00Z')
    await at('2027-02-07T10:00:00Z')

    expect(received.map(({ message }) => message)).toStrictEqual(
      Array.from({ length: 3 }, () => 'invoicing.invoice-reminder'),
    )
    expect(new Set(received.map(({ key }) => key)).size).toBe(3)
    expect(received[0]?.content.text).toContain(number)
    expect(dueMinor).toBeGreaterThan(0)
  })

  it('lets the message say something else before and after the due date', async () => {
    const message = defineMessage({
      build: ({ number, offsetDays = 0 }: { number: string; offsetDays?: number | undefined }) => ({
        subject: offsetDays < 0 ? 'Bientôt' : `Retard de ${offsetDays} j`,
        text: number,
      }),
      channel: 'email',
      id: 'invoicing.invoice-reminder',
      input: invoiceMessageInput,
    })
    const { at, billing, received } = await reminding(undefined, { message })
    await billing.invoicing.issue(issued)
    await at('2027-01-28T10:00:00Z')
    await at('2027-02-01T10:00:00Z')
    await at('2027-02-07T10:00:00Z')

    expect(received.map(({ content }) => content.subject)).toStrictEqual([
      'Bientôt',
      'Retard de 1 j',
      'Retard de 7 j',
    ])
  })

  it('stops when the invoice is paid', async () => {
    const { at, billing, received, run } = await reminding()
    const { dueMinor, invoiceId } = await billing.invoicing.issue(issued)
    await at('2027-01-28T10:00:00Z')
    await billing.invoicing.recordPayment(paying(invoiceId, dueMinor))
    await at('2027-03-01T10:00:00Z')

    expect(received).toHaveLength(1)
    await expect(run(invoiceId)).resolves.toMatchObject({ status: 'stopped' })
  })

  it('never reminds an invoice without a due date', async () => {
    const { billing, run } = await reminding()
    const { invoiceId } = await billing.invoicing.issue({ ...stay, idempotencyKey: 'b' })

    await expect(run(invoiceId)).resolves.toBeNull()
  })

  it('notes the step as skipped without an address', async () => {
    const { at, billing, received, run } = await reminding({ name: 'Awa' })
    const { invoiceId } = await billing.invoicing.issue(issued)
    await at('2027-01-28T10:00:00Z')

    expect(received).toHaveLength(0)
    await expect(run(invoiceId)).resolves.toMatchObject({
      steps: expect.arrayContaining([expect.objectContaining({ status: 'skipped' })]),
    })
  })
})
