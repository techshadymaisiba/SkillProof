import { Route, Routes } from 'react-router-dom'

import ProtectedRoute from './auth/ProtectedRoute.jsx'
import PublicOnlyRoute from './auth/PublicOnlyRoute.jsx'
import Layout from './components/Layout.jsx'
import Account from './pages/Account.jsx'
import Landing from './pages/Landing.jsx'
import Login from './pages/Login.jsx'
import NotFound from './pages/NotFound.jsx'
import Register from './pages/Register.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />

        <Route element={<PublicOnlyRoute />}>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
        </Route>

        {/* Any signed-in user. Role-specific areas will use <ProtectedRoute roles={[...]} />. */}
        <Route element={<ProtectedRoute />}>
          <Route path="account" element={<Account />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
