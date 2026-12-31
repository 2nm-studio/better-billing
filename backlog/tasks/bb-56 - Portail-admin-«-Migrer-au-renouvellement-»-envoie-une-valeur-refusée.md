---
id: BB-56
title: 'Portail admin : « Migrer au renouvellement » envoie une valeur refusée'
status: Done
assignee: []
created_date: '2026-12-28T05:08:40Z'
updated_date: '2026-12-28T05:36:30Z'
field_updated_at:
  status: '2026-12-28T05:36:30.825Z'
  content: '2026-12-28T05:36:30.825Z'
labels: []
dependencies: []
ordinal: 79000
workflow_history:
  - at: '2026-12-28T05:08:40Z'
    status: Backlog
  - at: '2026-12-28T05:36:30Z'
    from: Backlog
    status: Done
    checked: {ac: [1]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
commerce.ts envoie existingSubscribers 'migrate' ; le contrat attend 'move-at-renewal' : la publication de version est refusée.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Un test reproduit le refus puis passe
<!-- AC:END -->
