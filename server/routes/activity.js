import { Router } from "express";
import { pool } from "../db.js";
import { asyncRoute } from "../http.js";

const router = Router();
router.get("/activity", asyncRoute(async (req, res) => {
  const result = await pool.query(`SELECT a.id, a.event_type AS type, a.details, a.created_at AS "createdAt", u.display_name AS actor,
       t.id AS "taskUuid", p.project_key || '-' || t.task_number AS "taskKey", p.name AS project
     FROM activity a LEFT JOIN users u ON u.id = a.actor_id LEFT JOIN tasks t ON t.id = a.task_id LEFT JOIN projects p ON p.id = a.project_id
     WHERE a.workspace_id = $1 ORDER BY a.created_at DESC LIMIT 20`, [req.user.workspaceId]);
  res.json({ activity: result.rows });
}));
router.get("/notifications", asyncRoute(async (req, res) => {
  const result = await pool.query(`SELECT n.id, n.message, n.read_at AS "readAt", n.created_at AS "createdAt", u.display_name AS actor, t.id AS "taskUuid"
     FROM notifications n LEFT JOIN users u ON u.id = n.actor_id LEFT JOIN tasks t ON t.id = n.task_id
     WHERE n.workspace_id = $1 AND n.recipient_id = $2 ORDER BY n.created_at DESC LIMIT 50`, [req.user.workspaceId, req.user.id]);
  res.json({ notifications: result.rows });
}));
router.post("/notifications/read", asyncRoute(async (req, res) => {
  await pool.query("UPDATE notifications SET read_at = now() WHERE workspace_id = $1 AND recipient_id = $2 AND read_at IS NULL", [req.user.workspaceId, req.user.id]);
  res.status(204).end();
}));
export default router;
