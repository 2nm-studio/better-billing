/** Les questions au terminal. Ce qui est secret est masqué et n'est écrit nulle part. */
import { cancel, isCancel, password, select, text } from '@clack/prompts'
import type { Prompts } from './run.js'

const answered = <Value>(value: Value): Exclude<Value, symbol> => {
  if (isCancel(value)) {
    cancel('cancelled')
    throw new Error('cancelled')
  }
  return value as Exclude<Value, symbol>
}

const secret = async (message: string): Promise<string> => answered(await password({ message }))

const headerName = async (method: string): Promise<string> =>
  answered(
    await text(
      method === 'key'
        ? { defaultValue: 'x-api-key', message: 'Header name', placeholder: 'x-api-key' }
        : { message: 'Header name' },
    ),
  )

export const prompts: Prompts = {
  authenticate: async () => {
    const method = answered(
      await select({
        message: 'The server answered 401. How should I authenticate?',
        options: [
          { label: 'Bearer token', value: 'bearer' },
          { label: 'API key', value: 'key' },
          { label: 'Another header', value: 'header' },
        ],
      }),
    )
    if (method === 'bearer') {
      return { authorization: `Bearer ${await secret('Token')}` }
    }
    const name = await headerName(method)
    return { [name]: await secret('Value') }
  },
  choose: async (files) =>
    answered(
      await select({
        message: 'Which billing file?',
        options: files.map((file) => ({ label: file, value: file })),
      }),
    ),
}
