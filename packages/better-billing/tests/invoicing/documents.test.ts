import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { DocumentRenderer, DocumentStorage } from '../../src/plugins/invoicing/index.js'
import { invoicing } from '../../src/plugins/invoicing/index.js'
import { folderStorage } from '../../src/plugins/invoicing/storage/folder.js'
import { testBilling, testClock } from '../kit/index.js'
import { awa, contacts, settings, stay } from './settings.js'

const open: { close: () => Promise<void> }[] = []
afterEach(async () => {
  await Promise.all(open.splice(0).map(async (kit) => await kit.close()))
})

const refusal = (code: string) => expect.objectContaining({ code })
const PNG = 'data:image/png;base64,iVBORw0KGgo='
const SHA256 = /^[0-9a-f]{64}$/u
const TOTAL = /41\s917/u
const LEFT = /21\s917/u

/** Le « PDF » est ce que le gabarit a reçu : les tests le relisent. */
const fakeRenderer = (): DocumentRenderer & { broken: boolean } => {
  const renderer: DocumentRenderer & { broken: boolean } = {
    broken: false,
    defaults: {
      invoice: { format: 'jsx' as const, value: 'invoice', version: 'default-1' },
      quote: { format: 'jsx' as const, value: 'quote', version: 'default-1' },
      receipt: { format: 'jsx' as const, value: 'receipt', version: 'default-1' },
      'credit-note': { format: 'jsx' as const, value: 'credit-note', version: 'default-1' },
      'debit-note': { format: 'jsx' as const, value: 'debit-note', version: 'default-1' },
      refund: { format: 'jsx' as const, value: 'refund', version: 'default-1' },
    },
    format: 'jsx' as const,
    render: (template: { value?: unknown }, data: unknown) => {
      if (renderer.broken) {
        return Promise.reject(new Error('renderer down'))
      }
      return Promise.resolve(
        new TextEncoder().encode(JSON.stringify({ data, template: template.value })),
      )
    },
  }
  return renderer
}

const memory = (): DocumentStorage & { files: Map<string, Uint8Array> } => {
  const files = new Map<string, Uint8Array>()
  return {
    files,
    get: (key) => Promise.resolve(files.get(key)),
    put: (key, bytes) => {
      files.set(key, bytes)
      return Promise.resolve()
    },
  }
}

const compose = async (options: Parameters<typeof invoicing>[0] = {}) => {
  const renderer = fakeRenderer()
  const storage = memory()
  const kit = await testBilling({
    clock: testClock('2027-01-15T08:00:00.000Z'),
    plugins: [contacts(), invoicing({ ...settings, renderers: [renderer], storage, ...options })],
  })
  open.push(kit)
  return { billing: kit.billing.invoicing, kit, renderer, storage }
}

const readBack = (file: { base64?: string | undefined }) =>
  JSON.parse(Buffer.from(file.base64 ?? '', 'base64').toString('utf8'))

describe('the documents that correct or give back', () => {
  it('are produced for a credit note, then for the refund it allows', async () => {
    const { billing, kit } = await compose()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    await billing.recordPayment({
      amountMinor: 41_917,
      currency: 'XAF',
      idempotencyKey: 'p',
      invoiceId,
      paymentId: 'MP-1',
    })
    const { adjustmentId } = await billing.issueCreditNote({
      idempotencyKey: 'c',
      invoiceId,
      lines: [{ description: 'Geste', quantity: 1, unitAmountMinor: 5000 }],
      reason: 'Geste',
    })
    const { overpaidMinor } = await billing.get({ invoiceId })
    const { refundId } = await billing.recordRefund({
      amountMinor: overpaidMinor,
      currency: 'XAF',
      idempotencyKey: 'f',
      method: 'cash',
      reason: 'Trop-perçu',
      source: { invoiceId },
    })
    await kit.billing.$processEvents()

    const credit = await billing.getDocument({ id: adjustmentId, type: 'credit-note' })
    const voucher = await billing.getDocument({ id: refundId, type: 'refund' })

    expect(readBack(credit)).toMatchObject({ data: { reason: 'Geste' }, template: 'credit-note' })
    expect(readBack(voucher)).toMatchObject({ data: { method: 'Espèces' }, template: 'refund' })
  })
})

