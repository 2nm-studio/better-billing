import { catalog } from '../../src/plugins/catalog/index.js'
import { entitlements } from '../../src/plugins/entitlements/index.js'
import { payments } from '../../src/plugins/payments/index.js'
import { manualProvider } from '../../src/plugins/payments/manual/index.js'
import { subscriptions } from '../../src/plugins/subscriptions/index.js'

export const suiteOptions = {
  plugins: [
    catalog(),
    payments({ providers: [manualProvider()] }),
    subscriptions(),
    entitlements(),
  ],
}
