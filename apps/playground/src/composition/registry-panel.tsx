import type { Registry } from '@2nm-studio/better-billing'

/** Ce que le panneau lit d'un registre, local ou reçu du serveur. */
export type Composed = Pick<
  Registry,
  'contracts' | 'events' | 'listeners' | 'operations' | 'plugins'
> & { readonly tables: { readonly size: number } }

const many = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

interface Entry {
  readonly description?: string | undefined
  readonly name: string
  readonly title?: string | undefined
}

/** Toujours montrée, même vide : on voit d'un coup d'œil ce qu'un plugin n'a pas. */
const Group = ({ items, title }: { readonly items: readonly Entry[]; readonly title: string }) => (
  <>
    <h4>
      {title} <span>{items.length}</span>
    </h4>
    {items.length > 0 ? (
      <ul>
        {items.map(({ description, name, title: label }) => (
          <li key={name}>
            {label ? <strong>{label}</strong> : null}
            <code>{name}</code>
            {description ? <small>{description}</small> : null}
          </li>
        ))}
      </ul>
    ) : (
      <p>Rien.</p>
    )}
  </>
)

/** Un plugin replié : son nom et sa taille ; ouvert : ses quatre listes. */
const PluginEntry = ({ id, registry }: { readonly id: string; readonly registry: Composed }) => {
  const operations = [...registry.operations].filter(([name]) => name.startsWith(`${id}.`))
  const called = (kind: string): Entry[] =>
    operations
      .filter(([, operation]) => operation.kind === kind)
      .map(([name, { description, title }]) => ({
        description,
        name: name.slice(id.length + 1),
        title,
      }))
  const published = [...registry.events.values()]
    .filter(({ plugin }) => plugin === id)
    .map(({ description, title, type }) => ({ description, name: type, title }))
  const heard = registry.listeners
    .filter(({ plugin }) => plugin === id)
    .map(({ event }) => {
      const known = registry.events.get(event)
      return { name: known?.type ?? event, title: known?.title }
    })
  const contract = registry.contracts.get(id)
  return (
    <details>
      <summary>
        <code>{id}</code>
        <span className="muted">
          {many(operations.length, 'fonction')} · {many(published.length, 'événement')}
        </span>
      </summary>
      {contract?.title ? <p className="muted">{contract.title}</p> : null}
      {contract?.description ? <p className="muted">{contract.description}</p> : null}
      <Group items={called('command')} title="Actions" />
      <Group items={called('query')} title="Lectures" />
      <Group items={published} title="Événements publiés" />
      <Group items={heard} title="Écoutes" />
    </details>
  )
}

export const RegistryPanel = ({ registry }: { readonly registry: Composed }) => (
  <>
    <p className="muted">
      {many(registry.plugins.length, 'plugin')} · {many(registry.operations.size, 'fonction')} ·{' '}
      {many(registry.events.size, 'événement')} · {many(registry.tables.size, 'table')}
    </p>
    <h3>Plugins, dans l'ordre de démarrage</h3>
    {registry.plugins.map((id) => (
      <PluginEntry id={id} key={id} registry={registry} />
    ))}
  </>
)
