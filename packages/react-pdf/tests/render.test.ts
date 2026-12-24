import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document, Page, Text } from '@react-pdf/renderer'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { reactPdfRenderer } from '../src/index.js'
import { cases, data, hash, head } from './sample.js'

const renderer = reactPdfRenderer()
const draw = async (kind: 'invoice' | 'quote' | 'receipt', input = data) =>
  await renderer.render(renderer.defaults[kind], input)

const Mine = ({ data: shown }: { data: typeof data }) =>
  createElement(Document, null, createElement(Page, null, createElement(Text, null, shown.number)))

describe('the React PDF renderer', () => {
  it.each(cases)('draws the default %s', async (kind, input) => {
    expect(head(await draw(kind, input))).toBe('%PDF-')
  })

  it('gives the same file for the same data', async () => {
    expect(hash(await draw('invoice'))).toBe(hash(await draw('invoice')))
  })

  it('puts the payment link only on an invoice left to pay', async () => {
    const open = Buffer.from(await draw('invoice')).toString('latin1')
    const paid = Buffer.from(await draw('invoice', { ...data, state: 'paid' })).toString('latin1')

    expect(open).toContain('https://pay.example.com/f/1')
    expect(paid).not.toContain('https://pay.example.com/f/1')
  })

  it('takes a component of the application, given or in a file', async () => {
    const given = await renderer.render({ value: Mine, version: '1' }, data)
    const file = join(tmpdir(), `bb-template-${process.pid}.mjs`)
    await writeFile(file, 'export default () => null\n')

    expect(head(given)).toBe('%PDF-')
    expect(hash(given)).toBe(hash(await renderer.render({ value: Mine, version: '1' }, data)))
    await expect(renderer.render({ file, version: '1' }, data)).rejects.toThrow('template')
  })
})
