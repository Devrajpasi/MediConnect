# MediConnect — Doctor Consultation Platform

A secure, API-driven MERN demo where patients discover verified doctors and book consultations, doctors manage their practice, and administrators verify profiles and monitor the platform.

## Highlights

- JWT authentication with role-based access control (`patient`, `doctor`, `admin`)
- Doctor self-registration with admin verification before public visibility
- Real API-backed doctor search, filtering, pagination, and profiles
- Appointment booking with server-derived fees, slot conflict checks, and cancellation
- Doctor dashboard for profile, availability, appointments, and earnings
- Admin dashboard for verification reviews, users, appointments, and platform stats
- In-app notifications for bookings, cancellations, completions, and verification decisions
- Responsive React UI with loading, error, and empty states
- 53 backend tests using `node:test`, `supertest`, and `mongodb-memory-server`

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite, React Router, Tailwind CSS |
| Backend | Node.js, Express 5, Mongoose 9, JWT, bcrypt |
| Database | MongoDB Atlas or local MongoDB |
| Tests | `node:test`, `supertest`, `mongodb-memory-server` |
| Tooling | ESLint, npm workspaces via separate `backend/` and `frontend/` packages |

## Prerequisites

- Node.js **20.19+** and npm
- A working MongoDB connection string
- Cloudinary credentials for profile photo uploads (optional for local startup)

## Setup

### 1. Backend

```bash
cd backend
cp .env.example .env
npm install
npm run seed:admin
npm run server
```

On Windows, use `copy .env.example .env`.

Set `MONGODB_URI` in `backend/.env` before starting. For Atlas, the URI looks like:

```text
mongodb+srv://<user>:<password>@<cluster-host>/<database>?retryWrites=true&w=majority
```

If you see `querySrv ENOTFOUND ...`, the cluster hostname in the URI is wrong or unreachable; copy it from the Atlas **Connect** dialog and confirm the IP allowlist.

### 2. Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

`VITE_API_URL` defaults to `http://localhost:4000`.

### 3. First admin

Set these in `backend/.env`, then run `npm run seed:admin`:

```text
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=a-strong-password
ADMIN_NAME=Platform Administrator
```

The script creates or updates that admin account. Sign in with it at `/login`; the app redirects admins to `/admin-dashboard`.

### 4. Demo doctors (optional)

Set `DEMO_DOCTOR_PASSWORD` in `backend/.env`, then run `npm run seed:doctors`. This creates six approved, available sample doctors with self-contained placeholder avatars so the public doctor listings are not empty. Existing accounts and doctor profiles are never overwritten; rerunning the script only fills in missing demo profiles.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `PORT` | backend | API port, default `4000` |
| `NODE_ENV` | backend | Runtime environment |
| `CLIENT_URL` | backend | Comma-separated allowed CORS origins |
| `MONGODB_URI` | backend | MongoDB connection string |
| `JWT_SECRET` | backend | Long random signing secret |
| `JWT_EXPIRES_IN` | backend | Token lifetime, e.g. `7d` |
| `ADMIN_EMAIL` | backend | Email used by `npm run seed:admin` |
| `ADMIN_PASSWORD` | backend | Password used by `npm run seed:admin` |
| `ADMIN_NAME` | backend | Optional display name for seeded admin |
| `DEMO_DOCTOR_PASSWORD` | backend | Password used by `npm run seed:doctors` |
| `CLOUDINARY_*` | backend | Cloudinary credentials used by profile photo uploads |
| `VITE_API_URL` | frontend | Base URL of the Express API |

## User workflows

### Patient
- Register or log in
- Browse verified, available doctors by speciality and search term
- View doctor profiles and booked slots
- Book and cancel appointments
- Manage profile and upload a profile photo
- Monitor notifications and appointment status

### Doctor
- Self-register; profile starts as `pending`
- Wait for admin verification before appearing in public search
- Log in to `/doctor-dashboard` once approved
- Edit practice profile, upload a profile photo, and toggle booking availability
- View appointments and mark them completed or cancelled
- Receive notifications for bookings and review decisions

### Admin
- Provisioned through `npm run seed:admin`
- Approve or reject doctor applications with review notes
- View platform stats, users, appointments, and doctor applications
- Deactivate/reactivate accounts (self-lockout is blocked)
- Receive notifications for new doctor applications

## Scripts

| Command | Location | Description |
|---|---|---|
| `npm run server` | `backend/` | Start API with nodemon |
| `npm start` | `backend/` | Start API once |
| `npm test` | `backend/` | Run the full backend test suite |
| `npm run seed:admin` | `backend/` | Create/update the seeded admin |
| `npm run seed:doctors` | `backend/` | Add approved demo doctor profiles |
| `npm run dev` | `frontend/` | Start Vite dev server |
| `npm run lint` | `frontend/` | Run ESLint |
| `npm run build` | `frontend/` | Production build |

## Verification

```bash
cd backend && npm test
cd ../frontend && npm run lint && npm run build
```

Current results: **124/124 backend tests pass** (core + AI suites), backend and frontend lint are clean, the production build succeeds, and `npm audit` reports **0 vulnerabilities** in the backend.

Detailed references:

- [API reference](docs/API.md)
- [Database schema](docs/SCHEMA.md)

## Known limitations

- Payments are not integrated; consultation fees are displayed and recorded but no charge is made.
- Profile photos upload to Cloudinary; without credentials the endpoint returns `503` and avatars keep the bundled placeholder.
- Notifications are in-app only; no email, SMS, or push delivery.
- JWTs are stateless. Deactivating an account blocks new logins and protected requests once the current token expires.
- The legacy `POST /api/admin/add-doctor` upload flow is retired and returns `410` with migration guidance.

## Project structure

```text
doctor-consultation-platform/
├── backend/
│   ├── config/          Database and Cloudinary configuration
│   ├── controllers/     Route handlers by domain
│   ├── middlewares/      Auth, RBAC, errors, upload
│   ├── models/           Mongoose schemas
│   ├── routes/           Express routers
│   ├── scripts/          Admin seeding
│   ├── tests/            API tests
│   └── utils/            Validation, JWT, notifications, errors
├── frontend/
│   └── src/
│       ├── components/   Shared UI, navbar, notification bell
│       ├── context/      Auth and API context
│       └── pages/        Public and role-specific pages
├── docs/                 API and schema references
└── README.md
```

## Credits

Tutorial inspiration: GreatStack Dev. UI assets: Pexels, Unsplash, Freepik.
