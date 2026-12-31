import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import app from '../server.js'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const doctorAccount = {
  name: 'Dr. Dashboard',
  email: 'dashboard.doctor@example.com',
  password: 'Doctor123',
  role: 'doctor',
  speciality: 'Dermatologist',
  degree: 'MBBS, MD',
  experience: '9 Years',
  about: 'Dermatologist with nine years of clinical experience.',
  fee: 95,
  address: { line1: '10 Clinic Road', city: 'Boston' }
}

const patientAccount = {
  name: 'Dashboard Patient',
  email: 'dashboard.patient@example.com',
  password: 'Patient123',
  role: 'patient',
  phone: '+1 555 100 2000'
}

const futureSlot = (days = 1, minutes = 0) => {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  date.setHours(10, minutes, 0, 0)
  return date
}

const pastSlot = (days = 1, minutes = 0) => futureSlot(-days, minutes)

const registerDoctor = async (overrides = {}, { approve = true } = {}) => {
  const response = await request(app)
    .post('/api/auth/register')
    .send({ ...doctorAccount, ...overrides })

  assert.equal(response.status, 201)

  if (approve) {
    await doctorModel.findByIdAndUpdate(response.body.doctor.id, {
      verification: { status: 'approved' },
      available: true
    })
  }

  return response.body
}

const registerPatient = async () => {
  const response = await request(app).post('/api/auth/register').send(patientAccount)
  assert.equal(response.status, 201)
  return response.body
}

const createAppointment = async ({ doctor, patient, status = 'booked', slotStart = futureSlot(), fee = doctorAccount.fee }) =>
  appointmentModel.create({
    patient: patient.user.id,
    doctor: doctor.doctor.id,
    slotStart,
    slotTime: '10:00 AM',
    slotDate: slotStart.toISOString().slice(0, 10),
    fee,
    status,
    notes: 'Consultation notes'
  })

