import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'

let mongod

export const setupTestDB = async () => {
  process.env.NODE_ENV = 'test'
  process.env.JWT_SECRET = 'test-only-secret-not-for-production'
  process.env.JWT_EXPIRES_IN = '1h'
  // The suite issues many auth requests from one IP; keep the real limits
  // covered by authRateLimit.test.js instead of tripping them here.
  process.env.AUTH_LOGIN_RATE_LIMIT_MAX_REQUESTS = '10000'
  process.env.AUTH_REGISTER_RATE_LIMIT_MAX_REQUESTS = '10000'

  mongod = await MongoMemoryServer.create()
  process.env.MONGODB_URI = mongod.getUri()
  await mongoose.connect(process.env.MONGODB_URI)
}

export const teardownTestDB = async () => {
  await mongoose.disconnect()
  if (mongod) await mongod.stop()
}

export const clearCollections = async () => {
  const collections = await mongoose.connection.db.listCollections().toArray()
  await Promise.all(
    collections.map((collection) =>
      mongoose.connection.db.collection(collection.name).deleteMany({})
    )
  )
}
