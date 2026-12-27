---
id: BB-52
title: 'Documentation : serveur MCP (recherche et lecture des pages)'
status: Done
assignee: []
created_date: '2026-12-27T18:49:48Z'
updated_date: '2026-12-27T18:52:44Z'
field_updated_at:
  status: '2026-12-27T18:52:44.718Z'
  content: '2026-12-27T18:52:44.718Z'
labels: []
dependencies: []
type: documentation
ordinal: 75000
workflow_history:
  - at: '2026-12-27T18:49:48Z'
    status: In Progress
  - at: '2026-12-27T18:52:44Z'
    from: In Progress
    status: Done
    checked: {ac: [1, 2]}
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Demande de Mahmoud : activer le serveur MCP de Fumadocs sur apps/docs pour qu'un agent cherche et lise la documentation. Adresse publique et DevX : plus tard.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 POST /api/mcp répond et expose list_pages, get_page et search
- [x] #2 Un appel réel à search et get_page renvoie du contenu
<!-- AC:END -->
