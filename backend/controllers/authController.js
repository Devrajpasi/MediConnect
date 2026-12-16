import bcrypt from 'bcrypt'
import userModel from '../models/userModel.js'
import doctorModel from '../models/doctorModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'
import { signToken } from '../utils/jwt.js'
import { publicUser } from '../utils/publicUser.js'
import { safeNotifyRole } from '../utils/notifications.js'
import { assertValid, normalizeEmail, validateLogin, validateRegistration } from '../utils/validation.js'

const parseAddress = (value) => {
  if (!value) return {}
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return {}
  }
}

const doctorSummary = (userId) =>
  doctorModel.findOne({ user: userId }).select('_id speciality available fee verification').lean()

export const register = asyncHandler(async (req, res) => {
  const payload = {
    ...req.body,
    role: req.body.role || 'patient',
    address: parseAddress(req.body.address)
  }

  assertValid(validateRegistration(payload))

  const email = normalizeEmail(payload.email)
  if (await userModel.exists({ email })) {
    throw new AppError(409, 'An account with this email already exists')
  }
  if (await doctorModel.exists({ email })) {
    throw new AppError(409, 'A doctor profile already uses this email. Please contact support.')
  }

  const hashedPassword = await bcrypt.hash(String(payload.password), 12)
  const user = await userModel.create({
    name: String(payload.name).trim(),
    email,
    password: hashedPassword,
    role: payload.role,
    phone: payload.phone || undefined,
    gender: payload.gender || undefined,
    dob: payload.dob || undefined,
    address: payload.role === 'patient' ? payload.address : {}
  })

  let profile = null
  try {
    if (payload.role === 'doctor') {
      profile = await doctorModel.create({
        user: user._id,
        name: user.name,
        email: user.email,
        speciality: payload.speciality,
        degree: String(payload.degree).trim(),
        experience: String(payload.experience).trim(),
        about: String(payload.about).trim(),
        fee: Number(payload.fee),
        address: payload.address,
        available: false,
        verification: { status: 'pending' }
      })
    }
  } catch (error) {
    await userModel.deleteOne({ _id: user._id })
    throw error
  }

  if (profile) {
    await safeNotifyRole('admin', {
      type: 'doctor_application',
      title: 'New doctor application',
      message: `${user.name} applied for verification (${profile.speciality}).`,
      data: { doctorId: profile._id, userId: user._id },
      href: '/admin-dashboard'
    })
  }

  res.status(201).json({
    success: true,
    message: payload.role === 'doctor'
      ? 'Doctor account created. An admin will review your credentials before activation.'
      : 'Account created successfully',
    token: signToken(user),
    user: publicUser(user),
    ...(profile ? { doctor: { id: profile._id, verification: profile.verification } } : {})
  })
})

export const login = asyncHandler(async (req, res) => {
  assertValid(validateLogin(req.body), 'Please enter a valid email and password')

  const user = await userModel
    .findOne({ email: normalizeEmail(req.body.email) })
    .select('+password')

  const passwordMatches = user
    ? await bcrypt.compare(String(req.body.password || ''), user.password)
    : false

  if (!user || !user.isActive || !passwordMatches) {
    throw new AppError(401, 'Invalid email or password')
  }

  const response = {
    success: true,
    message: 'Logged in successfully',
    token: signToken(user),
    user: publicUser(user)
  }

  if (user.role === 'doctor') {
    response.doctor = await doctorSummary(user._id)
  }

  res.json(response)
})

export const getMe = asyncHandler(async (req, res) => {
  const response = { success: true, user: publicUser(req.user) }
  if (req.user.role === 'doctor') {
    response.doctor = await doctorSummary(req.user._id)
  }
  res.json(response)
})

export const logout = asyncHandler(async (req, res) => {
  // JWTs are stateless: the client discards the token. The endpoint exists so
  // the server can audit/logout consistently and future token revocation can
  // be added without changing the frontend contract.
  res.json({ success: true, message: 'Logged out successfully' })
})
