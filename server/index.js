import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { RedisStore } from "connect-redis";
import connectPgSimple from "connect-pg-simple";
import express from "express";
import { rateLimit } from "express-rate-limit";
import session from "express-session";
import helmet from "helmet";
import { z } from "zod";
import { inTransaction, pool } from "./db.js";
import { enqueueNotification, redisClient } from "./redis.js";

const app = express();
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET;
if (isProduction && !process.env.REDIS_URL) throw new Error("REDIS_URL must be set in production.");
if (!sessionSecret || sessionSecret.length < 32) {
  if (isProduction) throw new Error("SESSION_SECRET must be set to at least 32 characters in production.");
  console.warn("Using a development-only session secret. Set SESSION_SECRET in .env before deployment.");
}

app.set("trust proxy", isProduction ? 1 : false);
app.use(helmet({ contentSecurityPolicy: isProduction ? undefined : false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  name: "devflow.sid",
  store: redisClient ? new RedisStore({ client: redisClient, prefix: "devflow:session:" }) : new (connectPgSimple(session))({ pool, tableName: "user_sessions", createTableIfMissing: true }),
  secret: sessionSecret || "devflow-development-session-secret-do-not-deploy",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  },
}));

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const text = (max = 5000) => z.string().trim().min(1).max(max);
const passwordSchema = z.string().min(10).max(128);
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false });

function publicUser(row) {
  return { id: row.user_id, name: row.display_name, email: row.email, role: row.role, workspaceId: row.workspace_id, workspaceName: row.workspace_name };
}

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: "Please sign in to continue." });
  req.user = req.session.user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: "You do not have permission to do that." });
    next();
  };
}

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const error = new Error(result.error.issues[0]?.message || "Invalid input.");
    error.status = 400;
    throw error;
  }
  return result.data;
}

async function setSessionUser(req, userId) {
  const result = await pool.query(
    `SELECT u.id AS user_id, u.display_name, u.email, m.role, w.id AS workspace_id, w.name AS workspace_name
     FROM users u JOIN memberships m ON m.user_id = u.id JOIN workspaces w ON w.id = m.workspace_id
     WHERE u.id = $1 ORDER BY m.created_at LIMIT 1`,
    [userId],
  );
  if (!result.rowCount) throw new Error("User has no workspace membership.");
  req.session.user = publicUser(result.rows[0]);
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  return req.session.user;
}

async function createStarterWorkspace(client, user) {
  const workspaceResult = await client.query(
    "INSERT INTO workspaces (name) VALUES ($1) RETURNING id, name",
    [`${user.display_name.split(" ")[0]}'s Workspace`],
  );
  const workspace = workspaceResult.rows[0];
  await client.query("INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, 'owner')", [workspace.id, user.id]);
  const starterProjects = [
    { name: "Website redesign", key: "WEB", description: "A fresh look and feel for the Layers marketing site.", color: "lilac", days: 6 },
    { name: "Mobile app", key: "MOB", description: "A more useful, more delightful mobile experience.", color: "mint", days: 29 },
    { name: "Developer portal", key: "DEV", description: "Documentation and tools for teams building with Layers.", color: "peach", days: 45 },
  ];
  const createdProjects = [];
  for (const project of starterProjects) {
    const result = await client.query(
      `INSERT INTO projects (workspace_id, name, project_key, description, color, lead_id, due_date)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE + $7) RETURNING *`,
      [workspace.id, project.name, project.key, project.description, project.color, user.id, project.days],
    );
    createdProjects.push(result.rows[0]);
  }
  const sprintResult = await client.query(
    `INSERT INTO sprints (workspace_id, project_id, name, goal, starts_on, ends_on, status, capacity_points)
     VALUES ($1, $2, 'Sprint 1', 'Ship the first project milestone', CURRENT_DATE - 2, CURRENT_DATE + 5, 'active', 40)
     RETURNING id`,
    [workspace.id, createdProjects[0].id],
  );
  const starterTasks = [
    { project: 0, title: "Design new onboarding flow", status: "In progress", priority: "High", days: 0, sprint: true },
    { project: 1, title: "Set up authentication endpoints", status: "In review", priority: "High", days: 0 },
    { project: 0, title: "Update dashboard analytics", status: "In progress", priority: "Medium", days: 1 },
    { project: 2, title: "Write API documentation", status: "Todo", priority: "Low", days: 3 },
    { project: 0, title: "Review component library", status: "Done", priority: "Medium", days: -3 },
    { project: 1, title: "Optimize image loading", status: "In progress", priority: "Medium", days: 4 },
  ];
  for (const [index, task] of starterTasks.entries()) {
    const project = createdProjects[task.project];
    await client.query(
      `INSERT INTO tasks (workspace_id, project_id, sprint_id, task_number, title, status, priority, assignee_id, reporter_id, due_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, CURRENT_DATE + $9)`,
      [workspace.id, project.id, task.sprint ? sprintResult.rows[0].id : null, index + 1, task.title, task.status, task.priority, user.id, task.days],
    );
  }
  return workspace;
}

