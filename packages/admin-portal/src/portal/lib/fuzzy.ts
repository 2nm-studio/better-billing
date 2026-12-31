// Recherche tolérante dans l'annuaire : accents, c/k/q, lettres doublées, une faute légère.
// « coton » trouve « Kotto Distribution ».
const fold = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/c(?=[aouhlr]|$)/g, 'k').replace(/q/g, 'k').replace(/ph/g, 'f').replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim()

const lev = (a: string, b: string) => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

const wordMatch = (w: string, q: string) => {
  if (w.startsWith(q)) return true
  const tol = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0
  return tol > 0 && lev(w.slice(0, q.length + tol), q) <= tol
}

export const fuzzyMatch = (item: string, query: string) => {
  const qs = fold(query).split(' ').filter(Boolean)
  if (!qs.length) return true
  const ws = fold(item).split(' ').filter(Boolean)
  return qs.every((q) => ws.some((w) => wordMatch(w, q)))
}
