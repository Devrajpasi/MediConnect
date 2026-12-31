import { Router } from 'express'
import {
  getOverview,
  listAppointments,
  listDoctors,
  listUsers,
  reviewDoctor,
  setUserActive
} from '../controllers/adminManagementController.js'
import { allowRoles, protect } from '../middlewares/authMiddleware.js'

const adminRouter = Router()

// The old unauthenticated upload flow created doctor records outside the user
// collection, so those accounts could never log in. Keep the path with an
// explicit migration response instead of silently failing callers.
adminRouter.post('/add-doctor', (req, res) => res.status(410).json({
  success: false,
  message: 'This endpoint was retired. Doctors self-register and admins review them via PATCH /api/admin/doctors/:id/verification.'
}))

adminRouter.use(protect)
adminRouter.use(allowRoles('admin'))

adminRouter.get('/overview', getOverview)
adminRouter.get('/doctors', listDoctors)
adminRouter.patch('/doctors/:id/verification', reviewDoctor)
adminRouter.get('/users', listUsers)
adminRouter.patch('/users/:id/active', setUserActive)
adminRouter.get('/appointments', listAppointments)

export default adminRouter
