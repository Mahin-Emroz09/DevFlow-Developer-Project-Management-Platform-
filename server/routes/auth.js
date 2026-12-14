import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { pool, inTransaction } from "../db.js";
import { loginSchema, registerSchema } from "../schemas.js";
import { asyncRoute, parse, requireAuth, text } from "../http.js";
import { createStarterWorkspace } from "../services/starter-workspace.js";

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false });

function publicUser(row) {
  return { id: row.user_id, name: row.display_name, email: row.email, role: row.role, workspaceId: row.workspace_id, workspaceName: row.workspace_name };
}
async function setSessionUser(req, userId) {
  const result = await pool.query(`SELECT u.id AS user_id, u.display_name, u.email, m.role, w.id AS workspace_id, w.name AS workspace_name
     FROM users u JOIN memberships m ON m.user_id = u.id JOIN workspaces w ON w.id = m.workspace_id
     WHERE u.id = $1 ORDER BY m.created_at LIMIT 1`, [userId]);
  if (!result.rowCount) throw new Error("User has no workspace membership.");
  req.session.user = publicUser(result.rows[0]);
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  return req.session.user;
}

router.post("/register", authLimiter, asyncRoute(async (req, res) => {
  const input = parse(registerSchema, req.body);
  const passwordHash = await bcrypt.hash(input.password, 12);
  let user;
  try {
    user = await inTransaction(async (client) => {
      const created = await client.query("INSERT INTO users (display_name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, display_name, email", [input.name, input.email, passwordHash]);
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

router.post("/login", authLimiter, asyncRoute(async (req, res) => {
  const input = parse(loginSchema, req.body);
  const result = await pool.query("SELECT u.id, u.password_hash FROM users u WHERE u.email = $1", [input.email]);
  if (!result.rowCount || !(await bcrypt.compare(input.password, result.rows[0].password_hash))) return res.status(401).json({ error: "Email or password is incorrect." });
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  const user = await setSessionUser(req, result.rows[0].id);
  res.json({ user });
}));
router.get("/me", (req, res) => res.json({ user: req.session.user || null }));
router.post("/logout", requireAuth, asyncRoute(async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy((error) => error ? reject(error) : resolve()));
  res.clearCookie("devflow.sid", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  res.status(204).end();
}));
router.post("/accept-invite", authLimiter, asyncRoute(async (req, res) => {
  const input = parse(z.object({ token: text(256), name: text(80), password: z.string().min(10).max(128) }), req.body);
  const tokenHash = createHash("sha256").update(input.token).digest("hex");
  const invitation = await pool.query("SELECT * FROM invitations WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()", [tokenHash]);
  if (!invitation.rowCount) return res.status(400).json({ error: "This invitation is invalid or has expired." });
  const passwordHash = await bcrypt.hash(input.password, 12);
  let userId;
  try {
    userId = await inTransaction(async (client) => {
      const created = await client.query("INSERT INTO users (display_name, email, password_hash) VALUES ($1, $2, $3) RETURNING id", [input.name, invitation.rows[0].email, passwordHash]);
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
router.get("/invitations/:token", asyncRoute(async (req, res) => {
  const tokenHash = createHash("sha256").update(req.params.token).digest("hex");
  const result = await pool.query(`SELECT i.email, i.role, w.name AS "workspaceName" FROM invitations i JOIN workspaces w ON w.id = i.workspace_id
     WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.expires_at > now()`, [tokenHash]);
  if (!result.rowCount) return res.status(404).json({ error: "This invitation is invalid or has expired." });
  res.json({ invitation: result.rows[0] });
}));
export default router;