describe('Doctor dashboard API', () => {
  let doctor
  let patient

  before(async () => {
    await setupTestDB()
    await appointmentModel.init()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
    doctor = await registerDoctor()
    patient = await registerPatient()
  })

  it('returns the approved doctor profile and user details', async () => {
    const response = await request(app)
      .get('/api/doctor-dashboard/me')
      .set('Authorization', `Bearer ${doctor.token}`)

    assert.equal(response.status, 200)
    assert.equal(response.body.doctor.id, doctor.doctor.id)
    assert.equal(response.body.doctor.name, doctorAccount.name)
    assert.equal(response.body.doctor.email, doctorAccount.email)
    assert.equal(response.body.doctor.verification.status, 'approved')
    assert.equal(response.body.user.role, 'doctor')
  })

  it('blocks patients, pending doctors and anonymous requests', async () => {
    const pending = await registerDoctor({ email: 'pending.dashboard@example.com' }, { approve: false })

    const asPatient = await request(app)
      .get('/api/doctor-dashboard/me')
      .set('Authorization', `Bearer ${patient.token}`)
    const asPending = await request(app)
      .get('/api/doctor-dashboard/me')
      .set('Authorization', `Bearer ${pending.token}`)
    const anonymous = await request(app).get('/api/doctor-dashboard/me')

    assert.equal(asPatient.status, 403)
    assert.equal(asPending.status, 403)
    assert.match(asPending.body.message, /not been verified/i)
    assert.equal(anonymous.status, 401)
  })

  it('updates the doctor profile and syncs the account name', async () => {
    const invalid = await request(app)
      .patch('/api/doctor-dashboard/me')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ fee: -5 })

    assert.equal(invalid.status, 400)
    assert.ok(invalid.body.details.some((item) => item.field === 'fee'))

    const response = await request(app)
      .patch('/api/doctor-dashboard/me')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        name: 'Dr. Updated Dashboard',
        speciality: 'Neurologist',
        fee: 120,
        about: 'Updated clinical bio with more than ten characters.',
        address: { line1: '22 Updated Road', city: 'Seattle' }
      })

    assert.equal(response.status, 200)
    assert.equal(response.body.doctor.fee, 120)
    assert.equal(response.body.doctor.speciality, 'Neurologist')
    assert.equal(response.body.doctor.address.line1, '22 Updated Road')
    assert.equal(response.body.user.name, 'Dr. Updated Dashboard')

    const stored = await doctorModel.findById(doctor.doctor.id)
    assert.equal(stored.fee, 120)
  })

  it('resets an approved doctor to pending and hides them after a critical profile edit', async () => {
    const response = await request(app)
      .patch('/api/doctor-dashboard/me')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ fee: 150 })

    assert.equal(response.status, 200)
    assert.equal(response.body.doctor.fee, 150)
    assert.equal(response.body.doctor.verification.status, 'pending')
    assert.equal(response.body.doctor.available, false)
    assert.match(response.body.doctor.verification.notes || '', /re-verification/i)

    const stored = await doctorModel.findById(doctor.doctor.id)
    assert.equal(stored.verification.status, 'pending')
    assert.equal(stored.available, false)
    assert.equal(stored.verification.reviewedBy, undefined)
    assert.equal(stored.verification.reviewedAt, undefined)

    const publicList = await request(app).get('/api/doctors')
    assert.equal(publicList.status, 200)
    assert.ok(publicList.body.doctors.every((item) => item._id !== doctor.doctor.id))

    const single = await request(app).get(`/api/doctors/${doctor.doctor.id}`)
    assert.equal(single.status, 404)
  })

  it('toggles availability with boolean validation', async () => {
    const response = await request(app)
      .patch('/api/doctor-dashboard/availability')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ available: false })

    assert.equal(response.status, 200)
    assert.equal(response.body.available, false)

    const stored = await doctorModel.findById(doctor.doctor.id)
    assert.equal(stored.available, false)

    const invalid = await request(app)
      .patch('/api/doctor-dashboard/availability')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ available: 'yes' })

    assert.equal(invalid.status, 400)
    assert.ok(invalid.body.details.some((item) => item.field === 'available'))
  })

  it('lists only this doctor appointments with patient details and status filtering', async () => {
    const booked = await createAppointment({ doctor, patient, slotStart: futureSlot(1, 0) })
    const cancelled = await createAppointment({
      doctor,
      patient,
      status: 'cancelled',
      slotStart: futureSlot(1, 30)
    })
    const otherDoctor = await registerDoctor({ email: 'other.dashboard@example.com' })
    await createAppointment({ doctor: otherDoctor, patient, slotStart: futureSlot(2, 0) })

    const all = await request(app)
      .get('/api/doctor-dashboard/appointments')
      .set('Authorization', `Bearer ${doctor.token}`)
    const filtered = await request(app)
      .get('/api/doctor-dashboard/appointments?status=cancelled')
      .set('Authorization', `Bearer ${doctor.token}`)

    assert.equal(all.status, 200)
    assert.equal(all.body.count, 2)
    assert.equal(all.body.appointments[0].patientName, patientAccount.name)
    assert.equal(all.body.appointments[0].patientPhone, patientAccount.phone)
    assert.ok(all.body.appointments.some((item) => item.id === String(booked._id)))
    assert.ok(all.body.appointments.some((item) => item.id === String(cancelled._id)))
    assert.equal(filtered.body.count, 1)
    assert.equal(filtered.body.appointments[0].status, 'cancelled')
  })

  it('reports appointment counts and completed earnings', async () => {
    await createAppointment({ doctor, patient, slotStart: futureSlot(1, 0) })
    await createAppointment({ doctor, patient, status: 'completed', slotStart: pastSlot(1, 0) })
    await createAppointment({ doctor, patient, status: 'completed', slotStart: pastSlot(2, 0) })
    await createAppointment({ doctor, patient, status: 'cancelled', slotStart: futureSlot(1, 30) })

    const response = await request(app)
      .get('/api/doctor-dashboard/stats')
      .set('Authorization', `Bearer ${doctor.token}`)

    assert.equal(response.status, 200)
    assert.deepEqual(response.body.stats, {
      total: 4,
      booked: 1,
      completed: 2,
      cancelled: 1,
      upcoming: 1,
      earnings: doctorAccount.fee * 2
    })
  })

  it('lets the doctor complete or cancel their own active appointment', async () => {
    const appointment = await createAppointment({ doctor, patient })

    const completed = await request(app)
      .patch(`/api/doctor-dashboard/appointments/${appointment._id}/status`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ status: 'completed' })

    assert.equal(completed.status, 200)
    assert.equal(completed.body.appointment.status, 'completed')

    const repeat = await request(app)
      .patch(`/api/doctor-dashboard/appointments/${appointment._id}/status`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ status: 'cancelled' })

    assert.equal(repeat.status, 400)

    const otherDoctor = await registerDoctor({ email: 'status.other@example.com' })
    const otherAppointment = await createAppointment({ doctor: otherDoctor, patient, slotStart: futureSlot(3, 0) })
    const forbidden = await request(app)
      .patch(`/api/doctor-dashboard/appointments/${otherAppointment._id}/status`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ status: 'completed' })

    assert.equal(forbidden.status, 404)

    const invalid = await request(app)
      .patch(`/api/doctor-dashboard/appointments/${appointment._id}/status`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ status: 'booked' })

    assert.equal(invalid.status, 400)
  })

  it('allows completing past appointments but rejects cancelling them', async () => {
    const pastAppointment = await createAppointment({ doctor, patient, slotStart: pastSlot(1, 0) })

    const cancelPast = await request(app)
      .patch(`/api/doctor-dashboard/appointments/${pastAppointment._id}/status`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ status: 'cancelled' })

    assert.equal(cancelPast.status, 400)
    assert.match(cancelPast.body.message, /past/i)

    const completePast = await request(app)
      .patch(`/api/doctor-dashboard/appointments/${pastAppointment._id}/status`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ status: 'completed' })

    assert.equal(completePast.status, 200)
    assert.equal(completePast.body.appointment.status, 'completed')
  })
})
