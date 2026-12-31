---
id: DRAFT-22
title: 'Cœur : une page servie sur requête (appelant, requête, formulaires)'
status: Draft
assignee: []
created_date: '2026-12-27T00:10:13Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : admin portal (rendu serveur). Besoin : requête, appelant, billing.$as(caller), GET et POST. Limite : respond est synchrone, ne reçoit que le registre. Proposition : page.serve({ request, basePath, billing }). Voir apps/docs admin-portal.
<!-- SECTION:DESCRIPTION:END -->
