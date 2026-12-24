import { describe, expect, test } from 'e2e'

/** La ligne de l'e-mail, et non celle du reçu dans la liste. */
const RECEIPT_MAIL = /Reçu REC-\d+-\d+, à awa/u

describe('apps/playground, les factures', { tags: ['browser:fast'] }, () => {
  test('sends the invoice with its file, then reminds until it is paid', async ({
    app,
    screen,
  }) => {
    await app.open('/factures')
    await screen.getByRole('button', 'Émettre la facture du séjour').tap()
    await expect(screen.getByText('à awa@example.com (', { exact: false })).toBeVisible()

    await screen.getByRole('button', "Avancer d'une semaine").tap()
    await expect(screen.getByText('Rappel : facture', { exact: false })).toBeVisible()

    await screen.getByRole('button', 'Payer 20 000', { exact: false }).tap()
    await expect(screen.getByText(RECEIPT_MAIL)).toBeVisible()
  })
})
