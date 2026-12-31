/** Télécharger : un vrai fichier nommé, pas une adresse `data:` que le navigateur refuse. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { save } from '../src/plugins/checkout-portal/react/save.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('saving a document', () => {
  it('hands the browser the bytes of the file, under its name', async () => {
    const link = { click: vi.fn(), download: '', href: '' }
    const made: Blob[] = []
    vi.stubGlobal('document', { createElement: () => link })
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      made.push(blob as Blob)
      return 'blob:facture'
    })

    save({
      base64: btoa('%PDF-1.7'),
      contentType: 'application/pdf',
      fileName: 'FAC-1.pdf',
      status: 'ready',
    })

    expect(link).toMatchObject({ download: 'FAC-1.pdf', href: 'blob:facture' })
    expect(link.click).toHaveBeenCalledOnce()
    expect(made[0]?.type).toBe('application/pdf')
    await expect(made[0]?.text()).resolves.toBe('%PDF-1.7')
  })

  it('saves nothing while the document is not produced', () => {
    const createElement = vi.fn()
    vi.stubGlobal('document', { createElement })

    expect(() => save({ status: 'pending' })).toThrow('not ready')
    expect(createElement).not.toHaveBeenCalled()
  })
})
