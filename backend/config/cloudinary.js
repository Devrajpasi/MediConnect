import { v2 as cloudinary } from 'cloudinary'
import "dotenv/config"

const connectCloudinary = async () => {
  const cloudName = process.env.CLOUDINARY_NAME
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_SECRET_KEY

  if (!cloudName || !apiKey || !apiSecret) {
    console.warn('Cloudinary credentials are not fully configured; image uploads are disabled.')
    return
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret
  })
}

export default connectCloudinary