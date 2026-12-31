/** Le checkout déplacé : routes TanStack Start et SDK client suivent (BB-46). */
import { afterEach, describe, expect, it } from 'vitest'
import { documentFrom } from '../src/cli/client.js'
import { planRoutes } from '../src/cli/routes.js'
import { staticFile } from '../src/core/index.js'
import { checkoutPortal } from '../src/plugins/checkout-portal/index.js'
import { payments } from '../src/plugins/payments/index.js'
import { manualProvider } from '../src/plugins/payments/manual/index.js'
import { testBilling } from './kit/index.js'

staticFile('logo.png', btoa('logo'))

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

const start = async (moved: { basePath?: string; relativePath?: string }) => {
  const kit = await testBilling({
    plugins: [
      payments({ basePath: '/money', providers: [manualProvider()] }),
      checkoutPortal({ page: '/pay', ...moved }),
    ],
  })
  closers.push(kit.close)
  return kit.billing
}

const routesOf = (billing: Awaited<ReturnType<typeof start>>) => {
  const plan = planRoutes({
    billing,
    file: '/app/src/billing.ts',
    folder: '/app/src/routes',
    named: true,
  })
  return [...plan.write.keys()]
    .filter((path) => path.endsWith('$.ts'))
    .map((path) => path.replace('/app/src/routes', ''))
}

describe('a moved checkout', () => {
  it.each([
    [{ basePath: '/counter' }, '/counter'],
    [{ relativePath: '/pay-here' }, '/api/billing/pay-here'],
  ])('gets its TanStack Start route and client addresses with %o', async (moved, prefix) => {
    const billing = await start(moved)

    expect(routesOf(billing)).toContain(`${prefix}/$.ts`)
    await expect(documentFrom(billing)).resolves.toContain(`${prefix}/create-headless-session`)
  })

  it('still routes the public files when every plugin has moved', async () => {
    const billing = await start({ basePath: '/counter' })

    expect(routesOf(billing)).toContain('/api/billing/public/$.ts')
  })
})
