import { payments } from '../../src/plugins/payments/index.js'
import { manualProvider } from '../../src/plugins/payments/manual/index.js'

export const suiteOptions = {
  plugins: [payments({ providers: [manualProvider(), manualProvider({ id: 'counter' })] })],
}
