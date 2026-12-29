/** Les icônes de la page, d'un même trait. */
export const PATHS = {
  back: 'M19 12H5M11 6l-6 6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  clock: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  redo: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6',
} as const

export const Icon = ({ path }: { readonly path: string }) => (
  <svg aria-hidden="true" className="bb-icon" viewBox="0 0 24 24">
    <path d={path} />
  </svg>
)
