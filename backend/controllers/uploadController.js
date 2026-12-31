import { v2 as cloudinary } from 'cloudinary'
import connectCloudinary from '../config/cloudinary.js'
import { AppError, asyncHandler } from '../utils/AppError.js'

const hasCloudinaryConfig = () => {
  const config = cloudinary.config()
  return Boolean(config.cloud_name && config.api_key && config.api_secret)
}

export const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(400, 'Choose an image to upload')

  if (!hasCloudinaryConfig()) await connectCloudinary()
  if (!hasCloudinaryConfig()) {
    throw new AppError(503, 'Image uploads are not configured on the server')
  }

  const dataUri = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`
  const result = await cloudinary.uploader.upload(dataUri, {
    folder: 'mediconnect',
    resource_type: 'image'
  })

  res.json({
    success: true,
    image: result.secure_url,
    publicId: result.public_id
  })
})
