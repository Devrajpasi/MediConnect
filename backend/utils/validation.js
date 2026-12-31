import validator from 'validator'
import { AppError } from './AppError.js'

export const SPECIALITIES = [
  'General physician',
  'Gynecologist',
  'Dermatologist',
  'Pediatricians',
  'Neurologist',
  'Gastroenterologist'
]

export const normalizeEmail = (value) => String(value || '').trim().toLowerCase()

const hasText = (value, min, max) => {
  const text = String(value ?? '').trim()
  return text.length >= min && text.length <= max
}

const isImageUrl = (value) => (
  typeof value === 'string' &&
  value.length <= 2048 &&
  validator.isURL(value.trim(), { protocols: ['https'], require_protocol: true })
)

export const assertValid = (errors, message = 'Please check the highlighted fields') => {
  if (errors.length) {
    throw new AppError(400, message, errors)
  }
}

export const validateRegistration = (payload = {}) => {
  const errors = []
  const { name, email, password, role = 'patient' } = payload

  if (!hasText(name, 2, 100)) errors.push({ field: 'name', message: 'Name must be 2-100 characters' })
  if (!validator.isEmail(normalizeEmail(email))) errors.push({ field: 'email', message: 'Enter a valid email address' })
  if (!validator.isStrongPassword(String(password || ''), {
    minLength: 8,
    minLowercase: 1,
    minUppercase: 1,
    minNumbers: 1,
    minSymbols: 0
  })) {
    errors.push({ field: 'password', message: 'Password must be 8+ characters with uppercase, lowercase and a number' })
  }
  if (!['patient', 'doctor'].includes(role)) errors.push({ field: 'role', message: 'Unsupported account type' })

  if (role === 'doctor') {
    const { speciality, degree, experience, about, fee, address } = payload
    if (!SPECIALITIES.includes(speciality)) {
      errors.push({ field: 'speciality', message: 'Choose a valid speciality' })
    }
    if (!hasText(degree, 2, 100)) errors.push({ field: 'degree', message: 'Enter your highest qualification' })
    if (!hasText(experience, 1, 50)) errors.push({ field: 'experience', message: 'Enter your experience' })
    if (!hasText(about, 10, 1000)) errors.push({ field: 'about', message: 'Add a short professional bio (10-1000 characters)' })
    const feeNumber = Number(fee)
    if (!Number.isFinite(feeNumber) || feeNumber <= 0) errors.push({ field: 'fee', message: 'Consultation fee must be greater than zero' })
    if (!hasText(address?.line1, 3, 200)) errors.push({ field: 'address', message: 'Enter your practice address' })
  }

  return errors
}

export const validateLogin = (payload = {}) => {
  const errors = []
  if (!validator.isEmail(normalizeEmail(payload.email))) errors.push({ field: 'email', message: 'Enter a valid email address' })
  if (!String(payload.password || '')) errors.push({ field: 'password', message: 'Password is required' })
  return errors
}

export const validateVerificationReview = (payload = {}) => {
  const errors = []

  if (!['approved', 'rejected'].includes(payload.status)) {
    errors.push({ field: 'status', message: 'Choose approved or rejected' })
  }
  if (payload.notes !== undefined && String(payload.notes).length > 500) {
    errors.push({ field: 'notes', message: 'Review notes must be under 500 characters' })
  }

  return errors
}

export const validateDoctorProfileUpdate = (payload = {}) => {
  const errors = []

  if (payload.name !== undefined && !hasText(payload.name, 2, 100)) {
    errors.push({ field: 'name', message: 'Name must be 2-100 characters' })
  }
  if (payload.speciality !== undefined && !SPECIALITIES.includes(payload.speciality)) {
    errors.push({ field: 'speciality', message: 'Choose a valid speciality' })
  }
  if (payload.degree !== undefined && !hasText(payload.degree, 2, 100)) {
    errors.push({ field: 'degree', message: 'Enter your qualification' })
  }
  if (payload.experience !== undefined && !hasText(payload.experience, 1, 50)) {
    errors.push({ field: 'experience', message: 'Enter your experience' })
  }
  if (payload.about !== undefined && !hasText(payload.about, 10, 1000)) {
    errors.push({ field: 'about', message: 'Bio must be 10-1000 characters' })
  }
  if (payload.fee !== undefined) {
    const fee = Number(payload.fee)
    if (!Number.isFinite(fee) || fee <= 0) {
      errors.push({ field: 'fee', message: 'Consultation fee must be greater than zero' })
    }
  }
  if (payload.address !== undefined) {
    if (!payload.address || typeof payload.address !== 'object' || Array.isArray(payload.address)) {
      errors.push({ field: 'address', message: 'Address must be an object' })
    } else if (!hasText(payload.address.line1, 3, 200)) {
      errors.push({ field: 'address', message: 'Enter a valid practice address' })
    } else {
      Object.entries(payload.address).forEach(([field, value]) => {
        if (String(value ?? '').length > 200) {
          errors.push({ field: `address.${field}`, message: 'Address fields must be under 200 characters' })
        }
      })
    }
  }

  if (payload.image !== undefined && !isImageUrl(payload.image)) {
    errors.push({ field: 'image', message: 'Enter a valid image URL' })
  }

  return errors
}

