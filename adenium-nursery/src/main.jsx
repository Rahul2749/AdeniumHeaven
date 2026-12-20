import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './commerce/Shop.css'
import App from './App'
import { CommerceProvider } from './commerce/CommerceContext'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CommerceProvider><App /></CommerceProvider>
  </StrictMode>
)
