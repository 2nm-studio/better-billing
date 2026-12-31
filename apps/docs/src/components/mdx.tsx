import defaultMdxComponents from 'fumadocs-ui/mdx'
import type { MDXComponents } from 'mdx/types'
import { HomeCards } from './home-cards'
import { Mermaid } from './mermaid'
import { Status } from './status'

export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    HomeCards,
    Mermaid,
    Status,
    ...components,
  } satisfies MDXComponents
}

export const useMDXComponents = getMDXComponents

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>
}
