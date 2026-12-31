import { useOutletContext } from 'react-router'
import type { Billing } from './composition/compose.js'

export const useBilling = () => useOutletContext<Billing>()
