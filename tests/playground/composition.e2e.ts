import { describe, expect, test } from 'e2e'

describe('apps/playground', { tags: ['browser:fast'] }, () => {
  test('walks through the plugin composition', async ({ app, screen }) => {
    await app.open('/')
    await screen.getByLabel('Texte de la note').fill('première note')
    await screen.getByRole('button', 'Ajouter').tap()
    await expect(screen.getByText('première note')).toBeVisible()

    await screen.getByRole('button', 'Résumer').tap()
    await expect(screen.getByText('1 note : première note')).toBeVisible()
    await screen.getByLabel('Texte de la note').fill('')
    await screen.getByRole('button', 'Ajouter').tap()
    await expect(screen.getByText('INPUT_INVALID', { exact: false })).toBeVisible()

    // Changer de page garde la base : la note est toujours là.
    await screen.getByRole('link', 'Événements').tap()
    await screen.getByRole('button', 'Lire la table').tap()
    await expect(screen.getByText('playground.note.added.v1', { exact: false })).toBeVisible()
    await screen.getByRole('button', 'Traiter et voir').tap()
    await expect(screen.getByText('Écrits par', { exact: false })).toContainText('première note')

    await screen.getByRole('link', 'Accès et HTTP').tap()
    await screen.getByRole('button', 'Lire sa facture').tap()
    await expect(screen.getByText('ACCESS_DENIED', { exact: false })).toBeVisible()
    await screen.getByRole('radio', 'Awa, destinataire').tap()
    await screen.getByRole('button', 'Lire sa facture').tap()
    await expect(screen.getByText("Facture d'Awa : ouverte.")).toBeVisible()
    await screen.getByRole('radio', 'Claire, comptable').tap()
    await screen.getByRole('button', 'Annuler la facture').tap()
    await expect(screen.getByText("Facture d'Awa : annulée.")).toBeVisible()
    // Le premier choix de la liste envoie : Awa.
    await screen.getByRole('button', 'Envoyer GET').tap()
    await expect(screen.getByText('200 "annulée"', { exact: false })).toBeVisible()
    await screen.getByRole('button', 'Envoyer POST issue').tap()
    await expect(screen.getByText('404 {"code":"ACCESS_DENIED"', { exact: false })).toBeVisible()

    await screen.getByRole('link', 'Événements').tap()
    await screen.getByRole('button', 'Lire la table').tap()
    await expect(screen.getByText('claire', { exact: true })).toBeVisible()

    // En panne, l'écouteur reprend quand l'horloge de l'application atteint sa date.
    await screen.getByRole('checkbox', "Mettre l'écouteur en panne").tap()
    await screen.getByRole('link', 'Composition').tap()
    await screen.getByLabel('Texte de la note').fill('seconde note')
    await screen.getByRole('button', 'Ajouter').tap()
    await screen.getByRole('link', 'Événements').tap()
    await screen.getByRole('checkbox', "Mettre l'écouteur en panne").tap()
    await screen.getByRole('button', "Avancer l'horloge d'une heure").tap()
    await screen.getByRole('button', 'Traiter et voir').tap()
    await expect(screen.getByText('Écrits par', { exact: false })).toContainText('seconde note')

    await screen.getByRole('button', 'Lancer la relance').tap()
    await expect(screen.getByText('Passe 1 :', { exact: false })).toBeVisible()

    await screen.getByRole('button', 'Démarrer le suivi').tap()
    await expect(screen.getByText('Parcours running', { exact: false })).toBeVisible()
    await screen.getByRole('button', 'Arrêter le suivi').tap()
    await expect(screen.getByText('Parcours stopped', { exact: false })).toBeVisible()

    await screen.getByRole('link', 'Données').tap()
    await expect(screen.getByRole('button', 'Envoyer GET')).not.toBeVisible()

    await screen.getByRole('checkbox', 'Retirer le plugin notes').tap()
    await expect(screen.getByText('DEPENDENCY_MISSING', { exact: false })).toBeVisible()
  })
})