const registerSchema = z.object({
  name: text(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: passwordSchema,
});
const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});

app.get("/api/health", asyncRoute(async (_req, res) => {
  await pool.query("SELECT 1");
  if (redisClient) await redisClient.ping();
  res.json({ status: "ok", database: "connected", redis: redisClient ? "connected" : "disabled", sessions: redisClient ? "redis" : "postgres" });
}));

app.post("/api/auth/register", authLimiter, asyncRoute(async (req, res) => {
  const input = parse(registerSchema, req.body);
  const passwordHash = await bcrypt.hash(input.password, 12);
  let user;
  try {
    user = await inTransaction(async (client) => {
      const created = await client.query(
        "INSERT INTO users (display_name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, display_name, email",
        [input.name, input.email, passwordHash],
      );
      const workspace = await createStarterWorkspace(client, created.rows[0]);
      return { user_id: created.rows[0].id, display_name: created.rows[0].display_name, email: created.rows[0].email, role: "owner", workspace_id: workspace.id, workspace_name: workspace.name };
    });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "An account with that email already exists." });
    throw error;
  }
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.user = publicUser(user);
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  res.status(201).json({ user: req.session.user });
}));

app.post("/api/auth/login", authLimiter, asyncRoute(async (req, res) => {
  const input = parse(loginSchema, req.body);
  const result = await pool.query(
    `SELECT u.id, u.password_hash FROM users u WHERE u.email = $1`,
    [input.email],
  );
  if (!result.rowCount || !(await bcrypt.compare(input.password, result.rows[0].password_hash))) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  const user = await setSessionUser(req, result.rows[0].id);
  res.json({ user });
}));

app.get("/api/auth/me", (req, res) => res.json({ user: req.session.user || null }));

app.post("/api/auth/logout", requireAuth, asyncRoute(async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy((error) => error ? reject(error) : resolve()));
  res.clearCookie("devflow.sid", { httpOnly: true, sameSite: "lax", secure: isProduction });
  res.status(204).end();
}));

app.post("/api/auth/accept-invite", authLimiter, asyncRoute(async (req, res) => {
  const input = parse(z.object({ token: text(256), name: text(80), password: passwordSchema }), req.body);
  const tokenHash = createHash("sha256").update(input.token).digest("hex");
  const invitation = await pool.query(
    `SELECT * FROM invitations WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()`,
    [tokenHash],
  );
  if (!invitation.rowCount) return res.status(400).json({ error: "This invitation is invalid or has expired." });
  const passwordHash = await bcrypt.hash(input.password, 12);
  let userId;
  try {
    userId = await inTransaction(async (client) => {
      const created = await client.query(
        "INSERT INTO users (display_name, email, password_hash) VALUES ($1, $2, $3) RETURNING id",
        [input.name, invitation.rows[0].email, passwordHash],
      );
      await client.query("INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, $3)", [invitation.rows[0].workspace_id, created.rows[0].id, invitation.rows[0].role]);
      await client.query("UPDATE invitations SET accepted_at = now() WHERE id = $1", [invitation.rows[0].id]);
      return created.rows[0].id;
    });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "That email already has an account. Sign in to your existing account first." });
    throw error;
  }
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  const user = await setSessionUser(req, userId);
  res.status(201).json({ user });
}));

