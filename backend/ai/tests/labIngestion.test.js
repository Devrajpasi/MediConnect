import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import request from 'supertest'
import bcrypt from 'bcrypt'

import { clearCollections, setupTestDB, teardownTestDB } from '../../tests/setup.js'
import userModel from '../../models/userModel.js'
import doctorModel from '../../models/doctorModel.js'
import { signToken } from '../../utils/jwt.js'
import { errorHandler, notFound } from '../../middlewares/errorMiddleware.js'
import { AppError } from '../../utils/AppError.js'
import { createAiRouter } from '../routes/aiRoutes.js'
import aiLabDocumentModel from '../models/aiLabDocumentModel.js'
import aiLabChunkModel from '../models/aiLabChunkModel.js'
import aiAuditLogModel from '../models/aiAuditLogModel.js'
import { createGeminiProvider, normalizeEmbedding } from '../providers/gemini.js'
import { chunkLabPages } from '../services/labChunker.js'
import { extractPdfPages } from '../services/pdfText.js'
import { redactConsultationNotes } from '../services/redaction.js'
import {
  MAX_LAB_CHUNKS_PER_PATIENT,
  MAX_LAB_DOCS_PER_PATIENT,
  MAX_LAB_FILE_BYTES,
  MAX_LAB_PAGES
} from '../middlewares/labValidation.js'

const makeConfig = () => ({
  enabled: true,
  provider: 'gemini',
  model: 'fake-llm-model',
  keys: { gemini: 'fake-api-key' },
  timeoutMs: 2000,
  rateLimit: { windowMs: 60000, maxRequests: 100 },
  embedding: { model: 'gemini-embedding-001', dimension: 8 }
})

const fakeEmbedding = (text) => {
  // Deterministic tiny fake vector so no network calls are needed.
  const values = Array.from({ length: 12 }, (_, index) =>
    Math.sin((text.charCodeAt(index % text.length) || 1) * (index + 1)) + 2
  )
  return normalizeEmbedding(values, 8)
}

const makeEmbeddingProvider = ({ failAfter = Infinity } = {}) => {
  let calls = 0
  return {
    generate: async () => ({ text: '{}', toolCalls: [] }),
    embedTexts: async (texts) => {
      calls += 1
      if (calls > failAfter) {
        throw new Error('Simulated embedding provider failure with SECRET_LAB_VALUE 12.4 mg/dL')
      }
      return texts.map(fakeEmbedding)
    },
    get calls() { return calls }
  }
}

const createApp = ({
  getConfig = makeConfig,
  providerFactory,
  labDeps = {}
} = {}) => {
  const app = express()
  app.use(express.json({ limit: '1mb' }))
  app.use('/api/ai', createAiRouter({
    getConfig,
    providerFactory: providerFactory || (() => makeEmbeddingProvider()),
    labDeps
  }))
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
  const doctorUser = await userModel.create({
    name: 'Dr. Asha Skin',
    email: 'asha@example.com',
    password: hash,
    role: 'doctor'
  })
  await doctorModel.create({
    user: doctorUser._id,
    name: 'Dr. Asha Skin',
    email: 'asha@example.com',
    speciality: 'Dermatologist',
    degree: 'MBBS, MD',
    experience: '8 Years',
    about: 'Experienced dermatologist.',
    fee: 500,
    available: true,
    verification: { status: 'approved' }
  })
  const adminUser = await userModel.create({
    name: 'Admin User',
    email: 'admin@example.com',
    password: hash,
    role: 'admin'
  })

  return {
    patient,
    patientToken: signToken(patient),
    doctorToken: signToken(doctorUser),
    adminToken: signToken(adminUser)
  }
}

