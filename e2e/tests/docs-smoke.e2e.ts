import { describe, expect, test } from 'e2e';

describe('apps/docs', { tags: ['browser:fast'] }, () => {
  test('opens the Quickstart page', async ({ app, screen }) => {
    await app.open('/docs');
    await expect(screen.getByRole('heading', { name: 'Quickstart' })).toBeVisible();
  });
});