app.get("/api/auth/invitations/:token", asyncRoute(async (req, res) => {
  const tokenHash = createHash("sha256").update(req.params.token).digest("hex");
  const result = await pool.query(
    `SELECT i.email, i.role, w.name AS "workspaceName"
     FROM invitations i JOIN workspaces w ON w.id = i.workspace_id
     WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.expires_at > now()`,
    [tokenHash],
  );
  if (!result.rowCount) return res.status(404).json({ error: "This invitation is invalid or has expired." });
  res.json({ invitation: result.rows[0] });
}));

app.use("/api", requireAuth);

app.patch("/api/profile", asyncRoute(async (req, res) => {
  const input = parse(z.object({ name: text(80) }), req.body);
  const result = await pool.query("UPDATE users SET display_name = $2 WHERE id = $1 RETURNING id, display_name, email", [req.user.id, input.name]);
  req.session.user.name = result.rows[0].display_name;
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  res.json({ profile: { id: result.rows[0].id, name: result.rows[0].display_name, email: result.rows[0].email } });
}));

app.get("/api/workspace", asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT w.id, w.name, m.role, u.display_name AS owner_name,
       (SELECT count(*)::int FROM memberships WHERE workspace_id = w.id) AS member_count
     FROM workspaces w JOIN memberships m ON m.workspace_id = w.id JOIN users u ON u.id = $2
     WHERE w.id = $1`,
    [req.user.workspaceId, req.user.id],
  );
  res.json({ workspace: result.rows[0] });
}));

app.get("/api/members", asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT u.id, u.display_name AS name, u.email, m.role, m.created_at
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.workspace_id = $1 ORDER BY m.created_at`,
    [req.user.workspaceId],
  );
  res.json({ members: result.rows });
}));

app.post("/api/invitations", requireRole("owner", "admin"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), role: z.enum(["admin", "member", "viewer"]) }), req.body);
  const existing = await pool.query(
    "SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND u.email = $2",
    [req.user.workspaceId, input.email],
  );
  if (existing.rowCount) return res.status(409).json({ error: "That person is already a workspace member." });
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await pool.query(
    `INSERT INTO invitations (workspace_id, email, role, token_hash, created_by, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '7 days')`,
    [req.user.workspaceId, input.email, input.role, tokenHash, req.user.id],
  );
  res.status(201).json({ invitation: { email: input.email, role: input.role, token, expiresInDays: 7 } });
}));

