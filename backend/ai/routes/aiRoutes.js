import { Router } from 'express'
import { asyncHandler } from '../../utils/AppError.js'
import { allowRoles, protect, requireApprovedDoctor } from '../../middlewares/authMiddleware.js'
import { getAiConfig, getPublicAiConfig } from '../config.js'
import { createLlmProvider } from '../providers/index.js'
import { createApiClient } from '../tools/apiClient.js'
import { runPatientAgent } from '../agents/orchestrator.js'
import { runSymptomTriage } from '../genai/symptomTriage.js'
import { confirmPendingAction, rejectPendingAction } from '../services/confirmationService.js'
import {
  attachRequestId,
  createAiRateLimiter,
  createRequireAiEnabled,
  extractBearerToken
} from '../middlewares/aiGuard.js'
import {
  validateChatBody,
  validateConfirmationIdParam,
  validateObjectIdParam,
  validateSummaryNotesBody,
  validateSummaryPatchBody,
  validateTriageBody
} from '../middlewares/aiValidation.js'
import {
  approveDraftSummary,
  discardDraftSummary,
  editDraftSummary,
  getApprovedSummaryByAppointment,
  getDoctorSummaryByAppointment,
  getSummaryById,
  summarizeConsultation
} from '../services/consultationSummaryService.js'
import {
  createLabUploadMiddleware,
  handleLabUploadError,
  validateLabAskBody,
  validateLabDocumentIdParam,
  validateLabUpload
} from '../middlewares/labValidation.js'
import {
  deleteLabDocument,
  ingestLabDocument,
  listLabDocuments
} from '../services/labIngestionService.js'
import { askLabReports } from '../services/labQueryService.js'

