import { describe, expect, it, vi } from 'vitest'
import { cronerScheduler } from '../src/index.js'

const EVERY_SECOND = { cron: '* * * * * *', name: 'shop.tick', timeZone: 'UTC' }

describe('the croner scheduler', () => {
  it('runs a task at its time, until stopped', async () => {
    const run = vi.fn(() => Promise.resolve())
    const scheduler = cronerScheduler()
    await scheduler.schedule(EVERY_SECOND, run)

    await vi.waitFor(() => expect(run).toHaveBeenCalled(), { timeout: 3000 })
    scheduler.stop()
  })

  it('hands a failure to the application and keeps going', async () => {
    const onError = vi.fn()
    const scheduler = cronerScheduler({ onError })
    await scheduler.schedule(EVERY_SECOND, () => Promise.reject(new Error('503')))

    await vi.waitFor(() => expect(onError.mock.calls.length).toBeGreaterThan(1), { timeout: 4000 })
    scheduler.stop()
    expect(onError).toHaveBeenCalledWith(new Error('503'), EVERY_SECOND)
  })
})
