import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import app from '../server.js'
import userModel from '../models/userModel.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const patient = {
  name: 'Profile Patient',
  email: 'profile.patient@example.com',
  password: 'Patient123',
  role: 'patient'
}

describe('Patient profile API', () => {
  let token

  before(async () => {
    await setupTestDB()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
    const registered = await request(app).post('/api/auth/register').send(patient)
    token = registered.body.token
  })

  it('returns the current profile', async () => {
    const response = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`)

    assert.equal(response.status, 200)
    assert.equal(response.body.user.name, patient.name)
    assert.equal(response.body.user.password, undefined)
  })

  it('updates editable profile fields and persists them', async () => {
    const response = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Updated Patient',
        phone: '+1 555 123 4567',
        gender: 'Female',
        dob: '1995-06-15',
        address: { line1: '44 Main Street', line2: 'Apartment 2', city: 'Boston', state: 'MA', pincode: '02101' }
      })

    assert.equal(response.status, 200)
    assert.equal(response.body.user.name, 'Updated Patient')
    assert.equal(response.body.user.phone, '+1 555 123 4567')
    assert.equal(response.body.user.address.city, 'Boston')
    assert.equal(response.body.user.password, undefined)

    const stored = await userModel.findOne({ email: patient.email.toLowerCase() })
    assert.equal(stored.name, 'Updated Patient')
    assert.equal(stored.gender, 'Female')
  })

  it('rejects invalid profile data with field details', async () => {
    const response = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'X', phone: 'not-a-phone', gender: 'Alien', dob: 'yesterday' })

    assert.equal(response.status, 400)
    const fields = response.body.details.map((item) => item.field)
    assert.ok(fields.includes('name'))
    assert.ok(fields.includes('phone'))
    assert.ok(fields.includes('gender'))
    assert.ok(fields.includes('dob'))
  })

  it('requires authentication', async () => {
    const response = await request(app)
      .patch('/api/users/me')
      .send({ name: 'Anonymous' })

    assert.equal(response.status, 401)
  })

  it('does not allow email or role escalation through profile updates', async () => {
    const response = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: 'attacker@example.com', role: 'admin', name: 'Safe Patient' })

    assert.equal(response.status, 200)
    assert.equal(response.body.user.email, patient.email.toLowerCase())
    assert.equal(response.body.user.role, 'patient')
    assert.equal(response.body.user.name, 'Safe Patient')
  })
})