export const createAiRouter = ({
  getConfig = getAiConfig,
  providerFactory = createLlmProvider,
  apiClientFactory = createApiClient,
  labDeps = {}
} = {}) => {
  const router = Router()
  const rateLimiter = createAiRateLimiter({ getConfig })
  const labUpload = createLabUploadMiddleware()
  // Read-only summary GETs use an independent bucket so browsing summaries never
  // consumes the patient's chat/confirmation rate-limit allowance.
  const summaryReadLimiter = createAiRateLimiter({ getConfig, scope: 'summary-read' })

  // All /api/ai/* routes return 503 when AI_ENABLED is off.
  router.use(createRequireAiEnabled(getConfig))

  // Public feature probe — exposes zero secrets, keys, model names, or internal URLs.
  router.get('/status', (req, res) => {
    res.json({
      success: true,
      ...getPublicAiConfig(getConfig())
    })
  })

  // Shared authentication and request id for all protected AI routes.
  router.use(protect, extractBearerToken, attachRequestId)

  const doctorAi = [allowRoles('doctor'), requireApprovedDoctor, rateLimiter]
  const doctorReadOnly = [allowRoles('doctor'), requireApprovedDoctor, summaryReadLimiter]
  const sessionFrom = (req) => ({
    userId: req.user._id,
    role: req.user.role,
    requestId: req.aiRequestId
  })

  router.post(
    '/consultations/:appointmentId/summarize',
    ...doctorAi,
    validateObjectIdParam('appointmentId', 'appointment identifier'),
    validateSummaryNotesBody,
    asyncHandler(async (req, res) => {
      const provider = providerFactory(getConfig())
      const summary = await summarizeConsultation({
        appointmentId: req.params.appointmentId,
        notes: req.validatedAiBody.notes,
        doctorProfile: req.doctorProfile,
        doctorUser: req.user,
        session: sessionFrom(req),
        provider
      })
      res.status(201).json({ success: true, summary })
    })
  )

  router.get(
    '/consultation-summaries/:id',
    summaryReadLimiter,
    validateObjectIdParam('id', 'summary identifier'),
    asyncHandler(async (req, res) => {
      const summary = await getSummaryById({
        id: req.params.id,
        user: req.user,
        session: sessionFrom(req)
      })
      res.json({ success: true, summary })
    })
  )

  router.patch(
    '/consultation-summaries/:id',
    ...doctorAi,
    validateObjectIdParam('id', 'summary identifier'),
    validateSummaryPatchBody,
    asyncHandler(async (req, res) => {
      const summary = await editDraftSummary({
        id: req.params.id,
        updates: req.validatedAiBody.updates,
        doctorProfile: req.doctorProfile,
        session: sessionFrom(req)
      })
      res.json({ success: true, summary })
    })
  )

  router.post(
    '/consultation-summaries/:id/approve',
    ...doctorAi,
    validateObjectIdParam('id', 'summary identifier'),
    asyncHandler(async (req, res) => {
      const summary = await approveDraftSummary({
        id: req.params.id,
        doctorProfile: req.doctorProfile,
        session: sessionFrom(req)
      })
      res.json({ success: true, summary })
    })
  )

  router.post(
    '/consultation-summaries/:id/discard',
    ...doctorAi,
    validateObjectIdParam('id', 'summary identifier'),
    asyncHandler(async (req, res) => {
      const result = await discardDraftSummary({
        id: req.params.id,
        doctorProfile: req.doctorProfile,
        session: sessionFrom(req)
      })
      res.json({ success: true, ...result })
    })
  )

  // Doctor read-by-appointment: loads an existing draft or approved summary for the owning doctor.
  router.get(
    '/consultations/:appointmentId/summary/doctor',
    ...doctorReadOnly,
    validateObjectIdParam('appointmentId', 'appointment identifier'),
    asyncHandler(async (req, res) => {
      const summary = await getDoctorSummaryByAppointment({
        appointmentId: req.params.appointmentId,
        doctorProfile: req.doctorProfile,
        session: sessionFrom(req)
      })
      res.json({ success: true, summary })
    })
  )

  // Patient read-by-appointment: returns only approved, patient-visible fields.
  router.get(
    '/consultations/:appointmentId/summary',
    summaryReadLimiter,
    validateObjectIdParam('appointmentId', 'appointment identifier'),
    asyncHandler(async (req, res) => {
      const summary = await getApprovedSummaryByAppointment({
        appointmentId: req.params.appointmentId,
        user: req.user,
        session: sessionFrom(req)
      })
      res.json({ success: true, summary })
    })
  )

  // Patient lab report routes: explicit patient role check + main rate-limit bucket.
  const patientLabAi = [allowRoles('patient'), rateLimiter]

  router.get('/lab-documents', ...patientLabAi, asyncHandler(async (req, res) => {
    const documents = await listLabDocuments({ user: req.user })
    res.json({ success: true, documents })
  }))

  router.post(
    '/lab-documents',
    ...patientLabAi,
    (req, res, next) => labUpload(req, res, (error) =>
      error ? handleLabUploadError(error, req, res, next) : next()
    ),
    validateLabUpload,
    asyncHandler(async (req, res) => {
      const provider = providerFactory(getConfig())
      const document = await ingestLabDocument({
        ...req.validatedLabUpload,
        user: req.user,
        session: sessionFrom(req),
        provider,
        deps: labDeps
      })
      res.status(201).json({ success: true, document })
    })
  )

  router.delete(
    '/lab-documents/:id',
    ...patientLabAi,
    validateLabDocumentIdParam(),
    asyncHandler(async (req, res) => {
      const result = await deleteLabDocument({
        id: req.params.id,
        user: req.user,
        session: sessionFrom(req),
        deps: labDeps
      })
      res.json({ success: true, ...result })
    })
  )

  // Doctor lab-report query: approved doctor + non-cancelled appointment with the
  // chunk owner; no patient or doctor IDs in the request body. Main rate-limit bucket.
  router.post(
    '/consultations/:appointmentId/lab-ask',
    ...doctorAi,
    validateObjectIdParam('appointmentId', 'appointment identifier'),
    validateLabAskBody,
    asyncHandler(async (req, res) => {
      const provider = providerFactory(getConfig())
      const result = await askLabReports({
        appointmentId: req.params.appointmentId,
        question: req.validatedLabBody.question,
        doctorProfile: req.doctorProfile,
        session: sessionFrom(req),
        provider,
        deps: labDeps
      })
      res.json({ success: true, ...result })
    })
  )

  // Existing patient-only routes remain strictly patient gated and share the original rate-limit bucket.
  router.use(allowRoles('patient'), rateLimiter)

  router.post(
    '/chat',
    validateChatBody,
    asyncHandler(async (req, res) => {
      const config = getConfig()
      const provider = providerFactory(config)
      const apiClient = apiClientFactory({ baseUrl: config.internalApiUrl })

      const session = {
        userId: req.user._id,
        role: req.user.role,
        token: req.aiToken,
        requestId: req.aiRequestId
      }

      const result = await runPatientAgent({
        message: req.validatedAiBody.message,
        history: req.validatedAiBody.history,
        session,
        provider,
        apiClient,
        getConfig
      })

      res.json({ success: true, ...result })
    })
  )

  router.post(
    '/triage',
    validateTriageBody,
    asyncHandler(async (req, res) => {
      const config = getConfig()
      const provider = providerFactory(config)

      const session = {
        userId: req.user._id,
        role: req.user.role,
        token: req.aiToken,
        requestId: req.aiRequestId
      }

      const result = await runSymptomTriage({
        symptoms: req.validatedAiBody.symptoms,
        session,
        provider
      })

      res.json({ success: true, ...result })
    })
  )

  // Deterministic confirm/reject — strictly uses session user and confirmation ID, ignoring req.body.
  router.post(
    '/confirmations/:id/confirm',
    validateConfirmationIdParam,
    asyncHandler(async (req, res) => {
      const config = getConfig()
      const apiClient = apiClientFactory({ baseUrl: config.internalApiUrl })

      const session = {
        userId: req.user._id,
        role: req.user.role,
        token: req.aiToken,
        requestId: req.aiRequestId
      }

      const result = await confirmPendingAction({
        confirmationId: req.params.id,
        session,
        apiClient
      })

      res.json({ success: true, ...result })
    })
  )

  router.post(
    '/confirmations/:id/reject',
    validateConfirmationIdParam,
    asyncHandler(async (req, res) => {
      const session = {
        userId: req.user._id,
        role: req.user.role,
        token: req.aiToken,
        requestId: req.aiRequestId
      }

      const result = await rejectPendingAction({
        confirmationId: req.params.id,
        session
      })

      res.json({ success: true, ...result })
    })
  )

  return router
}

export default createAiRouter()
