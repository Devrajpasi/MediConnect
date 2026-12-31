import React, { useContext, useEffect, useState } from 'react'
import { assets } from '../assets/assets'
import { AppContext } from '../context/AppContext'
import { LabReportsPanel } from '../ai/LabReportsPanel'

const EMPTY_ADDRESS = { line1: '', line2: '', city: '', state: '', pincode: '' }

const toForm = (user) => ({
  name: user?.name || '',
  phone: user?.phone || '',
  gender: user?.gender || 'Not Selected',
  dob: user?.dob && user.dob !== 'Not Selected' ? String(user.dob).slice(0, 10) : '',
  address: { ...EMPTY_ADDRESS, ...(user?.address || {}) }
})

const validateForm = (form) => {
  const errors = []

  if (form.name.trim().length < 2 || form.name.trim().length > 100) {
    errors.push('Name must be between 2 and 100 characters.')
  }

  if (form.phone.trim() && !/^[+]?[\d\s()-]{7,20}$/.test(form.phone.trim())) {
    errors.push('Enter a valid phone number.')
  }

  if (!['Not Selected', 'Male', 'Female', 'Other'].includes(form.gender)) {
    errors.push('Choose a valid gender.')
  }

  if (form.dob && !/^\d{4}-\d{2}-\d{2}$/.test(form.dob)) {
    errors.push('Enter a valid date of birth.')
  }

  Object.entries(form.address).forEach(([field, value]) => {
    if (String(value ?? '').length > 200) {
      errors.push(`${field} must be under 200 characters.`)
    }
  })

  return errors
}

