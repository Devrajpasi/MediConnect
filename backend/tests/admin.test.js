import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcrypt'
import request from 'supertest'
import app from '../server.js'
import appointmentModel from '../models/appointmentModel.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const adminAccount = {
  name: 'Platform Administrator',
  email: 'admin@example.com',
  password: 'Admin123'
}

const patientAccount = {
  name: 'Admin Patient',
  email: 'admin.patient@example.com',
  password: 'Patient123',
  role: 'patient'
}

const doctorAccount = {
  name: 'Dr. Admin Review',
  email: 'admin.review.doctor@example.com',
  password: 'Doctor123',
  role: 'doctor',
  speciality: 'Dermatologist',
  degree: 'MBBS, MD',
  experience: '7 Years',
  about: 'Dermatologist awaiting administrator review.',
  fee: 100,
  address: { line1: '1 Review Street' }
}

const slotAt = (days, hour = 10) => {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  date.setHours(hour, 0, 0, 0)
  return date
}

const createAdmin = async () => {
  const user = await userModel.create({
    ...adminAccount,
    password: await bcrypt.hash(adminAccount.password, 12),
    role: 'admin',
    isActive: true
  })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: adminAccount.email, password: adminAccount.password })

  assert.equal(login.status, 200)
  return { user, token: login.body.token }
}

const registerPatient = async (overrides = {}) => {
  const response = await request(app).post('/api/auth/register').send({ ...patientAccount, ...overrides })
  assert.equal(response.status, 201)
  return response.body
}

const registerDoctor = async (overrides = {}) => {
  const response = await request(app).post('/api/auth/register').send({ ...doctorAccount, ...overrides })
  assert.equal(response.status, 201)
  return response.body
}

const approveDoctor = (id) => doctorModel.findByIdAndUpdate(id, {
  'verification.status': 'approved',
  available: true
})

const createAppointment = async ({ patient, doctor, status = 'booked', days = 1, fee = 100 }) => {
  const slotStart = slotAt(days)
  return appointmentModel.create({
    patient: patient.user.id,
    doctor: doctor.doctor.id,
    slotStart,
    slotTime: '10:00 AM',
    slotDate: slotStart.toISOString().slice(0, 10),
    fee,
    status
  })
}

