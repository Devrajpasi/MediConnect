import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import app from '../server.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const baseDoctor = {
  name: 'Dr. Alice Skin',
  email: 'alice.skin@example.com',
  speciality: 'Dermatologist',
  degree: 'MBBS, MD',
  experience: '8 Years',
  about: 'Dermatologist treating acne, eczema and skin conditions.',
  fee: 90,
  address: { line1: '1 Skin Street', line2: 'Floor 2' },
  image: ''
}

const seedDoctors = async () => {
  const approved = await doctorModel.create({
    ...baseDoctor,
    available: true,
    verification: { status: 'approved' }
  })
  const unavailable = await doctorModel.create({
    ...baseDoctor,
    name: 'Dr. Bob Nerves',
    email: 'bob.nerves@example.com',
    speciality: 'Neurologist',
    about: 'Neurologist focused on headaches and movement disorders.',
    fee: 120,
    available: false,
    verification: { status: 'approved' }
  })
  const pending = await doctorModel.create({
    ...baseDoctor,
    name: 'Dr. Pending Review',
    email: 'pending.review@example.com',
    verification: { status: 'pending' }
  })
  return { approved, unavailable, pending }
}

describe('Doctor discovery API', () => {
  before(async () => {
    await setupTestDB()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
    await seedDoctors()
  })

  it('lists only approved doctors with safe fields', async () => {
    const response = await request(app).get('/api/doctors')

    assert.equal(response.status, 200)
    assert.equal(response.body.total, 2)
    assert.equal(response.body.count, 2)
    assert.ok(response.body.doctors.every((doctor) => doctor.available !== undefined))
    assert.ok(response.body.doctors.every((doctor) => doctor.password === undefined))
    assert.ok(response.body.doctors.every((doctor) => doctor.slots_booked === undefined))
  })

  it('filters by speciality', async () => {
    const response = await request(app).get('/api/doctors?speciality=Neurologist')

    assert.equal(response.status, 200)
    assert.equal(response.body.total, 1)
    assert.equal(response.body.doctors[0].name, 'Dr. Bob Nerves')
  })

  it('searches by name, speciality and bio case-insensitively', async () => {
    const byName = await request(app).get('/api/doctors?search=skin')
    const byBio = await request(app).get('/api/doctors?search=headaches')

    assert.equal(byName.status, 200)
    assert.equal(byName.body.total, 1)
    assert.equal(byName.body.doctors[0].name, 'Dr. Alice Skin')
    assert.equal(byBio.body.total, 1)
    assert.equal(byBio.body.doctors[0].name, 'Dr. Bob Nerves')
  })

  it('filters by availability and excludes a doctor', async () => {
    const available = await request(app).get('/api/doctors?available=true')
    const excluded = await request(app).get('/api/doctors?exclude=not-an-id')

    assert.equal(available.body.total, 1)
    assert.equal(excluded.status, 200)
    assert.equal(excluded.body.total, 2)
  })

  it('paginates results', async () => {
    const firstPage = await request(app).get('/api/doctors?page=1&limit=1')

    assert.equal(firstPage.body.count, 1)
    assert.equal(firstPage.body.total, 2)
    assert.equal(firstPage.body.pages, 2)
  })

  it('returns a single approved doctor and hides pending profiles', async () => {
    const approved = await doctorModel.findOne({ email: baseDoctor.email })
    const pending = await doctorModel.findOne({ email: 'pending.review@example.com' })
    const found = await request(app).get(`/api/doctors/${approved._id}`)
    const hidden = await request(app).get(`/api/doctors/${pending._id}`)
    const invalid = await request(app).get('/api/doctors/not-an-object-id')

    assert.equal(found.status, 200)
    assert.equal(found.body.doctor.name, 'Dr. Alice Skin')
    assert.equal(hidden.status, 404)
    assert.equal(invalid.status, 400)
  })

  it('returns the supported specialities', async () => {
    const response = await request(app).get('/api/doctors/specialities')

    assert.equal(response.status, 200)
    assert.ok(response.body.specialities.includes('General physician'))
    assert.ok(response.body.specialities.includes('Dermatologist'))
  })

  it('rejects an unsupported speciality query', async () => {
    const response = await request(app).get('/api/doctors?speciality=Unknown')

    assert.equal(response.status, 400)
    assert.equal(response.body.success, false)
  })

  it('hides approved doctors whose linked user account is inactive', async () => {
    const inactiveUser = await userModel.create({
      name: 'Dr. Inactive Link',
      email: 'inactive.link@example.com',
      password: 'Doctor123',
      role: 'doctor',
      isActive: false
    })
    const inactiveDoctor = await doctorModel.create({
      ...baseDoctor,
      name: 'Dr. Inactive Link',
      email: 'inactive.link@example.com',
      user: inactiveUser._id,
      available: true,
      verification: { status: 'approved' }
    })

    const list = await request(app).get('/api/doctors')
    assert.equal(list.status, 200)
    assert.equal(list.body.total, 2)
    assert.ok(list.body.doctors.every((doctor) => String(doctor._id) !== String(inactiveDoctor._id)))

    const single = await request(app).get(`/api/doctors/${inactiveDoctor._id}`)
    assert.equal(single.status, 404)
  })
})
