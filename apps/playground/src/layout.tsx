import { NavLink, Outlet } from 'react-router'

export const Layout = () => (
  <>
    <header className="bar">
      <strong>Better Billing</strong>
      <span className="muted">playground · données fictives</span>
      <nav aria-label="Parcours">
        <NavLink to="/">Composition</NavLink>
      </nav>
    </header>
    <Outlet />
  </>
)
