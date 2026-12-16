import { useContext, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { assets } from '../assets/assets'
import { AppContext } from '../context/AppContext'
import NotificationBell from './NotificationBell'

const navItems = [
  { to: '/', label: 'HOME' },
  { to: '/doctors', label: 'ALL DOCTORS' },
  { to: '/about', label: 'ABOUT' },
  { to: '/contact', label: 'CONTACT' }
]

const Navbar = () => {
  const navigate = useNavigate()
  const { token, user, logout } = useContext(AppContext)
  const [showMenu, setShowMenu] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [error, setError] = useState('')

  const go = (path) => {
    setShowMenu(false)
    setShowDropdown(false)
    navigate(path)
    window.scrollTo(0, 0)
  }

  const handleLogout = async () => {
    setLoggingOut(true)
    setError('')
    // Navigate first: clearing the token while a protected route is mounted
    // would otherwise trigger its redirect before this navigation commits.
    go('/')
    try {
      await logout()
    } catch (logoutError) {
      setError(logoutError.message || 'Unable to log out')
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className='flex items-center justify-between border-b border-b-gray-400 py-4 text-sm'>
      <img
        onClick={() => go('/')}
        className='w-44 cursor-pointer'
        src={assets.logo}
        alt='MediConnect home'
      />

      <ul className='hidden items-start gap-5 font-medium md:flex'>
        {navItems.map((item) => (
          <NavLink key={item.to} to={item.to}>
            {({ isActive }) => (
              <>
                <li className={`py-1 transition ${isActive ? 'text-[#5f6FFF]' : 'text-gray-700'}`}>
                  {item.label}
                </li>
                <hr className={`h-0.5 w-3/5 border-none outline-none transition ${isActive ? 'block bg-[#5f6FFF]' : 'hidden'}`} />
              </>
            )}
          </NavLink>
        ))}
      </ul>

      <div className='flex items-center gap-4'>
        {error && <p className='hidden text-xs text-red-600 lg:block' role='alert'>{error}</p>}
        <NotificationBell />

        {token && user ? (
          <div
            className='relative flex cursor-pointer items-center gap-2'
            onMouseEnter={() => setShowDropdown(true)}
            onMouseLeave={() => setShowDropdown(false)}
          >
            <button
              type='button'
              onClick={() => setShowDropdown((previous) => !previous)}
              aria-expanded={showDropdown}
              aria-label='Account menu'
              className='flex items-center gap-2'
            >
              <img className='h-8 w-8 rounded-full bg-zinc-100' src={user.image || assets.profile_pic} alt='' />
              <img className='w-2.5' src={assets.dropdown_icon} alt='' />
            </button>

            {showDropdown && (
              <div className='absolute right-0 top-full z-20 pt-4 text-base font-medium text-gray-600'>
                <div className='flex min-w-48 flex-col gap-3 rounded bg-stone-100 p-4 shadow-lg'>
                  <p className='border-b border-stone-200 pb-2 text-xs capitalize text-gray-500'>
                    {user.name} · {user.role}
                  </p>
                  {user.role === 'patient' && (
                    <>
                      <button type='button' className='text-left hover:text-black' onClick={() => go('/my-profile')}>My Profile</button>
                      <button type='button' className='text-left hover:text-black' onClick={() => go('/my-appointments')}>My Appointments</button>
                    </>
                  )}
                  {user.role === 'doctor' && (
                    <button type='button' className='text-left hover:text-black' onClick={() => go('/doctor-dashboard')}>Doctor Dashboard</button>
                  )}
                  {user.role === 'admin' && (
                    <button type='button' className='text-left hover:text-black' onClick={() => go('/admin-dashboard')}>Admin Dashboard</button>
                  )}
                  <button type='button' className='text-left hover:text-black disabled:opacity-50' onClick={handleLogout} disabled={loggingOut}>
                    {loggingOut ? 'Logging out...' : 'Logout'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            type='button'
            onClick={() => go('/login')}
            className='hidden rounded-full bg-[#5f6FFF] px-8 py-3 font-light text-white md:block'
          >
            Create Account
          </button>
        )}

        <button
          type='button'
          onClick={() => setShowMenu(true)}
          aria-label='Open menu'
          className='md:hidden'
        >
          <img className='w-6' src={assets.menu_icon} alt='' />
        </button>

        <div className={`${showMenu ? 'fixed w-full' : 'h-0 w-0'} right-0 top-0 bottom-0 z-30 overflow-hidden bg-white transition-all md:hidden`}>
          <div className='flex items-center justify-between px-5 py-6'>
            <img className='w-36' src={assets.logo} alt='MediConnect' />
            <button type='button' onClick={() => setShowMenu(false)} aria-label='Close menu'>
              <img className='w-7' src={assets.cross_icon} alt='' />
            </button>
          </div>
          <ul className='flex flex-col gap-2 px-5 text-lg font-medium'>
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                className='rounded px-4 py-2'
                onClick={() => setShowMenu(false)}
                to={item.to}
              >
                {item.label.charAt(0) + item.label.slice(1).toLowerCase()}
              </NavLink>
            ))}
            {token && user?.role === 'patient' && (
              <>
                <button type='button' className='rounded px-4 py-2 text-left' onClick={() => go('/my-profile')}>My Profile</button>
                <button type='button' className='rounded px-4 py-2 text-left' onClick={() => go('/my-appointments')}>My Appointments</button>
              </>
            )}
            {token && user?.role === 'doctor' && (
              <button type='button' className='rounded px-4 py-2 text-left' onClick={() => go('/doctor-dashboard')}>Doctor Dashboard</button>
            )}
            {token && user?.role === 'admin' && (
              <button type='button' className='rounded px-4 py-2 text-left' onClick={() => go('/admin-dashboard')}>Admin Dashboard</button>
            )}
            {token && user && (
              <button type='button' className='rounded px-4 py-2 text-left' onClick={handleLogout} disabled={loggingOut}>
                {loggingOut ? 'Logging out...' : 'Logout'}
              </button>
            )}
            {!token && (
              <button type='button' className='rounded px-4 py-2 text-left' onClick={() => go('/login')}>Create Account</button>
            )}
          </ul>
        </div>
      </div>
    </div>
  )
}

export default Navbar
