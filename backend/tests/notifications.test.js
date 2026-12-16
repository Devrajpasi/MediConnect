import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcrypt'
import request from 'supertest'
import app from '../server.js'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'
import notificationModel from '../models/notificationModel.js'
import userModel from '../models/userModel.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const createAccount = async ({ name, email, role = 'patient', password = 'Password123' }) => {
  const user = await userModel.create({
    name,
    email,
    role,
    password: await bcrypt.hash(password, 12),
    isActive: true
  })
  const login = await request(app).post('/api/auth/login').send({ email, password })
  assert.equal(login.status, 200)
  return { user, token: login.body.token }
}

const createDoctor = async (owner, overrides = {}) => doctorModel.create({
  user: owner.user._id,
  name: owner.user.name,
  email: owner.user.email,
  speciality: 'Dermatologist',
  degree: 'MBBS, MD',
  experience: '6 Years',
  about: 'Verification test doctor.',
  fee: 100,
  address: { line1: '1 Test Street' },
  available: true,
  verification: { status: 'approved' },
  ...overrides
})

const slotAt = (days = 2) => {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  date.setUTCHours(10, 0, 0, 0)
  return date
}

const bookingPayload = (doctor, slotStart = slotAt()) => ({
  doctorId: doctor.id,
  slotStart: slotStart.toISOString(),
  slotTime: '10:00 AM',
  slotDate: slotStart.toISOString().slice(0, 10),
  notes: 'Please review my symptoms.'
})

const bookAppointment = async (patient, doctor) => {
  const response = await request(app)
    .post('/api/appointments')
    .set('Authorization', `Bearer ${patient.token}`)
    .send(bookingPayload(doctor))

  assert.equal(response.status, 201)
  return response.body.appointment
}

const notificationsFor = (account) => notificationModel.find({ recipient: account.user._id }).lean()

