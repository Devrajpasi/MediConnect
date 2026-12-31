import { Router } from 'express'
import { uploadImage } from '../controllers/uploadController.js'
import { protect } from '../middlewares/authMiddleware.js'
import upload from '../middlewares/multer.js'

const uploadRouter = Router()

uploadRouter.use(protect)
uploadRouter.post('/image', upload.single('image'), uploadImage)

export default uploadRouter
