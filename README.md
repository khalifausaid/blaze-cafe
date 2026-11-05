# BLAZE CAFE

BLAZE CAFE is a full-stack cafe ordering and management application built with React, TypeScript, Node.js, Express, PostgreSQL, and Prisma.

## Technology Stack

### Frontend
- React
- TypeScript
- Vite
- CSS
- React Leaflet

### Backend
- Node.js
- Express.js
- TypeScript
- Prisma ORM
- PostgreSQL
- JWT authentication
- bcryptjs password hashing

## Project Structure

```text
blaze-cafe-starter/
├── backend/
│   ├── prisma/
│   ├── src/
│   ├── uploads/
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   ├── .env.example
│   └── package.json
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js LTS
- npm
- PostgreSQL
- Git
- Visual Studio Code

## Local Setup

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd blaze-cafe-starter
```

### 2. Install backend dependencies

```powershell
cd backend
npm install
```

### 3. Configure backend environment

Create `backend/.env` using `backend/.env.example` as a reference.

Configure:
- PORT
- CLIENT_URL
- DATABASE_URL

Use your own local PostgreSQL credentials. Never commit `.env` files.

### 4. Set up the database

```powershell
npx prisma generate
npx prisma migrate deploy
```

If you are setting up a fresh development database and need to create a migration, use the appropriate Prisma development migration workflow.

### 5. Start the backend

```powershell
npm run dev
```

The backend normally runs at:

`http://localhost:5000`

Health check:

`http://localhost:5000/api/health`

### 6. Install frontend dependencies

Open a second terminal:

```powershell
cd frontend
npm install
```

Create `frontend/.env` using `frontend/.env.example` as a reference.

Set `VITE_API_URL` to your backend API URL.

### 7. Start the frontend

```powershell
npm run dev
```

The frontend normally runs at:

`http://localhost:5173`

## Application Routes

| Route | Purpose |
|---|---|
| `/` | Customer-facing cafe website |
| `/account` | Customer account |
| `/checkout` | Checkout |
| `/admin` | Cafe administration |

## Database

The application uses PostgreSQL with Prisma ORM.

Database schema and migration files are located in:

`backend/prisma/`

## Current Development Notes

- Online payment gateway integration must be configured before accepting real payments.
- Delivery location updates currently use simulated/manual coordinates.
- Native customer and rider mobile applications are separate future development work.
- External delivery service integration requires provider API access.
- Production deployment requires secure environment variables, HTTPS, database backups, and production configuration.

## Security

- Never commit `.env` files.
- Never expose backend secrets in frontend environment variables.
- Use strong production JWT secrets and admin credentials.
- Keep dependencies updated.
- Restrict production database and API access.
- Verify payment webhooks before accepting payment confirmations.

## License

All rights reserved. Contact the project owner for permission before redistribution or commercial use.