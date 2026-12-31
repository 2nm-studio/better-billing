import { describe, expect, test } from 'e2e'

describe('apps/playground, le portail de paiement', { tags: ['browser:fast'] }, () => {
  test('pays an invoice from a link, in two times', async ({ app, screen }) => {
    await app.open('/paiement')
    await screen.getByRole('button', 'Créer un lien de paiement').tap()
    await screen.getByRole('link', "Ouvrir la page de paiement d'Awa").tap()
    await screen.getByRole('radio', 'Virement UBA').tap()
    await screen.getByRole('spinbutton', 'Montant', { exact: false }).fill('20000')
    await screen.getByLabel('Référence du virement').fill('VIR-1')
    await screen.getByRole('button', 'Payer 20', { exact: false }).tap()
    await expect(screen.getByText('En vérification :', { exact: false })).toBeVisible()

    await app.back()
    await screen.getByRole('button', "Confirmer le paiement d'Awa").tap()
    await screen.getByRole('link', "Ouvrir la page de paiement d'Awa").tap()
    await expect(screen.getByText('Reste à payer')).toBeVisible()
    await expect(screen.getByText('reçu REC-', { exact: false })).toBeVisible()
  })
})

describe('apps/playground, Notch Pay simulé', { tags: ['browser:fast'] }, () => {
  test('confirms only the payment the payer validated', async ({ app, screen }) => {
    const payTen = async () => {
      await screen.getByRole('link', "Ouvrir la page de paiement d'Awa").tap()
      await screen.getByRole('radio', 'Orange Money via Notch Pay', { exact: false }).first().tap()
      await screen.getByRole('spinbutton', 'Montant', { exact: false }).fill('10000')
      await screen.getByLabel('Numéro Orange Money').fill('690000000')
      await screen.getByRole('button', 'Payer 10', { exact: false }).tap()
      await expect(screen.getByText('En vérification :', { exact: false })).toBeVisible()
      await app.back()
    }
    await app.open('/paiement')
    await screen.getByRole('button', 'Créer un lien de paiement').tap()
    await payTen()
    await screen.getByRole('button', "Confirmer le paiement d'Awa").tap()
    await payTen()
    await screen.getByRole('button', 'Laisser passer deux heures').tap()
    await screen.getByRole('link', "Ouvrir la page de paiement d'Awa").tap()
    await expect(screen.getByRole('button', 'Payer 25', { exact: false })).toBeVisible()
  })
})

describe('apps/playground, sans la page de Billing', { tags: ['browser:fast'] }, () => {
  test('pays through the client SDK with the session token', async ({ app, screen }) => {
    await app.open('/paiement')
    await screen.getByRole('button', 'Essayer avec une nouvelle facture').tap()
    await expect(screen.getByText('À payer :', { exact: false })).toBeVisible()
    await screen.getByLabel('Référence donnée par votre banque').fill('VIR-H1')
    await screen.getByRole('button', "J'ai fait le virement").tap()
    await expect(screen.getByRole('heading', 'Vérification en cours')).toBeVisible()
    await screen.getByRole('button', 'Confirmer le paiement (côté clinique)').tap()
    await expect(screen.getByRole('heading', 'Paiement reçu')).toBeVisible()
  })

  test('lets an attempt expire and be paid again', async ({ app, screen }) => {
    await app.open('/paiement')
    await screen.getByRole('button', 'Créer un lien de paiement').tap()
    await screen.getByRole('link', "Ouvrir la page de paiement d'Awa").tap()
    await screen.getByRole('radio', 'Orange Money via Notch Pay', { exact: false }).first().tap()
    await screen.getByLabel('Numéro Orange Money').fill('690000000')
    await screen.getByRole('button', 'Payer 35', { exact: false }).tap()
    await expect(screen.getByRole('heading', 'Vérification en cours')).toBeVisible()

    await app.back()
    await screen.getByRole('button', 'Laisser passer deux heures').tap()
    await screen.getByRole('link', "Ouvrir la page de paiement d'Awa").tap()
    await expect(screen.getByRole('button', 'Payer 35', { exact: false })).toBeVisible()
  })
})
