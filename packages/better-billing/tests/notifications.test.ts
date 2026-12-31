import { afterEach, describe, expect, it } from 'vitest'
import { createBilling } from '../src/core/index.js'
import { directory } from '../src/plugins/directory/index.js'
import type { SendResult } from '../src/plugins/notifications/contract/index.js'
import { notificationChannel } from '../src/plugins/notifications/contract/index.js'
import { notifications } from '../src/plugins/notifications/index.js'
import { noDatabase } from './fixtures.js'
import { testBilling, testClock } from './kit/index.js'
import { billIssued, bills, engine } from './notifications-fixtures.js'

const closers: (() => Promise<void>)[] = []

const start = async (...answers: Parameters<typeof engine>) => {
  const clock = testClock('2026-12-24T10:00:00Z')
  const mail = engine(...answers)
  const kit = await testBilling({
    clock,
    plugins: [notifications({ channels: [mail.email], from: 'clinique@example.com' }), bills()],
  })
  closers.push(kit.close)
  return { ...kit, clock, received: mail.received }
}

const hello = {
  key: 'hello-1',
  to: 'awa@example.com',
  ...billIssued.compose({ number: 'F-0007' }),
}

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()))
})

const contacts = directory({
  patient: {
    get: (id) =>
      Promise.resolve(
        id === 'p-1'
          ? {
              emails: [{ address: 'awa@exemple.cm' }],
              name: 'Awa',
              phones: [{ countryCode: '+237', number: '6 90 00 00 00' }],
            }
          : { name: 'Sans adresse' },
      ),
    kind: 'user',
  },
})

describe('sending to a reference', () => {
  const sendingTo = async (id: string, channel = 'email') => {
    const mail = engine()
    // Le même moteur factice, sous le nom d'un second canal.
    const sms = notificationChannel.fill('sms', {
      send: (message) => {
        mail.received.push(message)
        return Promise.resolve({ outcome: 'sent' as const, providerId: 's-1' })
      },
    })
    const kit = await testBilling({
      plugins: [contacts, notifications({ channels: [mail.email, sms], from: 'a@b.cm' }), bills()],
    })
    closers.push(kit.close)
    const sent = kit.billing.notifications.send({ ...hello, channel, to: { id, type: 'patient' } })
    return { received: mail.received, sent }
  }

  it('takes the first e-mail of the profile', async () => {
    const { received, sent } = await sendingTo('p-1')

    await expect(sent).resolves.toMatchObject({ status: 'sent' })
    expect(received[0]?.to).toBe('awa@exemple.cm')
  })

  it('dials the country code and the number for a text message', async () => {
    const { received, sent } = await sendingTo('p-1', 'sms')

    await sent
    expect(received[0]?.to).toBe('+237690000000')
  })

  it('refuses when the profile has no address for the channel', async () => {
    const { sent } = await sendingTo('p-2')

    await expect(sent).rejects.toMatchObject({ code: 'NOTIFICATION_NO_ADDRESS' })
  })
})

