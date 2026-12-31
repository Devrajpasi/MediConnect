import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'

const typeLabels = {
  appointment_booked: 'Appointment',
  appointment_cancelled: 'Cancellation',
  appointment_completed: 'Consultation',
  doctor_application: 'Application',
  doctor_approved: 'Verification',
  doctor_rejected: 'Verification'
}

const formatTime = (value) => {
  if (!value) return ''
  return new Date(value).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}

const NotificationBell = () => {
  const navigate = useNavigate()
  const {
    token,
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead
  } = useContext(AppContext)

  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const wrapperRef = useRef(null)

  const refresh = useCallback(async () => {
    if (!token) {
      setNotifications([])
      setUnread(0)
      return
    }

    setLoading(true)
    try {
      const list = await getNotifications({ limit: 20 })
      setNotifications(list.notifications || [])
      setUnread(list.unread || 0)
      setError('')
    } catch (refreshError) {
      setError(refreshError.message || 'Could not load notifications')
    } finally {
      setLoading(false)
    }
  }, [token, getNotifications])

  useEffect(() => {
    refresh()
    if (!token) return undefined

    const timer = window.setInterval(refresh, 30000)
    const onFocus = () => refresh()
    window.addEventListener('focus', onFocus)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh, token])

  useEffect(() => {
    if (!open) return undefined

    const onMouseDown = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [open])

  const handleOpen = () => {
    setOpen((previous) => !previous)
    if (!open) refresh()
  }

  const handleItem = async (notification) => {
    if (!notification.read) {
      try {
        await markNotificationRead(notification.id)
        setNotifications((previous) => previous.map((item) => (
          item.id === notification.id ? { ...item, read: true, readAt: new Date().toISOString() } : item
        )))
        setUnread((previous) => Math.max(0, previous - 1))
      } catch {
        // Navigation should still work if the read receipt fails.
      }
    }

    setOpen(false)
    if (notification.href) navigate(notification.href)
  }

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead()
      setNotifications((previous) => previous.map((item) => ({
        ...item,
        read: true,
        readAt: item.readAt || new Date().toISOString()
      })))
      setUnread(0)
    } catch (markError) {
      setError(markError.message || 'Could not update notifications')
    }
  }

  if (!token) return null

  return (
    <div className='relative' ref={wrapperRef}>
      <button
        type='button'
        onClick={handleOpen}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
        className='relative flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 hover:text-brand'
      >
        <svg className='h-5 w-5' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.7' aria-hidden='true'>
          <path d='M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z' />
          <path d='M10 21h4' />
        </svg>
        {unread > 0 && (
          <span className='absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white'>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role='dialog'
          aria-label='Notifications'
          className='absolute right-0 top-full z-40 mt-2.5 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_32px_-4px_rgba(15,23,42,0.12)]'
        >
          <div className='flex items-center justify-between border-b border-slate-100 px-4 py-3'>
            <div>
              <p className='text-sm font-semibold text-slate-900'>Notifications</p>
              <p className='text-xs text-slate-500'>{unread ? `${unread} unread` : 'All caught up'}</p>
            </div>
            {unread > 0 && (
              <button
                type='button'
                onClick={handleMarkAll}
                className='text-xs font-medium text-brand hover:underline'
              >
                Mark all read
              </button>
            )}
          </div>

          <div className='max-h-96 overflow-y-auto'>
            {loading && notifications.length === 0 && (
              <p className='px-4 py-6 text-center text-xs text-slate-500'>Loading notifications...</p>
            )}

            {!loading && error && (
              <div className='px-4 py-5 text-center'>
                <p className='text-xs text-rose-600' role='alert'>{error}</p>
                <button type='button' onClick={refresh} className='mt-2 text-xs font-medium text-brand hover:underline'>
                  Retry
                </button>
              </div>
            )}

            {!loading && !error && notifications.length === 0 && (
              <p className='px-4 py-6 text-center text-xs text-slate-500'>
                You have no notifications yet. Booking updates will appear here.
              </p>
            )}

            {notifications.map((notification) => (
              <button
                key={notification.id}
                type='button'
                onClick={() => handleItem(notification)}
                className={`flex w-full gap-3 border-b border-slate-100/80 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${notification.read ? '' : 'bg-indigo-50/40'}`}
              >
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${notification.read ? 'bg-slate-300' : 'bg-brand'}`} />
                <span className='min-w-0 flex-1'>
                  <span className='flex items-center justify-between gap-2'>
                    <span className='truncate text-xs font-semibold text-slate-900'>{notification.title}</span>
                    <span className='shrink-0 text-[10px] text-slate-400'>{formatTime(notification.createdAt)}</span>
                  </span>
                  <span className='mt-0.5 block text-xs text-slate-600'>{notification.message}</span>
                  <span className='mt-1 block text-[10px] uppercase tracking-wide text-slate-400'>
                    {typeLabels[notification.type] || 'Update'}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default NotificationBell
