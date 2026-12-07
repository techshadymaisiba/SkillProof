import { Route, Routes } from 'react-router-dom'

import ProtectedRoute from './auth/ProtectedRoute.jsx'
import PublicOnlyRoute from './auth/PublicOnlyRoute.jsx'
import { ROLES } from './auth/roles.js'
import Layout from './components/Layout.jsx'
import Account from './pages/Account.jsx'
import Landing from './pages/Landing.jsx'
import Login from './pages/Login.jsx'
import MyPortfolio from './pages/MyPortfolio.jsx'
import MyProfile from './pages/MyProfile.jsx'
import NotFound from './pages/NotFound.jsx'
import ProjectEditor from './pages/ProjectEditor.jsx'
import PublicProject from './pages/PublicProject.jsx'
import PublicProfile from './pages/PublicProfile.jsx'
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

        {/* Public: anyone can read a worker's profile. */}
        <Route path="workers/:id" element={<PublicProfile />} />
        <Route path="workers/:workerId/portfolio/:projectId" element={<PublicProject />} />

        {/* Any signed-in user. */}
        <Route element={<ProtectedRoute />}>
          <Route path="account" element={<Account />} />
        </Route>

        {/* Workers only (the backend enforces this too). */}
        <Route element={<ProtectedRoute roles={[ROLES.WORKER]} />}>
          <Route path="profile" element={<MyProfile />} />
          <Route path="profile/portfolio" element={<MyPortfolio />} />
          <Route path="profile/portfolio/new" element={<ProjectEditor />} />
          <Route path="profile/portfolio/:id/edit" element={<ProjectEditor />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
