/** Les routes, les mêmes sur le serveur et dans le navigateur ; seuls leurs loaders diffèrent. */
import type { ActionFunction, LoaderFunction, RouteObject } from 'react-router'
import type { SectionId } from '../data.js'
import { Failure, Shell } from './shell.js'
import { Customers, Invoices, List, Overview, Payments } from './views.js'

export type RouteId = SectionId | 'shell'

const LIST_IDS = [
  'audit',
  'calls',
  'dispatches',
  'products',
  'quotes',
  'runs',
  'subscriptions',
] as const

export const routesWith = ({
  action,
  loader,
}: {
  readonly action: ActionFunction
  readonly loader: (id: RouteId) => LoaderFunction
}): RouteObject[] => [
  {
    Component: Shell,
    children: [
      {
        ErrorBoundary: Failure,
        children: [
          { Component: Overview, id: 'overview', index: true, loader: loader('overview') },
          {
            Component: Invoices,
            action,
            id: 'invoices',
            loader: loader('invoices'),
            path: 'invoices',
          },
          {
            Component: Payments,
            action,
            id: 'payments',
            loader: loader('payments'),
            path: 'payments',
          },
          { Component: Customers, id: 'customers', loader: loader('customers'), path: 'customers' },
          ...LIST_IDS.map((id) => ({
            element: <List id={id} />,
            id,
            loader: loader(id),
            path: id,
          })),
        ],
      },
    ],
    id: 'shell',
    loader: loader('shell'),
    path: '/',
  },
]