app.get("/api/projects", asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT p.id, p.name, p.project_key AS "projectKey", p.description, p.color, p.due_date AS "dueDate",
       p.lead_id AS "leadId", COALESCE(lead.display_name, '') AS "leadName",
       count(t.id)::int AS "taskCount", count(t.id) FILTER (WHERE t.status = 'Done')::int AS "completedCount"
     FROM projects p LEFT JOIN users lead ON lead.id = p.lead_id
     LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.workspace_id = $1 AND p.archived = false
     GROUP BY p.id, lead.display_name ORDER BY p.created_at`,
    [req.user.workspaceId],
  );
  res.json({ projects: result.rows });
}));

const projectSchema = z.object({
  name: text(80),
  description: z.string().trim().max(1000).default(""),
  projectKey: z.string().trim().min(2).max(8).regex(/^[A-Za-z][A-Za-z0-9]*$/).transform((value) => value.toUpperCase()),
  color: z.enum(["lilac", "mint", "peach", "blue", "rose", "gold"]).default("lilac"),
  dueDate: z.string().date().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
});

app.post("/api/projects", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(projectSchema, req.body);
  try {
    const result = await pool.query(
      `INSERT INTO projects (workspace_id, name, project_key, description, color, due_date, lead_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, name, project_key AS "projectKey", description, color, due_date AS "dueDate", lead_id AS "leadId"`,
      [req.user.workspaceId, input.name, input.projectKey, input.description, input.color, input.dueDate || null, input.leadId || req.user.id],
    );
    await pool.query("INSERT INTO activity (workspace_id, actor_id, project_id, event_type, details) VALUES ($1, $2, $3, 'project.created', $4)", [req.user.workspaceId, req.user.id, result.rows[0].id, JSON.stringify({ projectName: input.name })]);
    res.status(201).json({ project: result.rows[0] });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A project with that name or key already exists." });
    throw error;
  }
}));

app.patch("/api/projects/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(projectSchema.partial(), req.body);
  const result = await pool.query(
    `UPDATE projects SET name = COALESCE($3, name), description = COALESCE($4, description),
       project_key = COALESCE($5, project_key), color = COALESCE($6, color),
       due_date = CASE WHEN $7::boolean THEN $8::date ELSE due_date END,
       lead_id = CASE WHEN $9::boolean THEN $10::uuid ELSE lead_id END, updated_at = now()
     WHERE id = $1 AND workspace_id = $2 AND archived = false
     RETURNING id, name, project_key AS "projectKey", description, color, due_date AS "dueDate", lead_id AS "leadId"`,
    [req.params.id, req.user.workspaceId, input.name ?? null, input.description ?? null, input.projectKey ?? null, input.color ?? null, input.dueDate !== undefined, input.dueDate ?? null, input.leadId !== undefined, input.leadId ?? null],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
  res.json({ project: result.rows[0] });
}));

app.delete("/api/projects/:id", requireRole("owner", "admin"), asyncRoute(async (req, res) => {
  const result = await pool.query("UPDATE projects SET archived = true, updated_at = now() WHERE id = $1 AND workspace_id = $2 AND archived = false", [req.params.id, req.user.workspaceId]);
  if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
  res.status(204).end();
}));

function taskSelect(where) {
  return `SELECT t.id AS uuid, p.project_key || '-' || t.task_number AS id, t.title, t.description, p.name AS project,
       t.status, t.priority, t.assignee_id AS "assigneeId", COALESCE(assignee.display_name, 'Unassigned') AS assignee,
       COALESCE(assignee.display_name, 'UN') AS avatar, t.due_date AS "dueDate", t.sprint_id AS "sprintId",
       count(c.id)::int AS comments, t.created_at AS "createdAt", t.updated_at AS "updatedAt", p.color AS accent
     FROM tasks t JOIN projects p ON p.id = t.project_id
     LEFT JOIN users assignee ON assignee.id = t.assignee_id LEFT JOIN comments c ON c.task_id = t.id
     WHERE ${where}
     GROUP BY t.id, p.project_key, p.name, assignee.display_name, p.color
     ORDER BY t.created_at DESC`;
}

app.get("/api/tasks", asyncRoute(async (req, res) => {
  const conditions = ["t.workspace_id = $1", "p.archived = false"];
  const values = [req.user.workspaceId];
  if (req.query.mine === "true") { values.push(req.user.id); conditions.push(`t.assignee_id = $${values.length}`); }
  if (typeof req.query.projectId === "string") { values.push(req.query.projectId); conditions.push(`p.id = $${values.length}`); }
  if (typeof req.query.status === "string" && ["In progress", "In review", "Todo", "Done"].includes(req.query.status)) { values.push(req.query.status); conditions.push(`t.status = $${values.length}`); }
  if (typeof req.query.search === "string" && req.query.search.trim()) { values.push(`%${req.query.search.trim().slice(0, 100)}%`); conditions.push(`(t.title ILIKE $${values.length} OR p.name ILIKE $${values.length} OR p.project_key || '-' || t.task_number ILIKE $${values.length})`); }
  const result = await pool.query(`${taskSelect(conditions.join(" AND "))} LIMIT 200`, values);
  res.json({ tasks: result.rows });
}));

const taskCreateSchema = z.object({
  title: text(200),
  projectId: z.string().uuid(),
  description: z.string().trim().max(5000).default(""),
  status: z.enum(["In progress", "In review", "Todo", "Done"]).default("Todo"),
  priority: z.enum(["High", "Medium", "Low"]).default("Medium"),
  assigneeId: z.string().uuid().nullable().optional(),
  sprintId: z.string().uuid().nullable().optional(),
  dueDate: z.string().date().nullable().optional(),
});

app.post("/api/tasks", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(taskCreateSchema, req.body);
  const created = await inTransaction(async (client) => {
    const project = await client.query("UPDATE projects SET next_task_number = next_task_number + 1 WHERE id = $1 AND workspace_id = $2 AND archived = false RETURNING id, next_task_number - 1 AS task_number, project_key", [input.projectId, req.user.workspaceId]);
    if (!project.rowCount) { const error = new Error("Project not found."); error.status = 404; throw error; }
    if (input.assigneeId) {
      const member = await client.query("SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2", [req.user.workspaceId, input.assigneeId]);
      if (!member.rowCount) { const error = new Error("Assignee must belong to this workspace."); error.status = 400; throw error; }
    }
    if (input.sprintId) {
      const sprint = await client.query("SELECT 1 FROM sprints WHERE id = $1 AND project_id = $2 AND workspace_id = $3", [input.sprintId, input.projectId, req.user.workspaceId]);
      if (!sprint.rowCount) { const error = new Error("Sprint must belong to the selected project."); error.status = 400; throw error; }
    }
    const result = await client.query(
      `INSERT INTO tasks (workspace_id, project_id, sprint_id, task_number, title, description, status, priority, assignee_id, reporter_id, due_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [req.user.workspaceId, input.projectId, input.sprintId || null, project.rows[0].task_number, input.title, input.description, input.status, input.priority, input.assigneeId || req.user.id, req.user.id, input.dueDate || null],
    );
    await client.query("INSERT INTO activity (workspace_id, actor_id, project_id, task_id, event_type, details) VALUES ($1, $2, $3, $4, 'task.created', $5)", [req.user.workspaceId, req.user.id, input.projectId, result.rows[0].id, JSON.stringify({ title: input.title })]);
    const task = await client.query(taskSelect("t.id = $1 AND t.workspace_id = $2"), [result.rows[0].id, req.user.workspaceId]);
    return task.rows[0];
  });
  if (created.assigneeId && created.assigneeId !== req.user.id) {
    await enqueueNotification({ workspaceId: req.user.workspaceId, actorId: req.user.id, recipientId: created.assigneeId, taskId: created.uuid, message: `${req.user.name} assigned you ${created.id}: ${created.title}` });
  }
  res.status(201).json({ task: created });
}));

