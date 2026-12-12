import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.jsx'
import { ChurchIdentityProvider } from './context/ChurchIdentityContext'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ChurchIdentityProvider>
      <App />
    </ChurchIdentityProvider>
  </StrictMode>,
)
