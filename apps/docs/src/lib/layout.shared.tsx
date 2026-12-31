import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared'
import { appName, gitConfig } from './shared'

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      // JSX supported
      title: appName,
    },
    // Des fichiers texte servis par le site : `external` évite la navigation interne.
    links: [
      { external: true, text: 'llms.txt', url: '/llms.txt' },
      { external: true, text: 'llms-full.txt', url: '/llms-full.txt' },
    ],
    githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
  }
}
