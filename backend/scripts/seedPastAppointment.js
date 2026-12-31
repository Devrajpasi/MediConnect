// Dev-only helper to create a past-dated appointment for testing the consultation summarizer.
// Never run against production data.
import 'dotenv/config'
import mongoose from 'mongoose'
import connectDB from '../config/mongodb.js'
import userModel from '../models/userModel.js'
import doctorModel from '../models/doctorModel.js'
import appointmentModel from '../models/appointmentModel.js'

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed a past appointment when NODE_ENV=production')
  process.exit(1)
}

const readArg = (name) => {
  const prefix = `--${name}=`
  const equals = process.argv.find((arg) => arg.startsWith(prefix))
  if (equals) return equals.slice(prefix.length).trim()
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? String(process.argv[index + 1] || '').trim() : ''
}

const formatIst = (date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    slotDate: `${values.year}-${values.month}-${values.day}`,
    slotTime: `${values.hour}:${values.minute} ${values.dayPeriod}`
  }
}

const main = async () => {
  const patientEmail = readArg('patient').toLowerCase()
  const doctorEmail = readArg('doctor').toLowerCase()
  if (!patientEmail || !doctorEmail) {
    throw new Error(
      'Usage: node scripts/seedPastAppointment.js --patient <email> --doctor <email>'
    )
  }

  await connectDB()
  try {
    const patient = await userModel.findOne({ email: patientEmail, role: 'patient' })
    if (!patient) throw new Error('No patient account found for that email')

    const doctorUser = await userModel.findOne({ email: doctorEmail, role: 'doctor' })
    const doctor = await doctorModel.findOne({
      ...(doctorUser ? { user: doctorUser._id } : { email: doctorEmail }),
      'verification.status': 'approved'
    })
    if (!doctor) {
      throw new Error('No approved doctor profile found for that email')
    }

    // 'completed' avoids colliding with the partial unique booked-slot index
    // and passes the summarizer's "appointment has started and is not cancelled" check.
    const slotStart = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const { slotDate, slotTime } = formatIst(slotStart)

    const appointment = await appointmentModel.create({
      patient: patient._id,
      doctor: doctor._id,
      slotDate,
      slotTime,
      slotStart,
      fee: doctor.fee ?? 0,
      status: 'completed'
    })

    console.log('Created dev appointment:', JSON.stringify({
      id: String(appointment._id),
      patient: String(patient._id),
      doctor: String(doctor._id),
      slotDate,
      slotTime,
      slotStart: appointment.slotStart.toISOString(),
      status: appointment.status
    }))
  } finally {
    await mongoose.disconnect()
  }
}

main().catch((error) => {
  console.error(error.message || 'Could not create dev appointment')
  process.exitCode = 1
})
