---
id: DRAFT-21
title: 'Cœur : la ressource d''une policy n''est pas typée'
status: Draft
assignee: []
created_date: '2026-12-26T20:04:03Z'
labels:
  - idee-coeur
dependencies: []
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Module : autorisation (core/access.ts, Policies dans create-billing.ts).
Besoin : écrire une policy sans se tromper sur les champs de l'objet visé.
Limite : resource<T>() prend le type annoncé par l'application ; vérifié le 26/12 sur invoicing.get : { recipientId } compile et refuse silencieusement le propriétaire (le champ est recipient: {type,id}).
Proposition, non vérifiée : le cœur transmet le type rendu par access.resource du plugin à la policy de cette action ; un fallback ou une policy partagée resterait annotée à la main. À vérifier par un prototype de types avant d'en discuter la forme.
<!-- SECTION:DESCRIPTION:END -->
