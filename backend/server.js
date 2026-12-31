import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import path from 'path'
import { fileURLToPath } from 'url'
import 'dotenv/config'
import connectDB from './config/mongodb.js'
import connectCloudinary from './config/cloudinary.js'
import authRouter from './routes/authRoutes.js'
import doctorRouter from './routes/doctorroute.js'
import userRouter from './routes/userRoutes.js'
import appointmentRouter from './routes/appointmentRoutes.js'
import doctorDashboardRouter from './routes/doctorDashboardRoutes.js'
import adminRouter from './routes/adminroute.js'
import notificationRouter from './routes/notificationRoutes.js'
import uploadRouter from './routes/uploadRoutes.js'
import aiRouter from './ai/index.js'
import { notFound, errorHandler } from './middlewares/errorMiddleware.js'

const app = express()
const port = process.env.PORT || 4000

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

const corsOptions = allowedOrigins.includes('*')
  ? { origin: true, credentials: false }
  : { origin: allowedOrigins, credentials: true }

app.use(helmet())
app.use(express.json({ limit: '1mb' }))
app.use(cors(corsOptions))

app.get('/health', (req, res) => {
  res.json({ success: true, status: 'ok', uptime: process.uptime() })
})
app.get('/', (req, res) => res.send('api working great'))

app.use('/api/auth', authRouter)
app.use('/api/doctors', doctorRouter)
app.use('/api/users', userRouter)
app.use('/api/appointments', appointmentRouter)
app.use('/api/doctor-dashboard', doctorDashboardRouter)
app.use('/api/admin', adminRouter)
app.use('/api/notifications', notificationRouter)
app.use('/api/upload', uploadRouter)
app.use('/api/ai', aiRouter)

app.use(notFound)
app.use(errorHandler)

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])

if (isMainModule) {
  const start = async () => {
    try {
      await connectDB()
      await connectCloudinary()
      app.listen(port, () => console.log(`server started on port ${port}`))
    } catch (error) {
      console.error('Failed to start server:', error.message)
      process.exit(1)
    }
  }
  start()
}

export default app
