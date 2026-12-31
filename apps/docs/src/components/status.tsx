import { Callout } from 'fumadocs-ui/components/callout'
import type { ComponentProps } from 'react'

/** L'état d'avancement d'une page : visible en développement, absent du site publié. */
export const Status = (props: ComponentProps<typeof Callout>) =>
  process.env.NODE_ENV === 'production' ? null : <Callout {...props} />
