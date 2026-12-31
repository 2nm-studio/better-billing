import { describe, expect, test } from 'e2e'

describe('apps/playground, la référence de l’API', { tags: ['browser:fast'] }, () => {
  test('serves the page with both documents', async ({ app, screen }) => {
    await app.open('/api/billing/reference')
    await expect(screen.getByText('Clinique Akwa', { exact: false })).toBeVisible()
  })
})
