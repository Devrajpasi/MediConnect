import { Router } from 'express'
import { getProfile, updateProfile } from '../controllers/userController.js'
import { protect } from '../middlewares/authMiddleware.js'

const userRouter = Router()

userRouter.use(protect)
userRouter.get('/me', getProfile)
userRouter.patch('/me', updateProfile)

export default userRouter
