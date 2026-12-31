---
id: BB-1.2
title: Étude — champs ajoutés aux tables d'un autre plugin
status: Done
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-26T20:57:56Z'
field_updated_at:
  status: '2026-12-26T20:57:56.405Z'
  content: '2026-12-26T20:57:56.405Z'
labels:
  - phase-0
dependencies: []
parent_task_id: BB-1
type: spike
ordinal: 3000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
  - at: '2026-12-23T05:34:09Z'
    from: Backlog
    status: Verification
    checked: {ac: [1, 2, 3, 4, 5, 6, 7]}
  - at: '2026-12-26T20:57:56Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Chaque plugin possède son schéma, mais un plugin doit pouvoir ajouter un champ chez un autre. Better Auth fusionne par nom de table, sans propriété ni détection de conflit ; point de départ : domaine A.7.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Options comparées, dont table à part et colonnes préfixées sur table extensible
- [x] #2 Lecture des colonnes déclarées visibles et écriture de ses seules colonnes, typées
- [x] #3 Les champs ajoutés peuvent être renvoyés par les réponses du propriétaire
- [x] #4 Cas traités : écriture atomique avec la ligne du propriétaire, filtre de liste, conflit de nom, désinstallation, champs de l'hôte
- [x] #5 Prototype jetable sur Drizzle et sur Prisma à partir du même schéma neutre, sur PostgreSQL
- [x] #6 Mahmoud valide la proposition
- [x] #7 L'application hôte ajoute ses champs à toute table de la bibliothèque, typés et sans écrasement silencieux
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : Mahmoud valide la composition avant génération. Préfixe billing_ pour le cœur et les plugins officiels, libre pour un tiers.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
