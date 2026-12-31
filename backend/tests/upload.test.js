import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcrypt'
import { v2 as cloudinary } from 'cloudinary'
import request from 'supertest'
import app from '../server.js'
import doctorModel from '../models/doctorModel.js'
import userModel from '../models/userModel.js'
import { clearCollections, setupTestDB, teardownTestDB } from './setup.js'

const pngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64'
)
const imageUrl = 'https://res.cloudinary.com/mediconnect/image/upload/v1/mediconnect/avatar.png'

const patient = {
  name: 'Upload Patient',
  email: 'upload.patient@example.com',
  password: 'Patient123',
  role: 'patient'
}

const doctor = {
  name: 'Dr. Upload',
  email: 'upload.doctor@example.com',
  password: 'Doctor123',
  role: 'doctor'
}

describe('Image upload API', () => {
  let token
  const originalConfig = cloudinary.config
  const originalUpload = cloudinary.uploader.upload

  before(async () => {
    await setupTestDB()
    // Keep tests offline: stub both config detection and the external upload call.
    cloudinary.config = () => ({ cloud_name: 'test-cloud', api_key: 'test-key', api_secret: 'test-secret' })
    cloudinary.uploader.upload = async () => ({ secure_url: imageUrl, public_id: 'mediconnect/test' })
  })

  after(async () => {
    cloudinary.config = originalConfig
    cloudinary.uploader.upload = originalUpload
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
    const registered = await request(app).post('/api/auth/register').send(patient)
    token = registered.body.token
  })

  it('requires authentication', async () => {
    const response = await request(app)
      .post('/api/upload/image')
      .attach('image', pngBuffer, 'avatar.png')

    assert.equal(response.status, 401)
  })

  it('rejects requests without an image', async () => {
    const response = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${token}`)

    assert.equal(response.status, 400)
    assert.match(response.body.message, /choose an image/i)
  })

  it('rejects unsupported file types before uploading', async () => {
    const response = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', Buffer.from('not an image'), 'notes.txt')

    assert.equal(response.status, 400)
    assert.match(response.body.message, /JPEG, PNG, WebP and GIF/i)
  })

  it('uploads an image and returns a hosted URL', async () => {
    const response = await request(app)
      .post('/api/upload/image')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', pngBuffer, 'avatar.png')

    assert.equal(response.status, 200)
    assert.equal(response.body.success, true)
    assert.equal(response.body.image, imageUrl)
    assert.equal(response.body.publicId, 'mediconnect/test')
  })

  it('persists an uploaded URL through the patient profile endpoint', async () => {
    const profile = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ image: imageUrl })

    assert.equal(profile.status, 200)
    assert.equal(profile.body.user.image, imageUrl)

    const stored = await userModel.findOne({ email: patient.email })
    assert.equal(stored.image, imageUrl)
  })

  it('updates a doctor image without forcing re-verification', async () => {
    const hashedPassword = await bcrypt.hash(doctor.password, 10)
    const doctorUser = await userModel.create({
      name: doctor.name,
      email: doctor.email,
      password: hashedPassword,
      role: 'doctor',
      isActive: true
    })
    await doctorModel.create({
      user: doctorUser._id,
      name: doctor.name,
      email: doctor.email,
      speciality: 'General physician',
      degree: 'MBBS',
      experience: '5 Years',
      about: 'General physician offering online consultations.',
      fee: 40,
      available: true,
      image: '',
      verification: { status: 'approved' }
    })

    const login = await request(app).post('/api/auth/login').send({
      email: doctor.email,
      password: doctor.password
    })
    assert.equal(login.status, 200)

    const response = await request(app)
      .patch('/api/doctor-dashboard/me')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ image: imageUrl })

    assert.equal(response.status, 200)
    assert.equal(response.body.doctor.image, imageUrl)
    assert.equal(response.body.doctor.verification.status, 'approved')
    assert.equal(response.body.doctor.available, true)
    assert.equal(response.body.user.image, imageUrl)

    const storedDoctor = await doctorModel.findOne({ email: doctor.email })
    const storedUser = await userModel.findOne({ email: doctor.email })
    assert.equal(storedDoctor.image, imageUrl)
    assert.equal(storedUser.image, imageUrl)
  })
})
