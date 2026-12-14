# DevFlow

DevFlow is a full-stack project-management workspace built with React, TypeScript, Node.js, PostgreSQL, and optional Redis. It includes account registration/sign-in, workspace roles and invitations, project/task CRUD, comments, sprint planning and a Kanban board, workspace activity, and notifications.

## Requirements

- Node.js 20+
- PostgreSQL 15+
- Redis 7+ for Redis-backed sessions and notification jobs (optional in local development)

Docker Compose is included for PostgreSQL and Redis. If Docker is not installed, point `DATABASE_URL` at a PostgreSQL database you can administer. If `REDIS_URL` is blank in development, sessions and notifications use PostgreSQL directly. Production startup requires Redis.

## Local setup

```powershell
Copy-Item .env.example .env
npm install
docker compose up -d
npm run db:migrate
npm run dev
```

Open <http://localhost:5173>. `npm run dev` starts the Vite frontend, API on port 3000, and a Redis notification worker. The first registered account creates a workspace with starter projects, tasks, and a sprint. Registration requires a password of at least 10 characters.

When using the included Compose PostgreSQL credentials, keep the example `DATABASE_URL`. To use the PostgreSQL service already installed on Windows, set `DATABASE_URL` in `.env` to the database/user/password you created. Leave `REDIS_URL` blank for a PostgreSQL-only local setup.

Create a production frontend bundle with `npm run build`. In production, set `NODE_ENV=production`, `DATABASE_URL`, `REDIS_URL`, and a unique `SESSION_SECRET` of at least 32 characters. The API serves `dist/` when the production bundle is present.

## API outline

- `/api/auth/*` — registration, sign-in/out, current session, invitation acceptance
- `/api/projects`, `/api/tasks`, `/api/sprints` — workspace-scoped management endpoints
- `/api/tasks/:id/comments` — task discussion
- `/api/members`, `/api/invitations` — roles and one-time invite links
- `/api/activity`, `/api/notifications` — workspace activity and user notifications
- `/api/health` — database and Redis readiness

Workspace data is isolated by authenticated membership. Owners/admins manage invitations and archive projects; members create and update work; viewers have read-only access. Session cookies are HTTP-only and same-site. Passwords are bcrypt-hashed, request bodies are validated, and authentication endpoints are rate-limited.

## Redis worker

When `REDIS_URL` is configured, login sessions are stored in Redis and task-assignment/comment notifications are queued in BullMQ. The worker persists notification records in PostgreSQL. With Redis unset in local development, PostgreSQL stores sessions and notifications inline instead.

## Checks

```sh
npm run build
npm test
npm audit --omit=dev
```
