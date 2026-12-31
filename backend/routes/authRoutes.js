import { Router } from 'express'
import { getMe, login, logout, register } from '../controllers/authController.js'
import { protect } from '../middlewares/authMiddleware.js'
import { loginRateLimiter, registerRateLimiter } from '../middlewares/rateLimiter.js'

const authRouter = Router()

authRouter.post('/register', registerRateLimiter, register)
authRouter.post('/login', loginRateLimiter, login)
authRouter.get('/me', protect, getMe)
authRouter.post('/logout', protect, logout)

export default authRouter
