# SmartQ | Smart Queue Management System

A full-stack queue management application with the original SmartQ HTML/CSS interface, Express REST API, PostgreSQL and Prisma 6, JWT authentication, bcrypt and Socket.IO. The database is independent of the app server. The initial five counters are installed through the SQL migration.

## Quick start (Windows / macOS / Linux)

1. Install Node.js **24 LTS**, npm and PostgreSQL (or use a Neon database). Extract the ZIP, open the SmartQueuePG folder in VS Code, and use its terminal.
2. Install dependencies:

```sh
npm ci
```

3. Create a **new** PostgreSQL database called `smartqueue` using pgAdmin or `createdb`. Alternatively, if Docker Desktop is installed, run `docker compose up -d` to start a local development database with the example credentials. Do not expose that database publicly.
4. Copy `.env.example` to `.env` in the project root. In PowerShell use `Copy-Item .env.example .env`. In Bash use `cp .env.example .env`.
5. Edit DATABASE_URL to match your PostgreSQL connection. Generate a JWT secret with:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Paste the output into JWT_SECRET in .env. Keep this file private. Use different secrets and databases for development and deployment.

6. Create the database structure and a first admin account:

```sh
npm run db:migrate
npm run admin -- admin@example.com "Pravin Borade"
npm start
```

The admin command prints a randomly generated password if ADMIN_PASSWORD is unset. Save it securely. It creates an account once and refuses duplicate email addresses. On subsequent starts just run `npm start`. You can supply ADMIN_PASSWORD as an environment variable to choose your own password (10 characters minimum, maximum 72 UTF-8 bytes). Do not commit secrets.

7. Open http://127.0.0.1:3000. Serve all pages through Express, including HTML and Socket.IO. Do not open HTML files directly. Do not use VS Code Live Server.

### Demo walkthrough

- Sign in as admin. Add an operator with their email, password and an existing counter ID (1 to 5 initially).
- Open a separate private browser window and sign in as that operator. Staff sessions share cookies across tabs in the same browser profile.
- From a separate customer tab, choose Add Token, enter test data and choose a service assigned to that operator.
- Call Next. The customer status updates and the admin monitor shows the active token. Open Live Display to see the rotating counter views.
- Complete the token or mark No Show. Check History and the admin analytics.
- Add a counter through Counter Management. Its service becomes selectable on the token form. Change its label through Edit. Assign operators using the displayed ID. To disable a counter, finish its active tokens and reassign its operators first.

## Directory structure

```text
SmartQueuePG/
  frontend/
    *.html, *.css
    js/                        browser API clients and UI controllers
  backend/
    config/                    environment and Prisma client
    controllers/               request handlers
      admin.js                 operators, counters, analytics
      queue.js                 tokens, operator actions, display
    middleware/                validation and error handling
    services/                  bcrypt/JWT, queue operations, locking
    routes/api.js              Express REST routing and authorization
    openapi.json               OpenAPI 3 specification
    openapi-gen.mjs            specification generator
    app.js                     Express application factory
    server.js                  HTTP + Socket.IO server
    admin.js                   CLI admin creation
  prisma/
    schema.prisma             ORM models
    migrations/               checked-in SQL migration and initial services
  test/integration.test.js     integration tests against real PostgreSQL
  .env.example
  docker-compose.yml
  render.yaml
  package.json
  package-lock.json
  README.md
```

## Database design and concurrent operations

```mermaid
erDiagram
    Counter ||--o{ Ticket : contains
    Counter o|--o{ Staff : assigned
    Staff ||--o{ Session : owns
    Counter {
      int id PK
      string name
      string service UK
      boolean enabled
      int nextSeq
    }
    Ticket {
      uuid id PK
      int counterId FK
      int seq
      string status
      datetime createdAt
      datetime calledAt
      datetime finishedAt
    }
    Staff {
      int id PK
      string email UK
      string passwordHash
      string role
      int counterId FK
    }
    Session {
      uuid id PK
      int staffId FK
      datetime expiresAt
      datetime seenAt
    }
```

- Counters are first-class relational records. Service codes are unique and immutable; labels can be edited. Disable instead of deleting to retain history.
- Ticket issuance uses a PostgreSQL transaction, an advisory transaction lock per customer identity and a row lock on the counter. The sequence is incremented atomically, and ticket creation commits with the sequence update.
- FIFO operator actions lock the staff assignment and counter; the expected token number is required. Stale or conflicting calls return HTTP 409. A partial unique index also prevents multiple serving tickets per counter. Another partial unique index prevents two active tokens for the same name and mobile.
- Prisma schema and SQL migrations are authoritative together. Custom check constraints and partial indexes live in the migration SQL. Do not replace migrations with `prisma db push`.
- JWTs expire after eight hours. They are signed with HS256, sent in HttpOnly SameSite cookies and use database-backed session revocation. Production cookies require HTTPS. Editing/deleting operators invalidates their old sessions.
- Socket.IO sends an empty queue-change event after committed mutations. The browser fetches a fresh authorized snapshot. A 15-second fallback refresh also maintains presence and handles lost events. TV display rotates every five seconds. The public socket carries no staff or customer information.
- The admin analytics cohort uses tickets created within the selected rolling 24-hour, 7-day or 30-day period. Average wait uses called tickets; average service uses completed tickets. Daily dates use UTC. The customer estimated wait follows the original five minutes per waiting ticket ahead.
- The single-office scope is preserved. Pincode is collected but does not partition the queues. Existing Firebase/SQLite data is not imported because the original upload had no database export. This migration begins with empty staff and ticket records.
- Public queue rows show initials. Closed tickets have their name, mobile and pincode removed. Exact name/mobile recovery preserves the original behavior but is not phone-ownership verification.

## API documentation and testing

