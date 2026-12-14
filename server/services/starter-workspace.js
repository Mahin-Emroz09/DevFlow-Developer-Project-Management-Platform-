export async function createStarterWorkspace(client, user) {
  const workspaceResult = await client.query("INSERT INTO workspaces (name) VALUES ($1) RETURNING id, name", [`${user.display_name.split(" ")[0]}'s Workspace`]);
  const workspace = workspaceResult.rows[0];
  await client.query("INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1, $2, 'owner')", [workspace.id, user.id]);
  const starterProjects = [
    { name: "Website redesign", key: "WEB", description: "A fresh look and feel for the Layers marketing site.", color: "lilac", days: 6 },
    { name: "Mobile app", key: "MOB", description: "A more useful, more delightful mobile experience.", color: "mint", days: 29 },
    { name: "Developer portal", key: "DEV", description: "Documentation and tools for teams building with Layers.", color: "peach", days: 45 },
  ];
  const createdProjects = [];
  for (const project of starterProjects) {
    const result = await client.query(`INSERT INTO projects (workspace_id, name, project_key, description, color, lead_id, due_date)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE + $7::integer) RETURNING *`,
      [workspace.id, project.name, project.key, project.description, project.color, user.id, project.days]);
    createdProjects.push(result.rows[0]);
  }
  const sprintResult = await client.query(`INSERT INTO sprints (workspace_id, project_id, name, goal, starts_on, ends_on, status, capacity_points)
     VALUES ($1, $2, 'Sprint 1', 'Ship the first project milestone', CURRENT_DATE - 2, CURRENT_DATE + 5, 'active', 40) RETURNING id`,
    [workspace.id, createdProjects[0].id]);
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
    await client.query(`INSERT INTO tasks (workspace_id, project_id, sprint_id, task_number, title, status, priority, assignee_id, reporter_id, due_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, CURRENT_DATE + $9::integer)`,
      [workspace.id, project.id, task.sprint ? sprintResult.rows[0].id : null, index + 1, task.title, task.status, task.priority, user.id, task.days]);
  }
  return workspace;
}