describe('Notification API and delivery', () => {
  before(async () => {
    await setupTestDB()
    await appointmentModel.init()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
  })

  it('requires authentication and only returns the signed-in recipient', async () => {
    const patient = await createAccount({ name: 'Notify Patient', email: 'notify.patient@example.com' })
    const other = await createAccount({ name: 'Notify Doctor', email: 'notify.doctor@example.com', role: 'doctor' })

    await notificationModel.create([
      { recipient: patient.user._id, type: 'appointment_booked', title: 'Mine', message: 'Read me' },
      { recipient: other.user._id, type: 'doctor_application', title: 'Not mine', message: 'Hidden' }
    ])

    const anonymous = await request(app).get('/api/notifications')
    const response = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${patient.token}`)

    assert.equal(anonymous.status, 401)
    assert.equal(response.status, 200)
    assert.equal(response.body.count, 1)
    assert.equal(response.body.unread, 1)
    assert.equal(response.body.notifications[0].title, 'Mine')
    assert.equal(response.body.notifications[0].read, false)
    assert.equal(JSON.stringify(response.body).includes('Not mine'), false)
  })

  it('marks a single notification and then all remaining notifications as read', async () => {
    const patient = await createAccount({ name: 'Read Patient', email: 'read.patient@example.com' })
    const records = await notificationModel.create([
      { recipient: patient.user._id, type: 'appointment_booked', title: 'First', message: 'One' },
      { recipient: patient.user._id, type: 'appointment_completed', title: 'Second', message: 'Two' }
    ])

    const auth = `Bearer ${patient.token}`
    const one = await request(app)
      .patch(`/api/notifications/${records[0]._id}/read`)
      .set('Authorization', auth)
    const afterOne = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', auth)
    const unreadOnly = await request(app)
      .get('/api/notifications?unread=true')
      .set('Authorization', auth)
    const all = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', auth)
    const afterAll = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', auth)

    assert.equal(one.status, 200)
    assert.equal(one.body.notification.read, true)
    assert.equal(afterOne.body.unread, 1)
    assert.equal(unreadOnly.body.count, 1)
    assert.equal(unreadOnly.body.notifications[0].title, 'Second')
    assert.equal(all.body.modified, 1)
    assert.equal(afterAll.body.unread, 0)

    const invalid = await request(app)
      .patch('/api/notifications/not-an-id/read')
      .set('Authorization', auth)
    assert.equal(invalid.status, 400)
  })

  it('notifies both patient and doctor when an appointment is booked', async () => {
    const patient = await createAccount({ name: 'Booking Patient', email: 'booking.patient@example.com' })
    const doctorOwner = await createAccount({ name: 'Dr. Booked', email: 'booked.doctor@example.com', role: 'doctor' })
    const doctor = await createDoctor(doctorOwner)

    await bookAppointment(patient, doctor)

    const patientNotes = await notificationsFor(patient)
    const doctorNotes = await notificationsFor(doctorOwner)

    assert.equal(patientNotes.length, 1)
    assert.equal(patientNotes[0].type, 'appointment_booked')
    assert.equal(patientNotes[0].title, 'Appointment confirmed')
    assert.equal(patientNotes[0].href, '/my-appointments')
    assert.equal(doctorNotes.length, 1)
    assert.equal(doctorNotes[0].type, 'appointment_booked')
    assert.equal(doctorNotes[0].title, 'New appointment booked')
    assert.equal(doctorNotes[0].href, '/doctor-dashboard')
  })

  it('notifies the doctor when a patient cancels an appointment', async () => {
    const patient = await createAccount({ name: 'Cancel Patient', email: 'cancel.patient@example.com' })
    const doctorOwner = await createAccount({ name: 'Dr. Cancelled', email: 'cancelled.doctor@example.com', role: 'doctor' })
    const doctor = await createDoctor(doctorOwner)
    const appointment = await bookAppointment(patient, doctor)

    await notificationModel.deleteMany({})

    const response = await request(app)
      .patch(`/api/appointments/${appointment.id}/cancel`)
      .set('Authorization', `Bearer ${patient.token}`)

    assert.equal(response.status, 200)
    const doctorNotes = await notificationsFor(doctorOwner)
    assert.equal(doctorNotes.length, 1)
    assert.equal(doctorNotes[0].type, 'appointment_cancelled')
    assert.match(doctorNotes[0].message, /Cancel Patient/)
  })

  it('notifies the patient when a doctor completes an appointment', async () => {
    const patient = await createAccount({ name: 'Complete Patient', email: 'complete.patient@example.com' })
    const doctorOwner = await createAccount({ name: 'Dr. Complete', email: 'complete.doctor@example.com', role: 'doctor' })
    const doctor = await createDoctor(doctorOwner)
    const appointment = await bookAppointment(patient, doctor)

    await notificationModel.deleteMany({})

    const response = await request(app)
      .patch(`/api/doctor-dashboard/appointments/${appointment.id}/status`)
      .set('Authorization', `Bearer ${doctorOwner.token}`)
      .send({ status: 'completed' })

    assert.equal(response.status, 200)
    const patientNotes = await notificationsFor(patient)
    assert.equal(patientNotes.length, 1)
    assert.equal(patientNotes[0].type, 'appointment_completed')
    assert.equal(patientNotes[0].title, 'Consultation completed')
    assert.match(patientNotes[0].message, /Dr. Complete/)
  })

  it('notifies the applicant when an admin approves or rejects the profile', async () => {
    const admin = await createAccount({ name: 'Notify Admin', email: 'notify.admin@example.com', role: 'admin' })
    const doctorOwner = await createAccount({ name: 'Dr. Reviewed', email: 'reviewed.doctor@example.com', role: 'doctor' })
    const doctor = await createDoctor(doctorOwner, {
      available: false,
      verification: { status: 'pending' }
    })

    const approval = await request(app)
      .patch(`/api/admin/doctors/${doctor.id}/verification`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'approved', notes: 'Credentials verified' })

    const rejection = await request(app)
      .patch(`/api/admin/doctors/${doctor.id}/verification`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'rejected', notes: 'Resubmit your degree' })

    assert.equal(approval.status, 200)
    assert.equal(rejection.status, 200)

    const notes = await notificationsFor(doctorOwner)
    assert.equal(notes.length, 2)
    assert.ok(notes.some((item) => item.type === 'doctor_approved'))
    assert.ok(notes.some((item) => item.type === 'doctor_rejected'))
    assert.ok(notes.some((item) => String(item.message).includes('Resubmit your degree')))
  })

  it('notifies administrators when a doctor registers', async () => {
    const admin = await createAccount({ name: 'Application Admin', email: 'application.admin@example.com', role: 'admin' })

    const response = await request(app).post('/api/auth/register').send({
      name: 'Dr. New Applicant',
      email: 'new.applicant@example.com',
      password: 'Doctor123',
      role: 'doctor',
      speciality: 'Neurologist',
      degree: 'MBBS',
      experience: '3 Years',
      about: 'New applicant for notification testing.',
      fee: 80,
      address: { line1: '2 Application Road' }
    })

    assert.equal(response.status, 201)
    const notes = await notificationsFor(admin)
    assert.equal(notes.length, 1)
    assert.equal(notes[0].type, 'doctor_application')
    assert.equal(notes[0].href, '/admin-dashboard')
    assert.match(notes[0].message, /Dr\. New Applicant/)
  })

  it('rejects unsupported filters and notifications owned by another user', async () => {
    const patient = await createAccount({ name: 'Filter Patient', email: 'filter.patient@example.com' })
    const other = await createAccount({ name: 'Other Patient', email: 'other.patient@example.com' })
    const record = await notificationModel.create({
      recipient: other.user._id,
      type: 'appointment_completed',
      title: 'Other user',
      message: 'Private'
    })

    const auth = `Bearer ${patient.token}`
    const invalidFilter = await request(app)
      .get('/api/notifications?unread=yes')
      .set('Authorization', auth)
    const foreign = await request(app)
      .patch(`/api/notifications/${record._id}/read`)
      .set('Authorization', auth)

    assert.equal(invalidFilter.status, 400)
    assert.equal(foreign.status, 404)
  })
})
