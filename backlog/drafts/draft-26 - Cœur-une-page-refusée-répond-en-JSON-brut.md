---
id: DRAFT-26
title: 'Cœur : une page refusée répond en JSON brut'
status: Draft
assignee: []
created_date: '2026-12-30T15:00:46Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : portail admin. Besoin : quand authorize refuse admin.open, le navigateur doit voir une page dessinée avec un retour vers l'application. Limite : le cœur vérifie l'action avant d'appeler la page (create-billing.ts) et répond 404 JSON. Proposition : une page peut déclarer sa réponse de refus (refused), sans données privées, statut 404 inchangé. Avec, côté plugin, une option backUrl.
<!-- SECTION:DESCRIPTION:END -->
