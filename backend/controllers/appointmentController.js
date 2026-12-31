import mongoose from 'mongoose'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { AppError, asyncHandler } from '../utils/AppError.js'
import { safeCreateNotifications } from '../utils/notifications.js'
import { assertValid, validateBooking } from '../utils/validation.js'

const DOCTOR_FIELDS = 'name image speciality degree fee address available user'

const serializeAppointment = (appointment) => ({
  id: appointment._id,
  doctorId: appointment.doctor?._id || appointment.doctor,
  doctorName: appointment.doctor?.name || 'Doctor unavailable',
  doctorImage: appointment.doctor?.image || '',
  speciality: appointment.doctor?.speciality || '',
  degree: appointment.doctor?.degree || '',
  address: appointment.doctor?.address || {},
  slotDate: appointment.slotDate,
  slotTime: appointment.slotTime,
  slotStart: appointment.slotStart,
  fee: appointment.fee,
  status: appointment.status,
  notes: appointment.notes || '',
  createdAt: appointment.createdAt,
  cancelledAt: appointment.cancelledAt
})

const findBookedAppointment = async (doctorId, slotStart) =>
  appointmentModel.findOne({ doctor: doctorId, slotStart, status: 'booked' })

export const createAppointment = asyncHandler(async (req, res) => {
  assertValid(validateBooking(req.body))

  const { doctorId, slotStart, slotTime, slotDate, notes } = req.body
  const doctor = await doctorModel
    .findOne({ _id: doctorId, 'verification.status': 'approved' })
    .select(DOCTOR_FIELDS)

  if (!doctor) throw new AppError(404, 'Doctor not found')
  if (!doctor.available) throw new AppError(400, 'This doctor is not currently accepting appointments')

  if (!doctor.user) throw new AppError(400, 'This doctor is not currently accepting appointments')
  const doctorUser = await userModel.findById(doctor.user).select('isActive role').lean()
  if (!doctorUser || doctorUser.role !== 'doctor' || !doctorUser.isActive) {
    throw new AppError(400, 'This doctor is not currently accepting appointments')
  }

  const start = new Date(slotStart)
  if (await findBookedAppointment(doctor._id, start)) {
    throw new AppError(409, 'This time slot has already been booked')
  }

  let appointment
  try {
    appointment = await appointmentModel.create({
      patient: req.user._id,
      doctor: doctor._id,
      slotStart: start,
      slotTime: String(slotTime).trim(),
      slotDate: slotDate || start.toISOString().slice(0, 10),
      fee: doctor.fee,
      notes: String(notes || '').trim()
    })
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, 'This time slot has already been booked')
    }
    throw error
  }

  await appointment.populate({ path: 'doctor', select: DOCTOR_FIELDS })

  await Promise.all([
    safeCreateNotifications(req.user._id, {
      type: 'appointment_booked',
      title: 'Appointment confirmed',
      message: `Your consultation with ${doctor.name} is booked for ${appointment.slotDate} at ${appointment.slotTime}.`,
      data: { appointmentId: appointment._id, doctorId: doctor._id, slotStart: start },
      href: '/my-appointments'
    }),
    safeCreateNotifications(doctor.user, {
      type: 'appointment_booked',
      title: 'New appointment booked',
      message: `${req.user.name} booked ${appointment.slotDate} at ${appointment.slotTime} with you.`,
      data: { appointmentId: appointment._id, patientId: req.user._id, slotStart: start },
      href: '/doctor-dashboard'
    })
  ])

  res.status(201).json({
    success: true,
    message: 'Appointment booked successfully',
    appointment: serializeAppointment(appointment)
  })
})

export const getMyAppointments = asyncHandler(async (req, res) => {
  const filter = { patient: req.user._id }

  if (req.query.status) {
    if (!['booked', 'cancelled', 'completed'].includes(req.query.status)) {
      throw new AppError(400, 'Unsupported appointment status')
    }
    filter.status = req.query.status
  }

  const appointments = await appointmentModel
    .find(filter)
    .populate({ path: 'doctor', select: DOCTOR_FIELDS })
    .sort({ slotStart: 1 })
    .lean()

  res.json({
    success: true,
    count: appointments.length,
    appointments: appointments.map(serializeAppointment)
  })
})

export const cancelAppointment = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    throw new AppError(400, 'Invalid appointment identifier')
  }

  const appointment = await appointmentModel.findOne({
    _id: req.params.id,
    patient: req.user._id
  })

  if (!appointment) throw new AppError(404, 'Appointment not found')
  if (appointment.status !== 'booked') {
    throw new AppError(400, 'Only active appointments can be cancelled')
  }
  if (appointment.slotStart <= new Date()) {
    throw new AppError(400, 'Past appointments cannot be cancelled')
  }

  appointment.status = 'cancelled'
  appointment.cancelledAt = new Date()
  await appointment.save()
  await appointment.populate({ path: 'doctor', select: DOCTOR_FIELDS })

  await safeCreateNotifications(appointment.doctor?.user, {
    type: 'appointment_cancelled',
    title: 'Patient cancelled an appointment',
    message: `${req.user.name} cancelled the ${appointment.slotDate} at ${appointment.slotTime} booking.`,
    data: {
      appointmentId: appointment._id,
      patientId: req.user._id,
      slotStart: appointment.slotStart
    },
    href: '/doctor-dashboard'
  })

  res.json({
    success: true,
    message: 'Appointment cancelled successfully',
    appointment: serializeAppointment(appointment)
  })
})

export const getBookedSlots = asyncHandler(async (req, res) => {
  const { doctorId } = req.query

  if (!mongoose.Types.ObjectId.isValid(doctorId)) {
    throw new AppError(400, 'Invalid doctor identifier')
  }

  const doctorExists = await doctorModel.exists({
    _id: doctorId,
    'verification.status': 'approved'
  })
  if (!doctorExists) throw new AppError(404, 'Doctor not found')

  const slots = await appointmentModel
    .find({ doctor: doctorId, status: 'booked', slotStart: { $gte: new Date() } })
    .select('slotStart -_id')
    .sort({ slotStart: 1 })
    .lean()

  res.json({
    success: true,
    slots: slots.map((slot) => new Date(slot.slotStart).toISOString())
  })
})
