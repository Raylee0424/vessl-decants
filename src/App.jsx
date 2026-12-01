import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import StoreLayout from './store/StoreLayout.jsx'
import Home from './store/Home.jsx'
import Product from './store/Product.jsx'
import Checkout from './store/Checkout.jsx'
import Help from './store/Help.jsx'
import NotFound from './store/NotFound.jsx'

const Admin = lazy(() => import('./admin/Admin.jsx'))

export default function App() {
  return (
    <Routes>
      <Route path="/admin/*" element={<Suspense fallback={<p className="p-6" role="status">Loading admin</p>}><Admin /></Suspense>} />
      <Route element={<StoreLayout />}>
        <Route index element={<Home />} />
        <Route path="fragrance/:slug" element={<Product />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="help" element={<Help />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
