import { describe, expect, test } from 'e2e'

describe('apps/playground', { tags: ['browser:fast'] }, () => {
  test('walks through the plugin composition', async ({ app, screen }) => {
    await app.open('/')
    await screen.getByLabel('Texte de la note').fill('première note')
    await screen.getByRole('button', 'Ajouter').tap()
    await expect(screen.getByText('première note')).toBeVisible()

    await screen.getByRole('button', 'Lire la table').tap()
    await expect(screen.getByText('playground.note.added.v1', { exact: false })).toBeVisible()

    await screen.getByRole('button', 'Traiter et voir').tap()
    await expect(screen.getByText('Écrits par', { exact: false })).toContainText('première note')

    await screen.getByRole('button', 'Résumer').tap()
    await expect(screen.getByText('1 note : première note')).toBeVisible()

    await screen.getByLabel('Texte de la note').fill('')
    await screen.getByRole('button', 'Ajouter').tap()
    await expect(screen.getByText('INPUT_INVALID', { exact: false })).toBeVisible()

    await screen.getByRole('checkbox', 'Retirer le plugin notes').tap()
    await expect(screen.getByText('DEPENDENCY_MISSING', { exact: false })).toBeVisible()
  })
})
