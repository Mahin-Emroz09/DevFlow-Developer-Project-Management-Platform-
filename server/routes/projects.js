import { Router } from "express";
import { pool } from "../db.js";
import { projectSchema } from "../schemas.js";
import { asyncRoute, parse, requireRole } from "../http.js";

const router = Router();
router.get("/projects", asyncRoute(async (req, res) => {
  const result = await pool.query(`SELECT p.id, p.name, p.project_key AS "projectKey", p.description, p.color, p.due_date AS "dueDate",
       p.lead_id AS "leadId", COALESCE(lead.display_name, '') AS "leadName",
       count(t.id)::int AS "taskCount", count(t.id) FILTER (WHERE t.status = 'Done')::int AS "completedCount"
     FROM projects p LEFT JOIN users lead ON lead.id = p.lead_id LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.workspace_id = $1 AND p.archived = false GROUP BY p.id, lead.display_name ORDER BY p.created_at`, [req.user.workspaceId]);
  res.json({ projects: result.rows });
}));
router.post("/projects", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(projectSchema, req.body);
  if (input.leadId) {
    const member = await pool.query("SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2", [req.user.workspaceId, input.leadId]);
    if (!member.rowCount) return res.status(400).json({ error: "Project lead must belong to this workspace." });
  }
  try {
    const result = await pool.query(`INSERT INTO projects (workspace_id, name, project_key, description, color, due_date, lead_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, name, project_key AS "projectKey", description, color, due_date AS "dueDate", lead_id AS "leadId"`,
      [req.user.workspaceId, input.name, input.projectKey, input.description, input.color, input.dueDate || null, input.leadId || req.user.id]);
    await pool.query("INSERT INTO activity (workspace_id, actor_id, project_id, event_type, details) VALUES ($1, $2, $3, 'project.created', $4)", [req.user.workspaceId, req.user.id, result.rows[0].id, JSON.stringify({ projectName: input.name })]);
    res.status(201).json({ project: result.rows[0] });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A project with that name or key already exists." });
    throw error;
  }
}));
router.patch("/projects/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(projectSchema.partial(), req.body);
  if (input.leadId) {
    const member = await pool.query("SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2", [req.user.workspaceId, input.leadId]);
    if (!member.rowCount) return res.status(400).json({ error: "Project lead must belong to this workspace." });
  }
  const result = await pool.query(`UPDATE projects SET name = COALESCE($3, name), description = COALESCE($4, description), project_key = COALESCE($5, project_key), color = COALESCE($6, color),
       due_date = CASE WHEN $7::boolean THEN $8::date ELSE due_date END,
       lead_id = CASE WHEN $9::boolean THEN $10::uuid ELSE lead_id END, updated_at = now()
     WHERE id = $1 AND workspace_id = $2 AND archived = false
     RETURNING id, name, project_key AS "projectKey", description, color, due_date AS "dueDate", lead_id AS "leadId"`,
    [req.params.id, req.user.workspaceId, input.name ?? null, input.description ?? null, input.projectKey ?? null, input.color ?? null, input.dueDate !== undefined, input.dueDate ?? null, input.leadId !== undefined, input.leadId ?? null]);
  if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
  res.json({ project: result.rows[0] });
}));
router.delete("/projects/:id", requireRole("owner", "admin"), asyncRoute(async (req, res) => {
  const result = await pool.query("UPDATE projects SET archived = true, updated_at = now() WHERE id = $1 AND workspace_id = $2 AND archived = false", [req.params.id, req.user.workspaceId]);
  if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
  res.status(204).end();
}));
export default router;
