import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { CarritoProvider } from './lib/carrito'
import { CuentaProvider } from './lib/cuenta'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <CuentaProvider>
        <CarritoProvider>
          <App />
        </CarritoProvider>
      </CuentaProvider>
    </BrowserRouter>
  </StrictMode>,
)
