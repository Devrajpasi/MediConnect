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
import aiAuditLogModel from '../models/aiAuditLogModel.js'
import aiConsultationSummaryModel from '../models/aiConsultationSummaryModel.js'
import {
  MAX_FOLLOW_UP_ITEMS,
  MAX_SUMMARY_NOTES_LENGTH
} from '../middlewares/aiValidation.js'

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

const makeProvider = (responses = []) => {
  const calls = []
  const queue = [...responses]
  return {
    calls,
    name: 'gemini',
    model: 'mock',
    generate: async (call) => {
      calls.push(call)
      const next = queue.length > 1 ? queue.shift() : queue[0]
      const text = typeof next === 'function' ? next(calls.length) : next || JSON.stringify(VALID_SUMMARY)
      return { text, toolCalls: [] }
    }
  }
}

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
    role: 'patient',
    phone: '9876543210',
    address: { line1: '42 Oak Street', city: 'Mumbai', state: 'MH', pincode: '400001' }
  })
  const otherPatient = await userModel.create({
    name: 'Meera Iyer',
    email: 'meera.iyer@example.com',
    password: hash,
    role: 'patient'
  })
  const doctorUser = await userModel.create({
    name: 'Dr. Asha Skin',
    email: 'asha@example.com',
    password: hash,
    role: 'doctor',
    phone: '9123456789',
    address: { line1: '12 Medical Road', city: 'Pune', state: 'MH', pincode: '411001' }
  })
  const otherDoctorUser = await userModel.create({
    name: 'Dr. Vikram Neuro',
    email: 'vikram@example.com',
    password: hash,
    role: 'doctor'
  })
  const adminUser = await userModel.create({
    name: 'Admin User',
    email: 'admin@example.com',
    password: hash,
    role: 'admin'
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
    address: { line1: '12 Medical Road', city: 'Pune', state: 'MH', pincode: '411001' },
    verification: { status: 'approved' }
  })
  const otherDoctor = await doctorModel.create({
    user: otherDoctorUser._id,
    name: 'Dr. Vikram Neuro',
    email: 'vikram@example.com',
    speciality: 'Neurologist',
    degree: 'MBBS, DM',
    experience: '10 Years',
    about: 'Experienced neurologist caring for headache and nerve concerns.',
    fee: 800,
    available: true,
    verification: { status: 'approved' }
  })

  const pastStart = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000)

  const appointment = await appointmentModel.create({
    patient: patient._id,
    doctor: doctor._id,
    slotDate: pastStart.toISOString().slice(0, 10),
    slotTime: '10:00 AM',
    slotStart: pastStart,
    fee: 500,
    status: 'completed'
  })
  const cancelledAppointment = await appointmentModel.create({
    patient: patient._id,
    doctor: doctor._id,
    slotDate: pastStart.toISOString().slice(0, 10),
    slotTime: '11:00 AM',
    slotStart: new Date(pastStart.getTime() + 3600000),
    fee: 500,
    status: 'cancelled',
    cancelledAt: new Date()
  })
  const futureAppointment = await appointmentModel.create({
    patient: patient._id,
    doctor: doctor._id,
    slotDate: futureStart.toISOString().slice(0, 10),
    slotTime: '10:00 AM',
    slotStart: futureStart,
    fee: 500,
    status: 'booked'
  })
  const otherDoctorAppointment = await appointmentModel.create({
    patient: patient._id,
    doctor: otherDoctor._id,
    slotDate: pastStart.toISOString().slice(0, 10),
    slotTime: '12:00 PM',
    slotStart: new Date(pastStart.getTime() + 7200000),
    fee: 800,
    status: 'completed'
  })

  return {
    patient,
    patientToken: signToken(patient),
    otherPatientToken: signToken(otherPatient),
    doctorUser,
    doctor,
    doctorToken: signToken(doctorUser),
    otherDoctorToken: signToken(otherDoctorUser),
    adminToken: signToken(adminUser),
    appointment,
    cancelledAppointment,
    futureAppointment,
    otherDoctorAppointment
  }
}

