---
id: BB-1
title: Phase 0 — Cœur jusqu'au seuil de parallélisation
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-23T02:00:49Z'
field_updated_at:
  content: '2026-12-23T02:00:49.731Z'
labels:
  - phase-0
dependencies: []
type: epic
ordinal: 1000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Aucun plugin métier ne peut avancer en parallèle tant que le cœur, événements compris, ne tient pas ces preuves. Suit le plan d'implémentation validé le 2026-12-23.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Deux plugins témoins dont un dépend de l'autre ; une dépendance absente empêche le démarrage
- [ ] #2 Une command appelée par le SDK serveur ; en HTTP, refusée sans le droit, et un client ne lit pas la donnée d'un autre
- [ ] #3 Données et événement écrits ensemble ; un échec annule les deux ; la même clé ne s'exécute qu'une fois
- [ ] #4 Le consumer reçoit après commit et reprend après un échec
- [ ] #5 Les migrations Drizzle sortent des schémas des plugins ; tests sur PGlite, concurrence comprise
- [ ] #6 Un plugin ajoute un champ à la table d'un autre sans lire le reste ; un conflit de nom bloque le démarrage
- [ ] #7 Chaque plugin est un paquet avec ses exports et ses dépendances ; importer l'intérieur d'un autre fait échouer la vérification
- [ ] #8 Paquet installé depuis pnpr dans un projet consommateur
- [ ] #9 pnpm check, typecheck, test et build passent
- [ ] #10 La documentation DevX correspond aux vraies signatures
- [ ] #11 Mahmoud valide le seuil
- [ ] #12 La conformité du cœur passe avec Drizzle et avec Prisma
<!-- AC:END -->
