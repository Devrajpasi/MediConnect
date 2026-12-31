import { Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Doctors from './pages/Doctors'
import Login from './pages/Login'
import About from './pages/About'
import Contact from './pages/Contact'
import MyProfile from './pages/MyProfile'
import MyAppointments from './pages/MyAppointments'
import Appointment from './pages/Appointment'
import DoctorDashboard from './pages/DoctorDashboard'
import AdminDashboard from './pages/AdminDashboard'
import NotFound from './pages/NotFound'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import ProtectedRoute from './components/ProtectedRoute'
import AiAssistant from './ai/AiAssistant'

const App = () => {
  return (
    <div className='flex min-h-screen flex-col bg-slate-50 text-slate-900'>
      <Navbar />
      <main className='mx-auto w-full max-w-7xl flex-1 px-4 pt-6 sm:px-6 lg:px-8'>
        <Routes>
          <Route path='/' element={<Home />} />
          <Route path='/doctors' element={<Doctors />} />
          <Route path='/doctors/:speciality' element={<Doctors />} />
          <Route path='/login' element={<Login />} />
          <Route path='/about' element={<About />} />
          <Route path='/contact' element={<Contact />} />
          <Route
            path='/my-profile'
            element={<ProtectedRoute allowedRoles={['patient']}><MyProfile /></ProtectedRoute>}
          />
          <Route
            path='/my-appointments'
            element={<ProtectedRoute allowedRoles={['patient']}><MyAppointments /></ProtectedRoute>}
          />
          <Route
            path='/appointment/:docId'
            element={<ProtectedRoute allowedRoles={['patient']}><Appointment /></ProtectedRoute>}
          />
          <Route
            path='/doctor-dashboard'
            element={<ProtectedRoute allowedRoles={['doctor']}><DoctorDashboard /></ProtectedRoute>}
          />
          <Route
            path='/admin-dashboard'
            element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>}
          />
          <Route path='*' element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
      <AiAssistant />
    </div>
  )
}

export default App
