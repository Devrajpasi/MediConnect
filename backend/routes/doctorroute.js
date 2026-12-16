import { Router } from 'express'
import { getDoctorById, getSpecialities, listDoctors } from '../controllers/doctorController.js'

const doctorRouter = Router()

doctorRouter.get('/', listDoctors)
doctorRouter.get('/specialities', getSpecialities)
doctorRouter.get('/:id', getDoctorById)

export default doctorRouter
