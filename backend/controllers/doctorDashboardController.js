import mongoose from 'mongoose'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'
import { publicUser } from '../utils/publicUser.js'
import { safeCreateNotifications } from '../utils/notifications.js'
import { assertValid, validateDoctorProfileUpdate } from '../utils/validation.js'

const PATIENT_FIELDS = 'name image phone'

const serializeProfile = (doctor, user) => ({
  id: doctor._id,
  name: doctor.name,
  email: user.email,
  image: doctor.image,
  speciality: doctor.speciality,
  degree: doctor.degree,
  experience: doctor.experience,
  about: doctor.about,
  fee: doctor.fee,
  available: doctor.available,
  address: doctor.address,
  verification: doctor.verification
})

const serializeAppointment = (appointment) => ({
  id: appointment._id,
  patientId: appointment.patient?._id || appointment.patient,
  patientName: appointment.patient?.name || 'Patient',
  patientImage: appointment.patient?.image || '',
  patientPhone: appointment.patient?.phone || '',
  slotDate: appointment.slotDate,
  slotTime: appointment.slotTime,
  slotStart: appointment.slotStart,
  fee: appointment.fee,
  status: appointment.status,
  notes: appointment.notes || '',
  createdAt: appointment.createdAt
})

export const getDashboard = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    doctor: serializeProfile(req.doctorProfile, req.user),
    user: publicUser(req.user)
  })
})

const normalizeText = (value) => String(value ?? '').trim()
const normalizeAddress = (address = {}) => ({
  line1: normalizeText(address.line1),
  line2: normalizeText(address.line2),
  city: normalizeText(address.city),
  state: normalizeText(address.state),
  pincode: normalizeText(address.pincode)
})
const addressesEqual = (a = {}, b = {}) => {
  const left = normalizeAddress(a)
  const right = normalizeAddress(b)
  return Object.keys(left).every((key) => left[key] === right[key])
}

export const updateDashboardProfile = asyncHandler(async (req, res) => {
  assertValid(validateDoctorProfileUpdate(req.body))

  const updates = {}
  const fields = ['name', 'speciality', 'degree', 'experience', 'about', 'fee', 'address', 'image']
  fields.forEach((field) => {
    if (req.body[field] !== undefined) updates[field] = req.body[field]
  })

  if (updates.name) updates.name = normalizeText(updates.name)
  if (updates.degree) updates.degree = normalizeText(updates.degree)
  if (updates.experience) updates.experience = normalizeText(updates.experience)
  if (updates.about) updates.about = normalizeText(updates.about)
  if (updates.fee !== undefined) updates.fee = Number(updates.fee)
  if (updates.address !== undefined) updates.address = normalizeAddress(updates.address)
  if (updates.image !== undefined) updates.image = normalizeText(updates.image)

  const current = req.doctorProfile
  const criticalChanged = (
    (updates.name !== undefined && updates.name !== normalizeText(current.name)) ||
    (updates.speciality !== undefined && updates.speciality !== current.speciality) ||
    (updates.degree !== undefined && updates.degree !== normalizeText(current.degree)) ||
    (updates.experience !== undefined && updates.experience !== normalizeText(current.experience)) ||
    (updates.about !== undefined && updates.about !== normalizeText(current.about)) ||
    (updates.fee !== undefined && Number(updates.fee) !== Number(current.fee)) ||
    (updates.address !== undefined && !addressesEqual(updates.address, current.address || {}))
  )

  const requiresReverification = criticalChanged && current.verification?.status === 'approved'
  const updateDoc = { $set: updates }

  if (requiresReverification) {
    updates.available = false
    updates['verification.status'] = 'pending'
    updates['verification.notes'] = 'Profile changes require re-verification.'
    updateDoc.$unset = { 'verification.reviewedBy': '', 'verification.reviewedAt': '' }
  }

  const doctor = await doctorModel
    .findByIdAndUpdate(req.doctorProfile._id, updateDoc, { returnDocument: 'after', runValidators: true })

  if (!doctor) throw new AppError(404, 'Doctor profile not found')

  const userUpdates = {}
  if (updates.name) userUpdates.name = updates.name
  if (updates.image) userUpdates.image = updates.image

  if (Object.keys(userUpdates).length) {
    await userModel.findByIdAndUpdate(req.user._id, { $set: userUpdates })
  }

  const user = await userModel.findById(req.user._id)

  res.json({
    success: true,
    message: requiresReverification
      ? 'Profile updated and submitted for re-verification'
      : 'Profile updated successfully',
    doctor: serializeProfile(doctor, user),
    user: publicUser(user)
  })
})

