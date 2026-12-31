import { useContext, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { assets } from '../assets/assets'
import { AppContext } from '../context/AppContext'
import NotificationBell from './NotificationBell'

const navItems = [
  { to: '/', label: 'Home' },
  { to: '/doctors', label: 'Find Doctors' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' }
]

const BrandLogo = () => (
  <span className='flex items-center gap-2.5'>
    <span className='flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-[0_1px_3px_rgba(79,70,229,0.35)]'>
      <svg className='h-5 w-5' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2.2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
        <path d='M12 5v14M5 12h14' />
      </svg>
    </span>
    <span className='font-display text-lg font-bold tracking-tight text-slate-900'>
      Medi<span className='text-brand'>Connect</span>
    </span>
  </span>
)

const Navbar = () => {
  const navigate = useNavigate()
  const { token, user, logout } = useContext(AppContext)
  const [showMenu, setShowMenu] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [error, setError] = useState('')
  const dropdownRef = useRef(null)

  useEffect(() => {
    if (!showDropdown) return undefined

    const onMouseDown = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) setShowDropdown(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setShowDropdown(false)
    }

    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [showDropdown])

  useEffect(() => {
    if (!showMenu) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setShowMenu(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [showMenu])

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
    <>
    <header className='sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-md'>
      <div className='mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8'>
        <Link
          to='/'
          onClick={() => window.scrollTo(0, 0)}
          aria-label='MediConnect home'
          className='rounded-lg focus-visible:outline-2 focus-visible:outline-brand'
        >
          <BrandLogo />
        </Link>

        <nav aria-label='Main navigation' className='hidden md:block'>
          <ul className='flex items-center gap-1'>
            {navItems.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `rounded-lg px-3.5 py-2 text-sm font-medium transition-colors duration-150 ${
                      isActive
                        ? 'bg-indigo-50 text-brand'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className='flex items-center gap-3'>
          <NotificationBell />

          {token && user ? (
            <div className='relative flex items-center' ref={dropdownRef}>
              <button
                type='button'
                onClick={() => setShowDropdown((previous) => !previous)}
                aria-expanded={showDropdown}
                aria-label='Account menu'
                className='flex items-center gap-2 rounded-full border border-slate-200 bg-white p-1 pr-2.5 transition-colors hover:border-slate-300 hover:bg-slate-50'
              >
                <img
                  className='h-7 w-7 rounded-full bg-slate-100 object-cover'
                  src={user.image || assets.profile_pic}
                  alt=''
                />
                <span className='hidden max-w-28 truncate text-xs font-medium text-slate-700 sm:inline'>
                  {user.name}
                </span>
                <svg className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 ${showDropdown ? 'rotate-180' : ''}`} viewBox='0 0 20 20' fill='currentColor' aria-hidden='true'>
                  <path fillRule='evenodd' d='M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z' clipRule='evenodd' />
                </svg>
              </button>

              {showDropdown && (
                <div className='absolute right-0 top-full z-30 mt-2 w-56 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-[0_12px_32px_-4px_rgba(15,23,42,0.12)]'>
                  <div className='border-b border-slate-100 px-3 py-2.5'>
                    <p className='truncate text-sm font-semibold text-slate-900'>{user.name}</p>
                    <p className='mt-0.5 text-xs capitalize text-slate-500'>{user.role} account</p>
                  </div>
                  <div className='mt-1 flex flex-col gap-0.5'>
                    {user.role === 'patient' && (
                      <>
                        <button type='button' className='rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900' onClick={() => go('/my-profile')}>My Profile</button>
                        <button type='button' className='rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900' onClick={() => go('/my-appointments')}>My Appointments</button>
                      </>
                    )}
                    {user.role === 'doctor' && (
                      <button type='button' className='rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900' onClick={() => go('/doctor-dashboard')}>Doctor Dashboard</button>
                    )}
                    {user.role === 'admin' && (
                      <button type='button' className='rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900' onClick={() => go('/admin-dashboard')}>Admin Dashboard</button>
                    )}
                    <div className='my-1 border-t border-slate-100' />
                    <button
                      type='button'
                      className='rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50'
                      onClick={handleLogout}
                      disabled={loggingOut}
                    >
                      {loggingOut ? 'Logging out...' : 'Log out'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type='button'
              onClick={() => go('/login')}
              className='btn-primary hidden rounded-full px-5 py-2 md:inline-flex'
            >
              Get Started
            </button>
          )}

          <button
            type='button'
            onClick={() => setShowMenu(true)}
            aria-label='Open menu'
            aria-expanded={showMenu}
            className='flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 md:hidden'
          >
            <svg className='h-5 w-5' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' aria-hidden='true'>
              <path d='M4 7h16M4 12h16M4 17h16' />
            </svg>
          </button>
        </div>
      </div>
    </header>

      {showMenu && (
        <div
          role='dialog'
          aria-modal='true'
          aria-label='Mobile navigation'
          className='fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-xs md:hidden'
          onClick={() => setShowMenu(false)}
        >
          <div
            className='flex h-full w-full max-w-xs flex-col bg-white shadow-2xl'
            onClick={(event) => event.stopPropagation()}
          >
            <div className='flex h-16 items-center justify-between border-b border-slate-100 px-5'>
              <BrandLogo />
              <button
                type='button'
                onClick={() => setShowMenu(false)}
                aria-label='Close menu'
                className='flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900'
              >
                <svg className='h-5 w-5' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' aria-hidden='true'>
                  <path d='M18 6 6 18M6 6l12 12' />
                </svg>
              </button>
            </div>

            <nav className='flex flex-1 flex-col gap-1 overflow-y-auto p-4'>
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setShowMenu(false)}
                  className={({ isActive }) =>
                    `rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      isActive ? 'bg-indigo-50 text-brand' : 'text-slate-700 hover:bg-slate-50'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}

              {token && user && (
                <>
                  <div className='my-2 border-t border-slate-100' />
                  <p className='px-3.5 py-1 text-xs font-medium uppercase tracking-wider text-slate-400'>
                    Account
                  </p>
                </>
              )}

              {token && user?.role === 'patient' && (
                <>
                  <button type='button' className='rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50' onClick={() => go('/my-profile')}>My Profile</button>
                  <button type='button' className='rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50' onClick={() => go('/my-appointments')}>My Appointments</button>
                </>
              )}
              {token && user?.role === 'doctor' && (
                <button type='button' className='rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50' onClick={() => go('/doctor-dashboard')}>Doctor Dashboard</button>
              )}
              {token && user?.role === 'admin' && (
                <button type='button' className='rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50' onClick={() => go('/admin-dashboard')}>Admin Dashboard</button>
              )}
            </nav>

            <div className='border-t border-slate-100 p-4'>
              {token && user ? (
                <button
                  type='button'
                  className='btn-secondary w-full text-rose-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700'
                  onClick={handleLogout}
                  disabled={loggingOut}
                >
                  {loggingOut ? 'Logging out...' : 'Log out'}
                </button>
              ) : (
                <button type='button' className='btn-primary w-full rounded-full' onClick={() => go('/login')}>
                  Get Started
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {error && (
        <p
          className='fixed bottom-4 left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-center text-xs font-medium text-rose-700 shadow-lg'
          role='alert'
        >
          {error}
        </p>
      )}
    </>
  )
}

export default Navbar
