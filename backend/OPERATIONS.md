# Dort Finanace backend operations

## Run locally

Set `JAVA_HOME` to JDK 21 and set `DATABASE_URL` using [the example environment file](.env.example). The Spring Boot API initializes the `companies` schema. On an existing installation, startup renames `dort` and extracts the company profiles and social links in one PostgreSQL transaction. A new database gets a local demo account. Your old `backend/data/db.json` remains a pre-PostgreSQL backup. If importing a JSON-only installation, use the legacy importer to populate PostgreSQL once, stop that process, and then start Java.

On this Windows workstation the dedicated cluster uses PostgreSQL 17 on port **55432**. The connection URL is already in `backend/.env`. To start the cluster again after a reboot, run:

```powershell
$dortCluster = Join-Path $env:LOCALAPPDATA 'DortFinanace/postgres17'
& 'C:/Program Files/PostgreSQL/17/bin/pg_ctl.exe' start -D $dortCluster -l (Join-Path $dortCluster 'server.log') -w
```

From the repository root on Windows, install dependencies with `pnpm install` and run `pnpm dev:backend` in one terminal and `pnpm dev:frontend` in another. The Maven Wrapper builds and starts Spring Boot on loopback port 8012. Angular runs at http://localhost:4301.

```powershell
Invoke-RestMethod http://127.0.0.1:8012/api/health
Invoke-RestMethod http://127.0.0.1:8012/api/ready
```

To build and run the packaged JAR, run `pnpm --filter dort-finanace-backend start`. To use Maven directly, run `mvnw.cmd spring-boot:run` on Windows or `./mvnw spring-boot:run` on macOS and Linux from `backend`. If you change the HTTP port, update `frontend/proxy.conf.json` and restart Angular. Keep credentials and backups out of source control.

The Express implementation requires a restored pre-migration database that still uses the `dort` schema. Use a separate restored database when checking rollback with `pnpm --filter dort-finanace-backend legacy:start`.

## Inspect local data and requests

Open `http://127.0.0.1:8012/_local/` on the machine running the API. The dashboard shows record counts and read-only views of user status, onboarding, uploads, and sample payroll.

In DBeaver, create a **PostgreSQL** connection with host `127.0.0.1`, port `55432`, database `dort_finanace`, and username `dort_app`. Use the password in `backend/.env`. Expand **Schemas → companies → Tables** and open `company_profiles` or `company_social_links`. Company details use typed columns. A profile belongs to one onboarding draft, so separate drafts sharing a company ID retain their own saved values. Make routine data changes through Angular so the API validates them.

To trace a flow, sign in or save an onboarding step in Angular, switch the dashboard's **View** to **Requests**, and click **Refresh**. Match the method and route to the browser's Network panel, then match **Request ID** with `X-Request-Id` and the terminal log. Request history is in memory and clears on restart.

## How a request flows

Angular sends same-origin `/api` requests through its development proxy. A servlet filter assigns a request ID and Spring MVC routes the request to the relevant controller. The backend queries PostgreSQL through JDBC and a bounded HikariCP pool. Session rotation and onboarding changes use database transactions and row locks. JDBC reads company details and social links from typed tables, and the controller rebuilds the response expected by Angular. User and session records still use JSONB. Uploaded bytes remain on disk. Payroll rows are synthetic.

Liveness answers whether the HTTP process responds. Readiness runs a PostgreSQL query. Spring Boot Actuator also serves `/actuator/health`, and Spring Boot drains requests on graceful shutdown.

## Diagnose and recover

| Symptom | What to check | Professional fix |
| --- | --- | --- |
| Angular cannot reach the API | Check the backend terminal, call liveness and readiness directly, then compare the port with the Angular proxy. | Restart the failed service or correct the proxy target. Use independent health checks for the proxy and API in staging. |
| Users report an unexpected 5xx | Find the browser response's `X-Request-Id` in the API logs. Check the matching status, route, duration, and system error code. | Correlate errors with releases and dependency health. Roll back an incompatible release and reproduce with synthetic data. Alert on sustained error rates. |
| Readiness returns 503 | Check the PostgreSQL log and the API request ID. | Restore database connectivity, permissions, or disk space. Check whether the original operation committed before retrying. |
| Startup fails | Check that `JAVA_HOME` points to JDK 21, that the configured HTTP port is available, and that PostgreSQL accepts the configured login. | Start the database, verify credentials in DBeaver, and stop any previous API on the same port. |
| Response times climb under load | Compare p95 latency and request rate. Measure database query time, event-loop delay, and worker queue age once those components exist. | Fix the measured bottleneck. Add indexes for demonstrated slow queries, move long-running work to workers, and load-test before adding replicas. |
| A payroll request is retried after timing out | Find the operation by its idempotency key and check its recorded outcome. | Implement a unique tenant-scoped idempotency key and persist the payroll state change and its result in one transaction before enabling real payroll. |

To practice recovery locally, stop the API, take a PostgreSQL dump with `pg_dump`, and copy the uploads directory. Restore the dump into a separate database with `pg_restore` if you used the custom dump format. Start the API against the restored database and a copy of the uploads using a different HTTP port. Verify readiness, sign-in, and retrieval of a known image. [PostgreSQL backup and restore](https://www.postgresql.org/docs/current/backup.html)

## Move from local development to production

1. **Keep the current service boundaries.** Start with one modular Spring Boot API. Put payroll approval and tenant authorization in services as those workflows become more complex. Split out a worker when a job needs retries or execution beyond the HTTP request lifetime.
2. **Evolve the PostgreSQL schema.** Move business-critical fields into typed columns with tenant-scoped constraints, use versioned migrations, and rehearse cutover and rollback. Move uploads to private object storage with authorized downloads and trusted image decoding or re-encoding.
3. **Replace development auth before exposure.** Use an established identity provider or a reviewed authentication stack. Remove the seeded shared account and console OTP delivery. Verify MFA and recovery end to end, add shared rate limits, and enforce roles and tenant isolation on every protected resource. Keep secrets in a secret manager. Terminate TLS at a trusted proxy and explicitly configure proxy trust for the deployment topology.
4. **Make payroll writes accountable.** Model runs, approval transitions, and audit events explicitly. Use exact monetary types, transactions, and idempotency for submissions. Record the actor, tenant, state change, and outcome in an access-controlled audit trail. When sending records or events to external systems, persist an outbox entry in the same transaction and retry delivery from a worker.
5. **Operate a staging environment.** Run integration tests against a clean database and an upgraded schema. Verify login, tenant isolation, upload authorization, payroll retry behavior, and restore drills. Use structured logs, request IDs, latency and error-rate metrics, and alerts tied to service objectives. Deploy behind HTTPS with separate liveness and readiness checks and a tested rollback.

The Java build binds to loopback and rejects the `production` and `prod` profiles. OTP challenges live in memory and upload URLs are public. Build and test the replacements above before accepting employee data or exposing the service.
