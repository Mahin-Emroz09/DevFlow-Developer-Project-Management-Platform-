import { Router } from "express";
import { pool, inTransaction } from "../db.js";
import { commentSchema, taskCreateSchema, taskUpdateSchema } from "../schemas.js";
import { asyncRoute, parse, requireRole } from "../http.js";
import { enqueueNotification } from "../redis.js";

const router = Router();

function taskSelect(where) {
  return `SELECT t.id AS uuid, p.project_key || '-' || t.task_number AS id, t.title, t.description, p.name AS project,
       t.status, t.priority, t.assignee_id AS "assigneeId", COALESCE(assignee.display_name, 'Unassigned') AS assignee,
       COALESCE(assignee.display_name, 'UN') AS avatar, t.due_date AS "dueDate", t.sprint_id AS "sprintId",
       count(c.id)::int AS comments, t.created_at AS "createdAt", t.updated_at AS "updatedAt", p.color AS accent
     FROM tasks t JOIN projects p ON p.id = t.project_id
     LEFT JOIN users assignee ON assignee.id = t.assignee_id LEFT JOIN comments c ON c.task_id = t.id
     WHERE ${where} GROUP BY t.id, p.project_key, p.name, assignee.display_name, p.color ORDER BY t.created_at DESC`;
}

router.get("/tasks", asyncRoute(async (req, res) => {
  const conditions = ["t.workspace_id = $1", "p.archived = false"];
  const values = [req.user.workspaceId];
  if (req.query.mine === "true") { values.push(req.user.id); conditions.push(`t.assignee_id = $${values.length}`); }
  if (typeof req.query.projectId === "string") { values.push(req.query.projectId); conditions.push(`p.id = $${values.length}`); }
  if (typeof req.query.status === "string" && ["In progress", "In review", "Todo", "Done"].includes(req.query.status)) { values.push(req.query.status); conditions.push(`t.status = $${values.length}`); }
  if (typeof req.query.search === "string" && req.query.search.trim()) { values.push(`%${req.query.search.trim().slice(0, 100)}%`); conditions.push(`(t.title ILIKE $${values.length} OR p.name ILIKE $${values.length} OR p.project_key || '-' || t.task_number ILIKE $${values.length})`); }
  const result = await pool.query(`${taskSelect(conditions.join(" AND "))} LIMIT 200`, values);
  res.json({ tasks: result.rows });
}));

