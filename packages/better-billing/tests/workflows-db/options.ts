import { workflows } from '../../src/plugins/workflows/index.js'
import { bills, outbox } from '../workflows-fixtures.js'

export const box = outbox()

export const suiteOptions = {
  plugins: [bills(), workflows([box.reminders, box.nudge])],
}
