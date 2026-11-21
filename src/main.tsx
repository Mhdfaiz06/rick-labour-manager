import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

function Placeholder() {
  return (
    <main className="p-6 font-sans">
      <h1 className="text-2xl font-semibold">RICK Labour Manager</h1>
      <p>v2 is being built.</p>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Placeholder />
  </StrictMode>,
)