export const updateAvailability = asyncHandler(async (req, res) => {
  if (typeof req.body.available !== 'boolean') {
    throw new AppError(400, 'Availability must be true or false', [
      { field: 'available', message: 'Choose whether you are accepting appointments' }
    ])
  }

  const doctor = await doctorModel
    .findByIdAndUpdate(
      req.doctorProfile._id,
      { $set: { available: req.body.available } },
      { returnDocument: 'after', runValidators: true }
    )

  if (!doctor) throw new AppError(404, 'Doctor profile not found')

  res.json({
    success: true,
    message: req.body.available ? 'You are now accepting appointments' : 'You are no longer accepting appointments',
    available: doctor.available
  })
})

export const getDashboardAppointments = asyncHandler(async (req, res) => {
  const filter = { doctor: req.doctorProfile._id }
  if (req.query.status) {
    if (!['booked', 'cancelled', 'completed'].includes(req.query.status)) {
      throw new AppError(400, 'Unsupported appointment status')
    }
    filter.status = req.query.status
  }

  const appointments = await appointmentModel
    .find(filter)
    .populate({ path: 'patient', select: PATIENT_FIELDS })
    .sort({ slotStart: 1 })
    .lean()

  res.json({
    success: true,
    count: appointments.length,
    appointments: appointments.map(serializeAppointment)
  })
})

export const getDashboardStats = asyncHandler(async (req, res) => {
  const doctorId = req.doctorProfile._id
  const now = new Date()

  const [total, booked, completed, cancelled, upcoming, earnings] = await Promise.all([
    appointmentModel.countDocuments({ doctor: doctorId }),
    appointmentModel.countDocuments({ doctor: doctorId, status: 'booked' }),
    appointmentModel.countDocuments({ doctor: doctorId, status: 'completed' }),
    appointmentModel.countDocuments({ doctor: doctorId, status: 'cancelled' }),
    appointmentModel.countDocuments({ doctor: doctorId, status: 'booked', slotStart: { $gte: now } }),
    appointmentModel.aggregate([
      { $match: { doctor: new mongoose.Types.ObjectId(String(doctorId)), status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$fee' } } }
    ])
  ])

  res.json({
    success: true,
    stats: {
      total,
      booked,
      completed,
      cancelled,
      upcoming,
      earnings: earnings[0]?.total || 0
    }
  })
})

export const updateAppointmentStatus = asyncHandler(async (req, res) => {
  const { status } = req.body
  if (!['completed', 'cancelled'].includes(status)) {
    throw new AppError(400, 'Status must be completed or cancelled', [
      { field: 'status', message: 'Choose a supported status' }
    ])
  }

  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError(400, 'Invalid appointment identifier')
  }

  const appointment = await appointmentModel.findOne({
    _id: req.params.id,
    doctor: req.doctorProfile._id
  })

  if (!appointment) throw new AppError(404, 'Appointment not found')
  if (appointment.status !== 'booked') {
    throw new AppError(400, 'Only active appointments can be updated')
  }
  if (status === 'cancelled' && appointment.slotStart <= new Date()) {
    throw new AppError(400, 'Past appointments cannot be cancelled')
  }

  appointment.status = status
  if (status === 'cancelled') appointment.cancelledAt = new Date()
  await appointment.save()
  await appointment.populate({ path: 'patient', select: PATIENT_FIELDS })

  await safeCreateNotifications(appointment.patient?._id || appointment.patient, {
    type: status === 'completed' ? 'appointment_completed' : 'appointment_cancelled',
    title: status === 'completed' ? 'Consultation completed' : 'Appointment cancelled by doctor',
    message: status === 'completed'
      ? `Your consultation with ${req.doctorProfile.name} on ${appointment.slotDate} at ${appointment.slotTime} has been completed.`
      : `${req.doctorProfile.name} cancelled your ${appointment.slotDate} at ${appointment.slotTime} appointment.`,
    data: {
      appointmentId: appointment._id,
      doctorId: req.doctorProfile._id,
      slotStart: appointment.slotStart
    },
    href: '/my-appointments'
  })

  res.json({
    success: true,
    message: `Appointment marked ${status}`,
    appointment: serializeAppointment(appointment)
  })
})
