import mongoose from 'mongoose'
import 'dotenv/config'

const redactUri = (uri) => String(uri).replace(/\/\/[^@]+@/, '//***@')

const connectDB = async (uri = process.env.MONGODB_URI) => {
  if (!uri) {
    throw new Error('MONGODB_URI is not configured')
  }

  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://')
  }

  mongoose.set('strictQuery', true)

  try {
    return await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
  } catch (error) {
    throw new Error(
      `Could not connect to MongoDB at ${redactUri(uri)}: ${error.message}. ` +
      'Check the hostname, credentials, IP allowlist and network access.',
      { cause: error }
    )
  }
}

export default connectDB