export const validateBooking = (payload = {}) => {
  const errors = []

  if (!/^[a-f\d]{24}$/i.test(String(payload.doctorId || ''))) {
    errors.push({ field: 'doctorId', message: 'Select a valid doctor' })
  }

  if (!payload.slotStart || !validator.isISO8601(String(payload.slotStart), { strict: true })) {
    errors.push({ field: 'slotStart', message: 'Select a valid appointment time' })
  } else {
    const start = new Date(payload.slotStart)
    const now = new Date()
    const latest = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

    if (Number.isNaN(start.getTime()) || start <= now) {
      errors.push({ field: 'slotStart', message: 'Appointment time must be in the future' })
    } else if (start > latest) {
      errors.push({ field: 'slotStart', message: 'Appointments can be booked up to 30 days ahead' })
    } else if (start.getUTCSeconds() !== 0 || start.getUTCMilliseconds() !== 0) {
      errors.push({ field: 'slotStart', message: 'Slots must start on a whole minute' })
    }
  }

  const slotTime = String(payload.slotTime ?? '').trim()
  if (!/^(0?[1-9]|1[0-2]):[0-5]\d\s?(AM|PM)$/i.test(slotTime)) {
    errors.push({ field: 'slotTime', message: 'Use a valid 12-hour time label like 10:30 AM' })
  }

  if (payload.slotDate !== undefined && payload.slotDate !== null && String(payload.slotDate).trim() !== '') {
    const slotDate = String(payload.slotDate).trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(slotDate) || !validator.isISO8601(slotDate, { strict: true })) {
      errors.push({ field: 'slotDate', message: 'Enter a valid appointment date (YYYY-MM-DD)' })
    }
  }

  if (payload.notes !== undefined && String(payload.notes).length > 500) {
    errors.push({ field: 'notes', message: 'Notes must be under 500 characters' })
  }

  return errors
}

export const validateProfileUpdate = (payload = {}) => {
  const errors = []

  if (payload.name !== undefined && !hasText(payload.name, 2, 100)) {
    errors.push({ field: 'name', message: 'Name must be 2-100 characters' })
  }

  if (payload.phone !== undefined && String(payload.phone).trim()) {
    if (!/^[+]?[\d\s()-]{7,20}$/.test(String(payload.phone).trim())) {
      errors.push({ field: 'phone', message: 'Enter a valid phone number' })
    }
  }

  if (payload.gender !== undefined && !['Not Selected', 'Male', 'Female', 'Other'].includes(payload.gender)) {
    errors.push({ field: 'gender', message: 'Choose a valid gender' })
  }

  if (payload.dob !== undefined && payload.dob !== 'Not Selected' && payload.dob !== '') {
    if (!validator.isISO8601(String(payload.dob))) {
      errors.push({ field: 'dob', message: 'Enter a valid date of birth' })
    }
  }

  if (payload.address !== undefined) {
    if (!payload.address || typeof payload.address !== 'object' || Array.isArray(payload.address)) {
      errors.push({ field: 'address', message: 'Address must be an object' })
    } else {
      Object.entries(payload.address).forEach(([field, value]) => {
        if (!['line1', 'line2', 'city', 'state', 'pincode'].includes(field)) return
        if (String(value ?? '').length > 200) {
          errors.push({ field: `address.${field}`, message: 'Address fields must be under 200 characters' })
        }
      })
    }
  }

  if (payload.image !== undefined && !isImageUrl(payload.image)) {
    errors.push({ field: 'image', message: 'Enter a valid image URL' })
  }

  return errors
}
