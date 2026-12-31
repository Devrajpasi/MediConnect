import mongoose from 'mongoose'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'
import { publicUser } from '../utils/publicUser.js'
import { safeCreateNotifications } from '../utils/notifications.js'
import { assertValid, validateVerificationReview } from '../utils/validation.js'

const VERIFICATION_STATUSES = ['pending', 'approved', 'rejected']
const APPOINTMENT_STATUSES = ['booked', 'cancelled', 'completed']
const USER_ROLES = ['patient', 'doctor', 'admin']

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const parseLimit = (value) => {
  const limit = Number(value)
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 50
}

const parsePage = (value) => {
  const page = Number(value)
  return Number.isInteger(page) && page > 0 ? page : 1
}

const serializeDoctor = (doctor) => ({
  id: doctor._id,
  userId: doctor.user,
  name: doctor.name,
  email: doctor.email,
  image: doctor.image,
  speciality: doctor.speciality,
  degree: doctor.degree,
  experience: doctor.experience,
  about: doctor.about,
  fee: doctor.fee,
  available: doctor.available,
  address: doctor.address,
  verification: doctor.verification,
  createdAt: doctor.createdAt
})

const serializeAppointment = (appointment) => ({
  id: appointment._id,
  patientName: appointment.patient?.name || 'Patient unavailable',
  patientEmail: appointment.patient?.email || '',
  doctorName: appointment.doctor?.name || 'Doctor unavailable',
  doctorEmail: appointment.doctor?.email || '',
  speciality: appointment.doctor?.speciality || '',
  slotDate: appointment.slotDate,
  slotTime: appointment.slotTime,
  slotStart: appointment.slotStart,
  fee: appointment.fee,
  status: appointment.status,
  createdAt: appointment.createdAt
})

