---
id: doc-1
title: 'Base de données : ce que Better Auth fait et ce qu''on peut réutiliser'
created_date: '2026-12-23T03:47:40Z'
updated_date: '2026-12-23T11:11:10Z'
labels:
  - architecture
---
Vérifié le 2026-12-23 sur la documentation et sur les paquets 1.7.31. La documentation utilisateur ne nomme pas Better Auth (demande de Mahmoud).

## Ce que fait Better Auth

- Les plugins décrivent leurs tables dans un format propre (string, number, boolean, date, json, tableaux, valeurs littérales ; unique, index, index composés, references).
- `getMigrations` et la commande `migrate` ne marchent qu'avec l'adaptateur Kysely intégré. Avec Drizzle et Prisma : `generate`, puis les migrations de l'ORM.
- Renommage : `modelName` / `fields` désignent les noms du schéma ORM (propriétés Drizzle, modèles Prisma), pas les colonnes en base.
- La documentation Prisma épingle Prisma 7.

## Réutilisation possible

| Élément | Constat |
|---|---|
| `@better-auth/drizzle-adapter` | essayé hors de Better Auth sur PGlite : table à nous, colonne en plus, mise à jour conditionnelle, rollback : OK |
| Transactions | `transaction: false` par défaut |
| Verrou de ligne | pas d'opération exposée ; `updateMany` conditionnel, `incrementOne`, `consumeOne` |
| Vérification du schéma | n'a rien signalé sur l'adaptateur seul : à déclencher par nous ou à écrire |
| Génération (`auth/api`) | `getAuthTables` ajoute toujours user, session, account, verification |
| Prisma | adaptateur présent, pas essayé |
| Licence | MIT |
| Poids | `@better-auth/core` demande better-call, jose, kysely, nanostores, @better-fetch/fetch, @better-auth/utils |

Risques à peser : API interne d'un tiers qui évolue, versions à aligner chez un hôte qui utilise déjà Better Auth.

## Décision du 23/12 : notre moteur
Mahmoud refuse de dépendre des paquets `@better-auth/*` : on imite leur façon de faire, on n'en dépend pas. Les adaptateurs s'appuient sur `src/adapters/store.ts` et un pilote par ORM. La section « Réutilisation possible » reste comme trace de l'étude.
