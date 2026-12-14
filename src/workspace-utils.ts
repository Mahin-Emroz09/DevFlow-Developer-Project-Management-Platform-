import type { ApiActivity, ApiTask } from "./api";

export const boardColumns: { name: ApiTask["status"]; tone: string }[] = [
  { name: "In progress", tone: "violet" },
  { name: "In review", tone: "amber" },
  { name: "Todo", tone: "slate" },
  { name: "Done", tone: "green" },
];

export function activityDescription(activity: ApiActivity) {
  const task = activity.taskKey || "a task";
  switch (activity.type) {
    case "task.created": return `created ${task}: ${activity.details.title || ""}`;
    case "task.status_changed": return `moved ${task} to ${activity.details.to || "a new status"}`;
    case "task.comment_added": return `commented on ${task}`;
    case "project.created": return `created project ${activity.details.projectName || activity.project || ""}`;
    default: return activity.type.replace(/\./g, " ");
  }
}

export function timeAgo(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
