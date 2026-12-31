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
  const { user, updateProfile, uploadImage } = useContext(AppContext)
  const [form, setForm] = useState(() => toForm(user))
  const [isEdit, setIsEdit] = useState(false)
  const [saving, setSaving] = useState(false)
  const [imageSaving, setImageSaving] = useState(false)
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

  const handleImageChange = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setImageSaving(true)
    setError('')
    setMessage('')

    try {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
        throw new Error('Choose a JPEG, PNG, WebP or GIF image.')
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Choose an image smaller than 5 MB.')
      }

      const image = await uploadImage(file)
      await updateProfile({ image })
      setMessage('Profile photo updated.')
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload this photo.')
    } finally {
      event.target.value = ''
      setImageSaving(false)
    }
  }

  return (
    <div className='mx-auto max-w-3xl py-6 sm:py-8'>
      <div className='surface-card flex flex-col gap-6 p-6 sm:flex-row sm:items-center'>
        <div className='flex shrink-0 flex-col items-center gap-2'>
          <img
            className='h-28 w-28 rounded-2xl bg-indigo-50/70 object-cover'
            src={user.image || assets.profile_pic}
            alt={user.name}
          />
          <label
            htmlFor='profile-image'
            className='cursor-pointer text-xs font-semibold text-brand hover:underline'
          >
            {imageSaving ? 'Uploading...' : 'Change photo'}
          </label>
          <input
            id='profile-image'
            className='sr-only'
            type='file'
            accept='image/jpeg,image/png,image/webp,image/gif'
            onChange={handleImageChange}
            disabled={imageSaving}
          />
        </div>

        <div className='flex-1'>
          {isEdit ? (
            <input
              className='input-field font-display text-xl font-semibold'
              type='text'
              value={form.name}
              onChange={(event) => setField('name', event.target.value)}
              aria-label='Full name'
            />
          ) : (
            <h1 className='font-display text-2xl font-semibold tracking-tight text-slate-900'>{user.name}</h1>
          )}
          <p className='mt-1 text-sm text-slate-500'>{user.email}</p>
          <span className='mt-2 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-brand'>
            {user.role}
          </span>
        </div>
      </div>

      {message && (
        <p className='mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700' role='status'>
          {message}
        </p>
      )}
      {error && (
        <p className='mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700' role='alert'>
          {error}
        </p>
      )}

      <section className='surface-card mt-6 p-6'>
        <h2 className='text-xs font-semibold uppercase tracking-wider text-slate-400'>
          Contact information
        </h2>

        <div className='mt-4 grid gap-4 sm:grid-cols-2'>
          <div>
            <p className='text-xs font-medium text-slate-500'>Phone</p>
            {isEdit ? (
              <input
                className='input-field mt-1.5'
                type='tel'
                value={form.phone}
                onChange={(event) => setField('phone', event.target.value)}
                placeholder='+1 555 123 4567'
              />
            ) : (
              <p className='mt-1 text-sm font-medium text-slate-900'>{user.phone || 'Not provided'}</p>
            )}
          </div>

          <div>
            <p className='text-xs font-medium text-slate-500'>Email</p>
            <p className='mt-1 text-sm font-medium text-slate-900'>{user.email}</p>
            <p className='mt-0.5 text-xs text-slate-400'>Email cannot be changed here.</p>
          </div>
        </div>

        <div className='mt-6 border-t border-slate-100 pt-5'>
          <p className='text-xs font-medium text-slate-500'>Address</p>
          {isEdit ? (
            <div className='mt-2 grid gap-3 sm:grid-cols-2'>
              {Object.entries(form.address).map(([field, value]) => (
                <input
                  key={field}
                  className='input-field'
                  type='text'
                  value={value ?? ''}
                  onChange={(event) => setAddressField(field, event.target.value)}
                  placeholder={field}
                  aria-label={`Address ${field}`}
                />
              ))}
            </div>
          ) : (
            <p className='mt-1.5 text-sm text-slate-700'>
              {[user.address?.line1, user.address?.line2, user.address?.city, user.address?.state, user.address?.pincode]
                .filter(Boolean)
                .join(', ') || 'Not provided'}
            </p>
          )}
        </div>
      </section>

      <section className='surface-card mt-6 p-6'>
        <h2 className='text-xs font-semibold uppercase tracking-wider text-slate-400'>
          Basic information
        </h2>

        <div className='mt-4 grid gap-4 sm:grid-cols-2'>
          <div>
            <p className='text-xs font-medium text-slate-500'>Gender</p>
            {isEdit ? (
              <select
                className='input-field mt-1.5'
                value={form.gender}
                onChange={(event) => setField('gender', event.target.value)}
              >
                <option value='Not Selected'>Not Selected</option>
                <option value='Male'>Male</option>
                <option value='Female'>Female</option>
                <option value='Other'>Other</option>
              </select>
            ) : (
              <p className='mt-1 text-sm font-medium text-slate-900'>{user.gender || 'Not Selected'}</p>
            )}
          </div>

          <div>
            <p className='text-xs font-medium text-slate-500'>Date of birth</p>
            {isEdit ? (
              <input
                className='input-field mt-1.5'
                type='date'
                value={form.dob}
                onChange={(event) => setField('dob', event.target.value)}
              />
            ) : (
              <p className='mt-1 text-sm font-medium text-slate-900'>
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
              className='btn-primary rounded-full px-8 py-2.5'
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
            <button
              type='button'
              onClick={handleCancel}
              disabled={saving}
              className='btn-secondary rounded-full px-8 py-2.5'
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type='button'
            onClick={() => setIsEdit(true)}
            className='btn-secondary rounded-full border-indigo-200 px-8 py-2.5 text-brand hover:border-brand hover:bg-indigo-50/50 hover:text-brand'
          >
            Edit profile
          </button>
        )}
      </div>
    </div>
  )
}

export default MyProfile
