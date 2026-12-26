---
id: BB-1.6
title: CO-04.1 — Appelant au montage
status: Done
assignee: []
created_date: '2026-12-23T01:44:06Z'
updated_date: '2026-12-26T20:57:56Z'
field_updated_at:
  status: '2026-12-26T20:57:56.653Z'
  content: '2026-12-26T20:57:56.653Z'
labels:
  - phase-0
dependencies:
  - BB-1.4
  - BB-1.3
parent_task_id: BB-1
type: feature
ordinal: 7000
workflow_history:
  - at: '2026-12-23T01:44:06Z'
    status: Backlog
  - at: '2026-12-23T08:07:10Z'
    checked: {ac: [2]}
  - at: '2026-12-23T08:16:27Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T10:48:09Z'
    from: Shaping
    status: Verification
    checked: {ac: [1]}
  - at: '2026-12-26T20:57:56Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
L'hôte reste seul maître de qui appelle. Capacité CO-04.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 L'hôte identifie l'appelant une fois par requête, au montage
- [x] #2 Les appels du SDK serveur sont de confiance ; aucun contexte à transmettre
- [ ] #3 Conforme à l'étude d'autorisation
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Page d'autorisation proposée le 23/12 : identify arrive avec la page HTTP ; le cœur offre d'abord billing.$as(caller).

23/12 : billing.* est l'appel de confiance, sans contexte à passer. Reste identify, avec HTTP.

23/12 : page proposée apps/docs/content/docs/architecture/http.mdx (identify sur createBilling, billing.$handler). En attente de validation, rien n'est codé.

23/12 : Mahmoud écarte identify : le middleware du framework identifie et donne caller à billing.$handler. Page HTTP corrigée ; authorize reste sur createBilling, à confirmer.

23/12 : page HTTP validée par Mahmoud et codée (billing.$handler, http par fonction, 290 tests, 229 sur PostgreSQL). identify remplacé par le middleware de l'application qui donne caller : AC 1 à relire avec ce choix.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