const MyProfile = () => {
  const { user, updateProfile } = useContext(AppContext)
  const [form, setForm] = useState(() => toForm(user))
  const [isEdit, setIsEdit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    setForm(toForm(user))
  }, [user])

  if (!user) return null

  const setField = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  const setAddressField = (field, value) => {
    setForm((previous) => ({
      ...previous,
      address: { ...previous.address, [field]: value }
    }))
  }

  const handleSave = async () => {
    const validationErrors = validateForm(form)
    if (validationErrors.length) {
      setError(validationErrors.join(' '))
      setMessage('')
      return
    }

    setSaving(true)
    setError('')
    setMessage('')

    try {
      await updateProfile({
        name: form.name.trim(),
        phone: form.phone.trim(),
        gender: form.gender,
        dob: form.dob || 'Not Selected',
        address: form.address
      })
      setMessage('Profile updated successfully.')
      setIsEdit(false)
    } catch (saveError) {
      const details = saveError.details?.map((item) => item.message).join(' ')
      setError([saveError.message, details].filter(Boolean).join(' '))
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setForm(toForm(user))
    setIsEdit(false)
    setError('')
    setMessage('')
  }

  return (
    <div className='mx-auto max-w-2xl pb-10'>
      <div className='flex flex-col gap-6 rounded-xl border border-gray-100 bg-white p-6 shadow-sm sm:flex-row sm:items-start'>
        <img
          className='h-36 w-36 shrink-0 rounded-lg bg-blue-50 object-cover'
          src={user.image || assets.profile_pic}
          alt={user.name}
        />

        <div className='flex-1'>
          {isEdit ? (
            <input
              className='w-full rounded border border-gray-300 px-3 py-2 text-2xl font-medium outline-none focus:border-[#5f6FFF]'
              type='text'
              value={form.name}
              onChange={(event) => setField('name', event.target.value)}
              aria-label='Full name'
            />
          ) : (
            <h1 className='text-2xl font-medium text-neutral-800'>{user.name}</h1>
          )}
          <p className='mt-1 text-sm text-gray-500'>{user.email}</p>
          <p className='mt-1 text-xs font-medium uppercase tracking-wide text-[#5f6FFF]'>
            {user.role}
          </p>
        </div>
      </div>

      {message && (
        <p className='mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700' role='status'>
          {message}
        </p>
      )}
      {error && (
        <p className='mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700' role='alert'>
          {error}
        </p>
      )}

      <section className='mt-6 rounded-xl border border-gray-100 bg-white p-6'>
        <h2 className='text-sm font-medium uppercase tracking-wide text-neutral-500'>
          Contact information
        </h2>

        <div className='mt-4 grid gap-4 sm:grid-cols-2'>
          <div>
            <p className='text-sm font-medium text-neutral-700'>Phone</p>
            {isEdit ? (
              <input
                className='mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#5f6FFF]'
                type='tel'
                value={form.phone}
                onChange={(event) => setField('phone', event.target.value)}
                placeholder='+1 555 123 4567'
              />
            ) : (
              <p className='mt-1 text-sm text-blue-500'>{user.phone || 'Not provided'}</p>
            )}
          </div>

          <div>
            <p className='text-sm font-medium text-neutral-700'>Email</p>
            <p className='mt-1 text-sm text-blue-500'>{user.email}</p>
            <p className='mt-1 text-xs text-gray-400'>Email cannot be changed here.</p>
          </div>
        </div>

        <div className='mt-6'>
          <p className='text-sm font-medium text-neutral-700'>Address</p>
          {isEdit ? (
            <div className='mt-2 grid gap-3 sm:grid-cols-2'>
              {Object.entries(form.address).map(([field, value]) => (
                <input
                  key={field}
                  className='w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#5f6FFF]'
                  type='text'
                  value={value ?? ''}
                  onChange={(event) => setAddressField(field, event.target.value)}
                  placeholder={field}
                  aria-label={`Address ${field}`}
                />
              ))}
            </div>
          ) : (
            <p className='mt-2 text-sm text-gray-600'>
              {[user.address?.line1, user.address?.line2, user.address?.city, user.address?.state, user.address?.pincode]
                .filter(Boolean)
                .join(', ') || 'Not provided'}
            </p>
          )}
        </div>
      </section>

      <section className='mt-6 rounded-xl border border-gray-100 bg-white p-6'>
        <h2 className='text-sm font-medium uppercase tracking-wide text-neutral-500'>
          Basic information
        </h2>

        <div className='mt-4 grid gap-4 sm:grid-cols-2'>
          <div>
            <p className='text-sm font-medium text-neutral-700'>Gender</p>
            {isEdit ? (
              <select
                className='mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#5f6FFF]'
                value={form.gender}
                onChange={(event) => setField('gender', event.target.value)}
              >
                <option value='Not Selected'>Not Selected</option>
                <option value='Male'>Male</option>
                <option value='Female'>Female</option>
                <option value='Other'>Other</option>
              </select>
            ) : (
              <p className='mt-1 text-sm text-gray-600'>{user.gender || 'Not Selected'}</p>
            )}
          </div>

          <div>
            <p className='text-sm font-medium text-neutral-700'>Date of birth</p>
            {isEdit ? (
              <input
                className='mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#5f6FFF]'
                type='date'
                value={form.dob}
                onChange={(event) => setField('dob', event.target.value)}
              />
            ) : (
              <p className='mt-1 text-sm text-gray-600'>
                {user.dob && user.dob !== 'Not Selected' ? user.dob : 'Not provided'}
              </p>
            )}
          </div>
        </div>
      </section>

      <LabReportsPanel />

      <div className='mt-8 flex flex-wrap gap-3'>
        {isEdit ? (
          <>
            <button
              type='button'
              onClick={handleSave}
              disabled={saving}
              className='rounded-full bg-[#5f6FFF] px-8 py-2 text-sm text-white transition-colors hover:bg-[#4f5fe0] disabled:cursor-not-allowed disabled:opacity-60'
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
            <button
              type='button'
              onClick={handleCancel}
              disabled={saving}
              className='rounded-full border border-gray-300 px-8 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-60'
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type='button'
            onClick={() => setIsEdit(true)}
            className='rounded-full border border-[#5f6FFF] px-8 py-2 text-sm text-[#5f6FFF] transition-colors hover:bg-[#5f6FFF] hover:text-white'
          >
            Edit profile
          </button>
        )}
      </div>
    </div>
  )
}

export default MyProfile
