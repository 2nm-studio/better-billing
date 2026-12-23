---
id: BB-1.3
title: Étude — autorisation des commands et queries
status: Shaping
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-23T08:07:10Z'
field_updated_at:
  status: '2026-12-23T07:50:48.225Z'
  content: '2026-12-23T08:07:10.476Z'
labels:
  - phase-0
dependencies: []
parent_task_id: BB-1
type: spike
ordinal: 4000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
  - at: '2026-12-23T07:50:48Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T08:07:10Z'
    checked: {ac: [4]}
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
- [x] #4 Mahmoud valide la proposition
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-23 : Mahmoud valide l'option A. Restent à confirmer : Ref d'accès immuables, réponse introuvable.

23/12 : page proposée apps/docs/content/docs/architecture/authorization.mdx (option A, billing.$as, auteur des événements). En attente de validation, rien n'est codé. À confirmer : refus toujours « introuvable », références d'accès immuables.

23/12 : page validée par Mahmoud (refus « introuvable », références immuables, billing.$as, auteur des événements). Application cliente, webhooks et actions des portails restent pour la page HTTP.
<!-- SECTION:NOTES:END -->
