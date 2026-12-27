---
id: BB-53
title: 'Publication : README affiché sur la page npm de chaque paquet'
status: In Progress
assignee: []
created_date: '2026-12-27T19:07:08Z'
updated_date: '2026-12-27T21:15:08Z'
field_updated_at:
  status: '2026-12-27T21:15:08.518Z'
  content: '2026-12-27T21:15:08.518Z'
labels: []
dependencies: []
type: bug
ordinal: 76000
workflow_history:
  - at: '2026-12-27T19:07:08Z'
    status: In Progress
  - at: '2026-12-27T19:07:12Z'
    from: In Progress
    status: Verification
    checked: {ac: [1]}
  - at: '2026-12-27T21:15:08Z'
    from: Verification
    status: In Progress
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
npm affiche « This package does not have a README » pour les quatre paquets publiés en 0.7.0 : le README est dans l'archive mais pas dans le manifeste de la version. Réglage pnpm embedReadme. Visible à la prochaine version publiée.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 L'archive de chaque paquet publié porte le champ readme dans son package.json
- [ ] #2 La page npm de la prochaine version affiche le README
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Cause réelle : bogue du registre npm avec 'stage publish' (npm/cli#9405) : la fiche contient le README, la page ne l'affiche pas. embedReadme n'y changeait rien, retiré.
<!-- SECTION:NOTES:END -->
