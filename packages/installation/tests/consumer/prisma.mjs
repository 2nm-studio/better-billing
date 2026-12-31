// Une application Prisma : aucun de ces imports ne doit demander Drizzle.
import { createBilling } from '@2nm-studio/better-billing'
import { prismaAdapter } from '@2nm-studio/better-billing/adapters/prisma'
import { digest } from '@2nm-studio/better-billing-digest'
import { prismaDigest } from '@2nm-studio/better-billing-digest/prisma'
import { notes } from '@2nm-studio/better-billing-notes'

process.stdout.write(
  [createBilling, prismaAdapter, digest, prismaDigest.build, notes]
    .map((value) => typeof value)
    .join(' '),
)