describe('the document of an invoice', () => {
  it('has its file again when a debit note reopens it', async () => {
    const { billing, kit } = await compose()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    await billing.recordPayment({
      amountMinor: 41_917,
      currency: 'XAF',
      idempotencyKey: 'p',
      invoiceId,
      paymentId: 'MP-1',
    })
    await kit.billing.$processEvents()
    await billing.issueDebitNote({
      idempotencyKey: 'd',
      invoiceId,
      lines: [{ description: 'Supplément', quantity: 1, unitAmountMinor: 5000 }],
      reason: 'Prestation ajoutée',
    })
    await kit.billing.$processEvents()

    await expect(billing.getDocument({ id: invoiceId, type: 'invoice' })).resolves.toMatchObject({
      state: 'open',
      status: 'ready',
      version: 3,
    })
  })

  it('is frozen at issue, then produced by the listener with both fingerprints', async () => {
    const { billing, kit, storage } = await compose({
      colors: { primary: '#4338CA' },
      logo: ({ issuer }) => (issuer.id === 'akwa' ? PNG : undefined),
      paymentUrl: (invoice) => `https://pay.example.com/${invoice.invoiceId}`,
      variables: { motto: 'Soigner' },
    })
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const document = { id: invoiceId, type: 'invoice' as const }

    const ready = await billing.getDocument(document)
    expect(ready.contentHash).toMatch(SHA256)
    expect(ready).toMatchObject({
      state: 'open',
      version: 1,
      contentType: 'application/pdf',
      fileName: 'FAC-20270115-0001.pdf',
      status: 'ready',
      templateVersion: 'default-1',
    })
    expect(readBack(ready).data).toMatchObject({
      colors: { primary: '#4338CA' },
      issuer: { name: 'Clinique Akwa' },
      logo: PNG,
      number: 'FAC-20270115-0001',
      paymentUrl: `https://pay.example.com/${invoiceId}`,
      state: 'open',
      variables: { motto: 'Soigner' },
    })
    expect(readBack(ready).data.total).toMatch(TOTAL)
    expect([...storage.files.keys()]).toEqual([`invoice/${invoiceId}/${ready.fileHash}.pdf`])
    const seen = (await kit.events()).map((event) => event.type)
    expect(seen).toContain('billing.document.produced.v1')
  })

  it('gets a new version when it is paid or voided, and keeps the old one', async () => {
    const { billing, kit } = await compose()
    const paid = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const voided = await billing.issue({ ...stay, idempotencyKey: 'b' })
    await kit.billing.$processEvents()

    await billing.recordPayment({
      amountMinor: 41_917,
      currency: 'XAF',
      idempotencyKey: 'p',
      invoiceId: paid.invoiceId,
      paymentId: 'cash',
    })
    await billing.void({ invoiceId: voided.invoiceId })
    await kit.billing.$processEvents()

    const invoice = { id: paid.invoiceId, type: 'invoice' as const }
    await expect(billing.getDocument(invoice)).resolves.toMatchObject({ state: 'paid', version: 2 })
    await expect(billing.getDocument({ ...invoice, version: 1 })).resolves.toMatchObject({
      state: 'open',
      status: 'ready',
    })
    await expect(
      billing.getDocument({ id: voided.invoiceId, type: 'invoice' }),
    ).resolves.toMatchObject({ state: 'voided', version: 2 })
  })

  it('has only the paid version when an advance settles it at issue', async () => {
    const { billing } = await compose()
    await billing.recordAdvance({
      amountMinor: 50_000,
      currency: 'XAF',
      idempotencyKey: 'adv',
      paymentId: 'cash',
      recipient: awa,
    })

    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })

    await expect(billing.getDocument({ id: invoiceId, type: 'invoice' })).resolves.toMatchObject({
      state: 'paid',
      version: 1,
    })
  })
})

describe('quotes and receipts', () => {
  it('have their document too', async () => {
    const { billing, kit } = await compose()
    const { quoteId } = await billing.issueQuote({ ...stay, idempotencyKey: 'q' })
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const receipt = await billing.recordPayment({
      amountMinor: 20_000,
      currency: 'XAF',
      idempotencyKey: 'p',
      invoiceId,
      paymentId: 'cash',
    })
    await kit.billing.$processEvents()

    const quote = await billing.getDocument({ id: quoteId, type: 'quote' })
    expect(readBack(quote).template).toBe('quote')
    const paper = await billing.getDocument({ id: receipt.settlementId, type: 'receipt' })
    expect(readBack(paper).data).toMatchObject({
      number: 'REC-0001',
      reference: 'cash',
    })
    expect(readBack(paper).data.settles.due).toMatch(LEFT)
  })
})

describe('when something is down or missing', () => {
  it('issues anyway, and produces the file later', async () => {
    const { billing, renderer } = await compose()
    renderer.broken = true
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    const document = { id: invoiceId, type: 'invoice' as const }

    await expect(billing.getDocument(document)).resolves.toMatchObject({ status: 'pending' })

    renderer.broken = false
    await expect(billing.produceDocument(document)).resolves.toMatchObject({ status: 'ready' })
  })

  it('freezes the content even without a renderer', async () => {
    const { billing, kit } = await compose({ renderers: undefined, storage: undefined })
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    await kit.billing.$processEvents()

    const document = { id: invoiceId, type: 'invoice' as const }
    await expect(billing.getDocument(document)).resolves.toMatchObject({ status: 'pending' })
    await expect(billing.produceDocument(document)).rejects.toThrow(
      refusal('DOCUMENT_NOT_CONFIGURED'),
    )
  })

  it('refuses a file that was changed', async () => {
    const { billing, kit, storage } = await compose()
    const { invoiceId } = await billing.issue({ ...stay, idempotencyKey: 'a' })
    await kit.billing.$processEvents()
    const [key] = storage.files.keys()
    storage.files.set(key ?? '', new TextEncoder().encode('1 917'))

    await expect(billing.getDocument({ id: invoiceId, type: 'invoice' })).rejects.toThrow(
      refusal('DOCUMENT_ALTERED'),
    )
  })

  it('knows no document for a draft', async () => {
    const { billing } = await compose()
    const { invoiceId } = await billing.createDraft({ ...stay, idempotencyKey: 'd' })

    await expect(billing.getDocument({ id: invoiceId, type: 'invoice' })).rejects.toThrow(
      refusal('DOCUMENT_NOT_FOUND'),
    )
  })

  it('refuses at start a template no renderer can draw', () => {
    expect(() =>
      invoicing({ templates: { invoice: { file: './invoice.typ', version: '1' } } }),
    ).toThrow(refusal('SETTINGS_INVALID'))
  })
})

describe('the folder storage', () => {
  it('writes and reads files, and stays inside its folder', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'bb-docs-'))
    const storage = folderStorage(folder)

    await storage.put('invoice/a/b.pdf', new TextEncoder().encode('pdf'))

    await expect(readFile(join(folder, 'invoice/a/b.pdf'), 'utf8')).resolves.toBe('pdf')
    await expect(storage.get('invoice/a/none.pdf')).resolves.toBeUndefined()
    await writeFile(join(folder, 'x'), 'x')
    await expect(storage.get('../x')).rejects.toThrow()
    await rm(folder, { force: true, recursive: true })
  })
})
