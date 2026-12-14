import { useEffect, useState } from "react";
import { api, type ApiActivity, type ApiNotification, type ApiProject, type ApiSprint, type ApiTask, type WorkspaceMember } from "../api";

export function useWorkspaceData(authStatus: "checking" | "offline" | "signedOut" | "signedIn") {
  const [tasks, setTasks] = useState<ApiTask[]>([]);
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [sprints, setSprints] = useState<ApiSprint[]>([]);
  const [activities, setActivities] = useState<ApiActivity[]>([]);
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [requestError, setRequestError] = useState("");

  const loadWorkspaceData = async () => {
    const [taskData, projectData, sprintData, activityData, notificationData, memberData] = await Promise.all([
      api<{ tasks: ApiTask[] }>("/tasks"),
      api<{ projects: ApiProject[] }>("/projects"),
      api<{ sprints: ApiSprint[] }>("/sprints"),
      api<{ activity: ApiActivity[] }>("/activity"),
      api<{ notifications: ApiNotification[] }>("/notifications"),
      api<{ members: WorkspaceMember[] }>("/members"),
    ]);
    setTasks(taskData.tasks);
    setProjects(projectData.projects);
    setSprints(sprintData.sprints);
    setActivities(activityData.activity);
    setNotifications(notificationData.notifications);
    setMembers(memberData.members);
  };

  useEffect(() => {
    if (authStatus !== "signedIn") return;
    let active = true;
    setDataLoading(true);
    Promise.all([
      api<{ tasks: ApiTask[] }>("/tasks"), api<{ projects: ApiProject[] }>("/projects"),
      api<{ sprints: ApiSprint[] }>("/sprints"), api<{ activity: ApiActivity[] }>("/activity"),
      api<{ notifications: ApiNotification[] }>("/notifications"), api<{ members: WorkspaceMember[] }>("/members"),
    ]).then(([taskData, projectData, sprintData, activityData, notificationData, memberData]) => {
      if (!active) return;
      setTasks(taskData.tasks); setProjects(projectData.projects); setSprints(sprintData.sprints);
      setActivities(activityData.activity); setNotifications(notificationData.notifications); setMembers(memberData.members);
      setRequestError("");
    }).catch((error: unknown) => {
      if (active) setRequestError(error instanceof Error ? error.message : "Could not load workspace data.");
    }).finally(() => { if (active) setDataLoading(false); });
    return () => { active = false; };
  }, [authStatus]);

  return { tasks, setTasks, projects, setProjects, sprints, setSprints, activities, setActivities,
    notifications, setNotifications, members, setMembers, dataLoading, requestError, setRequestError, loadWorkspaceData };
}
