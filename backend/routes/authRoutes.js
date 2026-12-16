import { Router } from 'express'
import { getMe, login, logout, register } from '../controllers/authController.js'
import { protect } from '../middlewares/authMiddleware.js'

const authRouter = Router()

authRouter.post('/register', register)
authRouter.post('/login', login)
authRouter.get('/me', protect, getMe)
authRouter.post('/logout', protect, logout)

export default authRouter
