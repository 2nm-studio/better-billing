import { notifications } from '../../src/plugins/notifications/index.js'
import { bills, engine } from '../notifications-fixtures.js'

export const mail = engine()
export const suiteOptions = {
  plugins: [notifications({ channels: [mail.email] }), bills()],
}
