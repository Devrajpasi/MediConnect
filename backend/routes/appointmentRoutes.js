import { Router } from 'express'
import {
  cancelAppointment,
  createAppointment,
  getBookedSlots,
  getMyAppointments
} from '../controllers/appointmentController.js'
import { allowRoles, protect } from '../middlewares/authMiddleware.js'

const appointmentRouter = Router()

appointmentRouter.get('/slots', getBookedSlots)

appointmentRouter.use(protect)
appointmentRouter.use(allowRoles('patient'))

appointmentRouter.post('/', createAppointment)
appointmentRouter.get('/me', getMyAppointments)
appointmentRouter.patch('/:id/cancel', cancelAppointment)

export default appointmentRouter
