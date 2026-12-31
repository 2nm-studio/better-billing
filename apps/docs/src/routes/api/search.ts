import { createFileRoute } from '@tanstack/react-router'
import { search } from '@/lib/search'

export const Route = createFileRoute('/api/search')({
  server: {
    handlers: {
      GET: async ({ request }) => search.GET(request),
    },
  },
})