const summarize = (app, token, appointmentId, notes = 'Itchy rash for 3 days. Red patches on forearm. Use hydrocortisone cream twice daily.') =>
  request(app)
    .post(`/api/ai/consultations/${appointmentId}/summarize`)
    .set('Authorization', `Bearer ${token}`)
    .send({ notes })

describe('Doctor consultation summarizer (mocked provider, no external calls)', () => {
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

  it('keeps existing patient routes patient-only and blocks non-doctors on new doctor routes', async () => {
    const f = await createFixtures()
    const provider = makeProvider([JSON.stringify(VALID_SUMMARY)])
    const app = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => provider
    })

    const patientOnlyRoutes = [
      ['post', '/api/ai/chat', { message: 'hi' }],
      ['post', '/api/ai/triage', { symptoms: 'rash' }],
      ['post', `/api/ai/confirmations/${f.appointment._id}/confirm`, {}],
      ['post', `/api/ai/confirmations/${f.appointment._id}/reject`, {}]
    ]

    for (const [method, path, body] of patientOnlyRoutes) {
      assert.equal((await request(app)[method](path).send(body)).status, 401)
      assert.equal((await request(app)[method](path).set('Authorization', `Bearer ${f.doctorToken}`).send(body)).status, 403)
      assert.equal((await request(app)[method](path).set('Authorization', `Bearer ${f.adminToken}`).send(body)).status, 403)
    }

    const doctorOnlyRoutes = [
      ['post', `/api/ai/consultations/${f.appointment._id}/summarize`, { notes: 'Rash on arm.' }],
      ['patch', `/api/ai/consultation-summaries/${f.appointment._id}`, { patientSummary: 'Updated' }],
      ['post', `/api/ai/consultation-summaries/${f.appointment._id}/approve`, {}],
      ['post', `/api/ai/consultation-summaries/${f.appointment._id}/discard`, {}]
    ]

    for (const [method, path, body] of doctorOnlyRoutes) {
      assert.equal((await request(app)[method](path).send(body)).status, 401)
      assert.equal((await request(app)[method](path).set('Authorization', `Bearer ${f.patientToken}`).send(body)).status, 403)
      assert.equal((await request(app)[method](path).set('Authorization', `Bearer ${f.adminToken}`).send(body)).status, 403)
    }

    assert.equal(provider.calls.length, 0)
  })

  it('rejects cross-doctor summarization, cancelled and not-yet-started appointments', async () => {
    const f = await createFixtures()
    const provider = makeProvider()
    const app = createApp({ getConfig: () => makeConfig(), providerFactory: () => provider })

    const crossDoctor = await summarize(app, f.otherDoctorToken, f.appointment._id)
    assert.equal(crossDoctor.status, 404)

    const cancelled = await summarize(app, f.doctorToken, f.cancelledAppointment._id)
    assert.equal(cancelled.status, 400)
    assert.match(cancelled.body.message, /cancelled/i)

    const future = await summarize(app, f.doctorToken, f.futureAppointment._id)
    assert.equal(future.status, 400)
    assert.match(future.body.message, /after the appointment has started/i)

    assert.equal(provider.calls.length, 0)
  })

  it('retries invalid LLM JSON once, then fails clearly when still invalid', async () => {
    const f = await createFixtures()
    const retryProvider = makeProvider(['not-json', JSON.stringify(VALID_SUMMARY)])
    const retryApp = createApp({ getConfig: () => makeConfig(), providerFactory: () => retryProvider })

    const ok = await summarize(retryApp, f.doctorToken, f.appointment._id)
    assert.equal(ok.status, 201)
    assert.equal(ok.body.summary.status, 'draft')
    assert.equal(retryProvider.calls.length, 2)
    assert.equal(retryProvider.calls[1].messages.length, 3)

    const failProvider = makeProvider(['{broken', '{still broken'])
    const failApp = createApp({ getConfig: () => makeConfig(), providerFactory: () => failProvider })
    const failed = await summarize(failApp, f.doctorToken, f.appointment._id)
    assert.equal(failed.status, 502)
    assert.match(failed.body.message, /invalid consultation summary after retry/i)
    assert.equal(failProvider.calls.length, 2)
  })

  it('caps LLM output sizes and preserves empty SOAP sections and empty arrays', async () => {
    const f = await createFixtures()
    const emptySections = {
      ...VALID_SUMMARY,
      soapNote: { subjective: '', objective: '', assessment: 'Dry skin noted.', plan: '' },
      followUpInstructions: [],
      medicationsMentioned: []
    }
    const okApp = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => makeProvider([JSON.stringify(emptySections)])
    })
    const ok = await summarize(okApp, f.doctorToken, f.appointment._id)
    assert.equal(ok.status, 201)
    assert.equal(ok.body.summary.soapNote.subjective, '')
    assert.equal(ok.body.summary.soapNote.assessment, 'Dry skin noted.')
    assert.deepEqual(ok.body.summary.followUpInstructions, [])
    assert.deepEqual(ok.body.summary.medicationsMentioned, [])

    const oversized = {
      ...VALID_SUMMARY,
      patientSummary: 'x'.repeat(1501)
    }
    const tooLongApp = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => makeProvider([JSON.stringify(oversized), JSON.stringify(oversized)])
    })
    const tooLong = await summarize(tooLongApp, f.doctorToken, f.appointment._id)
    assert.equal(tooLong.status, 502)

    const tooManyFollowUps = {
      ...VALID_SUMMARY,
      followUpInstructions: Array.from({ length: MAX_FOLLOW_UP_ITEMS + 1 }, (_, i) => `Follow up ${i}`)
    }
    const tooManyApp = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => makeProvider([JSON.stringify(tooManyFollowUps), JSON.stringify(tooManyFollowUps)])
    })
    assert.equal((await summarize(tooManyApp, f.doctorToken, f.appointment._id)).status, 502)

    const extraKey = { ...VALID_SUMMARY, doctorId: 'spoofed' }
    const extraKeyApp = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => makeProvider([JSON.stringify(extraKey), JSON.stringify(extraKey)])
    })
    assert.equal((await summarize(extraKeyApp, f.doctorToken, f.appointment._id)).status, 502)

    const missingSoapKey = {
      ...VALID_SUMMARY,
      soapNote: { subjective: 'Rash', assessment: '', plan: '' }
    }
    const missingApp = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => makeProvider([JSON.stringify(missingSoapKey), JSON.stringify(missingSoapKey)])
    })
    assert.equal((await summarize(missingApp, f.doctorToken, f.appointment._id)).status, 502)
  })

  it('caps input length, rejects extra body fields and sets doctorEdited on edits', async () => {
    const f = await createFixtures()
    const app = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => makeProvider([JSON.stringify(VALID_SUMMARY)])
    })

    assert.equal((await summarize(app, f.doctorToken, f.appointment._id, '')).status, 400)
    assert.equal(
      (await summarize(app, f.doctorToken, f.appointment._id, 'a'.repeat(MAX_SUMMARY_NOTES_LENGTH + 1))).status,
      400
    )
    const extraBody = await request(app)
      .post(`/api/ai/consultations/${f.appointment._id}/summarize`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
      .send({ notes: 'Rash', doctorId: String(f.doctor._id), patientId: String(f.patient._id) })
    assert.equal(extraBody.status, 400)

    const created = await summarize(app, f.doctorToken, f.appointment._id, 'a'.repeat(MAX_SUMMARY_NOTES_LENGTH))
    assert.equal(created.status, 201)
    const id = created.body.summary.id
    assert.equal(created.body.summary.doctorEdited, false)
    assert.equal(created.body.summary.aiGenerated, true)

    const edited = await request(app)
      .patch(`/api/ai/consultation-summaries/${id}`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
      .send({ soapNote: { assessment: 'Contact dermatitis suspected.' }, patientSummary: 'Your arm has a rash.' })
    assert.equal(edited.status, 200)
    assert.equal(edited.body.summary.doctorEdited, true)
    assert.equal(edited.body.summary.soapNote.assessment, 'Contact dermatitis suspected.')
    assert.equal(edited.body.summary.soapNote.objective, VALID_SUMMARY.soapNote.objective)

    const forbiddenEdit = await request(app)
      .patch(`/api/ai/consultation-summaries/${id}`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
      .send({ status: 'approved', doctorEdited: false })
    assert.equal(forbiddenEdit.status, 400)

    const otherDoctorEdit = await request(app)
      .patch(`/api/ai/consultation-summaries/${id}`)
      .set('Authorization', `Bearer ${f.otherDoctorToken}`)
      .send({ patientSummary: 'Tampered' })
    assert.equal(otherDoctorEdit.status, 404)
  })

  it('redacts known names, emails, phones and addresses before the LLM call and in audit logs', async () => {
    const f = await createFixtures()
    const provider = makeProvider([JSON.stringify(VALID_SUMMARY)])
    const app = createApp({ getConfig: () => makeConfig(), providerFactory: () => provider })

    const notes = [
      'Patient Riya Sharma (riya.sharma@example.com, 9876543210) lives at 42 Oak Street, Mumbai 400001.',
      'Seen by Dr. Asha Skin (asha@example.com, 9123456789) at 12 Medical Road, Pune.',
      'Reports itchy rash for 3 days. Red patches on forearm. Use hydrocortisone cream twice daily.'
    ].join('\n')

    const res = await summarize(app, f.doctorToken, f.appointment._id, notes)
    assert.equal(res.status, 201)
    assert.equal(provider.calls.length, 1)

    const sentText = JSON.stringify(provider.calls[0])
    for (const pii of [
      'Riya Sharma', 'riya.sharma@example.com', '9876543210', '42 Oak Street', '400001',
      'Asha Skin', 'asha@example.com', '9123456789', '12 Medical Road'
    ]) {
      assert.equal(sentText.includes(pii), false, `PII leaked to LLM: ${pii}`)
    }
    assert.ok(sentText.includes('[REDACTED_NAME]'))
    assert.ok(sentText.includes('[REDACTED_EMAIL]'))
    assert.ok(sentText.includes('[REDACTED_PHONE]'))
    assert.ok(sentText.includes('[REDACTED_ADDRESS]'))
    assert.ok(sentText.includes('itchy rash for 3 days'))

    const logs = await aiAuditLogModel.find({}).lean()
    const logsText = JSON.stringify(logs)
    for (const sensitive of ['itchy rash for 3 days', 'Riya Sharma', VALID_SUMMARY.patientSummary]) {
      assert.equal(logsText.includes(sensitive), false, `Sensitive text leaked into audit logs: ${sensitive}`)
    }
    assert.equal(logs.length, 1)
    assert.match(logs[0].sanitizedArgs.notes, /^\[REDACTED len=\d+ sha256=/)
  })

  it('keeps drafts private, approves atomically once, and exposes only approved patient fields', async () => {
    const f = await createFixtures()
    const app = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => makeProvider([JSON.stringify(VALID_SUMMARY)])
    })

    const created = await summarize(app, f.doctorToken, f.appointment._id)
    assert.equal(created.status, 201)
    const id = created.body.summary.id

    // Drafts are invisible to patient, other doctor and admin.
    assert.equal((await request(app).get(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.patientToken}`)).status, 404)
    assert.equal((await request(app).get(`/api/ai/consultations/${f.appointment._id}/summary`).set('Authorization', `Bearer ${f.patientToken}`)).status, 404)
    assert.equal((await request(app).get(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.otherDoctorToken}`)).status, 404)
    assert.equal((await request(app).get(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.adminToken}`)).status, 404)
    assert.equal((await request(app).get(`/api/ai/consultations/${f.appointment._id}/summary`).set('Authorization', `Bearer ${f.adminToken}`)).status, 404)

    const doctorView = await request(app).get(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal(doctorView.status, 200)
    assert.equal(doctorView.body.summary.status, 'draft')
    assert.ok(doctorView.body.summary.soapNote)

    const approve1 = await request(app).post(`/api/ai/consultation-summaries/${id}/approve`).set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal(approve1.status, 200)
    assert.equal(approve1.body.summary.status, 'approved')
    assert.ok(approve1.body.summary.approvedAt)

    const approve2 = await request(app).post(`/api/ai/consultation-summaries/${id}/approve`).set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal(approve2.status, 409)
    assert.match(approve2.body.message, /already been approved/i)

    const editApproved = await request(app).patch(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.doctorToken}`).send({ patientSummary: 'Changed' })
    assert.equal(editApproved.status, 409)

    const discardApproved = await request(app).post(`/api/ai/consultation-summaries/${id}/discard`).set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal(discardApproved.status, 409)

    const regenerate = await summarize(app, f.doctorToken, f.appointment._id)
    assert.equal(regenerate.status, 409)

    for (const path of [
      `/api/ai/consultation-summaries/${id}`,
      `/api/ai/consultations/${f.appointment._id}/summary`
    ]) {
      const patientView = await request(app).get(path).set('Authorization', `Bearer ${f.patientToken}`)
      assert.equal(patientView.status, 200)
      assert.deepEqual(Object.keys(patientView.body.summary).sort(), [
        'followUpInstructions',
        'medicationsMentioned',
        'patientSummary'
      ])
      assert.equal(patientView.body.summary.patientSummary, VALID_SUMMARY.patientSummary)
      assert.deepEqual(patientView.body.summary.followUpInstructions, VALID_SUMMARY.followUpInstructions)
      assert.deepEqual(patientView.body.summary.medicationsMentioned, VALID_SUMMARY.medicationsMentioned)
      assert.equal(JSON.stringify(patientView.body).includes('soapNote'), false)
    }

    // Another patient cannot read this summary by id or by appointment.
    const otherPatientById = await request(app).get(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.otherPatientToken}`)
    assert.equal(otherPatientById.status, 404)
    const otherPatientByAppointment = await request(app).get(`/api/ai/consultations/${f.appointment._id}/summary`).set('Authorization', `Bearer ${f.otherPatientToken}`)
    assert.equal(otherPatientByAppointment.status, 404)

    const logs = await aiAuditLogModel.find({}).lean()
    assert.ok(logs.some((log) => log.toolName === 'consultation_summarize' && log.status === 'ok'))
    assert.ok(logs.some((log) => log.toolName === 'consultation_summary_approve' && log.status === 'ok'))
    assert.ok(logs.some((log) => log.toolName === 'consultation_summary_approve' && log.status === 'validation_error'))
    assert.ok(logs.some((log) => log.toolName === 'consultation_summary_get' && log.resultSummary?.visibility === 'patient_approved_fields'))
  })

  it('loads an existing draft or approved summary by appointment for the owning doctor only', async () => {
    const f = await createFixtures()
    const provider = makeProvider([JSON.stringify(VALID_SUMMARY)])
    const app = createApp({
      getConfig: () => makeConfig(),
      providerFactory: () => provider
    })
    const doctorGet = () => request(app)
      .get(`/api/ai/consultations/${f.appointment._id}/summary/doctor`)
      .set('Authorization', `Bearer ${f.doctorToken}`)

    // No summary yet -> 404 so the panel shows the notes form.
    assert.equal((await doctorGet()).status, 404)
    assert.equal(provider.calls.length, 0)

    const created = await summarize(app, f.doctorToken, f.appointment._id)
    assert.equal(created.status, 201)
    const draftView = await doctorGet()
    assert.equal(draftView.status, 200)
    assert.equal(draftView.body.summary.id, created.body.summary.id)
    assert.equal(draftView.body.summary.status, 'draft')
    assert.equal(draftView.body.summary.soapNote.subjective, VALID_SUMMARY.soapNote.subjective)
    assert.equal(draftView.body.summary.patientSummary, VALID_SUMMARY.patientSummary)

    // Other roles cannot load the doctor summary view.
    assert.equal((await request(app)
      .get(`/api/ai/consultations/${f.appointment._id}/summary/doctor`)
      .send()).status, 401)
    assert.equal((await request(app)
      .get(`/api/ai/consultations/${f.appointment._id}/summary/doctor`)
      .set('Authorization', `Bearer ${f.patientToken}`)).status, 403)
    assert.equal((await request(app)
      .get(`/api/ai/consultations/${f.appointment._id}/summary/doctor`)
      .set('Authorization', `Bearer ${f.adminToken}`)).status, 403)
    assert.equal((await request(app)
      .get(`/api/ai/consultations/${f.appointment._id}/summary/doctor`)
      .set('Authorization', `Bearer ${f.otherDoctorToken}`)).status, 404)

    const approved = await request(app)
      .post(`/api/ai/consultation-summaries/${created.body.summary.id}/approve`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal(approved.status, 200)
    const approvedView = await doctorGet()
    assert.equal(approvedView.status, 200)
    assert.equal(approvedView.body.summary.status, 'approved')
    assert.ok(approvedView.body.summary.approvedAt)

    const logs = await aiAuditLogModel
      .find({ toolName: 'consultation_summary_get_doctor_appointment' })
      .lean()
    assert.ok(logs.some((log) => log.status === 'ok' && log.resultSummary?.visibility === 'doctor_full'))
    assert.ok(logs.some((log) => log.status === 'validation_error'))
    const logsText = JSON.stringify(logs)
    assert.equal(logsText.includes(VALID_SUMMARY.patientSummary), false)
    assert.equal(logsText.includes('Itchy rash'), false)
  })

  it('supports discarding a draft and returning 503 for all summary routes when AI is disabled', async () => {
    const f = await createFixtures()
    const provider = makeProvider([JSON.stringify(VALID_SUMMARY)])
    const enabledApp = createApp({ getConfig: () => makeConfig(), providerFactory: () => provider })
    const created = await summarize(enabledApp, f.doctorToken, f.appointment._id)
    assert.equal(created.status, 201)
    const id = created.body.summary.id

    const discarded = await request(enabledApp)
      .post(`/api/ai/consultation-summaries/${id}/discard`)
      .set('Authorization', `Bearer ${f.doctorToken}`)
    assert.equal(discarded.status, 200)
    assert.equal(discarded.body.status, 'discarded')
    assert.equal((await request(enabledApp).get(`/api/ai/consultations/${f.appointment._id}/summary`).set('Authorization', `Bearer ${f.patientToken}`)).status, 404)

    const disabledApp = createApp({
      getConfig: () => makeConfig({ enabled: false }),
      providerFactory: () => provider
    })
    const checks = await Promise.all([
      summarize(disabledApp, f.doctorToken, f.appointment._id),
      request(disabledApp).patch(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.doctorToken}`).send({ patientSummary: 'x' }),
      request(disabledApp).post(`/api/ai/consultation-summaries/${id}/approve`).set('Authorization', `Bearer ${f.doctorToken}`),
      request(disabledApp).post(`/api/ai/consultation-summaries/${id}/discard`).set('Authorization', `Bearer ${f.doctorToken}`),
      request(disabledApp).get(`/api/ai/consultation-summaries/${id}`).set('Authorization', `Bearer ${f.doctorToken}`),
      request(disabledApp).get(`/api/ai/consultations/${f.appointment._id}/summary`).set('Authorization', `Bearer ${f.patientToken}`)
    ])
    for (const res of checks) {
      assert.equal(res.status, 503)
      assert.equal(res.body.success, false)
    }
  })
})