router.post("/tasks", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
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
    const result = await client.query(`INSERT INTO tasks (workspace_id, project_id, sprint_id, task_number, title, description, status, priority, assignee_id, reporter_id, due_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [req.user.workspaceId, input.projectId, input.sprintId || null, project.rows[0].task_number, input.title, input.description, input.status, input.priority, input.assigneeId || req.user.id, req.user.id, input.dueDate || null]);
    await client.query("INSERT INTO activity (workspace_id, actor_id, project_id, task_id, event_type, details) VALUES ($1, $2, $3, $4, 'task.created', $5)", [req.user.workspaceId, req.user.id, input.projectId, result.rows[0].id, JSON.stringify({ title: input.title })]);
    const task = await client.query(taskSelect("t.id = $1 AND t.workspace_id = $2"), [result.rows[0].id, req.user.workspaceId]);
    return task.rows[0];
  });
  if (created.assigneeId && created.assigneeId !== req.user.id) await enqueueNotification({ workspaceId: req.user.workspaceId, actorId: req.user.id, recipientId: created.assigneeId, taskId: created.uuid, message: `${req.user.name} assigned you ${created.id}: ${created.title}` });
  res.status(201).json({ task: created });
}));

router.patch("/tasks/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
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
    const result = await client.query(`UPDATE tasks SET title = COALESCE($3, title), description = COALESCE($4, description), status = COALESCE($5, status), priority = COALESCE($6, priority),
       assignee_id = CASE WHEN $7::boolean THEN $8::uuid ELSE assignee_id END, sprint_id = CASE WHEN $9::boolean THEN $10::uuid ELSE sprint_id END,
       due_date = CASE WHEN $11::boolean THEN $12::date ELSE due_date END, updated_at = now() WHERE id = $1 AND workspace_id = $2 RETURNING *`,
      [req.params.id, req.user.workspaceId, input.title ?? null, input.description ?? null, input.status ?? null, input.priority ?? null, input.assigneeId !== undefined, input.assigneeId ?? null, input.sprintId !== undefined, input.sprintId ?? null, input.dueDate !== undefined, input.dueDate ?? null]);
    if (input.status && input.status !== current.rows[0].status) await client.query("INSERT INTO activity (workspace_id, actor_id, project_id, task_id, event_type, details) VALUES ($1, $2, $3, $4, 'task.status_changed', $5)", [req.user.workspaceId, req.user.id, result.rows[0].project_id, result.rows[0].id, JSON.stringify({ from: current.rows[0].status, to: input.status })]);
    const task = await client.query(taskSelect("t.id = $1 AND t.workspace_id = $2"), [result.rows[0].id, req.user.workspaceId]);
    return { row: result.rows[0], task: task.rows[0] };
  });
  if (input.assigneeId && input.assigneeId !== req.user.id && input.assigneeId !== current.rows[0].assignee_id) await enqueueNotification({ workspaceId: req.user.workspaceId, actorId: req.user.id, recipientId: input.assigneeId, taskId: updated.row.id, message: `${req.user.name} assigned you ${updated.task.id}: ${updated.task.title}` });
  res.json({ task: updated.task });
}));

router.delete("/tasks/:id", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const result = await pool.query("DELETE FROM tasks t USING projects p WHERE t.project_id = p.id AND t.id = $1 AND t.workspace_id = $2 AND p.workspace_id = $2 AND (t.reporter_id = $3 OR $4 = ANY($5::text[]))", [req.params.id, req.user.workspaceId, req.user.id, req.user.role, ["owner", "admin"]]);
  if (!result.rowCount) return res.status(404).json({ error: "Task not found or you do not have permission to delete it." });
  res.status(204).end();
}));

router.get("/tasks/:id/comments", asyncRoute(async (req, res) => {
  const task = await pool.query("SELECT id FROM tasks WHERE id = $1 AND workspace_id = $2", [req.params.id, req.user.workspaceId]);
  if (!task.rowCount) return res.status(404).json({ error: "Task not found." });
  const result = await pool.query(`SELECT c.id, c.body, c.created_at AS "createdAt", u.id AS "authorId", u.display_name AS author
     FROM comments c JOIN users u ON u.id = c.author_id WHERE c.task_id = $1 ORDER BY c.created_at`, [req.params.id]);
  res.json({ comments: result.rows });
}));

router.post("/tasks/:id/comments", requireRole("owner", "admin", "member"), asyncRoute(async (req, res) => {
  const input = parse(commentSchema, req.body);
  const task = await pool.query("SELECT id, title FROM tasks WHERE id = $1 AND workspace_id = $2", [req.params.id, req.user.workspaceId]);
  if (!task.rowCount) return res.status(404).json({ error: "Task not found." });
  const result = await pool.query(`INSERT INTO comments (task_id, author_id, body) VALUES ($1, $2, $3) RETURNING id, body, created_at AS "createdAt"`, [req.params.id, req.user.id, input.body]);
  await pool.query("INSERT INTO activity (workspace_id, actor_id, task_id, event_type, details) VALUES ($1, $2, $3, 'task.comment_added', $4)", [req.user.workspaceId, req.user.id, req.params.id, JSON.stringify({ title: task.rows[0].title })]);
  const members = await pool.query("SELECT user_id FROM memberships WHERE workspace_id = $1 AND user_id <> $2", [req.user.workspaceId, req.user.id]);
  await Promise.all(members.rows.map((member) => enqueueNotification({ workspaceId: req.user.workspaceId, actorId: req.user.id, recipientId: member.user_id, taskId: req.params.id, message: `${req.user.name} commented on ${task.rows[0].title}` })));
  res.status(201).json({ comment: { ...result.rows[0], authorId: req.user.id, author: req.user.name } });
}));

export default router;
