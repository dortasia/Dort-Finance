# Dort Finanace

An Angular frontend and a local Java 21 / Spring Boot API. The API supports development sign-in, onboarding, profile uploads, and synthetic payroll runs.

## Local development

Use JDK 21 and PostgreSQL for the API, and Node.js 24 LTS with pnpm for Angular. Set `DATABASE_URL` in `backend/.env` using [the backend operations guide](backend/OPERATIONS.md). On Windows, run `pnpm install` from this directory, then start each application in its own terminal. The backend command uses the included Maven Wrapper.

```powershell
pnpm dev:backend
pnpm dev:frontend
```

Open http://localhost:4301. The Angular development proxy forwards `/api` to the Dort Finanace API at http://127.0.0.1:8012.

Use `pnpm build` to build the frontend. To build the backend JAR, run `mvnw.cmd package` from `backend` with `JAVA_HOME` set to JDK 21. On macOS and Linux, use `./mvnw spring-boot:run` from `backend`. PostgreSQL stores account, session, onboarding, and file metadata. Upload bytes remain under `backend/data/uploads`. Use synthetic data with the local stack.

See the [backend operations guide](backend/OPERATIONS.md) for health checks, troubleshooting, backups, and the path to production.
