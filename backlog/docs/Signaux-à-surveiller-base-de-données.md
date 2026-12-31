---
id: doc-2
title: 'Signaux à surveiller : base de données'
created_date: '2026-12-23T03:59:09Z'
updated_date: '2026-12-23T11:50:02Z'
labels:
  - architecture
---
Le modèle de la base n'est pas clos (Mahmoud, 2026-12-23) : on l'éprouve et on y revient. On note ici, pendant le développement du cœur, ce qui devrait nous faire douter.

| Date | Signal | État |
|---|---|---|
| 12-23 | Une fonction propre à Node dans le cœur a cassé le playground (navigateur) ; vu par l'e2e | corrigé : état par appel. Le cœur ne doit rien importer de Node |
| 12-23 | Le moteur réutilisé réserve les noms user, session, account, verification | refusés par l'adaptateur (TABLE_RESERVED) |
| 12-23 | Le moteur n'expose pas de verrou de ligne | la mise à jour conditionnelle suffit à ce jour ; à éprouver sur la consommation de droits |
| 12-23 | Les transactions du moteur sont désactivées par défaut | activées ; la suite de conformité doit tester l'annulation pour chaque adaptateur |
| 12-23 | `tx.update(table, …)` déclenchait la règle de lint Drizzle « update sans where » chez l'auteur d'un plugin | renommé `updateMany` / `deleteMany` |
| 12-23 | Identifiants aléatoires et `list` sans tri : pas de pagination | à traiter avant le premier plugin qui liste |
| 12-23 | Le moteur amène better-call, jose, kysely, nanostores et @better-fetch/fetch | poids à mesurer à la publication |
| 12-23 | Les valeurs d'un enum ne sont vérifiées que par TypeScript | à décider : contrainte dans le schéma généré |
| 12-23 | Concurrence non prouvée : PGlite n'a qu'une connexion | prouvée le 12-23 sur PostgreSQL 17 (`test:postgres`) ; pas encore lancée en CI |
| 12-23 | La vérification Prisma au démarrage lit `_runtimeDataModel`, non documenté | couvert par la suite ; à revoir à chaque montée de Prisma |
| 12-23 | Prisma 8 est publié (étiquette `next`) ; le moteur réutilisé n'accepte que 5 à 7 | Prisma 7.10.1 ; passer à 8 demandera un autre adaptateur ou le nôtre |
| 12-23 | Le moteur remplaçait une limite de 0 par sa limite par défaut | refusée (LIMIT_INVALID) |
| 12-23 | Deux adaptateurs : le nom donné diffère (variable Drizzle, modèle Prisma) | documenté ; la génération devra écrire les deux |
| 12-23 | Le registre local pnpr répond 502 sur `@prisma/client` | corrigé : `maxPackumentSize: 128 MiB` sur le registre amont (la fiche pèse 68,7 Mo) |
| 12-23 | La description des tables n'a ni index ni unicité | à ajouter avant l'idempotence |
| 12-23 | `createBilling` vérifie le schéma au démarrage : la génération ne peut pas partir de lui | proposé : générer depuis les plugins |
| 12-23 | `prisma migrate diff` réussit sans rien écrire si son moteur échoue (sans source de données) | les tests refusent une sortie vide ; à dire dans le manuel |
| 12-23 | Le 502 de pnpr sur `@prisma/client` bloque désormais tout ajout de paquet | corrigé le 12-23 ; à relever si la fiche dépasse 128 MiB |
| 12-23 | Le pluriel des tables est écrit par le plugin, rien ne le calcule ni ne le vérifie | à décider avec les conventions de nommage (BB-1.12) |
| 12-23 | Nos variantes (`existing`, fichier Prisma à part) s'écartaient de Better Auth sans raison forte ; Mahmoud les a refusées | alignées le jour même |
| 12-23 | Le client Prisma ne dit pas quelles colonnes sont obligatoires | la colonne obligatoire jamais écrite n'est signalée qu'avec Drizzle |
| 12-23 | La fusion Prisma remet le fichier en forme et séparait un `///` de son modèle (documentation perdue) | recollé et testé ; à revoir à chaque montée de `@mrleebo/prisma-ast` |
| 12-23 | Avec Drizzle, une table déjà chez l'hôte réapparaît dans le fichier généré | comme Better Auth : l'hôte la retire |
| 12-23 | MySQL et SQLite : la génération est testée, pas l'exécution (SQL SQLite essayé une fois à la main) | à éprouver avant de les annoncer |
| 12-23 | Sur MySQL, `text` ne peut pas porter un index unique | à traiter avec les index (Better Auth passe en `varchar`) |

Moteur : écrit par nous depuis le 23/12 (dépendance refusée). À surveiller : un écart entre bases non couvert (MySQL 8.4 éprouvé avec Drizzle le 23/12, pas avec Prisma). `generation.test` « index added later » approche la limite de 5 s quand la machine est chargée.

## Écarts restants avec Better Auth

| Sujet | Better Auth | Ici | Pourquoi |
|---|---|---|---|
| Schéma inadapté | journalisé au démarrage, erreur à chaque requête | `createBilling` refuse de démarrer | plus tôt ; à aligner si Mahmoud préfère |
| Prisma, modèle déjà là | son code ajoute aussi un `@@map` | son nom en base ne change pas | un `@@map` ajouté renommerait la table |
| Noms en base avec Prisma | conservés tels quels | `snake_case` | convention Laravel demandée |
| Transactions | désactivées par défaut | toujours activées | `ctx.transaction` doit tenir |
| `usePlural` | proposé | absent | nos noms sont déjà au pluriel |
| `provider` | plus de choix (MongoDB, SQL Server, CockroachDB) | trois | les autres ne sont ni générés ni essayés |
| `enum` | liste de valeurs dans la colonne Drizzle | texte | la description ne transmet pas encore les valeurs au générateur |
| Génération | commande qui charge la configuration | fonction et script | commande à la publication (BB-1.21) |
| `disableMigration` | posé par l'auteur d'un plugin | pareil | aucun écart, noté pour mémoire : l'hôte n'a pas ce réglage |

## Champs ajoutés (codés le 12-23)

| Signal | Ce qui le déclencherait |
|---|---|
| `returns` relit une ligne par élément d'une liste, faute de jointure dans le port | des listes longues qui deviennent lentes |
| La fonction d'un plugin doit garder le type de ses options pour que les champs de l'hôte soient typés | un plugin écrit sans ce générique : champs acceptés à l'exécution, absents des types |
| Un champ de l'hôte obligatoire et sans valeur par défaut fait échouer les `ctx.use` d'autres plugins | un premier cas réel entre deux plugins |

## Traitement des événements (codé le 12-23)

| Signal | Ce qui le déclencherait |
|---|---|
| `list` du port n'a pas de tri : les échecs d'un plugin sont lus 1000 à la fois | un plugin avec plus de 1000 échecs en attente |
| Positions et tours sont des entiers 32 bits, jamais remis à zéro | un plugin à plusieurs dizaines de transactions par seconde, en continu |
| Un écouteur de plus de 30 s peut être relancé par un autre serveur | un envoi ou un calcul long dans un écouteur |
| Le tour n'est éprouvé à l'exécution que sur PostgreSQL | avant d'annoncer MySQL ou SQLite |
| Une commande appelée par `ctx.use` depuis un écouteur publie sans `causationid` | un besoin de remonter toute la chaîne |
