import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { typstRenderer } from '../src/index.js'
import { cases, data, hash, head } from './sample.js'

const renderer = typstRenderer()
const draw = async (kind: 'invoice' | 'quote' | 'receipt', input = data) =>
  await renderer.render(renderer.defaults[kind], input)

describe('the Typst renderer', () => {
  it.each(cases)('draws the default %s', async (kind, input) => {
    expect(head(await draw(kind, input))).toBe('%PDF-')
  })

  it('gives the same file for the same data', async () => {
    expect(hash(await draw('invoice'))).toBe(hash(await draw('invoice')))
  })

  it('takes a source of the application, given or in a file', async () => {
    const source = '#let data = json(bytes(sys.inputs.data))\n#data.number'
    const file = join(tmpdir(), `bb-template-${process.pid}.typ`)
    await writeFile(file, source)

    const given = await renderer.render({ value: source, version: '1' }, data)
    const read = await renderer.render({ file, version: '1' }, data)

    expect(head(given)).toBe('%PDF-')
    expect(head(read)).toBe('%PDF-')
    expect(hash(given)).not.toBe(hash(await draw('invoice')))
  })

  it('says which template is broken', async () => {
    await expect(renderer.render({ value: '#nope', version: '1' }, data)).rejects.toThrow()
  })
})
