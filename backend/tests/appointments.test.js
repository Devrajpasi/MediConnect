import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import app from '../server.js'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const patient = {
  name: 'Booking Patient',
  email: 'booking.patient@example.com',
  password: 'Patient123',
  role: 'patient'
}

const otherPatient = {
  ...patient,
  name: 'Other Patient',
  email: 'other.patient@example.com'
}

const doctorAccount = {
  name: 'Dr. Bookable',
  email: 'bookable.doctor@example.com',
  password: 'Doctor123',
  role: 'doctor',
  speciality: 'Dermatologist',
  degree: 'MBBS, MD',
  experience: '8 Years',
  about: 'Dermatologist available for online consultations.',
  fee: 95,
  address: { line1: '10 Clinic Road' }
}

const futureDate = (days = 1, minutes = 0) => {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  date.setHours(10, minutes, 0, 0)
  return date
}

const bookingPayload = (doctorId, days = 1, minutes = 0) => {
  const start = futureDate(days, minutes)
  return {
    doctorId: String(doctorId),
    slotStart: start.toISOString(),
    slotTime: '10:00 AM',
    slotDate: start.toISOString().slice(0, 10)
  }
}

const registerPatient = async (payload = patient) => {
  const response = await request(app).post('/api/auth/register').send(payload)
  return response.body.token
}

const createDoctor = async (overrides = {}) => {
  const user = await userModel.create({
    name: overrides.name || doctorAccount.name,
    email: overrides.email || doctorAccount.email,
    password: 'Doctor123',
    role: 'doctor',
    isActive: overrides.isActive ?? true
  })
  return doctorModel.create({
    name: doctorAccount.name,
    email: doctorAccount.email,
    speciality: doctorAccount.speciality,
    degree: doctorAccount.degree,
    experience: doctorAccount.experience,
    about: doctorAccount.about,
    fee: doctorAccount.fee,
    available: true,
    verification: { status: 'approved' },
    user: user._id,
    ...overrides
  })
}

describe('Appointments API', () => {
  let token
  let doctor

  before(async () => {
    await setupTestDB()
    await appointmentModel.init()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
    token = await registerPatient()
    doctor = await createDoctor()
  })

  it('books an appointment using the doctor fee and authenticated patient', async () => {
    const response = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(bookingPayload(doctor._id))

    assert.equal(response.status, 201)
    assert.equal(response.body.appointment.status, 'booked')
    assert.equal(response.body.appointment.fee, doctorAccount.fee)
    assert.equal(response.body.appointment.doctorName, doctor.name)
    assert.equal(response.body.appointment.speciality, 'Dermatologist')

    const stored = await appointmentModel.findById(response.body.appointment.id)
    assert.equal(String(stored.patient), String((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).body.user.id))
  })

  it('rejects a duplicate booking for the same doctor and slot', async () => {
    const payload = bookingPayload(doctor._id)
    const first = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)

    assert.equal(first.status, 201)

    const second = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)

    assert.equal(second.status, 409)
    assert.equal(second.body.success, false)
  })

  it('rejects past slots, unsupported doctors and invalid payloads', async () => {
    const past = futureDate(-1)
    const pastResponse = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...bookingPayload(doctor._id), slotStart: past.toISOString() })

    const unavailable = await createDoctor({
      email: 'unavailable.doctor@example.com',
      available: false
    })
    const unavailableResponse = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(bookingPayload(unavailable._id))

    const pending = await createDoctor({
      email: 'pending.booking@example.com',
      verification: { status: 'pending' }
    })
    const pendingResponse = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(bookingPayload(pending._id))

    const invalid = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send({ doctorId: String(doctor._id), slotStart: 'yesterday', slotTime: '' })

    const badLabel = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...bookingPayload(doctor._id, 2), slotTime: '22:00' })

    const badDate = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...bookingPayload(doctor._id, 3), slotDate: '03/20/2026' })

    assert.equal(pastResponse.status, 400)
    assert.equal(unavailableResponse.status, 400)
    assert.equal(pendingResponse.status, 404)
    assert.equal(invalid.status, 400)
    const fields = invalid.body.details.map((item) => item.field)
    assert.ok(fields.includes('slotStart'))
    assert.ok(fields.includes('slotTime'))
    assert.equal(badLabel.status, 400)
    assert.ok(badLabel.body.details.some((item) => item.field === 'slotTime'))
    assert.equal(badDate.status, 400)
    assert.ok(badDate.body.details.some((item) => item.field === 'slotDate'))
  })

  it('rejects booking when the doctor linked user is inactive', async () => {
    const inactiveDoctor = await createDoctor({ email: 'inactive.booking@example.com', isActive: false })
    const response = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(bookingPayload(inactiveDoctor._id))

    assert.equal(response.status, 400)
    assert.equal(response.body.success, false)
  })

  it('lists only the signed-in patient appointments with doctor details', async () => {
    await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(bookingPayload(doctor._id))

    const mine = await request(app)
      .get('/api/appointments/me')
      .set('Authorization', `Bearer ${token}`)

    const otherToken = await registerPatient(otherPatient)
    const others = await request(app)
      .get('/api/appointments/me')
      .set('Authorization', `Bearer ${otherToken}`)

    assert.equal(mine.status, 200)
    assert.equal(mine.body.count, 1)
    assert.ok(mine.body.appointments[0].doctorName)
    assert.ok(mine.body.appointments[0].slotStart)
    assert.equal(others.body.count, 0)
  })

  it('lets the owner cancel and frees the slot for rebooking', async () => {
    const payload = bookingPayload(doctor._id)
    const booked = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)

    const cancelled = await request(app)
      .patch(`/api/appointments/${booked.body.appointment.id}/cancel`)
      .set('Authorization', `Bearer ${token}`)

    assert.equal(cancelled.status, 200)
    assert.equal(cancelled.body.appointment.status, 'cancelled')
    assert.ok(cancelled.body.appointment.cancelledAt)

    const slots = await request(app).get(`/api/appointments/slots?doctorId=${doctor._id}`)
    assert.equal(slots.status, 200)
    assert.equal(slots.body.slots.length, 0)

    const rebooked = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)

    assert.equal(rebooked.status, 201)
  })

  it('exposes booked slots without leaking patient details', async () => {
    const payload = bookingPayload(doctor._id)
    await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)

    const response = await request(app).get(`/api/appointments/slots?doctorId=${doctor._id}`)

    assert.equal(response.status, 200)
    assert.equal(response.body.slots[0], payload.slotStart)
    assert.equal(JSON.stringify(response.body).includes('patient'), false)
    assert.equal(JSON.stringify(response.body).includes('Booking Patient'), false)
  })

  it('prevents cancelling another patient appointment', async () => {
    const booked = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .send(bookingPayload(doctor._id))

    const otherToken = await registerPatient(otherPatient)
    const response = await request(app)
      .patch(`/api/appointments/${booked.body.appointment.id}/cancel`)
      .set('Authorization', `Bearer ${otherToken}`)

    assert.equal(response.status, 404)
  })

  it('requires a patient session', async () => {
    const payload = bookingPayload(doctor._id)

    const anonymous = await request(app).post('/api/appointments').send(payload)
    const doctorToken = (await request(app)
      .post('/api/auth/register')
      .send({ ...doctorAccount, email: 'role.doctor@example.com' })).body.token
    const wrongRole = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send(payload)

    assert.equal(anonymous.status, 401)
    assert.equal(wrongRole.status, 403)
  })
})
