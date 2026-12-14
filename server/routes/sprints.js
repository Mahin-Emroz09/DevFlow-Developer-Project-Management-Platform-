import { Router } from "express";
import { pool } from "../db.js";
import { sprintSchema, sprintUpdateSchema } from "../schemas.js";
import { asyncRoute, parse, requireRole } from "../http.js";

const router = Router();
router.get("/sprints", asyncRoute(async (req, res) => {
  const result = await pool.query(`SELECT s.id, s.project_id AS "projectId", p.name AS project, s.name, s.goal,
       s.starts_on AS "startsOn", s.ends_on AS "endsOn", s.status, s.capacity_points AS "capacityPoints",
       count(t.id)::int AS "taskCount", count(t.id) FILTER (WHERE t.status = 'Done')::int AS "completedCount"
     FROM sprints s JOIN projects p ON p.id = s.project_id LEFT JOIN tasks t ON t.sprint_id = s.id
     WHERE s.workspace_id = $1 AND p.archived = false GROUP BY s.id, p.name ORDER BY s.starts_on DESC`, [req.user.workspaceId]);
  res.json({ sprints: result.rows });
}));
router.post("/sprints", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(sprintSchema, req.body);
  const result = await pool.query(`INSERT INTO sprints (workspace_id, project_id, name, goal, starts_on, ends_on, capacity_points, status)
     SELECT $1, p.id, $3, $4, $5, $6, $7,
       CASE WHEN $5 <= CURRENT_DATE AND $6 >= CURRENT_DATE AND NOT EXISTS (SELECT 1 FROM sprints active WHERE active.project_id = p.id AND active.status = 'active')
       THEN 'active' ELSE 'planned' END FROM projects p WHERE p.id = $2 AND p.workspace_id = $1 AND p.archived = false
     RETURNING id, project_id AS "projectId", name, goal, starts_on AS "startsOn", ends_on AS "endsOn", status, capacity_points AS "capacityPoints"`,
    [req.user.workspaceId, input.projectId, input.name, input.goal, input.startsOn, input.endsOn, input.capacityPoints]);
  if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
  res.status(201).json({ sprint: result.rows[0] });
}));
router.patch("/sprints/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(sprintUpdateSchema, req.body);
  const result = await pool.query(`UPDATE sprints SET name = COALESCE($3, name), goal = COALESCE($4, goal), status = COALESCE($5, status),
       starts_on = COALESCE($6, starts_on), ends_on = COALESCE($7, ends_on), capacity_points = COALESCE($8, capacity_points)
     WHERE id = $1 AND workspace_id = $2 RETURNING id, project_id AS "projectId", name, goal, starts_on AS "startsOn", ends_on AS "endsOn", status, capacity_points AS "capacityPoints"`,
    [req.params.id, req.user.workspaceId, input.name ?? null, input.goal ?? null, input.status ?? null, input.startsOn ?? null, input.endsOn ?? null, input.capacityPoints ?? null]);
  if (!result.rowCount) return res.status(404).json({ error: "Sprint not found." });
  res.json({ sprint: result.rows[0] });
}));
export default router;
