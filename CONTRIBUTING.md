# Contribuer à Better Billing

Merci de votre aide. Corrections, documentation, idées et code sont les bienvenus.

- [Poser une question ou signaler un problème](#poser-une-question-ou-signaler-un-problème)
- [Signaler une faille de sécurité](#signaler-une-faille-de-sécurité)
- [Installer le dépôt](#installer-le-dépôt)
- [Organisation du dépôt](#organisation-du-dépôt)
- [Tester](#tester)
- [Proposer une fonction](#proposer-une-fonction)
- [Ouvrir une pull request](#ouvrir-une-pull-request)
- [Dépendances](#dépendances)
- [Publier](#publier-mainteneurs)

## Poser une question ou signaler un problème

Cherchez d’abord dans les [issues](https://github.com/2nm-studio/better-billing/issues), ouvertes et fermées. Sinon ouvrez-en une avec le modèle proposé. Pour un bug, donnez la version, la base de données, l’adaptateur et **le plus petit code qui le reproduit** : sans reproduction, nous ne pouvons souvent rien faire.

## Signaler une faille de sécurité

N’ouvrez pas d’issue publique. Dans l’onglet **Security** du dépôt, choisissez **Report a vulnerability**. Nous parlons en priorité de tout ce qui touche aux paiements, aux jetons d’accès, aux webhooks et aux droits.

## Installer le dépôt

Il faut Node 26 et pnpm 12.30.1.

```sh
git clone https://github.com/2nm-studio/better-billing.git
cd better-billing
git checkout develop
```

Le `.npmrc` du dépôt vise un registre local. Sans ce registre, supprimez le fichier sur votre machine, sans commiter la suppression.

```sh
pnpm install --frozen-lockfile
pnpm build
```

| Pour                                   | Commande                       |
| -------------------------------------- | ------------------------------ |
| Lire la documentation (port 6040)      | `pnpm --filter docs dev`       |
| Essayer dans le playground (port 6050) | `pnpm --filter playground dev` |
| Lancer la base locale (port 6433)      | `pnpm db:dev`                  |

## Organisation du dépôt

| Dossier                        | Contenu                                       |
| ------------------------------ | --------------------------------------------- |
| `packages/better-billing`      | le cœur et les plugins                        |
| `packages/admin-portal`        | le portail d’administration                   |
| `packages/invoicing-templates` | les gabarits des documents (React PDF, Typst) |
| `packages/notchpay`            | le prestataire de paiement NotchPay           |
| `apps/docs`                    | la documentation                              |
| `apps/playground`              | une application de démonstration              |

## Tester

```sh
pnpm build      # le lint en a besoin
pnpm check      # format et lint ; `pnpm exec ultracite fix` corrige
pnpm typecheck
pnpm test
```

- Une correction de bug commence par un test qui le reproduit.
- Un test passe par l’interface publique, pas par les détails internes.
- Ne désactivez ni un test ni une règle de lint pour faire passer la CI.

## Proposer une fonction

**Ouvrez une issue avant d’écrire du code.** Dites le besoin, pas seulement la solution. Avant d’ajouter une option, demandez-vous si un réglage existant ou votre application peut déjà le faire.

Pour un plugin ou une capacité du cœur, l’ordre est le suivant :

1. La page d’architecture dans `apps/docs` : choix comparés, diagrammes, modèle de données, vocabulaire.
2. Sa validation par un mainteneur.
3. Les tests, qui échouent d’abord.
4. Le code.
5. Un parcours dans le playground.
6. Le manuel utilisateur.

Une limite du cœur ne se contourne pas et ne se corrige pas en passant : ouvrez une issue.

## Ouvrir une pull request

- Partez de `develop` et visez `develop`. `main` ne reçoit que des versions.
- Une pull request fait **une seule chose**. Plus elle est petite, plus vite elle est relue.
- Commits et titre au format [Conventional Commits](https://www.conventionalcommits.org) (`fix(payments): …`) : la CI les vérifie.
- La CI doit passer.
- Un changement visible pour l’utilisateur met à jour le manuel.
- Le code, les noms de fichiers et les identifiants sont en anglais.
- Vous répondez de tout ce que vous proposez : relisez et exécutez votre code avant de l’envoyer.

## Dépendances

Réfléchissez avant d’en ajouter une : elle s’installe chez tous les utilisateurs. Les versions sont exactes. Une bibliothèque que l’application choisit (`zod`, `react`, un moteur de rendu) est une dépendance pair, pas une dépendance.

## Publier (mainteneurs)

Les paquets publics portent la même version. Après la mise à jour des versions, un tag `vX.Y.Z` lance [publish.yml](.github/workflows/publish.yml) : les paquets sont déposés sur npm, puis un mainteneur les approuve avec sa double authentification. Seuls les administrateurs peuvent créer ces tags.

En contribuant, vous acceptez que votre travail soit publié sous [licence MIT](LICENSE), ou sous la [licence entreprise](packages/admin-portal/LICENSE) pour le portail d’administration.
