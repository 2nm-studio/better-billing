import { describe, expect, it } from 'vitest'
import * as billing from '../src/index.js'

describe('@2nm-studio/better-billing — bootstrap', () => {
  it('loads the empty public entry point', () => {
    expect(Object.keys(billing)).toEqual([])
  })
})
