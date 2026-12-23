---
id: BB-1.14
title: 'DA-04 — Repository de plugin : port et adaptateurs'
status: In Progress
assignee: []
created_date: '2026-12-23T01:44:07Z'
updated_date: '2026-12-23T17:12:53Z'
field_updated_at:
  status: '2026-12-23T16:48:30.395Z'
  content: '2026-12-23T17:12:53.070Z'
labels:
  - phase-0
dependencies:
  - BB-1.11
  - BB-1.5
parent_task_id: BB-1
type: feature
ordinal: 15000
workflow_history:
  - at: '2026-12-23T01:44:07Z'
    status: Backlog
  - at: '2026-12-23T16:04:42Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T16:48:30Z'
    from: Shaping
    status: In Progress
  - at: '2026-12-23T16:58:49Z'
    checked: {ac: [2, 3, 4, 5]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un plugin ne doit pas démarrer sur un adaptateur qu'il ne supporte pas. Capacité DA-04 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Chaque plugin fournit son schéma pour les adaptateurs supportés
- [x] #2 Refus explicite au démarrage sinon
- [x] #3 tx.createMany crée plusieurs lignes dans la transaction, dans l'ordre reçu
- [x] #4 api.repository déclare les fonctions par schémas ; ctx.repository les appelle, entrée et sortie vérifiées
- [x] #5 Implémentations par ORM, extension, refus au démarrage s'il en manque une
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
23/12 : solution mixte retenue : ctx.db pour une table, port propre au plugin pour jointures et calculs. Page : architecture/plugin-ports.mdx, à valider.

23/12 : vision confirmée par Mahmoud : interface (port), adaptateurs par ORM. Page : architecture/plugin-repository.mdx, à valider. Reste à trancher : ctx.db retiré des plugins ou non.

23/12 : DevX alignée sur queries/commandes (api.repository), implémentations dans definePlugin, plugin.override par l'application ; ctx.db d'abord, repository quand il ne suffit pas.

23/12 : interface fixée par le plugin (api.repository<I>), implémentations par ORM, extend, réglage repository par ORM, l'adaptateur de l'instance choisit ; l'application peut écrire un ORM non fourni à partir du contrat.

23/12 : fonctions du repository déclarées par schémas (entrée, sortie), une seule interface api.repository({...}).

23/12 : repository en lecture, ctx.db écrit (plusieurs tables = une transaction) ; tables + columns sous les noms du plugin ; types généraux, rien de généré ; implémentation en import à part, paquets prévus pour le tree shaking.

23/12 : page validée par Mahmoud, createMany inclus. Implémentation lancée.

23/12 : codé (createMany, api.repository, implémentations Drizzle et Prisma, extend, refus au démarrage). PGlite 352, PostgreSQL 274, MySQL Drizzle 169, e2e 3. Parcours playground et manuel faits. Reste : critère 1 (attend les plugins officiels), type de db MySQL et SQLite, preuve d'une application Prisma sans Drizzle avec les paquets par plugin.

23/12 : .drizzle et .prisma s'écrivent pareil, sans annotation (validé par Mahmoud). Types Drizzle chargés par l'adaptateur, client Prisma et dialecte mysql déclarés une fois dans Register. Vérifié depuis le paquet construit.
<!-- SECTION:NOTES:END -->