const taskUpdateSchema = taskCreateSchema.partial().omit({ projectId: true }).extend({ assigneeId: z.string().uuid().nullable().optional(), sprintId: z.string().uuid().nullable().optional(), dueDate: z.string().date().nullable().optional() });

app.patch("/api/tasks/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(taskUpdateSchema, req.body);
  if (!Object.keys(input).length) return res.status(400).json({ error: "Provide at least one task field to update." });
  const current = await pool.query("SELECT id, project_id, status, assignee_id FROM tasks WHERE id = $1 AND workspace_id = $2", [req.params.id, req.user.workspaceId]);
  if (!current.rowCount) return res.status(404).json({ error: "Task not found." });
  if (input.assigneeId) {
    const member = await pool.query("SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2", [req.user.workspaceId, input.assigneeId]);
    if (!member.rowCount) return res.status(400).json({ error: "Assignee must belong to this workspace." });
  }
  if (input.sprintId) {
    const sprint = await pool.query("SELECT 1 FROM sprints WHERE id = $1 AND project_id = $2 AND workspace_id = $3", [input.sprintId, current.rows[0].project_id, req.user.workspaceId]);
    if (!sprint.rowCount) return res.status(400).json({ error: "Sprint must belong to this task’s project." });
  }
  const updated = await inTransaction(async (client) => {
    const result = await client.query(
      `UPDATE tasks SET title = COALESCE($3, title), description = COALESCE($4, description),
       status = COALESCE($5, status), priority = COALESCE($6, priority),
       assignee_id = CASE WHEN $7::boolean THEN $8::uuid ELSE assignee_id END,
       sprint_id = CASE WHEN $9::boolean THEN $10::uuid ELSE sprint_id END,
       due_date = CASE WHEN $11::boolean THEN $12::date ELSE due_date END, updated_at = now()
       WHERE id = $1 AND workspace_id = $2 RETURNING *`,
      [req.params.id, req.user.workspaceId, input.title ?? null, input.description ?? null, input.status ?? null, input.priority ?? null, input.assigneeId !== undefined, input.assigneeId ?? null, input.sprintId !== undefined, input.sprintId ?? null, input.dueDate !== undefined, input.dueDate ?? null],
    );
    if (input.status && input.status !== current.rows[0].status) {
      await client.query("INSERT INTO activity (workspace_id, actor_id, project_id, task_id, event_type, details) VALUES ($1, $2, $3, $4, 'task.status_changed', $5)", [req.user.workspaceId, req.user.id, result.rows[0].project_id, result.rows[0].id, JSON.stringify({ from: current.rows[0].status, to: input.status })]);
    }
    const task = await client.query(taskSelect("t.id = $1 AND t.workspace_id = $2"), [result.rows[0].id, req.user.workspaceId]);
    return { row: result.rows[0], task: task.rows[0] };
  });
  if (input.assigneeId && input.assigneeId !== req.user.id && input.assigneeId !== current.rows[0].assignee_id) {
    await enqueueNotification({ workspaceId: req.user.workspaceId, actorId: req.user.id, recipientId: input.assigneeId, taskId: updated.row.id, message: `${req.user.name} assigned you ${updated.task.id}: ${updated.task.title}` });
  }
  res.json({ task: updated.task });
}));

