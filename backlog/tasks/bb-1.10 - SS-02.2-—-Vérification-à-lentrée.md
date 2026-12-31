---
id: BB-1.10
title: SS-02.2 — Vérification à l'entrée
status: Done
assignee: []
created_date: '2026-12-23T01:44:07Z'
updated_date: '2026-12-26T20:57:56Z'
field_updated_at:
  status: '2026-12-26T20:57:56.905Z'
  content: '2026-12-26T20:57:56.905Z'
labels:
  - phase-0
dependencies:
  - BB-1.9
  - BB-1.8
  - BB-1.6
parent_task_id: BB-1
type: feature
ordinal: 11000
workflow_history:
  - at: '2026-12-23T01:44:07Z'
    status: Backlog
  - at: '2026-12-23T08:16:27Z'
    from: Backlog
    status: Shaping
  - at: '2026-12-23T10:48:09Z'
    from: Shaping
    status: Verification
    checked: {ac: [1, 2]}
  - at: '2026-12-26T20:57:56Z'
    from: Verification
    status: Done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Un appelant distant ne doit voir que ce que l'hôte autorise. Capacité SS-02.2 du PBS ; phase 0 du plan d'implémentation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Chaque appel distant est vérifié à l'entrée
- [x] #2 Un client ne lit pas la donnée d'un autre, y compris par identifiant deviné
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
23/12 : page HTTP proposée. Les webhooks des prestataires sont renvoyés au premier prestataire et ajouteront une pièce au cœur.

23/12 : Mahmoud choisit l'ouverture explicite (http: true) plutôt que toutes les fonctions ayant une règle ; page HTTP corrigée, en attente de validation.

23/12 : Mahmoud veut méthode et chemin configurables par le plugin (défaut : GET requête, POST commande). Page HTTP mise à jour, en attente de validation.

23/12 : page HTTP complétée (composition de l'entrée : chemin, paramètres, corps, conversion par le JSON Schema, contrôles au démarrage).

23/12 : appels HTTP vérifiés par la règle d'accès ; BB-1 AC 2 couvert par tests/http.test.ts. Webhooks reportés au premier prestataire.

Clos le 2026-12-26 sur décision de Mahmoud (vérification par le playground ; critères non revus un par un).
<!-- SECTION:NOTES:END -->