describe('Admin verification and management API', () => {
  let admin

  before(async () => {
    await setupTestDB()
    await appointmentModel.init()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
    admin = await createAdmin()
  })

  it('reports platform-wide overview statistics', async () => {
    const patient = await registerPatient()
    await registerPatient({ email: 'second.patient@example.com' })
    const doctor = await registerDoctor()
    await registerDoctor({ email: 'second.doctor@example.com' })
    await approveDoctor(doctor.doctor.id)
    await createAppointment({ patient, doctor })
    await createAppointment({ patient, doctor, status: 'completed', days: -1 })

    const response = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${admin.token}`)

    assert.equal(response.status, 200)
    assert.deepEqual(response.body.stats.users, {
      total: 5,
      patients: 2,
      doctors: 2,
      admins: 1,
      active: 5
    })
    assert.deepEqual(response.body.stats.doctors, {
      total: 2,
      pending: 1,
      approved: 1,
      rejected: 0,
      available: 1
    })
    assert.deepEqual(response.body.stats.appointments, {
      total: 2,
      booked: 1,
      completed: 1,
      cancelled: 0
    })
    assert.equal(response.body.stats.revenue, 100)
  })

  it('lists doctors by verification status and search without exposing passwords', async () => {
    const first = await registerDoctor()
    const second = await registerDoctor({
      name: 'Dr. Neuro Review',
      email: 'neuro.review@example.com',
      speciality: 'Neurologist'
    })
    await approveDoctor(first.doctor.id)

    const pending = await request(app)
      .get('/api/admin/doctors?status=pending')
      .set('Authorization', `Bearer ${admin.token}`)
    const searched = await request(app)
      .get('/api/admin/doctors?search=neuro')
      .set('Authorization', `Bearer ${admin.token}`)
    const invalid = await request(app)
      .get('/api/admin/doctors?status=unknown')
      .set('Authorization', `Bearer ${admin.token}`)

    assert.equal(pending.status, 200)
    assert.equal(pending.body.count, 1)
    assert.equal(pending.body.doctors[0].id, second.doctor.id)
    assert.equal(pending.body.counts.approved, 1)
    assert.equal(JSON.stringify(pending.body).includes('password'), false)
    assert.equal(searched.body.count, 1)
    assert.equal(searched.body.doctors[0].speciality, 'Neurologist')
    assert.equal(invalid.status, 400)
  })

  it('paginates admin doctor lists instead of truncating at the limit', async () => {
    await registerDoctor()
    await registerDoctor({ email: 'page.two@example.com', name: 'Dr. Page Two' })
    await registerDoctor({ email: 'page.three@example.com', name: 'Dr. Page Three' })

    const firstPage = await request(app)
      .get('/api/admin/doctors?page=1&limit=2')
      .set('Authorization', `Bearer ${admin.token}`)
    const secondPage = await request(app)
      .get('/api/admin/doctors?page=2&limit=2')
      .set('Authorization', `Bearer ${admin.token}`)

    assert.equal(firstPage.status, 200)
    assert.equal(firstPage.body.count, 2)
    assert.equal(firstPage.body.total, 3)
    assert.equal(firstPage.body.page, 1)
    assert.equal(firstPage.body.pages, 2)

    assert.equal(secondPage.status, 200)
    assert.equal(secondPage.body.count, 1)
    assert.equal(secondPage.body.page, 2)
    assert.notEqual(secondPage.body.doctors[0].id, firstPage.body.doctors[0].id)
  })

  it('approves or rejects applications with review metadata', async () => {
    const approved = await registerDoctor()
    const rejected = await registerDoctor({
      email: 'reject.review@example.com',
      name: 'Dr. Rejected Review'
    })

    const approval = await request(app)
      .patch(`/api/admin/doctors/${approved.doctor.id}/verification`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'approved', notes: 'Credentials verified' })
    const rejection = await request(app)
      .patch(`/api/admin/doctors/${rejected.doctor.id}/verification`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'rejected', notes: 'Please resubmit proof of qualification' })

    assert.equal(approval.status, 200)
    assert.equal(approval.body.doctor.verification.status, 'approved')
    assert.equal(approval.body.doctor.available, true)
    assert.equal(approval.body.doctor.verification.reviewedBy, String(admin.user._id))
    assert.ok(approval.body.doctor.verification.reviewedAt)
    assert.equal(approval.body.doctor.verification.notes, 'Credentials verified')
    assert.equal(rejection.body.doctor.verification.status, 'rejected')
    assert.equal(rejection.body.doctor.available, false)

    const invalidStatus = await request(app)
      .patch(`/api/admin/doctors/${approved.doctor.id}/verification`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'pending' })
    const longNotes = await request(app)
      .patch(`/api/admin/doctors/${approved.doctor.id}/verification`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'approved', notes: 'x'.repeat(501) })

    assert.equal(invalidStatus.status, 400)
    assert.ok(invalidStatus.body.details.some((item) => item.field === 'status'))
    assert.equal(longNotes.status, 400)
  })

  it('requires an admin session for every management endpoint', async () => {
    const patient = await registerPatient()
    const doctor = await registerDoctor()

    const anonymous = await request(app).get('/api/admin/overview')
    const asPatient = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${patient.token}`)
    const asDoctor = await request(app)
      .get('/api/admin/doctors')
      .set('Authorization', `Bearer ${doctor.token}`)
    const asAdmin = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${admin.token}`)

    assert.equal(anonymous.status, 401)
    assert.equal(asPatient.status, 403)
    assert.equal(asDoctor.status, 403)
    assert.equal(asAdmin.status, 200)
  })

  it('lists users and deactivates accounts without allowing self-lockout', async () => {
    const patient = await registerPatient()
    const users = await request(app)
      .get('/api/admin/users?role=patient')
      .set('Authorization', `Bearer ${admin.token}`)

    assert.equal(users.status, 200)
    assert.equal(users.body.count, 1)
    assert.equal(JSON.stringify(users.body).includes('password'), false)

    const deactivated = await request(app)
      .patch(`/api/admin/users/${patient.user.id}/active`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: false })

    assert.equal(deactivated.status, 200)
    assert.equal(deactivated.body.user.isActive, false)

    const blockedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: patientAccount.email, password: patientAccount.password })
    assert.equal(blockedLogin.status, 401)

    const selfLockout = await request(app)
      .patch(`/api/admin/users/${admin.user._id}/active`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: false })
    assert.equal(selfLockout.status, 400)

    const invalid = await request(app)
      .patch(`/api/admin/users/${patient.user.id}/active`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ isActive: 'no' })
    assert.equal(invalid.status, 400)
  })

  it('lists appointments with patient and doctor context', async () => {
    const patient = await registerPatient()
    const doctor = await registerDoctor()
    await approveDoctor(doctor.doctor.id)
    await createAppointment({ patient, doctor })

    const response = await request(app)
      .get('/api/admin/appointments?status=booked')
      .set('Authorization', `Bearer ${admin.token}`)

    assert.equal(response.status, 200)
    assert.equal(response.body.count, 1)
    assert.equal(response.body.appointments[0].patientEmail, patientAccount.email)
    assert.equal(response.body.appointments[0].doctorEmail, doctorAccount.email)
    assert.equal(response.body.appointments[0].speciality, 'Dermatologist')

    const invalid = await request(app)
      .get('/api/admin/appointments?status=unknown')
      .set('Authorization', `Bearer ${admin.token}`)
    assert.equal(invalid.status, 400)
  })

  it('returns a clear migration response from the retired add-doctor endpoint', async () => {
    const response = await request(app).post('/api/admin/add-doctor')

    assert.equal(response.status, 410)
    assert.match(response.body.message, /retired/i)
  })
})
