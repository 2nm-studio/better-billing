import React from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { CompositionPage } from './composition/page.js'
import { Layout } from './layout.js'
import './styles.css'

// Une route par parcours, au fil des capacités livrées.
const router = createBrowserRouter([
  { children: [{ Component: CompositionPage, index: true }], Component: Layout, path: '/' },
])

const root = document.querySelector('#root')
if (!root) {
  throw new Error('#root is missing from index.html')
}

createRoot(root).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)