Open http://127.0.0.1:3000/docs for interactive Swagger UI. The OpenAPI file is also served at /openapi.json. Login through Swagger in the same browser to set the session cookie. A valid staff cookie is automatically sent for subsequent same-origin requests. Use raw JSON for all writes including logout and DELETE. Alternatively use Postman or Hoppscotch desktop agent with cookies enabled, using the same base hostname.

| Method and path (prefix /api) | Access / example |
| --- | --- |
| POST /login | role, email, password |
| POST /logout | {} |
| GET /counters | Public list of enabled services |
| POST /tokens | customerName, mobile, pincode, service |
| GET /tokens/:id | Private random token UUID returned by issuance |
| GET /display/:counter | Public top-three queue |
| GET /admin/operators | Admin list |
| POST /admin/operators | name, email, password, counter (integer) |
| PUT /admin/operators/:id | name, email, counter |
| DELETE /admin/operators/:id | {} |
| GET /admin/counters | Admin list |
| POST /admin/counters | name, service, enabled (optional boolean) |
| PUT /admin/counters/:id | name, immutable service, enabled |
| GET /admin/queue/:counter | Admin monitor |
| GET /admin/analytics?days=7 | Admin metrics, days=1/7/30 |
| GET /operator/queue | Assigned counter and presence heartbeat |
| GET /operator/history | Last 50 closed tickets for assigned counter |
| POST /operator/call | {"number":"C1-1"} |
| POST /operator/complete | {"number":"C1-1"} |
| POST /operator/no-show | {"number":"C1-1"} |

### Automated integration tests

Tests intentionally require a freshly migrated **separate, disposable** database with the default five counters and no staff/tickets. They do not delete data. Create a database called `smartqueue_test`, then in a *separate terminal* set DATABASE_URL temporarily to the test connection and migrate it. PowerShell example:

```powershell
$env:DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/smartqueue_test?schema=public'
npm run db:migrate
$env:TEST_DATABASE_URL = $env:DATABASE_URL
Remove-Item Env:DATABASE_URL
npm test
```

Bash equivalent:

```sh
DATABASE_URL='postgresql://postgres:postgres@localhost:5432/smartqueue_test?schema=public' npm run db:migrate
TEST_DATABASE_URL='postgresql://postgres:postgres@localhost:5432/smartqueue_test?schema=public' npm test
```

Ensure your normal .env DATABASE_URL points to a different database. Create a new test DB for another run. Tests cover auth/roles/CSRF, JWT verification and revocation, dynamic counter management, simultaneous token creation and recovery across services, two distinct operators competing for one call, terminal outcomes, anonymization, Socket.IO, analytics and health/docs.

## Deploy a live demo (Render + Neon)

1. Create a new PostgreSQL project/database in [Neon Console](https://console.neon.tech/). Copy a **direct** PostgreSQL connection string for the target database, including SSL requirements. The app and migrator both use DATABASE_URL. With a single small web service, a direct URL is straightforward; a larger deployment can separate pooled runtime connections from a direct migration URL.
2. Push the contents of SmartQueuePG to a GitHub repository you own. Put package.json and render.yaml at repository root. Confirm that .env, private credentials and node_modules are ignored.
3. In [Render](https://dashboard.render.com/) create a Node web service from this repository or use the included render.yaml Blueprint. For manual setup use the settings below. Select your preferred plan; pricing and limits may change.

| Render setting | Value |
| --- | --- |
| Build command | npm ci |
| Start command | npm run db:migrate && npm start |
| Health check path | /health |
| NODE_ENV | production |
| NODE_VERSION | 24.24.0 |
| HOST | 0.0.0.0 |
| TRUST_PROXY | 1 (one Render proxy hop; verify your topology) |
| DATABASE_URL | Neon direct connection string (secret) |
| JWT_SECRET | Unique random secret, at least 32 characters |
| PORT | Render supplies this automatically |

On a service with a pre-deploy command, move `npm run db:migrate` to that command and use `npm start` as the start command. Otherwise the included start command applies pending migrations before listening. The app does not need a Render persistent disk because Neon holds the database.

4. After the first successful deployment, create an admin **once**. From a local terminal, temporarily use the production DATABASE_URL and run `npm run admin -- your-email@example.com "Administrator"`. This connects to the cloud DB, so confirm the URL targets the intended project. If Render shell access is available, you can run the same command there. Save the generated password; close the temporary terminal. Never publish admin credentials or use a real customer record in your resume demo.
5. Open the Render HTTPS URL. Verify token issuance, staff login, admin monitoring, Socket.IO, analytics and persistence after a service restart. Link the URL and GitHub repo on your resume. A recruiter can try the public token flow; demonstrate admin capabilities with screenshots or a controlled demo.

Provider references: [Render Express deploy](https://render.com/docs/deploy-node-express-app), [Render deploy commands](https://render.com/docs/deploys), [Neon console](https://console.neon.tech/).

## Scope and production considerations

The system is designed for a small single-instance portfolio deployment. Database locking works across application instances, but Socket.IO notifications and in-memory rate limits are instance-local. For horizontal scaling, add a shared Socket.IO adapter (e.g. Redis) and distributed rate-limit storage; keep database constraints. Use a working HTTPS reverse proxy, monitor DB connections and backup policy, review privacy and retention, and implement verified token recovery and abuse controls before handling real customer data. The original optional Google Translate and Google Fonts integrations remain and need internet access. Content Security Policy is currently disabled in Helmet to retain existing inline styles/scripts and translation behavior. Harden CSP and third-party scripts prior to a production rollout.

The database migration, integration tests and Chromium end-to-end smoke workflow were exercised locally. No live Render/Neon account was used. Provider-specific networking, cold starts, HTTPS cookies and uptime must be verified after deployment.
