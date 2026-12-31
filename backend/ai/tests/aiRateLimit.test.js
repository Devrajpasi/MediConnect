import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import request from 'supertest'
import bcrypt from 'bcrypt'

import { clearCollections, setupTestDB, teardownTestDB } from '../../tests/setup.js'
import userModel from '../../models/userModel.js'
import doctorModel from '../../models/doctorModel.js'
import appointmentModel from '../../models/appointmentModel.js'
import { signToken } from '../../utils/jwt.js'
import { errorHandler, notFound } from '../../middlewares/errorMiddleware.js'
import { getAiConfig } from '../config.js'
import { createAiRouter } from '../routes/aiRoutes.js'
import aiConsultationSummaryModel from '../models/aiConsultationSummaryModel.js'

const VALID_SUMMARY = {
  soapNote: {
    subjective: 'Reports itchy rash for 3 days.',
    objective: 'Red patches on forearm.',
    assessment: '',
    plan: 'Apply prescribed cream twice daily.'
  },
  patientSummary: 'You have had an itchy rash for 3 days. Red patches are on your arm. Use the cream your doctor gave you twice a day.',
  followUpInstructions: ['Return if the rash spreads or does not improve in 5 days.'],
  medicationsMentioned: ['Hydrocortisone cream']
}

const makeConfig = (overrides = {}) => ({
  ...getAiConfig(),
  enabled: true,
  provider: 'gemini',
  model: 'test-model-env',
  keys: { gemini: 'test-fake-gemini-key' },
  maxSteps: 6,
  rateLimit: { windowMs: 60000, maxRequests: 100 },
  confirmationTtlMs: 300000,
  clinic: {
    timeZone: 'Asia/Kolkata',
    openHour: 10,
    closeHour: 21,
    slotMinutes: 30,
    maxBookingDays: 7
  },
  ...overrides
})

const makeProvider = () => ({
  name: 'gemini',
  model: 'mock',
  generate: async () => ({ text: JSON.stringify(VALID_SUMMARY), toolCalls: [] })
})

const createApp = ({ getConfig, providerFactory }) => {
  const app = express()
  app.use(express.json({ limit: '1mb' }))
  app.use('/api/ai', createAiRouter({ getConfig, providerFactory }))
  app.use(notFound)
  app.use(errorHandler)
  return app
}

const createFixtures = async () => {
  const hash = await bcrypt.hash('Password123', 4)

  const patient = await userModel.create({
    name: 'Riya Sharma',
    email: 'riya.sharma@example.com',
    password: hash,
    role: 'patient'
  })
  const doctorUser = await userModel.create({
    name: 'Dr. Asha Skin',
    email: 'asha@example.com',
    password: hash,
    role: 'doctor'
  })
  const doctor = await doctorModel.create({
    user: doctorUser._id,
    name: 'Dr. Asha Skin',
    email: 'asha@example.com',
    speciality: 'Dermatologist',
    degree: 'MBBS, MD',
    experience: '8 Years',
    about: 'Experienced skin specialist helping patients with dermatology care.',
    fee: 500,
    available: true,
    verification: { status: 'approved' }
  })
  const slotStart = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const appointment = await appointmentModel.create({
    patient: patient._id,
    doctor: doctor._id,
    slotDate: slotStart.toISOString().slice(0, 10),
    slotTime: '10:00 AM',
    slotStart,
    fee: 500,
    status: 'completed'
  })

  return {
    patientToken: signToken(patient),
    doctorToken: signToken(doctorUser),
    appointment
  }
}

describe('AI rate-limit bucket isolation (mocked provider, no external calls)', () => {
  before(async () => {
    await setupTestDB()
    await aiConsultationSummaryModel.init()
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
  })

  it('isolates read-only summary GETs in a separate rate-limit bucket from patient chat', async () => {
    const f = await createFixtures()
    const provider = makeProvider()
    const app = createApp({
      getConfig: () => makeConfig({ rateLimit: { windowMs: 60000, maxRequests: 2 } }),
      providerFactory: () => provider
    })

    const created = await request(app)
      .post(`/api/ai/consultations/${f.appointment._id}/summarize`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
      .send({ notes: 'Itchy rash for 3 days. Red patches on forearm. Use hydrocortisone cream twice daily.' })
    assert.equal(created.status, 201)
    const approved = await request(app)
      .post(`/api/ai/consultation-summaries/${created.body.summary.id}/approve`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal(approved.status, 200)

    const chat = () => request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${f.patientToken}`)
      .send({ message: 'Hello' })
    const patientSummary = () => request(app)
      .get(`/api/ai/consultations/${f.appointment._id}/summary`)
      .set('Authorization', `Bearer ${f.patientToken}`)

    assert.equal((await chat()).status, 200)
    assert.equal((await chat()).status, 200)
    const chatBlocked = await chat()
    assert.equal(chatBlocked.status, 429)
    assert.ok(chatBlocked.headers['retry-after'])

    // Chat exhaustion must not block read-only summary GETs.
    assert.equal((await patientSummary()).status, 200)
    assert.equal((await patientSummary()).status, 200)
    const readBlocked = await patientSummary()
    assert.equal(readBlocked.status, 429)
    assert.ok(readBlocked.headers['retry-after'])

    // Doctor summary reads share the read-only bucket, not the chat/action bucket.
    const doctorSummary = () => request(app)
      .get(`/api/ai/consultations/${f.appointment._id}/summary/doctor`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal((await doctorSummary()).status, 200)
    assert.equal((await doctorSummary()).status, 200)
    assert.equal((await doctorSummary()).status, 429)

    // Reverse isolation: summary read exhaustion must not consume the chat bucket.
    const freshApp = createApp({
      getConfig: () => makeConfig({ rateLimit: { windowMs: 60000, maxRequests: 1 } }),
      providerFactory: () => provider
    })
    assert.equal((await request(freshApp)
      .get(`/api/ai/consultations/${f.appointment._id}/summary`)
      .set('Authorization', `Bearer ${f.patientToken}`)).status, 200)
    assert.equal((await request(freshApp)
      .get(`/api/ai/consultations/${f.appointment._id}/summary`)
      .set('Authorization', `Bearer ${f.patientToken}`)).status, 429)
    assert.equal((await request(freshApp)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${f.patientToken}`)
      .send({ message: 'Hello' })).status, 200)
  })
})