// Minimal valid PDF generator with selectable page count (tiny FAKE fixtures only).
const makeTinyPdf = (pages = [['FAKE LAB REPORT', 'Glucose 95 mg/dL']]) => {
  const escapePdf = (line) => String(line).replace(/[\\()]/g, '\\$&')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`
  ]
  pages.forEach((lines, i) => {
    const pageNum = 3 + i * 3
    const contentNum = pageNum + 1
    const fontNum = pageNum + 2
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontNum} 0 R >> >> /Contents ${contentNum} 0 R >>`
    )
    const ops = ['BT', '/F1 10 Tf', '50 750 Td']
    lines.forEach((line, index) => {
      if (index > 0) ops.push('0 -14 Td')
      ops.push(`(${escapePdf(line)}) Tj`)
    })
    ops.push('ET')
    const stream = ops.join('\n')
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`)
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  })

  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xrefOffset = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

const stubExtract = (pageTexts) => async () => ({
  pageCount: pageTexts.length,
  pages: pageTexts.map((text, index) => ({ page: index + 1, text }))
})

const LAB_TEXT = [
  'FAKE LAB REPORT — Report date: 2026-01-15',
  'Hemoglobin: 13.2 g/dL (Reference range: 12.0 - 15.5 g/dL)',
  'Fasting Blood Glucose: 95 mg/dL (Reference range: 70 - 100 mg/dL)',
  'Vitamin D (25-OH): 28 ng/mL (Reference range: 30 - 100 ng/mL) — Low',
  'TSH: 2.1 mIU/L (Reference range: 0.4 - 4.0 mIU/L)',
  'Patient: Riya Sharma, 42 Oak Street, Mumbai 400001, riya.sharma@example.com'
].join('\n')

describe('Patient lab report ingestion (Commit A, no external calls)', () => {
  before(async () => {
    await setupTestDB()
    await Promise.all([
      aiLabDocumentModel.init(),
      aiLabChunkModel.init(),
      aiAuditLogModel.init()
    ])
  })

  after(async () => {
    await teardownTestDB()
  })

  beforeEach(async () => {
    await clearCollections()
  })

  it('extracts real page text via pdfjs-dist legacy build with eval disabled', async () => {
    const pdf = makeTinyPdf([
      ['FAKE LAB PAGE ONE', 'Glucose 95 mg/dL'],
      ['FAKE LAB PAGE TWO', 'TSH 2.1 mIU/L']
    ])
    const result = await extractPdfPages(pdf, { timeoutMs: 5000 })
    assert.equal(result.pageCount, 2)
    assert.match(result.pages[0].text, /FAKE LAB PAGE ONE/)
    assert.match(result.pages[0].text, /95 mg\/dL/)
    assert.match(result.pages[1].text, /2\.1 mIU\/L/)
  })

  it('returns clean 400 for malformed PDFs, >20 pages, and extraction timeout', async () => {
    await assert.rejects(
      () => extractPdfPages(Buffer.from('%PDF-1.4\nnot a real pdf')),
      (error) => error.statusCode === 400
    )
    const tooManyPages = makeTinyPdf(Array.from({ length: MAX_LAB_PAGES + 1 }, () => ['FAKE']))
    await assert.rejects(
      () => extractPdfPages(tooManyPages),
      (error) => error.statusCode === 400 && /more than 20 pages/.test(error.message)
    )
    await assert.rejects(
      () => extractPdfPages(makeTinyPdf(), {
        timeoutMs: 10,
        pdfjs: { getDocument: () => ({ promise: new Promise(() => {}), destroy: async () => {} }) }
      }),
      (error) => error.statusCode === 400 && /timed out/.test(error.message)
    )
  })

  it('keeps lab values, units, reference ranges, and dates unchanged through redaction', () => {
    const redacted = redactConsultationNotes(LAB_TEXT, {
      patient: {
        name: 'Riya Sharma',
        email: 'riya.sharma@example.com',
        phone: '9876543210',
        address: { line1: '42 Oak Street', city: 'Mumbai', state: 'MH', pincode: '400001' }
      }
    })

    for (const labValue of [
      '2026-01-15',
      '13.2 g/dL',
      '12.0 - 15.5 g/dL',
      '95 mg/dL',
      '70 - 100 mg/dL',
      '28 ng/mL',
      '30 - 100 ng/mL',
      '2.1 mIU/L',
      '0.4 - 4.0 mIU/L'
    ]) {
      assert.ok(redacted.includes(labValue), `Expected "${labValue}" to survive redaction`)
    }
    assert.ok(!redacted.includes('Riya Sharma'))
    assert.ok(!redacted.includes('riya.sharma@example.com'))
    assert.ok(!redacted.includes('42 Oak Street'))
  })

  it('chunks page-aware with sequential indices and keeps lab rows together', () => {
    const longText = Array.from({ length: 40 }, (_, i) =>
      `Test${i}: ${i + 1}.${i} mg/dL (Reference range: 1.0 - 20.0 mg/dL)`
    ).join('\n')
    const chunks = chunkLabPages([
      { page: 1, text: longText },
      { page: 2, text: 'TSH: 2.1 mIU/L (Reference range: 0.4 - 4.0 mIU/L)\nReport date: 2026-01-15' }
    ])
    assert.ok(chunks.length > 2)
    assert.deepEqual(chunks.map((chunk) => chunk.chunkIndex), chunks.map((_, i) => i))
    assert.ok(chunks.every((chunk) => chunk.text.length <= 900))
    assert.ok(chunks.every((chunk) => chunk.page === 1 || chunk.page === 2))
    assert.equal(chunks.filter((chunk) => chunk.page === 2).length, 1)
    assert.match(chunks.find((chunk) => chunk.page === 2).text, /TSH: 2\.1 mIU\/L/)
  })

  it('uploads a PDF, stores normalized truncated embeddings with page metadata, and hides vectors in listings', async () => {
    const f = await createFixtures()
    const provider = makeEmbeddingProvider()
    const app = createApp({ providerFactory: () => provider, labDeps: { extractPdf: stubExtract([LAB_TEXT]) } })
    const pdf = makeTinyPdf()

    const uploaded = await request(app)
      .post('/api/ai/lab-documents')
      .set('Authorization', `Bearer ${f.patientToken}`)
      .attach('file', pdf, 'blood-panel.pdf')
    assert.equal(uploaded.status, 201)
    assert.equal(uploaded.body.document.filename, 'blood-panel.pdf')
    assert.equal(uploaded.body.document.pageCount, 1)
    assert.ok(uploaded.body.document.chunkCount >= 1)

    const chunks = await aiLabChunkModel.find({ patient: f.patient._id }).select('+embedding').lean()
    assert.equal(chunks.length, uploaded.body.document.chunkCount)
    assert.equal(chunks[0].page, 1)
    assert.equal(chunks[0].chunkIndex, 0)
    assert.match(chunks[0].text, /2026-01-15/)
    assert.equal(chunks[0].embedding.length, 8)
    const norm = Math.sqrt(chunks[0].embedding.reduce((sum, v) => sum + v * v, 0))
    assert.ok(Math.abs(norm - 1) < 1e-6)

    const listing = await request(app)
      .get('/api/ai/lab-documents')
      .set('Authorization', `Bearer ${f.patientToken}`)
    assert.equal(listing.status, 200)
    assert.equal(listing.body.documents.length, 1)
    assert.equal(listing.body.documents[0].embedding, undefined)

    const audits = await aiAuditLogModel.find({ toolName: 'lab_document_upload' }).lean()
    assert.equal(audits.length, 1)
    assert.equal(audits[0].status, 'ok')
    assert.ok(!JSON.stringify(audits[0]).includes('13.2 g/dL'))
    assert.ok(String(audits[0].sanitizedArgs.notes).startsWith('[REDACTED len='))
  })

  it('enforces patient-only RBAC on upload, list, and delete', async () => {
    const f = await createFixtures()
    const app = createApp({ labDeps: { extractPdf: stubExtract([LAB_TEXT]) } })
    const pdf = makeTinyPdf()

    assert.equal((await request(app).post('/api/ai/lab-documents').attach('file', pdf, 'a.pdf')).status, 401)
    assert.equal((await request(app).post('/api/ai/lab-documents').set('Authorization', `Bearer ${f.doctorToken}`).attach('file', pdf, 'a.pdf')).status, 403)
    assert.equal((await request(app).post('/api/ai/lab-documents').set('Authorization', `Bearer ${f.adminToken}`).attach('file', pdf, 'a.pdf')).status, 403)
    assert.equal((await request(app).get('/api/ai/lab-documents').set('Authorization', `Bearer ${f.doctorToken}`)).status, 403)
    assert.equal((await request(app).delete(`/api/ai/lab-documents/${new aiLabDocumentModel()._id}`).set('Authorization', `Bearer ${f.doctorToken}`)).status, 403)
  })

  it('rejects bad MIME/magic bytes, oversize files, >20 pages, and scanned PDFs with clean 400/413', async () => {
    const f = await createFixtures()
    const app = createApp({ labDeps: { extractPdf: stubExtract([LAB_TEXT]) } })
    const auth = (req) => req.set('Authorization', `Bearer ${f.patientToken}`)

    const notPdf = await auth(request(app)
      .post('/api/ai/lab-documents')
      .attach('file', Buffer.from('not a pdf'), 'fake.pdf'))
    assert.equal(notPdf.status, 400)
    assert.match(notPdf.body.message, /Only PDF files/)

    const oversize = Buffer.concat([makeTinyPdf(), Buffer.alloc(MAX_LAB_FILE_BYTES)])
    const tooBig = await auth(request(app)
      .post('/api/ai/lab-documents')
      .attach('file', oversize, 'huge.pdf'))
    assert.equal(tooBig.status, 413)

    const realPdfApp = createApp()
    const tooManyPages = await auth(request(realPdfApp)
      .post('/api/ai/lab-documents')
      .attach('file', makeTinyPdf(Array.from({ length: MAX_LAB_PAGES + 1 }, () => ['FAKE'])), 'many.pdf'))
    assert.equal(tooManyPages.status, 400)
    assert.match(tooManyPages.body.message, /more than 20 pages/)

    const scannedApp = createApp({ labDeps: { extractPdf: stubExtract(['   ']) } })
    const scanned = await auth(request(scannedApp)
      .post('/api/ai/lab-documents')
      .attach('file', makeTinyPdf(), 'scan.pdf'))
    assert.equal(scanned.status, 400)
    assert.match(scanned.body.message, /Scanned PDFs are not supported yet/)

    // Malformed PDF body fails through real pdfjs-dist as 400, not 500.
    const malformedApp = createApp()
    const malformed = await auth(request(malformedApp)
      .post('/api/ai/lab-documents')
      .attach('file', Buffer.from('%PDF-1.4\ncorrupt'), 'bad.pdf'))
    assert.equal(malformed.status, 400)
  })

  it('deletes a document and all its chunks, and blocks deleting another patient\'s document', async () => {
    const f = await createFixtures()
    const provider = makeEmbeddingProvider()
    const app = createApp({
      providerFactory: () => provider,
      labDeps: { extractPdf: stubExtract([LAB_TEXT]) }
    })
    const uploaded = await request(app)
      .post('/api/ai/lab-documents')
      .set('Authorization', `Bearer ${f.patientToken}`)
      .attach('file', makeTinyPdf(), 'panel.pdf')
    assert.equal(uploaded.status, 201)
    const documentId = uploaded.body.document.id
    assert.ok(await aiLabChunkModel.countDocuments({ documentId }) > 0)

    const deleted = await request(app)
      .delete(`/api/ai/lab-documents/${documentId}`)
      .set('Authorization', `Bearer ${f.patientToken}`)
    assert.equal(deleted.status, 200)
    assert.equal(deleted.body.deletedChunks > 0, true)
    assert.equal(await aiLabDocumentModel.countDocuments({ patient: f.patient._id }), 0)
    assert.equal(await aiLabChunkModel.countDocuments({ documentId }), 0)

    const reDelete = await request(app)
      .delete(`/api/ai/lab-documents/${documentId}`)
      .set('Authorization', `Bearer ${f.patientToken}`)
    assert.equal(reDelete.status, 404)

    const second = await request(app)
      .post('/api/ai/lab-documents')
      .set('Authorization', `Bearer ${f.patientToken}`)
      .attach('file', makeTinyPdf(), 'second.pdf')
    const otherPatient = await userModel.create({
      name: 'Other Person',
      email: 'other@example.com',
      password: await bcrypt.hash('Password123', 4),
      role: 'patient'
    })
    const forbidden = await request(app)
      .delete(`/api/ai/lab-documents/${second.body.document.id}`)
      .set('Authorization', `Bearer ${signToken(otherPatient)}`)
    assert.equal(forbidden.status, 404)
  })

  it('enforces per-patient document and chunk caps', async () => {
    const f = await createFixtures()
    const app = createApp({
      labDeps: { extractPdf: stubExtract([LAB_TEXT]) }
    })
    for (let i = 0; i < MAX_LAB_DOCS_PER_PATIENT; i += 1) {
      const response = await request(app)
        .post('/api/ai/lab-documents')
        .set('Authorization', `Bearer ${f.patientToken}`)
        .attach('file', makeTinyPdf(), `panel-${i}.pdf`)
      assert.equal(response.status, 201)
    }
    const eleventh = await request(app)
      .post('/api/ai/lab-documents')
      .set('Authorization', `Bearer ${f.patientToken}`)
      .attach('file', makeTinyPdf(), 'eleventh.pdf')
    assert.equal(eleventh.status, 400)
    assert.match(eleventh.body.message, /at most 10 lab reports/)

    assert.ok(MAX_LAB_CHUNKS_PER_PATIENT === 400)
  })

  it('rolls back the document and its chunks when embedding fails partway, with no raw text in audit', async () => {
    const f = await createFixtures()
    let chunksProduced = 0
    const failingProvider = {
      generate: async () => ({ text: '{}', toolCalls: [] }),
      embedTexts: async (texts) => {
        if (chunksProduced > 0) {
          throw new AppError(502, 'Embedding provider failed')
        }
        chunksProduced += texts.length
        return texts.map(fakeEmbedding)
      }
    }
    const app = createApp({
      providerFactory: () => failingProvider,
      labDeps: {
        extractPdf: stubExtract(['FAKE LAB REPORT PAGE ONE']),
        // 20 chunks forces two embedding batches; the second fails.
        chunkPages: () => Array.from({ length: 20 }, (_, index) => ({
          page: 1,
          chunkIndex: index,
          text: `FAKE LAB CHUNK ${index}: 13.2 g/dL (Reference range: 12.0 - 15.5 g/dL)`
        }))
      }
    })

    const response = await request(app)
      .post('/api/ai/lab-documents')
      .set('Authorization', `Bearer ${f.patientToken}`)
      .attach('file', makeTinyPdf(), 'rollback.pdf')
    assert.equal(response.status, 502)
    assert.equal(await aiLabDocumentModel.countDocuments({ patient: f.patient._id }), 0)
    assert.equal(await aiLabChunkModel.countDocuments({ patient: f.patient._id }), 0)

    const audits = await aiAuditLogModel.find({ toolName: 'lab_document_upload' }).lean()
    assert.equal(audits.length, 1)
    assert.equal(audits[0].status, 'error')
    assert.ok(!JSON.stringify(audits[0]).includes('13.2 g/dL'))
  })

  it('retries embedding 429s with backoff and truncates/normalizes reduced dimensions', async () => {
    const sleepCalls = []
    let attempts = 0
    let capturedBody = null
    const fetchImpl = async (url, options) => {
      capturedBody = JSON.parse(options.body)
      assert.equal(options.headers['x-goog-api-key'], 'fake-api-key')
      assert.ok(!url.includes('fake-api-key'))
      attempts += 1
      if (attempts < 3) return { ok: false, status: 429, json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED' } }) }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          embeddings: [{
            values: [3, 4, 0, 0, 0, 0, 0, 0, 9, 9]
          }]
        })
      }
    }
    const provider = createGeminiProvider(
      { ...makeConfig(), embedding: { model: 'gemini-embedding-001', dimension: 8 } },
      {
        fetchImpl,
        sleep: async (ms) => { sleepCalls.push(ms) }
      }
    )

    const vectors = await provider.embedTexts(['FAKE LAB TEXT'], { taskType: 'RETRIEVAL_DOCUMENT', title: 'panel.pdf' })
    assert.equal(attempts, 3)
    assert.deepEqual(sleepCalls, [500, 1000])
    assert.equal(vectors.length, 1)
    assert.equal(vectors[0].length, 8)
    assert.ok(Math.abs(vectors[0][0] - 0.6) < 1e-6)
    assert.ok(Math.abs(vectors[0][1] - 0.8) < 1e-6)
    assert.equal(capturedBody.requests[0].embedContentConfig.taskType, 'RETRIEVAL_DOCUMENT')
    assert.equal(capturedBody.requests[0].embedContentConfig.outputDimensionality, 8)
  })
})
