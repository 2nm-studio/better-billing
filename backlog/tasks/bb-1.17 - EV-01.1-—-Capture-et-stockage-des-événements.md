---
id: BB-1.17
title: EV-01.1 — Capture et stockage des événements
status: Verification
assignee: []
created_date: '2026-12-23T01:44:08Z'
updated_date: '2026-12-23T06:35:10Z'
field_updated_at:
  status: '2026-12-23T06:35:10.916Z'
  content: '2026-12-23T06:35:10.916Z'
labels:
  - phase-0
dependencies:
  - BB-1.13
  - BB-1.5
parent_task_id: BB-1
type: feature
ordinal: 18000
workflow_history:
  - at: '2026-12-23T01:44:08Z'
    status: Backlog
  - at: '2026-12-23T06:06:35Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T06:35:10Z'
    from: Shaping
    status: Verification
    checked: {ac: [1, 2, 3, 4]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Le cœur écrit chaque fait avec les données, pour ne jamais le perdre. Capacité EV-01.1 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Données et enveloppe CloudEvents validées avant écriture
- [x] #2 Fait écrit atomiquement avec l'état, dans un ordre sûr
- [x] #3 Page de conception validée par Mahmoud
- [x] #4 Publication seulement dans une transaction, pour les événements du plugin (tx.publish)
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Codé : tx.publish, tables billing_events et billing_event_counters, numéro pris en fin de transaction, schémas de contrats obligatoirement descriptibles en JSON Schema. Tests sur PGlite et PostgreSQL 17 (publications simultanées), playground avec PGlite. Reste hors ticket : livraison (BB-1.18, BB-1.22).
<!-- SECTION:NOTES:END -->
