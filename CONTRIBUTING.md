# Contribuer à Better Billing

## Démarrer

Il faut Node 26 et pnpm 12.30.1.

Le `.npmrc` du dépôt vise un registre local de développement. Sans ce registre, supprimez le fichier sur votre machine, sans commiter la suppression.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check      # format et lint
pnpm typecheck
pnpm test
```

Documentation : `pnpm --filter docs dev` (port 6040). Démonstration : `pnpm --filter playground dev` (port 6050).

## Proposer un changement

1. Ouvrez d’abord une issue pour un changement de comportement ou une nouvelle fonction.
2. Partez de `develop` et ouvrez votre pull request vers `develop`.
3. Écrivez les messages au format [Conventional Commits](https://www.conventionalcommits.org) : la CI les vérifie.
4. La CI doit passer. Ne contournez ni un test ni une règle de lint.

`main` ne change que par pull request, avec la CI au vert.

## La méthode

Pour un plugin ou une capacité du cœur, dans cet ordre :

1. La page d’architecture dans `apps/docs` : choix comparés, diagrammes, modèle de données, vocabulaire.
2. Sa validation par un mainteneur.
3. Les tests, qui échouent d’abord.
4. Le code.
5. Un parcours dans le playground.
6. Le manuel utilisateur.

Une limite du cœur ne se contourne pas et ne se corrige pas en passant : ouvrez une issue.

Le code, les noms de fichiers et les identifiants sont en anglais. Les versions des dépendances sont exactes.

## Publier (mainteneurs)

Les quatre paquets publics portent la même version. Après la mise à jour des versions, un tag `vX.Y.Z` lance [publish.yml](.github/workflows/publish.yml) : les paquets sont déposés sur npm, puis un mainteneur les approuve avec sa double authentification. Seuls les administrateurs peuvent créer ces tags.
