---
id: DRAFT-20
title: 'Cœur : autorisation trop lourde à comprendre et à écrire'
status: Draft
assignee: []
created_date: '2026-12-26T19:40:07Z'
updated_date: '2026-12-26T19:43:57Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Constat de Mahmoud (26/12/2026) : on se perd entre appel serveur, $as, policies et access ; peur d'une écriture trop verbeuse ; l'application doit décider, Billing fournit les primitives.
Faits : access déclare seulement qu'une fonction est ouverte et quel objet elle vise ; seuls HTTP et $as vérifient les policies ; billing.* ne vérifie rien ; $as sert aussi à noter l'auteur dans les événements. Une policy remplace fallback pour son action : elle doit aussi laisser passer l'équipe. Le cas comptable (lit tout) et client (lit les siennes) marche avec l'existant, vérifié le 26/12.
Retiré : des règles prêtes par plugin avec un objet de réglages (proposition jugée obscure et verbeuse).
À faire : montrer l'existant sur une mini-application, puis juger sa longueur sur ce cas réel.
Question séparée (cœur) : noter l'auteur d'un appel serveur sans faire vérifier les policies.
<!-- SECTION:DESCRIPTION:END -->
