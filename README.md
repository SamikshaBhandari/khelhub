# KhelHub

KhelHub is a futsal ground discovery and booking app with player, venue-owner, and admin areas.

## Requirements

- Node.js 22 or newer
- PostgreSQL with the KhelHub `users`, `grounds`, `bookings`, `reviews`, and `auth_sessions` tables
- Gmail SMTP credentials for verification, password recovery, and booking emails

## Local development

1. Copy `backend/.env.example` to `backend/.env` and set the PostgreSQL, JWT, frontend URL, and email values.
2. Copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_URL` if the API is not at `http://localhost:5000/api`.
3. Ensure the required tables and columns exist in the configured PostgreSQL database before starting the API. Database setup is managed in pgAdmin; SQL migration files are not included in this repository.
4. Install and start each app in separate terminals:

   ```powershell
   cd backend
   npm ci
   npm run dev
   ```

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

The frontend defaults to `http://localhost:5173`; the API defaults to `http://localhost:5000`.

> The database schema is maintained outside this repository. Take a backup before making schema changes to a database containing data.

## Checks

Run from the repository root:

```powershell
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix backend
npm test --prefix backend
npm run build --prefix frontend
npm run lint --prefix frontend
```

The backend tests use Node's built-in test runner and do not require a live database.

## Current booking and payment behavior

Player bookings request owner approval and use one-hour time slots. Payment is collected at the venue and marked paid by the owner; online payment processing is not configured.
