import { Route, Routes } from 'react-router-dom'

import ProtectedRoute from './auth/ProtectedRoute.jsx'
import PublicOnlyRoute from './auth/PublicOnlyRoute.jsx'
import { ROLES } from './auth/roles.js'
import Layout from './components/Layout.jsx'
import Account from './pages/Account.jsx'
import Landing from './pages/Landing.jsx'
import Login from './pages/Login.jsx'
import Directory from './pages/Directory.jsx'
import CreateRequest from './pages/CreateRequest.jsx'
import MyPortfolio from './pages/MyPortfolio.jsx'
import MyProfile from './pages/MyProfile.jsx'
import MyRequests from './pages/MyRequests.jsx'
import MyResponses from './pages/MyResponses.jsx'
import NotFound from './pages/NotFound.jsx'
import ProjectEditor from './pages/ProjectEditor.jsx'
import PublicProject from './pages/PublicProject.jsx'
import PublicProfile from './pages/PublicProfile.jsx'
import Register from './pages/Register.jsx'
import RequestDetails from './pages/RequestDetails.jsx'
import WorkerRequests from './pages/WorkerRequests.jsx'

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
        <Route path="workers" element={<Directory />} />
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
          <Route path="work/available" element={<WorkerRequests mode="available" />} />
          <Route path="work/sent" element={<WorkerRequests mode="sent" />} />
          <Route path="work/responses" element={<MyResponses />} />
        </Route>

        {/* Customers only: their own requests. */}
        <Route element={<ProtectedRoute roles={[ROLES.CUSTOMER]} />}>
          <Route path="requests" element={<MyRequests />} />
          <Route path="requests/new" element={<CreateRequest />} />
        </Route>

        {/* One page for both roles; the backend returns only what each may see. */}
        <Route element={<ProtectedRoute roles={[ROLES.CUSTOMER, ROLES.WORKER]} />}>
          <Route path="requests/:id" element={<RequestDetails />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
