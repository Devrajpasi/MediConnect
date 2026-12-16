/* eslint-disable react-refresh/only-export-components -- context and provider are intentionally co-located */
import { createContext, useCallback, useEffect, useMemo, useState } from 'react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

export const apiRequest = async (path, { method = 'GET', body, token, headers = {} } = {}) => {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    ...(body ? { body: isFormData ? body : JSON.stringify(body) } : {})
  })

  let data = null
  try {
    data = await response.json()
  } catch {
    // A non-JSON response still needs to surface as a readable error.
  }

  if (!response.ok) {
    const error = new Error(data?.message || `Request failed with status ${response.status}`)
    error.status = response.status
    error.details = data?.details || []
    throw error
  }

  return data
}

const queryString = (params = {}) => {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  })
  const suffix = query.toString()
  return suffix ? `?${suffix}` : ''
}

export const AppContext = createContext()

const readStored = (key, fallback = null) => {
  try {
    const value = localStorage.getItem(key)
    return value === null ? fallback : JSON.parse(value)
  } catch {
    return fallback
  }
}

const AppContextProvider = (props) => {
  const currencySymbol = '$'

  const [token, setToken] = useState(() => localStorage.getItem('token') || '')
  const [user, setUser] = useState(() => readStored('user'))
  const [doctorProfile, setDoctorProfile] = useState(() => readStored('doctor'))
  const [authLoading, setAuthLoading] = useState(() => Boolean(localStorage.getItem('token')))

  const clearSession = useCallback(() => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    localStorage.removeItem('doctor')
    setToken('')
    setUser(null)
    setDoctorProfile(null)
    setAuthLoading(false)
  }, [])

  const persistSession = useCallback((data) => {
    localStorage.setItem('token', data.token)
    localStorage.setItem('user', JSON.stringify(data.user))
    localStorage.setItem('doctor', JSON.stringify(data.doctor || null))
    setToken(data.token)
    setUser(data.user)
    setDoctorProfile(data.doctor || null)
    setAuthLoading(false)
  }, [])

  useEffect(() => {
    if (!token) return

    let active = true
    setAuthLoading(true)
    apiRequest('/api/auth/me', { token })
      .then((data) => {
        if (!active) return
        setUser(data.user)
        setDoctorProfile(data.doctor || null)
        localStorage.setItem('user', JSON.stringify(data.user))
        localStorage.setItem('doctor', JSON.stringify(data.doctor || null))
      })
      .catch(() => {
        if (active) clearSession()
      })
      .finally(() => {
        if (active) setAuthLoading(false)
      })

    return () => { active = false }
  }, [token, clearSession])

  const login = useCallback(async (credentials) => {
    const data = await apiRequest('/api/auth/login', { method: 'POST', body: credentials })
    persistSession(data)
    return data
  }, [persistSession])

  const register = useCallback(async (payload) => {
    const data = await apiRequest('/api/auth/register', { method: 'POST', body: payload })
    persistSession(data)
    return data
  }, [persistSession])

  const logout = useCallback(async () => {
    try {
      if (token) await apiRequest('/api/auth/logout', { method: 'POST', token })
    } finally {
      clearSession()
    }
  }, [token, clearSession])

  const updateProfile = useCallback(async (payload) => {
    const data = await apiRequest('/api/users/me', { method: 'PATCH', body: payload, token })
    setUser(data.user)
    localStorage.setItem('user', JSON.stringify(data.user))
    return data
  }, [token])

  const getDoctors = useCallback((params = {}) => {
    const query = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
    })
    const suffix = query.toString() ? `?${query.toString()}` : ''
    return apiRequest(`/api/doctors${suffix}`)
  }, [])

  const getDoctor = useCallback((id) =>
    apiRequest(`/api/doctors/${encodeURIComponent(id)}`)
  , [])

  const getSpecialities = useCallback(() =>
    apiRequest('/api/doctors/specialities')
  , [])

  const getBookedSlots = useCallback((doctorId) =>
    apiRequest(`/api/appointments/slots?doctorId=${encodeURIComponent(doctorId)}`)
  , [])

  const bookAppointment = useCallback((payload) =>
    apiRequest('/api/appointments', { method: 'POST', body: payload, token })
  , [token])

  const getMyAppointments = useCallback(() =>
    apiRequest('/api/appointments/me', { token })
  , [token])

  const cancelAppointment = useCallback((id) =>
    apiRequest(`/api/appointments/${encodeURIComponent(id)}/cancel`, { method: 'PATCH', token })
  , [token])

  const persistDoctor = useCallback((doctor) => {
    setDoctorProfile(doctor || null)
    if (doctor) localStorage.setItem('doctor', JSON.stringify(doctor))
    else localStorage.removeItem('doctor')
  }, [])

  const getDoctorDashboard = useCallback(() =>
    apiRequest('/api/doctor-dashboard/me', { token })
  , [token])

  const updateDoctorProfile = useCallback(async (payload) => {
    const data = await apiRequest('/api/doctor-dashboard/me', { method: 'PATCH', body: payload, token })
    setUser(data.user)
    localStorage.setItem('user', JSON.stringify(data.user))
    persistDoctor(data.doctor)
    return data
  }, [token, persistDoctor])

  const updateDoctorAvailability = useCallback(async (available) => {
    const data = await apiRequest('/api/doctor-dashboard/availability', {
      method: 'PATCH',
      body: { available },
      token
    })
    setDoctorProfile((previous) => {
      const updated = previous ? { ...previous, available: data.available } : previous
      if (updated) localStorage.setItem('doctor', JSON.stringify(updated))
      return updated
    })
    return data
  }, [token])

  const getDoctorAppointments = useCallback(() =>
    apiRequest('/api/doctor-dashboard/appointments', { token })
  , [token])

  const getDoctorStats = useCallback(() =>
    apiRequest('/api/doctor-dashboard/stats', { token })
  , [token])

  const updateDoctorAppointmentStatus = useCallback((id, status) =>
    apiRequest(`/api/doctor-dashboard/appointments/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: { status },
      token
    })
  , [token])

  const getAdminOverview = useCallback(() =>
    apiRequest('/api/admin/overview', { token })
  , [token])

  const getAdminDoctors = useCallback((params = {}) =>
    apiRequest(`/api/admin/doctors${queryString(params)}`, { token })
  , [token])

  const reviewAdminDoctor = useCallback((id, payload) =>
    apiRequest(`/api/admin/doctors/${encodeURIComponent(id)}/verification`, {
      method: 'PATCH',
      body: payload,
      token
    })
  , [token])

  const getAdminUsers = useCallback((params = {}) =>
    apiRequest(`/api/admin/users${queryString(params)}`, { token })
  , [token])

  const setAdminUserActive = useCallback((id, isActive) =>
    apiRequest(`/api/admin/users/${encodeURIComponent(id)}/active`, {
      method: 'PATCH',
      body: { isActive },
      token
    })
  , [token])

  const getAdminAppointments = useCallback((params = {}) =>
    apiRequest(`/api/admin/appointments${queryString(params)}`, { token })
  , [token])

  const getNotifications = useCallback((params = {}) =>
    apiRequest(`/api/notifications${queryString(params)}`, { token })
  , [token])

  const getUnreadCount = useCallback(() =>
    apiRequest('/api/notifications/unread-count', { token })
  , [token])

  const markNotificationRead = useCallback((id) =>
    apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH', token })
  , [token])

  const markAllNotificationsRead = useCallback(() =>
    apiRequest('/api/notifications/read-all', { method: 'PATCH', token })
  , [token])

  const value = useMemo(() => ({
    currencySymbol,
    token,
    user,
    doctorProfile,
    authLoading,
    login,
    register,
    logout,
    updateProfile,
    getDoctors,
    getDoctor,
    getSpecialities,
    getBookedSlots,
    bookAppointment,
    getMyAppointments,
    cancelAppointment,
    getDoctorDashboard,
    updateDoctorProfile,
    updateDoctorAvailability,
    getDoctorAppointments,
    getDoctorStats,
    updateDoctorAppointmentStatus,
    getAdminOverview,
    getAdminDoctors,
    reviewAdminDoctor,
    getAdminUsers,
    setAdminUserActive,
    getAdminAppointments,
    getNotifications,
    getUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    apiRequest
  }), [token, user, doctorProfile, authLoading, login, register, logout, updateProfile, getDoctors, getDoctor, getSpecialities, getBookedSlots, bookAppointment, getMyAppointments, cancelAppointment, getDoctorDashboard, updateDoctorProfile, updateDoctorAvailability, getDoctorAppointments, getDoctorStats, updateDoctorAppointmentStatus, getAdminOverview, getAdminDoctors, reviewAdminDoctor, getAdminUsers, setAdminUserActive, getAdminAppointments, getNotifications, getUnreadCount, markNotificationRead, markAllNotificationsRead])

  return (
    <AppContext.Provider value={value}>
      {props.children}
    </AppContext.Provider>
  )
}

export default AppContextProvider