describe('sending a notification', () => {
  it('hands the built message to the engine with the configured sender', async () => {
    const { billing, received } = await start()

    await expect(billing.notifications.send(hello)).resolves.toMatchObject({ status: 'sent' })
    expect(received).toStrictEqual([
      {
        content: { subject: 'Facture F-0007', text: 'La facture F-0007 est émise.' },
        from: 'clinique@example.com',
        key: 'hello-1',
        message: 'bills.issued',
        to: 'awa@example.com',
      },
    ])
    await expect(billing.notifications.get({ key: 'hello-1' })).resolves.toMatchObject({
      attempts: 1,
      providerId: 'p-1',
      sentAt: '2026-12-24T10:00:00.000Z',
      status: 'sent',
    })
  })

  it('passes the sender, reply address and attachments of the caller', async () => {
    const { billing, received } = await start()
    const attachments = [{ content: 'UERG', contentType: 'application/pdf', name: 'F-0007.pdf' }]

    await billing.notifications.send({
      ...hello,
      attachments,
      from: 'other@example.com',
      replyTo: 'accueil@example.com',
    })

    expect(received[0]).toMatchObject({
      attachments,
      from: 'other@example.com',
      replyTo: 'accueil@example.com',
    })
  })

  it('never sends the same key twice', async () => {
    const { billing, received } = await start()
    const first = await billing.notifications.send(hello)

    await expect(billing.notifications.send(hello)).resolves.toStrictEqual(first)
    expect(received).toHaveLength(1)
  })

  it('refuses a key used for another recipient', async () => {
    const { billing } = await start()
    await billing.notifications.send(hello)

    await expect(
      billing.notifications.send({ ...hello, to: 'bruno@example.com' }),
    ).rejects.toMatchObject({ code: 'NOTIFICATION_KEY_REUSED' })
  })

  it('refuses a key that is being sent', async () => {
    let release: (result: SendResult) => void = () => undefined
    const pending = new Promise<SendResult>((resolve) => {
      release = resolve
    })
    const { billing, received } = await start(pending)
    const first = billing.notifications.send(hello)
    await expect.poll(() => received.length).toBe(1)

    await expect(billing.notifications.send(hello)).rejects.toMatchObject({
      code: 'NOTIFICATION_IN_PROGRESS',
    })
    release({ outcome: 'sent' })
    await expect(first).resolves.toMatchObject({ status: 'sent' })
    expect(received).toHaveLength(1)
  })

  it('takes over a send whose server disappeared', async () => {
    const { billing, clock, received } = await start(new Promise<SendResult>(() => undefined))
    void billing.notifications.send(hello)
    await expect.poll(() => received.length).toBe(1)
    clock.set('2026-12-24T10:02:00Z')

    await expect(billing.notifications.send(hello)).resolves.toMatchObject({ status: 'sent' })
    expect(received).toHaveLength(2)
  })

  it('notes a failure and sends again with the same key', async () => {
    const { billing, received } = await start(new Error('503'))

    await expect(billing.notifications.send(hello)).rejects.toThrow('503')
    await expect(billing.notifications.get({ key: 'hello-1' })).resolves.toMatchObject({
      error: '503',
      status: 'failed',
    })
    await expect(billing.notifications.send(hello)).resolves.toMatchObject({ status: 'sent' })
    await expect(billing.notifications.get({ key: 'hello-1' })).resolves.toMatchObject({
      attempts: 2,
      error: null,
    })
    expect(received).toHaveLength(2)
  })

  it('gives up on a definitive refusal and says so', async () => {
    const { billing, events, received } = await start({
      outcome: 'rejected',
      reason: 'unknown address',
    })
    const first = await billing.notifications.send(hello)

    expect(first.status).toBe('rejected')
    await expect(billing.notifications.send(hello)).resolves.toStrictEqual(first)
    expect(received).toHaveLength(1)
    await expect(events()).resolves.toMatchObject([
      {
        data: { key: 'hello-1', message: 'bills.issued', reason: 'unknown address' },
        type: 'billing.notification.rejected.v1',
      },
    ])
  })

  it('lists what failed', async () => {
    const { billing } = await start(new Error('503'))
    await billing.notifications.send(hello).catch(() => undefined)
    await billing.notifications.send({ ...hello, key: 'hello-2' })

    await expect(
      billing.notifications.list({ limit: 10, status: 'failed' }),
    ).resolves.toMatchObject([{ key: 'hello-1' }])
  })

  it('refuses a channel nothing fills', async () => {
    const { billing } = await start()

    await expect(billing.notifications.send({ ...hello, channel: 'sms' })).rejects.toMatchObject({
      code: 'CHANNEL_MISSING',
    })
  })

  it('refuses a message whose input is wrong', () => {
    expect(() => billIssued.compose({ number: '' })).toThrow('bills.issued')
  })
})

describe('a module sending from its own listener', () => {
  it('sends once, and the core retries after an outage', async () => {
    const { billing, clock, received } = await start(new Error('503'))
    await billing.bills.issue({ number: 'F-0007' })
    expect(received).toHaveLength(1)

    clock.set('2026-12-24T10:05:00Z')
    await billing.$processEvents()
    await billing.$processEvents()

    expect(received).toHaveLength(2)
    expect(received[1]?.key).toBe(received[0]?.key)
    await expect(billing.notifications.list({ limit: 10 })).resolves.toMatchObject([
      { attempts: 2, status: 'sent' },
    ])
  })

  it('works without notifications when the dependency is optional', async () => {
    const kit = await testBilling({ plugins: [bills()] })
    closers.push(kit.close)

    await expect(kit.billing.bills.issue({ number: 'F-0007' })).resolves.toStrictEqual({
      number: 'F-0007',
    })
    await expect(kit.billing.$processEvents()).resolves.toMatchObject({ failed: [] })
  })

  it('does not start without notifications when it requires them', () => {
    expect(() =>
      // @ts-expect-error la composition le refuse aussi à la compilation
      createBilling({ database: noDatabase, plugins: [bills({ required: true })] }),
    ).toThrow('DEPENDENCY_MISSING')
  })
})
