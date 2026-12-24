---
id: DRAFT-3
title: 'Cœur : réponse HTTP avec un fichier'
status: Draft
assignee: []
created_date: '2026-12-24T04:04:20Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : invoicing (documents, BB-10). Besoin : télécharger un fichier par une adresse (future page de paiement). Limite : les routes HTTP du cœur ne répondent qu'en JSON (core/http/handler.ts). Proposition : une route peut rendre des octets avec son type et son nom. Sans cela : la requête rend du base64 et l'application construit la réponse.
<!-- SECTION:DESCRIPTION:END -->
