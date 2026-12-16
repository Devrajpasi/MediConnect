import { useContext, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { SPECIALITIES } from '../utils/constants'

const emptyForm = {
  name: '',
  email: '',
  password: '',
  speciality: SPECIALITIES[0],
  degree: '',
  experience: '',
  fee: '',
  about: '',
  line1: ''
}

const inputClass = 'w-full rounded border border-zinc-300 p-3 text-sm outline-none transition focus:border-[#5f6FFF]'
const labelClass = 'mb-1 block text-xs font-medium text-zinc-600'

const Field = ({ id, label, type = 'text', placeholder = '', value, onChange, error, children }) => (
  <div className='w-full'>
    <label className={labelClass} htmlFor={id}>{label}</label>
    {children || (
      <input
        id={id}
        className={inputClass}
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(id, event.target.value)}
        aria-invalid={Boolean(error)}
      />
    )}
    {error && <p className='mt-1 text-xs text-red-600' role='alert'>{error}</p>}
  </div>
)

const Login = () => {
  const [mode, setMode] = useState('Sign Up')
  const [role, setRole] = useState('patient')
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const { login, register } = useContext(AppContext)
  const navigate = useNavigate()
  const location = useLocation()

  const changeField = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
    setErrors((previous) => ({ ...previous, [field]: '' }))
    setFormError('')
  }

  const validate = () => {
    const next = {}
    const trimmedEmail = form.email.trim()

    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) next.email = 'Enter a valid email address'
    if (!form.password) next.password = 'Password is required'

    if (mode === 'Sign Up') {
      if (form.name.trim().length < 2) next.name = 'Enter your full name'
      if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(form.password)) {
        next.password = 'Use 8+ characters with an uppercase letter, a lowercase letter and a number'
      }
      if (role === 'doctor') {
        if (!SPECIALITIES.includes(form.speciality)) next.speciality = 'Choose a speciality'
        if (form.degree.trim().length < 2) next.degree = 'Enter your qualification'
        if (!form.experience.trim()) next.experience = 'Enter your experience'
        if (Number(form.fee) <= 0) next.fee = 'Enter a consultation fee greater than zero'
        if (form.about.trim().length < 10) next.about = 'Write at least 10 characters about your practice'
        if (form.line1.trim().length < 3) next.line1 = 'Enter your practice address'
      }
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    setNotice('')
    if (!validate()) return

    setSubmitting(true)
    setFormError('')
    try {
      let data
      if (mode === 'Sign Up') {
        data = await register({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role,
          ...(role === 'doctor' ? {
            speciality: form.speciality,
            degree: form.degree.trim(),
            experience: form.experience.trim(),
            about: form.about.trim(),
            fee: Number(form.fee),
            address: { line1: form.line1.trim(), line2: '' }
          } : {})
        })
      } else {
        data = await login({ email: form.email.trim(), password: form.password })
      }

      if (data.user.role === 'doctor' && data.doctor?.verification?.status !== 'approved') {
        setNotice('Your doctor profile is pending admin verification. You can continue to the home page while it is reviewed.')
      } else {
        const defaultTarget = data.user.role === 'admin'
          ? '/admin-dashboard'
          : data.user.role === 'doctor'
            ? '/doctor-dashboard'
            : '/my-appointments'
        navigate(location.state?.from || defaultTarget, { replace: true })
      }
    } catch (error) {
      const fieldErrors = {}
      ;(error.details || []).forEach(({ field, message }) => {
        fieldErrors[field === 'address' ? 'line1' : field] = message
      })
      setErrors(fieldErrors)
      setFormError(error.message || 'Unable to continue. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const switchMode = () => {
    setMode((previous) => (previous === 'Sign Up' ? 'Login' : 'Sign Up'))
    setErrors({})
    setFormError('')
    setNotice('')
  }

  return (
    <form className='flex min-h-[80vh] items-center py-10' onSubmit={onSubmit} noValidate>
      <div className='m-auto flex w-full max-w-md flex-col gap-4 rounded-xl border bg-white p-6 text-sm text-zinc-600 shadow-lg sm:p-8'>
        <div>
          <h1 className='text-2xl font-semibold text-zinc-800'>
            {mode === 'Sign Up' ? 'Create an account' : 'Welcome back'}
          </h1>
          <p className='mt-1 text-xs text-zinc-500'>
            {mode === 'Sign Up' ? 'Register as a patient or a doctor.' : 'Log in to manage your consultations.'}
          </p>
        </div>

        {mode === 'Sign Up' && (
          <div className='flex gap-2' role='group' aria-label='Account type'>
            {['patient', 'doctor'].map((option) => (
              <button
                type='button'
                key={option}
                onClick={() => { setRole(option); setErrors({}) }}
                className={`flex-1 rounded-full border px-4 py-2 text-xs font-medium capitalize transition ${
                  role === option ? 'border-[#5f6FFF] bg-[#5f6FFF] text-white' : 'border-zinc-300 text-zinc-600'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        )}

        {mode === 'Sign Up' && (
          <Field id='name' label='Full name' placeholder='Your full name' value={form.name} onChange={changeField} error={errors.name} />
        )}

        <Field id='email' label='Email address' type='email' placeholder='you@example.com' value={form.email} onChange={changeField} error={errors.email} />
        <Field id='password' label='Password' type='password' placeholder='At least 8 characters' value={form.password} onChange={changeField} error={errors.password} />

        {mode === 'Sign Up' && role === 'doctor' && (
          <div className='grid gap-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4'>
            <Field id='speciality' label='Speciality' value={form.speciality} onChange={changeField} error={errors.speciality}>
              <select
                id='speciality'
                className={inputClass}
                value={form.speciality}
                onChange={(event) => changeField('speciality', event.target.value)}
              >
                {SPECIALITIES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
            <div className='grid gap-4 sm:grid-cols-2'>
              <Field id='degree' label='Qualification' placeholder='MBBS, MD' value={form.degree} onChange={changeField} error={errors.degree} />
              <Field id='experience' label='Experience' placeholder='5 Years' value={form.experience} onChange={changeField} error={errors.experience} />
            </div>
            <Field id='fee' label='Consultation fee' type='number' placeholder='50' value={form.fee} onChange={changeField} error={errors.fee} />
            <Field id='line1' label='Practice address' placeholder='Street and city' value={form.line1} onChange={changeField} error={errors.line1} />
            <Field id='about' label='About your practice' value={form.about} onChange={changeField} error={errors.about}>
              <textarea
                id='about'
                className={inputClass}
                rows={3}
                value={form.about}
                onChange={(event) => changeField('about', event.target.value)}
              />
            </Field>
          </div>
        )}

        {formError && <p className='rounded bg-red-50 p-3 text-xs text-red-700' role='alert'>{formError}</p>}
        {notice && (
          <div className='rounded bg-blue-50 p-3 text-xs text-blue-700' role='status'>
            <p>{notice}</p>
            <button type='button' onClick={() => navigate('/')} className='mt-2 font-medium underline'>
              Continue to home
            </button>
          </div>
        )}

        <button
          type='submit'
          disabled={submitting}
          className='w-full rounded-md bg-[#5f6FFF] py-3 text-base text-white transition hover:bg-[#4f5fe0] disabled:cursor-not-allowed disabled:opacity-60'
        >
          {submitting ? 'Please wait...' : mode === 'Sign Up' ? 'Create account' : 'Log in'}
        </button>

        <p className='text-center text-xs'>
          {mode === 'Sign Up' ? 'Already have an account?' : 'New to MediConnect?'}{' '}
          <button type='button' onClick={switchMode} className='font-medium text-[#5f6FFF] underline'>
            {mode === 'Sign Up' ? 'Log in here' : 'Create an account'}
          </button>
        </p>
      </div>
    </form>
  )
}

export default Login
