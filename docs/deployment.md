# Deployment setup

The web image serves the frontend and forwards `/api/` and `/uploads/` to the backend. The backend uses an existing PostgreSQL database. The Compose setup persists uploaded files in a named volume.

## Build and run locally

Install Docker with Compose. Provide `DATABASE_URL` and `JWT_SECRET` to Compose through your deployment environment. Keep their values out of source control. Use a dedicated development database for local checks.

```sh
docker compose build
docker compose up -d
```

Open `http://localhost:8080`. Check `http://localhost:8080/api/health` for process health and `/api/ready` for database readiness. View service status with `docker compose ps`.

## Database changes

The application images do not run migrations automatically. Before deploying a schema change, review the migration and verify a database backup can be restored. Run `npx prisma migrate deploy` from the backend directory against the intended database using your deployment environment. Confirm readiness and the ordering workflow afterward.

## Hosting

Configure the hosting platform to provide the backend environment values and persistent storage for uploads. Route browser traffic through the frontend service. Configure HTTPS at the hosting platform or reverse proxy. Build the frontend with `VITE_API_URL` set to the public API base path if it differs from `/api`.

For a rollback, deploy the previous application images and check database compatibility first. Restore data only through the database recovery procedure. Keep database and upload backups separate from the application images.

## Automated checks

GitHub Actions builds the backend and frontend and runs type checks and linting for both mobile apps on pushes and pull requests to `main`. The mobile apps are distributed separately through their platform build and release processes.
