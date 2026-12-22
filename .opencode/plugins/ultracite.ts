import { spawnSync } from 'node:child_process'
import { existsSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

interface PatchedFile {
  filePath?: string
  movePath?: string
  type?: string
}

interface EditInput {
  args: { filePath?: string }
  tool: string
}

interface EditOutput {
  metadata?: { files?: PatchedFile[] }
  output: string
}

const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
const edits = new Set(['apply_patch', 'edit', 'write'])

function localFile(path: string | undefined): string | undefined {
  if (!path) {
    return
  }
  const candidate = resolve(root, path)
  if (!(existsSync(candidate) && statSync(candidate).isFile())) {
    return
  }
  const target = realpathSync(candidate)
  const name = relative(root, target)
  if (isAbsolute(name) || name === '..' || name.startsWith('../')) {
    return
  }
  return target
}

export function Ultracite() {
  return Promise.resolve({
    'tool.execute.after': (input: EditInput, output: EditOutput) => {
      if (!edits.has(input.tool)) {
        return Promise.resolve()
      }
      const paths =
        input.tool === 'apply_patch'
          ? (output.metadata?.files ?? [])
              .filter((file) => file.type !== 'delete')
              .map((file) => file.movePath ?? file.filePath)
          : [input.args.filePath]
      const files = [...new Set(paths.map(localFile).filter((path) => path !== undefined))]
      if (files.length === 0) {
        return Promise.resolve()
      }
      const result = spawnSync(
        'pnpm',
        ['exec', 'ultracite', 'fix', '--skip=correctness/noUnusedImports', ...files],
        { cwd: root, encoding: 'utf8', timeout: 30_000 },
      )
      if (result.status !== 0) {
        output.output +=
          '\n\nUltracite: correct the remaining diagnostics and re-read the edited file.\n' +
          (result.stdout ?? '') +
          (result.stderr ?? '') +
          (result.error?.message ?? '')
      }
      return Promise.resolve()
    },
  })
}
