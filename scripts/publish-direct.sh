#!/bin/sh
# Publication directe sur npm, depuis un poste, avec la 2FA : la publication en attente
# d'approbation n'affiche pas le README (npm/cli#9405).
#   sh scripts/publish-direct.sh better-billing [admin-portal notchpay invoicing-templates]
#   DRY_RUN=1 sh scripts/publish-direct.sh better-billing      # n'envoie rien
set -eu
cd "$(dirname "$0")/.."
[ $# -gt 0 ] || { echo "Nommez les paquets à publier." >&2; exit 1; }
for name in "$@"; do
  git diff --quiet HEAD -- "packages/$name/package.json" ||
    { echo "packages/$name/package.json n'est pas commité." >&2; exit 1; }
done

pnpm build

# `publishConfig` vise le registre local : réécrit le temps de publier, puis rétabli.
restore() { for name in $names; do git checkout -q -- "packages/$name/package.json"; done; }
names="$*"
trap restore EXIT INT TERM

for name in $names; do
  node -e '
    const fs = require("node:fs")
    const file = process.argv[1]
    const json = JSON.parse(fs.readFileSync(file))
    json.publishConfig = { access: "public", registry: "https://registry.npmjs.org/" }
    fs.writeFileSync(file, JSON.stringify(json, null, 2) + "\n")
  ' "packages/$name/package.json"
  (cd "packages/$name" && pnpm publish --no-git-checks ${DRY_RUN:+--dry-run})
done
