import { describe, expect, test } from 'e2e'

describe('apps/playground, le portail de paiement', { tags: ['browser:fast'] }, () => {
  test('pays an invoice from a link, in two times', async ({ app, screen }) => {
    await app.open('/paiement')
    await screen.getByRole('button', 'Créer un lien de paiement').tap()
    await screen.getByRole('button', 'Virement').tap()
    await screen.getByLabel('Montant à payer', { exact: false }).fill('20000')
    await screen.getByLabel('Référence du virement').fill('VIR-1')
    await screen.getByRole('button', 'Payer 20', { exact: false }).tap()
    await expect(screen.getByText('Paiement en cours de vérification.')).toBeVisible()

    await screen.getByRole('button', 'Confirmer le virement (guichet)').tap()
    await expect(screen.getByText('Reste à payer')).toBeVisible()
    await expect(screen.getByText('reçu REC-', { exact: false })).toBeVisible()
  })
})
