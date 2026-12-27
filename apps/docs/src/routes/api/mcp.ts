import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { createFileRoute } from '@tanstack/react-router'
import { registerSearchTool, registerSourceTools } from 'fumadocs-core/mcp'
import { search } from '@/lib/search'
import { docsLlms, source } from '@/lib/source'

/** La documentation pour les agents : lister, chercher et lire les pages. */
const mcp = createMcpHandler(() => {
  const server = new McpServer({ name: 'better-billing-docs', version: '1.0.0' })
  registerSourceTools(server, source, docsLlms)
  registerSearchTool(server, search)
  return server
})

const handle = async ({ request }: { request: Request }) => mcp.fetch(request)

export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: { DELETE: handle, GET: handle, POST: handle },
  },
})
