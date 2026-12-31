---
id: BB-66
title: 'Portail admin : écran « Moyens de paiement »'
status: Done
assignee: []
created_date: '2026-12-29T05:40:38Z'
updated_date: '2026-12-30T14:07:33Z'
field_updated_at:
  status: '2026-12-30T14:07:33.311Z'
labels: []
dependencies: []
ordinal: 87000
workflow_history:
  - at: '2026-12-29T05:40:38Z'
    status: Backlog
  - at: '2026-12-30T14:07:33Z'
    from: Backlog
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Voir tous les moyens de paiement configurés, en lecture seule : logo, nom, prestataire, devises et montants acceptés. payments.listOptions exige un montant et une devise : il faut une nouvelle lecture dans payments. Validé par Mahmoud, à faire plus tard.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Page de documentation validée avant tests et code
- [ ] #2 Lecture de tous les moyens sans montant dans payments
- [ ] #3 Écran avec les logos dans le portail
<!-- AC:END -->
