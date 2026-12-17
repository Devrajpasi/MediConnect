# API reference

Base URL in development: `http://localhost:4000`.

All protected endpoints expect:

```http
Authorization: Bearer <token>
```

Errors use a consistent shape:

```json
{
  "success": false,
  "message": "Human-readable error",
  "details": [{ "field": "email", "message": "Enter a valid email address" }]
}
```

`details` is optional. Validation errors return `400`, authentication failures `401`, RBAC failures `403`, missing resources `404`, conflicts `409`, and retired endpoints `410`.

## Authentication

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register a patient or doctor; doctors start pending |
| `POST` | `/api/auth/login` | Public | Authenticate and receive a JWT |
| `GET` | `/api/auth/me` | Protected | Current user and doctor summary |
| `POST` | `/api/auth/logout` | Protected | Stateless logout acknowledgment |

Register body:

```json
{
  "name": "Dr. Ada Specialist",
  "email": "ada@example.com",
  "password": "Doctor123",
  "role": "doctor",
  "speciality": "Dermatologist",
  "degree": "MBBS, MD",
  "experience": "6 Years",
  "about": "Board-certified dermatologist.",
  "fee": 75,
  "address": { "line1": "12 Medical Street" }
}
```

Doctor registration also notifies every active administrator.

## Users

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/users/me` | Protected | Current profile |
| `PATCH` | `/api/users/me` | Protected | Update name, phone, gender, DOB, address, image |

## Doctors (public discovery)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/doctors` | Public | Approved, available doctors with `search`, `speciality`, `page`, `limit` |
| `GET` | `/api/doctors/specialities` | Public | Supported specialities |
| `GET` | `/api/doctors/:id` | Public | Public profile for one approved doctor |

Pending and rejected doctors are excluded from public results.

## Appointments

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/appointments/slots?doctorId=...` | Public | Booked future slots for an approved doctor |
| `POST` | `/api/appointments` | Patient | Book a slot |
| `GET` | `/api/appointments/me?status=` | Patient | Patient's appointments |
| `PATCH` | `/api/appointments/:id/cancel` | Patient | Cancel an active future appointment |

Booking body:

```json
{
  "doctorId": "65f...",
  "slotStart": "2026-12-20T10:00:00.000Z",
  "slotTime": "10:00 AM",
  "slotDate": "2026-12-20",
  "notes": "Please review my rash."
}
```

The fee is always derived from the doctor record; a client-supplied fee is ignored. A partial unique index prevents two active bookings for the same doctor and `slotStart`.

Booking notifies both the patient and the doctor. Patient cancellation notifies the doctor.

## Doctor dashboard

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/doctor-dashboard/me` | Approved doctor | Profile and account details |
| `PATCH` | `/api/doctor-dashboard/me` | Approved doctor | Update practice profile; name syncs to the account |
| `PATCH` | `/api/doctor-dashboard/availability` | Approved doctor | Toggle `available` |
| `GET` | `/api/doctor-dashboard/appointments?status=` | Approved doctor | Own appointments with patient details |
| `GET` | `/api/doctor-dashboard/stats` | Approved doctor | Totals, upcoming, completed, cancelled, earnings |
| `PATCH` | `/api/doctor-dashboard/appointments/:id/status` | Approved doctor | Set status to `completed` or `cancelled` |

Availability body:

```json
{ "available": true }
```

Status body:

```json
{ "status": "completed" }
```

Completing or cancelling notifies the patient. Cancelling frees the slot for rebooking.

## Admin management

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/admin/overview` | Admin | Users, doctors, appointments, revenue stats |
| `GET` | `/api/admin/doctors?status=&search=&limit=` | Admin | Doctor applications and status counts |
| `PATCH` | `/api/admin/doctors/:id/verification` | Admin | Approve or reject with optional notes |
| `GET` | `/api/admin/users?role=&search=&limit=` | Admin | User accounts |
| `PATCH` | `/api/admin/users/:id/active` | Admin | Deactivate or reactivate an account |
| `GET` | `/api/admin/appointments?status=&limit=` | Admin | Platform appointments with patient/doctor context |
| `POST` | `/api/admin/add-doctor` | Public | Retired; returns `410` with migration guidance |

Verification body:

```json
{
  "status": "approved",
  "notes": "Credentials verified"
}
```

`status` must be `approved` or `rejected`. Approval sets `available: true` and records reviewer ID/time. The doctor receives a notification.

Account status body:

```json
{ "isActive": false }
```

Admins cannot change their own active status.

## Notifications

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/notifications?unread=&limit=` | Protected | Newest notifications plus unread count |
| `GET` | `/api/notifications/unread-count` | Protected | Unread total |
| `PATCH` | `/api/notifications/:id/read` | Protected | Mark one notification read |
| `PATCH` | `/api/notifications/read-all` | Protected | Mark all of the user's notifications read |

`unread` accepts `true` or `false`. Notification objects include:

```json
{
  "id": "65f...",
  "type": "appointment_booked",
  "title": "Appointment confirmed",
  "message": "Your consultation with Dr. Ada is booked for 2026-12-20 at 10:00 AM.",
  "data": { "appointmentId": "65f...", "doctorId": "65f..." },
  "href": "/my-appointments",
  "read": false,
  "readAt": null,
  "createdAt": "2026-12-17T09:00:00.000Z"
}
```

Notification delivery failures are logged but do not fail the primary booking or review operation.

## Health

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | `{ success, status, uptime }` |
| `GET` | `/` | Plain-text API status |