app.delete("/api/tasks/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const result = await pool.query("DELETE FROM tasks t USING projects p WHERE t.project_id = p.id AND t.id = $1 AND t.workspace_id = $2 AND p.workspace_id = $2 AND (t.reporter_id = $3 OR $4 = ANY($5::text[]))", [req.params.id, req.user.workspaceId, req.user.id, req.user.role, ["owner", "admin"]]);
  if (!result.rowCount) return res.status(404).json({ error: "Task not found or you do not have permission to delete it." });
  res.status(204).end();
}));

app.get("/api/tasks/:id/comments", asyncRoute(async (req, res) => {
  const task = await pool.query("SELECT id FROM tasks WHERE id = $1 AND workspace_id = $2", [req.params.id, req.user.workspaceId]);
  if (!task.rowCount) return res.status(404).json({ error: "Task not found." });
  const result = await pool.query(
    `SELECT c.id, c.body, c.created_at AS "createdAt", u.id AS "authorId", u.display_name AS author
     FROM comments c JOIN users u ON u.id = c.author_id WHERE c.task_id = $1 ORDER BY c.created_at`,
    [req.params.id],
  );
  res.json({ comments: result.rows });
}));

app.post("/api/tasks/:id/comments", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ body: text(3000) }), req.body);
  const task = await pool.query("SELECT id, title FROM tasks WHERE id = $1 AND workspace_id = $2", [req.params.id, req.user.workspaceId]);
  if (!task.rowCount) return res.status(404).json({ error: "Task not found." });
  const result = await pool.query(
    `INSERT INTO comments (task_id, author_id, body) VALUES ($1, $2, $3)
     RETURNING id, body, created_at AS "createdAt"`,
    [req.params.id, req.user.id, input.body],
  );
  await pool.query("INSERT INTO activity (workspace_id, actor_id, task_id, event_type, details) VALUES ($1, $2, $3, 'task.comment_added', $4)", [req.user.workspaceId, req.user.id, req.params.id, JSON.stringify({ title: task.rows[0].title })]);
  const members = await pool.query("SELECT user_id FROM memberships WHERE workspace_id = $1 AND user_id <> $2", [req.user.workspaceId, req.user.id]);
  await Promise.all(members.rows.map((member) => enqueueNotification({ workspaceId: req.user.workspaceId, actorId: req.user.id, recipientId: member.user_id, taskId: req.params.id, message: `${req.user.name} commented on ${task.rows[0].title}` })));
  res.status(201).json({ comment: { ...result.rows[0], authorId: req.user.id, author: req.user.name } });
}));

