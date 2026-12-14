export type User = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member" | "viewer";
  workspaceId: string;
  workspaceName: string;
};

export type ApiTask = {
  uuid: string;
  id: string;
  title: string;
  description: string;
  project: string;
  status: "In progress" | "In review" | "Todo" | "Done";
  priority: "High" | "Medium" | "Low";
  assigneeId: string | null;
  assignee: string;
  avatar: string;
  dueDate: string | null;
  sprintId: string | null;
  comments: number;
  createdAt: string;
  updatedAt: string;
  accent: string;
};

export type ApiProject = {
  id: string;
  name: string;
  projectKey: string;
  description: string;
  color: string;
  dueDate: string | null;
  leadId: string | null;
  leadName: string;
  taskCount: number;
  completedCount: number;
};

export type ApiSprint = {
  id: string;
  projectId: string;
  project: string;
  name: string;
  goal: string;
  startsOn: string;
  endsOn: string;
  status: "planned" | "active" | "completed";
  capacityPoints: number;
  taskCount: number;
  completedCount: number;
};

export type ApiActivity = {
  id: string;
  type: string;
  details: Record<string, string>;
  createdAt: string;
  actor: string;
  taskUuid: string | null;
  taskKey: string | null;
  project: string | null;
};

export type ApiNotification = {
  id: string;
  message: string;
  readAt: string | null;
  createdAt: string;
  actor: string | null;
  taskUuid: string | null;
};

export type WorkspaceMember = {
  id: string;
  name: string;
  email: string;
  role: User["role"];
  created_at: string;
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url.startsWith("/api/") ? url : `/api${url}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError("Can’t reach the DevFlow API. Start PostgreSQL and Redis, then run npm run dev.", 0);
  }
  if (response.status === 204) return undefined as T;
  const body = await response.json() as { error?: string } & T;
  if (!response.ok) throw new ApiError(body.error || "The request could not be completed.", response.status);
  return body;
}

export function dateLabel(date: string | null): string {
  if (!date) return "No date";
  const day = date.slice(0, 10);
  if (day === new Date().toISOString().slice(0, 10)) return "Today";
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (day === tomorrow.toISOString().slice(0, 10)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(`${day}T00:00:00`));
}
