#!/usr/bin/env node
import { argv, cwd, exit, stdin, stdout } from 'node:process'
import { prompts } from './prompts.js'
import { run } from './run.js'

const status = await run(argv.slice(2), {
  cwd: cwd(),
  print: (line) => {
    stdout.write(`${line.trimEnd()}\n`)
  },
  prompts: stdin.isTTY && stdout.isTTY ? prompts : undefined,
})
// Le `billing.ts` chargé peut garder une connexion ouverte : on n'attend pas.
exit(status)