app.get("/api/sprints", asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT s.id, s.project_id AS "projectId", p.name AS project, s.name, s.goal,
       s.starts_on AS "startsOn", s.ends_on AS "endsOn", s.status, s.capacity_points AS "capacityPoints",
       count(t.id)::int AS "taskCount", count(t.id) FILTER (WHERE t.status = 'Done')::int AS "completedCount"
     FROM sprints s JOIN projects p ON p.id = s.project_id LEFT JOIN tasks t ON t.sprint_id = s.id
     WHERE s.workspace_id = $1 AND p.archived = false
     GROUP BY s.id, p.name ORDER BY s.starts_on DESC`,
    [req.user.workspaceId],
  );
  res.json({ sprints: result.rows });
}));

app.post("/api/sprints", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ projectId: z.string().uuid(), name: text(80), goal: z.string().trim().max(500).default(""), startsOn: z.string().date(), endsOn: z.string().date(), capacityPoints: z.number().int().min(1).max(1000).default(40) }), req.body);
  const result = await pool.query(
    `INSERT INTO sprints (workspace_id, project_id, name, goal, starts_on, ends_on, capacity_points, status)
     SELECT $1, p.id, $3, $4, $5, $6, $7, CASE WHEN $5 <= CURRENT_DATE AND $6 >= CURRENT_DATE THEN 'active' ELSE 'planned' END
     FROM projects p WHERE p.id = $2 AND p.workspace_id = $1 AND p.archived = false
     RETURNING id, project_id AS "projectId", name, goal, starts_on AS "startsOn", ends_on AS "endsOn", status, capacity_points AS "capacityPoints"`,
    [req.user.workspaceId, input.projectId, input.name, input.goal, input.startsOn, input.endsOn, input.capacityPoints],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
  res.status(201).json({ sprint: result.rows[0] });
}));

app.patch("/api/sprints/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ name: text(80).optional(), goal: z.string().trim().max(500).optional(), status: z.enum(["planned", "active", "completed"]).optional(), startsOn: z.string().date().optional(), endsOn: z.string().date().optional(), capacityPoints: z.number().int().min(1).max(1000).optional() }).partial(), req.body);
  const result = await pool.query(
    `UPDATE sprints SET name = COALESCE($3, name), goal = COALESCE($4, goal), status = COALESCE($5, status),
       starts_on = COALESCE($6, starts_on), ends_on = COALESCE($7, ends_on), capacity_points = COALESCE($8, capacity_points)
     WHERE id = $1 AND workspace_id = $2 RETURNING id, project_id AS "projectId", name, goal, starts_on AS "startsOn", ends_on AS "endsOn", status, capacity_points AS "capacityPoints"`,
    [req.params.id, req.user.workspaceId, input.name ?? null, input.goal ?? null, input.status ?? null, input.startsOn ?? null, input.endsOn ?? null, input.capacityPoints ?? null],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Sprint not found." });
  res.json({ sprint: result.rows[0] });
}));

app.get("/api/activity", asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT a.id, a.event_type AS type, a.details, a.created_at AS "createdAt",
       u.display_name AS actor, t.id AS "taskUuid", p.project_key || '-' || t.task_number AS "taskKey", p.name AS project
     FROM activity a LEFT JOIN users u ON u.id = a.actor_id
     LEFT JOIN tasks t ON t.id = a.task_id LEFT JOIN projects p ON p.id = a.project_id
     WHERE a.workspace_id = $1 ORDER BY a.created_at DESC LIMIT 20`,
    [req.user.workspaceId],
  );
  res.json({ activity: result.rows });
}));

app.get("/api/notifications", asyncRoute(async (req, res) => {
  const result = await pool.query(
    `SELECT n.id, n.message, n.read_at AS "readAt", n.created_at AS "createdAt",
       u.display_name AS actor, t.id AS "taskUuid"
     FROM notifications n LEFT JOIN users u ON u.id = n.actor_id LEFT JOIN tasks t ON t.id = n.task_id
     WHERE n.workspace_id = $1 AND n.recipient_id = $2 ORDER BY n.created_at DESC LIMIT 50`,
    [req.user.workspaceId, req.user.id],
  );
  res.json({ notifications: result.rows });
}));

app.post("/api/notifications/read", asyncRoute(async (req, res) => {
  await pool.query("UPDATE notifications SET read_at = now() WHERE workspace_id = $1 AND recipient_id = $2 AND read_at IS NULL", [req.user.workspaceId, req.user.id]);
  res.status(204).end();
}));

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(currentDir, "../dist");
if (isProduction && existsSync(distPath)) {
  app.use(express.static(distPath, { index: false }));
  app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
}

app.use((error, _req, res, _next) => {
  console.error("Request failed:", error);
  if (res.headersSent) return;
  const status = error.status || (error.code === "23505" ? 409 : 500);
  res.status(status).json({ error: status >= 500 ? "The request could not be completed. Please try again." : error.message });
});

if (redisClient) await redisClient.connect();
else console.warn("REDIS_URL is unset; using PostgreSQL sessions and inline notification delivery for local development.");
const server = app.listen(port, () => console.log(`DevFlow API listening on http://localhost:${port}`));

async function shutdown() {
  server.close();
  await notificationQueueClose();
  if (redisClient?.isOpen) await redisClient.quit();
  await pool.end();
  process.exit(0);
}

async function notificationQueueClose() {
  const { notificationQueue } = await import("./redis.js");
  if (notificationQueue) await notificationQueue.close();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
