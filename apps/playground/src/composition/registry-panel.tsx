import type { Registry } from '@2nm-studio/better-billing'

const Group = ({ items, title }: { readonly items: readonly string[]; readonly title: string }) => (
  <>
    <h3>{title}</h3>
    <ul>
      {items.map((item) => (
        <li key={item}>
          <code>{item}</code>
        </li>
      ))}
    </ul>
  </>
)

export const RegistryPanel = ({ registry }: { readonly registry: Registry }) => (
  <>
    <Group items={registry.plugins} title="Plugins, dans l'ordre de démarrage" />
    <Group
      items={[...registry.operations].map(([name, operation]) => `${name} (${operation.kind})`)}
      title="Fonctions"
    />
    <Group items={[...registry.events.keys()]} title="Événements" />
    <Group
      items={registry.listeners.map((listener) => `${listener.plugin} ← ${listener.event}`)}
      title="Écouteurs"
    />
  </>
)
