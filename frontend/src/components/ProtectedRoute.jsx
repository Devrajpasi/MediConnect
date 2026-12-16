import { useContext } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { AppContext } from '../context/AppContext'

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { token, user, authLoading } = useContext(AppContext)
  const location = useLocation()

  if (authLoading) {
    return (
      <div className='flex min-h-[60vh] items-center justify-center' role='status' aria-live='polite'>
        <div className='flex flex-col items-center gap-3 text-sm text-gray-500'>
          <span className='h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-[#5f6FFF]' />
          <p>Checking your session...</p>
        </div>
      </div>
    )
  }

  if (!token || !user) {
    return <Navigate to='/login' state={{ from: location.pathname }} replace />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to='/' replace />
  }

  return children
}

export default ProtectedRoute
