import { Router } from "express";
import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
import { pool } from "../db.js";
import { profileSchema } from "../schemas.js";
import { asyncRoute, parse, requireRole } from "../http.js";

const router = Router();
router.patch("/profile", asyncRoute(async (req, res) => {
  const input = parse(profileSchema, req.body);
  const result = await pool.query("UPDATE users SET display_name = $2 WHERE id = $1 RETURNING id, display_name, email", [req.user.id, input.name]);
  req.session.user.name = result.rows[0].display_name;
  await new Promise((resolve, reject) => req.session.save((error) => error ? reject(error) : resolve()));
  res.json({ profile: { id: result.rows[0].id, name: result.rows[0].display_name, email: result.rows[0].email } });
}));
router.get("/workspace", asyncRoute(async (req, res) => {
  const result = await pool.query(`SELECT w.id, w.name, m.role,
       (SELECT count(*)::int FROM memberships WHERE workspace_id = w.id) AS member_count
     FROM workspaces w JOIN memberships m ON m.workspace_id = w.id AND m.user_id = $2 WHERE w.id = $1`, [req.user.workspaceId, req.user.id]);
  res.json({ workspace: result.rows[0] });
}));
router.get("/members", asyncRoute(async (req, res) => {
  const result = await pool.query(`SELECT u.id, u.display_name AS name, u.email, m.role, m.created_at
     FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 ORDER BY m.created_at`, [req.user.workspaceId]);
  res.json({ members: result.rows });
}));
router.post("/invitations", requireRole("owner", "admin"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), role: z.enum(["admin", "member", "viewer"]) }), req.body);
  const existing = await pool.query("SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND u.email = $2", [req.user.workspaceId, input.email]);
  if (existing.rowCount) return res.status(409).json({ error: "That person is already a workspace member." });
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await pool.query(`INSERT INTO invitations (workspace_id, email, role, token_hash, created_by, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '7 days')`, [req.user.workspaceId, input.email, input.role, tokenHash, req.user.id]);
  res.status(201).json({ invitation: { email: input.email, role: input.role, token, expiresInDays: 7 } });
}));
export default router;
