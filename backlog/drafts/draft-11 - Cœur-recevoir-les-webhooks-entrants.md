---
id: DRAFT-11
title: 'Cœur : recevoir les webhooks entrants'
status: Draft
assignee: []
created_date: '2026-12-25T02:02:12Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : prestataire NotchPay. Besoin : une adresse publique que NotchPay appelle, avec le corps brut et sa signature, sans appelant. Limite : $handler répond 401 sans appelant et n'accepte que les opérations du contrat ; le segment webhooks est seulement réservé (core/http/routes.ts). Proposition : un plugin déclare un webhook (nom, fonction qui reçoit la requête brute) ; le cœur l'expose sous <base>/webhooks/<plugin>/<nom> sans appelant ni contrôle d'origine ; le plugin vérifie la signature, note l'événement une seule fois, puis répond. Autre voie sans toucher au cœur : interroger l'état par tâche planifiée seulement (plus lent), ou faire appeler une fonction du plugin par une route écrite par l'application.
<!-- SECTION:DESCRIPTION:END -->