export const getOverview = asyncHandler(async (req, res) => {
  const [
    totalUsers,
    patients,
    doctorsCount,
    admins,
    activeUsers,
    pendingDoctors,
    approvedDoctors,
    rejectedDoctors,
    availableDoctors,
    totalAppointments,
    bookedAppointments,
    completedAppointments,
    cancelledAppointments,
    revenue
  ] = await Promise.all([
    userModel.countDocuments({}),
    userModel.countDocuments({ role: 'patient' }),
    userModel.countDocuments({ role: 'doctor' }),
    userModel.countDocuments({ role: 'admin' }),
    userModel.countDocuments({ isActive: true }),
    doctorModel.countDocuments({ 'verification.status': 'pending' }),
    doctorModel.countDocuments({ 'verification.status': 'approved' }),
    doctorModel.countDocuments({ 'verification.status': 'rejected' }),
    doctorModel.countDocuments({ 'verification.status': 'approved', available: true }),
    appointmentModel.countDocuments({}),
    appointmentModel.countDocuments({ status: 'booked' }),
    appointmentModel.countDocuments({ status: 'completed' }),
    appointmentModel.countDocuments({ status: 'cancelled' }),
    appointmentModel.aggregate([
      { $match: { status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$fee' } } }
    ])
  ])

  res.json({
    success: true,
    stats: {
      users: {
        total: totalUsers,
        patients,
        doctors: doctorsCount,
        admins,
        active: activeUsers
      },
      doctors: {
        total: pendingDoctors + approvedDoctors + rejectedDoctors,
        pending: pendingDoctors,
        approved: approvedDoctors,
        rejected: rejectedDoctors,
        available: availableDoctors
      },
      appointments: {
        total: totalAppointments,
        booked: bookedAppointments,
        completed: completedAppointments,
        cancelled: cancelledAppointments
      },
      revenue: revenue[0]?.total || 0
    }
  })
})

export const listDoctors = asyncHandler(async (req, res) => {
  const filter = {}

  if (req.query.status) {
    if (!VERIFICATION_STATUSES.includes(req.query.status)) {
      throw new AppError(400, 'Unsupported verification status')
    }
    filter['verification.status'] = req.query.status
  }

  if (req.query.search) {
    const pattern = new RegExp(escapeRegex(String(req.query.search).trim()), 'i')
    filter.$or = [{ name: pattern }, { email: pattern }, { speciality: pattern }]
  }

  const page = parsePage(req.query.page)
  const limit = parseLimit(req.query.limit)
  const skip = (page - 1) * limit

  const [doctors, total] = await Promise.all([
    doctorModel
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    doctorModel.countDocuments(filter)
  ])

  const counts = await Promise.all(
    VERIFICATION_STATUSES.map((status) => doctorModel.countDocuments({ 'verification.status': status }))
  )

  res.json({
    success: true,
    count: doctors.length,
    total,
    page,
    pages: Math.ceil(total / limit),
    counts: {
      all: counts.reduce((sum, value) => sum + value, 0),
      pending: counts[0],
      approved: counts[1],
      rejected: counts[2]
    },
    doctors: doctors.map(serializeDoctor)
  })
})

export const reviewDoctor = asyncHandler(async (req, res) => {
  assertValid(validateVerificationReview(req.body))

  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError(400, 'Invalid doctor identifier')
  }

  const doctor = await doctorModel.findById(req.params.id)
  if (!doctor) throw new AppError(404, 'Doctor profile not found')

  const { status } = req.body
  doctor.set({
    'verification.status': status,
    'verification.reviewedBy': req.user._id,
    'verification.reviewedAt': new Date(),
    'verification.notes': String(req.body.notes || '').trim(),
    available: status === 'approved'
  })
  await doctor.save()

  const note = String(req.body.notes || '').trim()
  await safeCreateNotifications(doctor.user, {
    type: status === 'approved' ? 'doctor_approved' : 'doctor_rejected',
    title: status === 'approved' ? 'Doctor profile approved' : 'Doctor application update',
    message: status === 'approved'
      ? 'Your profile is verified and you can now accept appointments.'
      : `Your application was not approved.${note ? ` Review note: ${note}` : ''}`,
    data: { doctorId: doctor._id, status, notes: note },
    href: '/doctor-dashboard'
  })

  res.json({
    success: true,
    message: status === 'approved'
      ? 'Doctor approved and activated successfully'
      : 'Doctor application rejected',
    doctor: serializeDoctor(doctor)
  })
})

export const listUsers = asyncHandler(async (req, res) => {
  const filter = {}

  if (req.query.role) {
    if (!USER_ROLES.includes(req.query.role)) {
      throw new AppError(400, 'Unsupported user role')
    }
    filter.role = req.query.role
  }

  if (req.query.search) {
    const pattern = new RegExp(escapeRegex(String(req.query.search).trim()), 'i')
    filter.$or = [{ name: pattern }, { email: pattern }]
  }

  const page = parsePage(req.query.page)
  const limit = parseLimit(req.query.limit)
  const [users, total] = await Promise.all([
    userModel
      .find(filter)
      .select('name email role isActive image phone createdAt')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    userModel.countDocuments(filter)
  ])

  res.json({
    success: true,
    count: users.length,
    total,
    page,
    pages: Math.ceil(total / limit),
    users: users.map((user) => ({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      image: user.image,
      isActive: user.isActive,
      createdAt: user.createdAt
    }))
  })
})

export const setUserActive = asyncHandler(async (req, res) => {
  if (typeof req.body.isActive !== 'boolean') {
    throw new AppError(400, 'Account status must be true or false', [
      { field: 'isActive', message: 'Choose whether this account is active' }
    ])
  }
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError(400, 'Invalid user identifier')
  }
  if (String(req.params.id) === String(req.user._id)) {
    throw new AppError(400, 'You cannot change your own account status')
  }

  const user = await userModel.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: req.body.isActive } },
    { returnDocument: 'after', runValidators: true }
  )
  if (!user) throw new AppError(404, 'User not found')

  res.json({
    success: true,
    message: req.body.isActive ? 'Account reactivated' : 'Account deactivated',
    user: publicUser(user)
  })
})

export const listAppointments = asyncHandler(async (req, res) => {
  const filter = {}

  if (req.query.status) {
    if (!APPOINTMENT_STATUSES.includes(req.query.status)) {
      throw new AppError(400, 'Unsupported appointment status')
    }
    filter.status = req.query.status
  }

  const page = parsePage(req.query.page)
  const limit = parseLimit(req.query.limit)
  const [appointments, total] = await Promise.all([
    appointmentModel
      .find(filter)
      .populate({ path: 'patient', select: 'name email' })
      .populate({ path: 'doctor', select: 'name email speciality' })
      .sort({ slotStart: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    appointmentModel.countDocuments(filter)
  ])

  res.json({
    success: true,
    count: appointments.length,
    total,
    page,
    pages: Math.ceil(total / limit),
    appointments: appointments.map(serializeAppointment)
  })
})
