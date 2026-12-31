import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcrypt'
import request from 'supertest'
import app from '../server.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { allowRoles } from '../middlewares/authMiddleware.js'
import { AppError } from '../utils/AppError.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const patient = {
  name: 'Jane Patient',
  email: 'Jane.Patient@Example.com',
  password: 'Patient123',
  role: 'patient'
}

const doctor = {
  name: 'Dr. Ada Specialist',
  email: 'ada.specialist@example.com',
  password: 'Doctor123',
  role: 'doctor',
  speciality: 'Dermatologist',
  degree: 'MBBS, MD',
  experience: '6 Years',
  about: 'Board certified dermatologist with six years of clinical practice.',
  fee: 75,
  address: { line1: '12 Medical Street', line2: 'Suite 4' }
}

describe('Auth API and RBAC', () => {
  before(async () => {
    await setupTestDB()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
  })

  it('reports service health', async () => {
    const response = await request(app).get('/health')
    assert.equal(response.status, 200)
    assert.equal(response.body.status, 'ok')
  })

  it('returns the auth configuration error from login when JWT_SECRET is missing', async () => {
    await request(app).post('/api/auth/register').send(patient)

    const originalSecret = process.env.JWT_SECRET
    delete process.env.JWT_SECRET
    try {
      const response = await request(app).post('/api/auth/login').send({
        email: patient.email,
        password: patient.password
      })

      assert.equal(response.status, 500)
      assert.equal(response.body.success, false)
      assert.equal(response.body.message, 'Authentication is not configured on the server')
    } finally {
      if (originalSecret === undefined) delete process.env.JWT_SECRET
      else process.env.JWT_SECRET = originalSecret
    }
  })

  it('registers a patient, hashes the password and returns a token', async () => {
    const response = await request(app).post('/api/auth/register').send(patient)

    assert.equal(response.status, 201)
    assert.equal(response.body.success, true)
    assert.equal(response.body.user.role, 'patient')
    assert.equal(response.body.user.email, patient.email.toLowerCase())
    assert.equal(response.body.user.password, undefined)
    assert.ok(response.body.token)

    const stored = await userModel.findOne({ email: patient.email.toLowerCase() }).select('+password')
    assert.notEqual(stored.password, patient.password)
    assert.ok(stored.password.startsWith('$2'))
  })

  it('rejects duplicate emails with 409', async () => {
    await request(app).post('/api/auth/register').send(patient)
    const response = await request(app).post('/api/auth/register').send(patient)

    assert.equal(response.status, 409)
    assert.equal(response.body.success, false)
  })

  it('validates email and password strength', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...patient, email: 'not-an-email', password: 'weak' })

    assert.equal(response.status, 400)
    const fields = response.body.details.map((item) => item.field)
    assert.ok(fields.includes('email'))
    assert.ok(fields.includes('password'))
  })

  it('logs in with correct credentials and rejects wrong ones', async () => {
    await request(app).post('/api/auth/register').send(patient)

    const success = await request(app)
      .post('/api/auth/login')
      .send({ email: patient.email, password: patient.password })
    assert.equal(success.status, 200)
    assert.ok(success.body.token)

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: patient.email, password: 'Wrong123' })
    assert.equal(wrongPassword.status, 401)

    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: patient.password })
    assert.equal(unknownEmail.status, 401)
  })

  it('protects /me and returns the authenticated user', async () => {
    const noToken = await request(app).get('/api/auth/me')
    assert.equal(noToken.status, 401)

    const invalidToken = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-real-token')
    assert.equal(invalidToken.status, 401)

    const registered = await request(app).post('/api/auth/register').send(patient)
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${registered.body.token}`)

    assert.equal(me.status, 200)
    assert.equal(me.body.user.email, patient.email.toLowerCase())
  })

  it('requires authentication for logout and clears the session contract', async () => {
    const noToken = await request(app).post('/api/auth/logout')
    assert.equal(noToken.status, 401)

    const registered = await request(app).post('/api/auth/register').send(patient)
    const response = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${registered.body.token}`)

    assert.equal(response.status, 200)
    assert.equal(response.body.success, true)
  })

  it('creates a pending doctor profile on doctor self-registration', async () => {
    const registered = await request(app).post('/api/auth/register').send(doctor)

    assert.equal(registered.status, 201)
    assert.equal(registered.body.user.role, 'doctor')
    assert.equal(registered.body.doctor.verification.status, 'pending')

    const profile = await doctorModel.findOne({ email: doctor.email }).lean()
    assert.ok(profile)
    assert.equal(profile.verification.status, 'pending')
    assert.equal(profile.available, false)
    assert.equal(String(profile.user), String(registered.body.user.id))
    assert.equal(profile.password, undefined)

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: doctor.email, password: doctor.password })
    assert.equal(login.status, 200)
    assert.equal(login.body.doctor.verification.status, 'pending')
  })

  it('blocks login for inactive accounts', async () => {
    await userModel.create({
      name: 'Inactive User',
      email: 'inactive@example.com',
      password: await bcrypt.hash('Patient123', 10),
      role: 'patient',
      isActive: false
    })

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'inactive@example.com', password: 'Patient123' })
    assert.equal(response.status, 401)
  })

  it('enforces role-based access in allowRoles middleware', () => {
    const next = (error) => error

    const denied = allowRoles('admin')({ user: { role: 'patient' } }, {}, next)
    assert.ok(denied instanceof AppError)
    assert.equal(denied.statusCode, 403)

    const allowed = allowRoles('patient', 'admin')({ user: { role: 'patient' } }, {}, next)
    assert.equal(allowed, undefined)
  })
})
