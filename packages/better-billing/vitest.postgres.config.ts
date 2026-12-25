import { defineConfig } from 'vitest/config'

/** La suite de la base sur un vrai PostgreSQL : `pnpm db:postgres` le démarre. */
export default defineConfig({
  test: {
    env: {
      POSTGRES_URL:
        process.env.POSTGRES_URL ?? 'postgresql://postgres:postgres@127.0.0.1:6434/postgres',
    },
    include: [
      'tests/additions.test.ts',
      'tests/authorization.test.ts',
      'tests/constraints.test.ts',
      'tests/database.test.ts',
      'tests/http.test.ts',
      'tests/port.test.ts',
      'tests/lists.test.ts',
      'tests/types.test.ts',
      'tests/publish.test.ts',
      'tests/repository.test.ts',
      'tests/processing.test.ts',
      'tests/concurrency.postgres.ts',
      'tests/invoicing-db/invoicing.test.ts',
      'tests/payments-db/payments.test.ts',
      'tests/auditor-db/auditor.test.ts',
      'tests/notifications-db/notifications.test.ts',
      'tests/workflows-db/workflows.test.ts',
      'tests/products-db/products.test.ts',
    ],
  },
})
