import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './commerce/Shop.css'
import App from './App'
import { CommerceProvider } from './commerce/CommerceContext'

const paymentReturn = new URLSearchParams(window.location.search).get('payment_return')
if (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(paymentReturn))
  window.history.replaceState(null, '', `/#/order/${paymentReturn}`)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CommerceProvider><App /></CommerceProvider>
  </StrictMode>
)
