---
id: BB-70
title: 'Cœur : une page refusée répond en JSON brut'
status: Done
assignee: []
created_date: '2026-12-30T15:00:46Z'
updated_date: '2026-12-30T15:15:30Z'
field_updated_at:
  status: '2026-12-30T15:15:30.409Z'
labels:
  - idee-coeur
dependencies: []
workflow_history:
  - at: '2026-12-30T15:05:30Z'
    status: Backlog
  - at: '2026-12-30T15:15:30Z'
    from: Backlog
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : portail admin. Besoin : quand authorize refuse admin.open, le navigateur doit voir une page dessinée avec un retour vers l'application. Limite : le cœur vérifie l'action avant d'appeler la page (create-billing.ts) et répond 404 JSON. Proposition : une page peut déclarer sa réponse de refus (refused), sans données privées, statut 404 inchangé. Avec, côté plugin, une option backUrl.
<!-- SECTION:DESCRIPTION:END -->
