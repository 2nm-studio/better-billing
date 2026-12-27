/** The admin portal is served by Billing, to whoever may open it (BB-29). */
import { branding } from '@2nm-studio/better-billing/branding'
import { directory } from '@2nm-studio/better-billing/directory'
import { afterEach, describe, expect, it } from 'vitest'
import { testBilling } from '../../better-billing/tests/kit/index.js'
import { adminPortal } from '../src/index.js'

const SITE = 'https://clinic.example'
const staff = { id: 'sam', type: 'user' }
const stranger = { id: 'zoe', type: 'user' }
const NONCE = /script-src 'self' 'nonce-/u
const SCRIPT = /<script type="module" src="(?<src>[^"]+)"/u

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(closers.splice(0).map(async (close) => await close()))
})

interface Moved {
  readonly basePath?: string
  readonly name?: string
  readonly relativePath?: string
}

const start = async ({ basePath, name = 'Akwa Clinic', relativePath }: Moved = {}) => {
  const kit = await testBilling({
    authorize: ({ caller }) => caller.id === 'sam',
    publicUrl: SITE,
    ...(basePath && { basePath }),
    plugins: [
      branding({ brand: { name, primary: '#4338CA' } }),
      directory({}),
      adminPortal({ ...(relativePath && { relativePath }) }),
    ],
  })
  closers.push(kit.close)
  const open = async (path: string, caller: typeof staff | null = staff) =>
    await kit.billing.$handler(new Request(`${SITE}${path}`), { caller })
  return { open }
}

describe('the admin portal', () => {
  it.each([
    [{}, '/api/billing/admin'],
    [{ relativePath: '/back-office' }, '/api/billing/back-office'],
    [{ basePath: '/counter' }, '/counter/admin'],
  ])('is served where it is mounted, with the brand and its script, %o', async (moved, address) => {
    const { open } = await start(moved)

    const response = await open(address)
    const html = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get('content-security-policy')).toMatch(NONCE)
    expect(html).toContain('"name":"Akwa Clinic"')
    const { src = '' } = SCRIPT.exec(html)?.groups ?? {}
    await expect(open(src)).resolves.toHaveProperty('status', 200)
  })

  it('does not exist for someone who may not open it', async () => {
    const { open } = await start()

    await expect(open('/api/billing/admin', stranger)).resolves.toHaveProperty('status', 404)
    await expect(open('/api/billing/admin', null)).resolves.toHaveProperty('status', 401)
  })

  it('does not let a brand name close the script that carries it', async () => {
    const { open } = await start({ name: '</script><b>' })

    const html = await (await open('/api/billing/admin')).text()

    expect(html).not.toContain('</script><b>')
  })
})
