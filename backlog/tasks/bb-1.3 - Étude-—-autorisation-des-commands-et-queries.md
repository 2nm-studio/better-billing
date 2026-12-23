---
id: BB-1.3
title: Étude — autorisation des commands et queries
status: Backlog
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-23T02:20:41Z'
field_updated_at:
  content: '2026-12-23T02:20:41.637Z'
labels:
  - phase-0
dependencies: []
parent_task_id: BB-1
type: spike
ordinal: 4000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Les plugins ne doivent déclarer aucun rôle : la bibliothèque ne sait pas qui est administrateur. Proposition de départ : domaine A.9 (concerns, identify, authorize).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Cas traités : lecture par identifiant, listes, libre-service, application cliente, webhooks, SDK serveur, actions affichées par les portails
- [ ] #2 Comparaison avec Better Auth (middleware, permissions, authorizeReference)
- [ ] #3 Capacités CO-04, AZ-01 et SS-02 du PBS révisées selon le résultat
- [ ] #4 Mahmoud valide la proposition
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : Mahmoud valide l'option A. Restent à confirmer : Ref d'accès immuables, réponse introuvable.
<!-- SECTION:NOTES:END -->
