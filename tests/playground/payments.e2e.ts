import { describe, expect, test } from 'e2e'

describe('apps/playground, les paiements', { tags: ['browser:fast'] }, () => {
  test('keeps both tries of Bruno until Awa confirms one', async ({ app, screen }) => {
    await app.open('/paiements')
    await screen.getByRole('button', 'Déclarer (Bruno)').tap()
    await expect(screen.getByText('MP241224.1532 déclarée', { exact: false })).toBeVisible()
    await screen.getByRole('button', 'Encaisser au guichet').tap()
    await expect(screen.getByText('ATTEMPT_IN_PROGRESS', { exact: false })).toBeVisible()
    await screen.getByRole('button', 'Rejeter (Awa)').tap()
    await expect(screen.getByText('Awa a rejeté', { exact: false })).toBeVisible()
    await screen.getByRole('button', 'Déclarer (Bruno)').tap()
    await screen.getByRole('button', 'Valider (Awa)').tap()
    await expect(screen.getByText('Paiement succeeded', { exact: false })).toBeVisible()
    await expect(screen.getByText('declared → rejected')).toBeVisible()
    await expect(screen.getByText('declared → confirmed')).toBeVisible()
  })
})
