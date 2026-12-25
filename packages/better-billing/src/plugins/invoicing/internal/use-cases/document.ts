/** Produire le fichier d'un document figé, et le relire sans le croire. */
import type { Context, DbReader, Row } from '../../../../core/index.js'
import { BillingError } from '../../../../core/index.js'
import type { DocumentContent, DocumentData, DocumentKind } from '../../contract/documents.js'
import { DocumentProduced } from '../../contract/index.js'
import { documentFilesTable, documentsTable } from '../../contract/tables.js'
import { dataOf } from '../documents/data.js'
import { sha256 } from '../documents/hash.js'
import { logoOf } from '../documents/logo.js'
import { drawerOf } from '../documents/settings.js'
import type { InvoicingOptions } from '../settings.js'

type Version = Row<typeof documentsTable.fields>

export interface DocumentRequest {
  readonly id: string
  readonly type: DocumentKind
  readonly version?: number | undefined
}

const MAX_VERSIONS = 100
const PDF = 'application/pdf'

const versionOf = async (db: DbReader, { id, type, version }: DocumentRequest) => {
  const [found] = await db.list(documentsTable, {
    limit: 1,
    sortBy: { direction: 'desc', field: 'version' },
    where: {
      documentId: id,
      documentType: type,
      ...(version === undefined ? {} : { version }),
    },
  })
  if (!found) {
    throw new BillingError('DOCUMENT_NOT_FOUND', `${type}/${id}`)
  }
  return found
}

const lastFile = async (db: DbReader, documentRowId: string) => {
  const [file] = await db.list(documentFilesTable, {
    limit: 1,
    sortBy: { direction: 'desc', field: 'copy' },
    where: { documentRowId },
  })
  return file
}

interface Produced {
  readonly bytes: number
  readonly fileHash: string
  readonly storageKey: string
  readonly templateVersion: string
  readonly version: Version
}

/** Hors transaction : le rendu et le stockage sont lents et peuvent échouer. */
const draw = async (options: InvoicingOptions, version: Version): Promise<Produced | undefined> => {
  const { documentId, documentType } = version
  const drawer = drawerOf(options, documentType)
  const { storage } = options
  if (!(drawer && storage)) {
    return
  }
  const content = version.content as unknown as DocumentContent
  const data: DocumentData = {
    ...dataOf(content, {
      locale: options.locale ?? 'fr-FR',
      required: options.required,
      timeZone: options.timeZone ?? 'UTC',
    }),
    colors: options.colors ?? {},
    logo: await logoOf(options, content.issuer.ref),
    paymentUrl:
      documentType === 'invoice' && content.state === 'open'
        ? await options.paymentUrl?.({ invoiceId: documentId })
        : undefined,
    variables:
      typeof options.variables === 'function'
        ? await options.variables({
            amountMinor: content.invoice?.dueMinor ?? content.amountMinor ?? content.totalMinor,
            currency: content.currency,
            documentType,
            issuer: content.issuer.ref,
            recipient: content.recipient.ref,
          })
        : (options.variables ?? {}),
  }
  const bytes = await drawer.renderer.render(drawer.template, data)
  const fileHash = await sha256(bytes)
  const storageKey = `${documentType}/${documentId}/${fileHash}.pdf`
  await storage.put(storageKey, bytes)
  return {
    bytes: bytes.length,
    fileHash,
    storageKey,
    templateVersion: drawer.template.version,
    version,
  }
}

const keep = async (ctx: Context, produced: readonly Produced[], again: boolean): Promise<void> => {
  if (produced.length === 0) {
    return
  }
  const producedAt = ctx.now().toISOString()
  await ctx.transaction(async (tx) => {
    for (const { bytes, fileHash, storageKey, templateVersion, version } of produced) {
      // biome-ignore lint/performance/noAwaitInLoops: une transaction, écriture après écriture
      const last = await lastFile(tx, version.id)
      if (last && !again) {
        continue
      }
      await tx.create(documentFilesTable, {
        copy: (last?.copy ?? 0) + 1,
        documentRowId: version.id,
        fileHash,
        producedAt,
        size: bytes,
        storageKey,
        templateVersion,
      })
      const { contentHash, documentId, documentType } = version
      await tx.publish(
        DocumentProduced,
        { contentHash, documentId, documentType, fileHash, version: version.version },
        { subject: `${documentType}/${documentId}` },
      )
    }
  })
}

/** L'écouteur : toutes les versions qui attendent leur fichier. */
export const producePending = async (
  options: InvoicingOptions,
  ctx: Context,
  type: DocumentKind,
  id: string,
): Promise<void> => {
  const versions = await ctx.db.list(documentsTable, {
    limit: MAX_VERSIONS,
    where: { documentId: id, documentType: type },
  })
  const waiting: Version[] = []
  for (const version of versions) {
    // biome-ignore lint/performance/noAwaitInLoops: peu de versions, lues dans l'ordre
    if (!(await lastFile(ctx.db, version.id))) {
      waiting.push(version)
    }
  }
  const produced = await Promise.all(waiting.map(async (version) => await draw(options, version)))
  await keep(
    ctx,
    produced.filter((entry) => entry !== undefined),
    false,
  )
}

export const getDocument = async (
  options: InvoicingOptions,
  ctx: { readonly db: DbReader },
  request: DocumentRequest,
) => {
  const found = await versionOf(ctx.db, request)
  const { contentHash, state, version } = found
  const file = await lastFile(ctx.db, found.id)
  if (!file) {
    return { contentHash, state, status: 'pending' as const, version }
  }
  if (!options.storage) {
    throw new BillingError('DOCUMENT_NOT_CONFIGURED', 'no storage is configured')
  }
  const bytes = await options.storage.get(file.storageKey)
  if (!bytes || (await sha256(bytes)) !== file.fileHash) {
    throw new BillingError('DOCUMENT_ALTERED', file.storageKey)
  }
  const { number } = found.content as unknown as DocumentContent
  return {
    base64: btoa(Array.from(bytes, (byte) => String.fromCodePoint(byte)).join('')),
    contentHash,
    contentType: PDF,
    fileHash: file.fileHash,
    fileName: `${number.replaceAll(/[\\/]/gu, '-')}.pdf`,
    state,
    status: 'ready' as const,
    templateVersion: file.templateVersion,
    version,
  }
}

/** À la demande : un document en attente, ou un nouvel exemplaire. */
export const produceDocument = async (
  options: InvoicingOptions,
  ctx: Context,
  request: DocumentRequest,
) => {
  const version = await versionOf(ctx.db, request)
  const produced = await draw(options, version)
  if (!produced) {
    throw new BillingError('DOCUMENT_NOT_CONFIGURED', 'give a renderer and a storage')
  }
  await keep(ctx, [produced], true)
  return await getDocument(options, ctx, request)
}
