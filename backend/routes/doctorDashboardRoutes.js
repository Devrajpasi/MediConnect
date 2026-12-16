import { Router } from 'express'
import {
  getDashboard,
  getDashboardAppointments,
  getDashboardStats,
  updateAppointmentStatus,
  updateAvailability,
  updateDashboardProfile
} from '../controllers/doctorDashboardController.js'
import { protect, requireApprovedDoctor } from '../middlewares/authMiddleware.js'

const doctorDashboardRouter = Router()

doctorDashboardRouter.use(protect)
doctorDashboardRouter.use(requireApprovedDoctor)

doctorDashboardRouter.get('/me', getDashboard)
doctorDashboardRouter.patch('/me', updateDashboardProfile)
doctorDashboardRouter.patch('/availability', updateAvailability)
doctorDashboardRouter.get('/appointments', getDashboardAppointments)
doctorDashboardRouter.get('/stats', getDashboardStats)
doctorDashboardRouter.patch('/appointments/:id/status', updateAppointmentStatus)

export default doctorDashboardRouter
