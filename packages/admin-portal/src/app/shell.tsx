/** Le cadre : la marque et les sections ouvertes à cette personne. */
import type { CSSProperties } from 'react'
import { NavLink, Outlet, useRouteError, useRouteLoaderData } from 'react-router'
import type { ShellData } from '../data.js'
import { SECTIONS } from './views.js'

const themeOf = ({ primary }: ShellData['brand']): CSSProperties | undefined =>
  primary ? ({ '--bb-primary': primary } as CSSProperties) : undefined

export const Shell = () => {
  const data = useRouteLoaderData<ShellData>('shell')
  if (!data) {
    return null
  }
  const { brand, sections, subtitle, title } = data
  return (
    <div className="bb-admin" style={themeOf(brand)}>
      <aside>
        <header>
          {brand.logo ? <img alt="" height="32" src={brand.logo} width="32" /> : null}
          <div>
            {title === null ? null : <strong>{title}</strong>}
            {subtitle === null ? null : <small>{subtitle}</small>}
          </div>
        </header>
        <nav aria-label="Sections">
          {sections.map((id) => (
            <NavLink end={id === 'overview'} key={id} to={SECTIONS[id].path}>
              {SECTIONS[id].label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main>
        <Outlet />
      </main>
    </div>
  )
}

export const Failure = () => {
  useRouteError()
  return (
    <p className="bb-empty" role="alert">
      Cette page est introuvable, ou vous n'y avez pas accès.
    </p>
  )
}
