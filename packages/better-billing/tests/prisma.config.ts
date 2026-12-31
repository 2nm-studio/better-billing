import { defineConfig } from 'prisma/config'

// `migrate diff` exige une source de données, même quand il ne s'y connecte pas.
export default defineConfig({
  datasource: { url: 'postgresql://localhost:5432/never_opened' },
})
