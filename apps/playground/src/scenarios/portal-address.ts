// Le playground n'écrit pas l'adresse du portail : il la demande à l'application.
import { useEffect, useState } from 'react'
import { read } from '../factures/client.js'

let asked: Promise<{ url: string }> | undefined

export const usePortalAddress = () => {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    asked ??= read<{ url: string }>('/app/portal')
    asked.then((portal) => setUrl(portal.url))
  }, [])
  return url
}
