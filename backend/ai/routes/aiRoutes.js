import { Router } from 'express'
import { asyncHandler } from '../../utils/AppError.js'
import { getAiConfig, getPublicAiConfig } from '../config.js'
import { createLlmProvider } from '../providers/index.js'
import { createApiClient } from '../tools/apiClient.js'
import { runPatientAgent } from '../agents/orchestrator.js'
import { runSymptomTriage } from '../genai/symptomTriage.js'
import { confirmPendingAction, rejectPendingAction } from '../services/confirmationService.js'
import {
  createAiRateLimiter,
  createRequireAiEnabled,
  requirePatientAi
} from '../middlewares/aiGuard.js'
import {
  validateChatBody,
  validateConfirmationIdParam,
  validateTriageBody
} from '../middlewares/aiValidation.js'

export const createAiRouter = ({
  getConfig = getAiConfig,
  providerFactory = createLlmProvider,
  apiClientFactory = createApiClient
} = {}) => {
  const router = Router()
  const rateLimiter = createAiRateLimiter({ getConfig })

  // All /api/ai/* routes return 503 when AI_ENABLED is off.
  router.use(createRequireAiEnabled(getConfig))

  // Public feature probe — exposes zero secrets, keys, model names, or internal URLs.
  router.get('/status', (req, res) => {
    res.json({
      success: true,
      ...getPublicAiConfig(getConfig())
    })
  })

  router.use(...requirePatientAi)
  router.use(rateLimiter)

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
