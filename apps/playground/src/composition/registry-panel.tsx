import type { Registry } from '@2nm-studio/better-billing'

const many = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

const Names = ({ items, title }: { readonly items: readonly string[]; readonly title: string }) =>
  items.length > 0 ? (
    <>
      <h4>{title}</h4>
      <ul>
        {items.map((item) => (
          <li key={item}>
            <code>{item}</code>
          </li>
        ))}
      </ul>
    </>
  ) : null

/** Un plugin replié : son nom et sa taille ; ouvert : ce qu'il offre et ce qu'il écoute. */
const PluginEntry = ({ id, registry }: { readonly id: string; readonly registry: Registry }) => {
  const operations = [...registry.operations].filter(([name]) => name.startsWith(`${id}.`))
  const called = (kind: string) =>
    operations
      .filter(([, operation]) => operation.kind === kind)
      .map(([name]) => name.slice(id.length + 1))
  const heard = registry.listeners.filter(({ plugin }) => plugin === id).map(({ event }) => event)
  const contract = registry.contracts.get(id)
  return (
    <details>
      <summary>
        <code>{id}</code>
        <span className="muted">{many(operations.length, 'fonction')}</span>
      </summary>
      {contract?.description ? <p className="muted">{contract.description}</p> : null}
      <Names items={called('command')} title="Actions" />
      <Names items={called('query')} title="Lectures" />
      <Names items={heard} title="Écoute" />
    </details>
  )
}

export const RegistryPanel = ({ registry }: { readonly registry: Registry }) => (
  <>
    <p className="muted">
      {many(registry.plugins.length, 'plugin')} · {many(registry.operations.size, 'fonction')} ·{' '}
      {many(registry.tables.size, 'table')}
    </p>
    <h3>Plugins, dans l'ordre de démarrage</h3>
    {registry.plugins.map((id) => (
      <PluginEntry id={id} key={id} registry={registry} />
    ))}
    <details>
      <summary>
        Événements
        <span className="muted">{registry.events.size}</span>
      </summary>
      <ul>
        {[...registry.events.keys()].map((event) => (
          <li key={event}>
            <code>{event}</code>
          </li>
        ))}
      </ul>
    </details>
  </>
)
