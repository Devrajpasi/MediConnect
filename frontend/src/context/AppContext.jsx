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
    apiRequest
  }), [token, user, doctorProfile, authLoading, login, register, logout, updateProfile, getDoctors, getDoctor, getSpecialities, getBookedSlots, bookAppointment, getMyAppointments, cancelAppointment])

  return (
    <AppContext.Provider value={value}>
      {props.children}
    </AppContext.Provider>
  )
}

export default AppContextProvider
