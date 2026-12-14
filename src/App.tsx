import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Command,
  Ellipsis,
  Filter,
  LayoutDashboard,
  KanbanSquare,
  ListTodo,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import AuthScreen from "./AuthScreen";
import { api, dateLabel, type ApiActivity, type ApiNotification, type ApiProject, type ApiSprint, type ApiTask, type User, type WorkspaceMember } from "./api";

const columns: { name: ApiTask["status"]; tone: string }[] = [
  { name: "In progress", tone: "violet" },
  { name: "In review", tone: "amber" },
  { name: "Todo", tone: "slate" },
  { name: "Done", tone: "green" },
];

const navItems = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My tasks", icon: ListTodo },
  { label: "Sprint board", icon: KanbanSquare },
  { label: "Projects", icon: Activity },
  { label: "Team", icon: Users },
];

function activityDescription(activity: ApiActivity) {
  const task = activity.taskKey || "a task";
  switch (activity.type) {
    case "task.created": return `created ${task}: ${activity.details.title || ""}`;
    case "task.status_changed": return `moved ${task} to ${activity.details.to || "a new status"}`;
    case "task.comment_added": return `commented on ${task}`;
    case "project.created": return `created project ${activity.details.projectName || activity.project || ""}`;
    default:     return activity.type.replace(/\./g, " ");
  }
}

function timeAgo(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<"checking" | "offline" | "signedOut" | "signedIn">("checking");
  const [tasks, setTasks] = useState<ApiTask[]>([]);
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [sprints, setSprints] = useState<ApiSprint[]>([]);
  const [activities, setActivities] = useState<ApiActivity[]>([]);
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [activeNav, setActiveNav] = useState("Overview");
  const [activeFilter, setActiveFilter] = useState("All tasks");
  const [selectedSprintId, setSelectedSprintId] = useState("");
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [profileMenuAnchor, setProfileMenuAnchor] = useState<"sidebar" | "topbar" | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [toast, setToast] = useState("");
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ApiProject | null>(null);
  const [isSprintModalOpen, setIsSprintModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [invitationLink, setInvitationLink] = useState("");
  const [selectedTask, setSelectedTask] = useState<ApiTask | null>(null);
  const [comments, setComments] = useState<{ id: string; author: string; authorId: string; body: string; createdAt: string }[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [requestError, setRequestError] = useState("");

  useEffect(() => {
    api<{ user: User | null }>("/auth/me").then((response) => {
      setUser(response.user);
      setAuthStatus(response.user ? "signedIn" : "signedOut");
    }).catch((error: unknown) => {
      setRequestError(error instanceof Error ? error.message : "The DevFlow API is unavailable.");
      setAuthStatus("offline");
    });
  }, []);

  const activeSprint = sprints.find((sprint) => sprint.status === "active");
  const boardSprint = sprints.find((sprint) => sprint.id === selectedSprintId) || activeSprint;
  const boardSprintTasks = boardSprint ? tasks.filter((task) => task.sprintId === boardSprint.id) : [];
  const canWrite = user?.role !== "viewer";
  const canManageWorkspace = user?.role === "owner" || user?.role === "admin";
  useEffect(() => {
    if (authStatus !== "signedIn") return;
    let active = true;
    setDataLoading(true);
    Promise.all([
      api<{ tasks: ApiTask[] }>("/tasks"),
      api<{ projects: ApiProject[] }>("/projects"),
      api<{ sprints: ApiSprint[] }>("/sprints"),
      api<{ activity: ApiActivity[] }>("/activity"),
      api<{ notifications: ApiNotification[] }>("/notifications"),
      api<{ members: WorkspaceMember[] }>("/members"),
    ]).then(([taskData, projectData, sprintData, activityData, notificationData, memberData]) => {
      if (!active) return;
      setTasks(taskData.tasks);
      setProjects(projectData.projects);
      setSprints(sprintData.sprints);
      setActivities(activityData.activity);
      setNotifications(notificationData.notifications);
      setMembers(memberData.members);
      setRequestError("");
    }).catch((error: unknown) => {
      if (active) setRequestError(error instanceof Error ? error.message : "Could not load workspace data.");
    }).finally(() => { if (active) setDataLoading(false); });
    return () => { active = false; };
  }, [authStatus]);

  const myTasks = useMemo(() => tasks.filter((task) => task.assigneeId === user?.id), [tasks, user]);
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    if (activeNav === "My tasks" && task.assigneeId !== user?.id) return false;
    if (activeNav === "Sprint board" && task.sprintId !== boardSprint?.id) return false;
    if (activeNav === "Projects" && search && !task.project.toLowerCase().includes(search.toLowerCase())) return false;
    const matchesSearch = `${task.title} ${task.id} ${task.project} ${task.assignee}`.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = activeFilter === "All tasks" || task.status === activeFilter;
    return matchesSearch && matchesFilter;
  }), [tasks, search, activeFilter, activeNav, user, boardSprint]);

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

  const createTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title")).trim();
    if (!title) return;
    const project = projects.find((item) => item.name === String(formData.get("project")));
    if (!project) { setToast("Choose a project first."); return; }
    try {
      await api("/tasks", { method: "POST", body: JSON.stringify({
      title,
      projectId: project.id,
      status: String(formData.get("status")) as ApiTask["status"],
      priority: String(formData.get("priority")) as ApiTask["priority"],
      assigneeId: String(formData.get("assigneeId") || user?.id),
      dueDate: String(formData.get("due")) || null,
      sprintId: activeSprint?.projectId === project.id ? activeSprint.id : null,
      }) });
      await loadWorkspaceData();
      setIsModalOpen(false);
      setToast("Task created successfully");
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not create task."); }
  };

  const moveTask = async (task: ApiTask, direction: -1 | 1) => {
    const index = columns.findIndex((column) => column.name === task.status);
    const nextStatus = columns[index + direction]?.name;
    if (!nextStatus) return;
    try {
      await api(`/tasks/${task.uuid}`, { method: "PATCH", body: JSON.stringify({ status: nextStatus }) });
      await loadWorkspaceData();
      setToast(`${task.id} moved to ${nextStatus}`);
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not update task."); }
  };

  const createProject = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    try {
      const payload = {
        name: String(formData.get("name")),
        projectKey: String(formData.get("projectKey")),
        description: String(formData.get("description")),
        dueDate: String(formData.get("dueDate")) || null,
        leadId: user?.id,
      };
      if (editingProject) {
        await api(`/projects/${editingProject.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await api("/projects", { method: "POST", body: JSON.stringify(payload) });
      }
      await loadWorkspaceData();
      setIsProjectModalOpen(false);
      setEditingProject(null);
      setToast(editingProject ? "Project updated" : "Project created");
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not create project."); }
  };

  const createSprint = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    try {
      await api("/sprints", { method: "POST", body: JSON.stringify({
        projectId: String(formData.get("projectId")),
        name: String(formData.get("name")),
        goal: String(formData.get("goal")),
        startsOn: String(formData.get("startsOn")),
        endsOn: String(formData.get("endsOn")),
        capacityPoints: Number(formData.get("capacityPoints")),
      }) });
      await loadWorkspaceData();
      setIsSprintModalOpen(false);
      setToast("Sprint created");
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not create sprint."); }
  };

  const openTaskComments = async (task: ApiTask) => {
    try {
      const response = await api<{ comments: typeof comments }>(`/tasks/${task.uuid}/comments`);
      setSelectedTask(task);
      setComments(response.comments);
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not load task comments."); }
  };

  const submitComment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTask) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      await api(`/tasks/${selectedTask.uuid}/comments`, { method: "POST", body: JSON.stringify({ body: String(formData.get("body")) }) });
      await openTaskComments(selectedTask);
      await loadWorkspaceData();
      form.reset();
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not add comment."); }
  };

  const inviteMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    try {
      const response = await api<{ invitation: { email: string; role: string; token: string } }>("/invitations", {
        method: "POST",
        body: JSON.stringify({ email: String(formData.get("email")), role: String(formData.get("role")) }),
      });
      const inviteUrl = `${window.location.origin}/?invite=${response.invitation.token}`;
      setInvitationLink(inviteUrl);
      await loadWorkspaceData();
      setToast(`Invitation created for ${response.invitation.email}`);
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not create invitation."); }
  };

  const updateProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    try {
      const response = await api<{ profile: { id: string; name: string; email: string } }>("/profile", {
        method: "PATCH",
        body: JSON.stringify({ name: String(formData.get("name")) }),
      });
      setUser({ ...user!, name: response.profile.name });
      setToast("Profile updated");
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not update profile."); }
  };

  const changeTaskStatus = async (task: ApiTask, status: ApiTask["status"]) => {
    try {
      await api(`/tasks/${task.uuid}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await loadWorkspaceData();
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not update task."); }
  };

  const finishSprint = async (sprint: ApiSprint) => {
    if (!window.confirm(`Complete ${sprint.name}? You can still view its board later.`)) return;
    try {
      await api(`/sprints/${sprint.id}`, { method: "PATCH", body: JSON.stringify({ status: "completed" }) });
      setSelectedSprintId("");
      await loadWorkspaceData();
      setToast(`${sprint.name} completed`);
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not complete sprint."); }
  };

  const updateTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTask) return;
    const formData = new FormData(event.currentTarget);
    try {
      await api(`/tasks/${selectedTask.uuid}`, { method: "PATCH", body: JSON.stringify({
        title: String(formData.get("title")),
        description: String(formData.get("description")),
        status: String(formData.get("status")),
        priority: String(formData.get("priority")),
        assigneeId: String(formData.get("assigneeId")) || null,
        dueDate: String(formData.get("dueDate")) || null,
      }) });
      await loadWorkspaceData();
      const updatedTask = await api<{ tasks: ApiTask[] }>(`/tasks?search=${encodeURIComponent(selectedTask.id)}`);
      const task = updatedTask.tasks.find((item) => item.uuid === selectedTask.uuid);
      if (task) setSelectedTask(task);
      setToast("Task updated");
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not update task."); }
  };

  const archiveProject = async (project: ApiProject) => {
    if (!window.confirm(`Archive ${project.name}? Its tasks will be hidden from the workspace.`)) return;
    try {
      await api(`/projects/${project.id}`, { method: "DELETE" });
      setIsProjectModalOpen(false);
      setEditingProject(null);
      await loadWorkspaceData();
      setToast("Project archived");
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not archive project."); }
  };

  const signOut = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
      setUser(null);
      setTasks([]);
      setProjects([]);
      setSprints([]);
      setAuthStatus("signedOut");
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not sign out."); }
  };

  const markNotificationsRead = async () => {
    try {
      await api("/notifications/read", { method: "POST" });
      setNotifications(notifications.map((notification) => ({ ...notification, readAt: notification.readAt || new Date().toISOString() })));
      setShowNotifications(false);
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not update notifications."); }
  };

  const removeTask = async (task: ApiTask) => {
    if (!window.confirm(`Delete ${task.id} — ${task.title}? This cannot be undone.`)) return;
    try {
      await api(`/tasks/${task.uuid}`, { method: "DELETE" });
      setSelectedTask(null);
      await loadWorkspaceData();
      setToast(`${task.id} deleted`);
    } catch (error) { setToast(error instanceof Error ? error.message : "Could not delete task."); }
  };

  const progress = activeSprint ? Math.round((activeSprint.completedCount / Math.max(activeSprint.taskCount, 1)) * 100) : 0;

  if (authStatus === "checking") return <main className="connection-screen"><span className="brand-mark"><Command size={18} /></span><strong>Connecting to DevFlow…</strong></main>;
  if (authStatus === "offline") return <main className="connection-screen"><span className="brand-mark"><Command size={18} /></span><h1>DevFlow API unavailable</h1><p>{requestError}</p><button className="button button-primary" onClick={() => window.location.reload()}>Try again</button></main>;
  if (authStatus === "signedOut" || !user) return <AuthScreen onAuthenticated={(authenticatedUser) => { setUser(authenticatedUser); setAuthStatus("signedIn"); }} />;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="workspace-picker" onClick={() => { setShowWorkspaceMenu(!showWorkspaceMenu); setProfileMenuAnchor(null); }}>
          <span className="brand-mark"><Command size={17} strokeWidth={2.5} /></span>
          <span className="workspace-label"><strong>DevFlow</strong><small>{user.workspaceName}</small></span>
          <ChevronDown size={16} className="workspace-chevron" />
        </button>
        {showWorkspaceMenu && <div className="workspace-menu"><strong>{user.workspaceName}</strong><span>{user.role} workspace</span><button onClick={() => { setShowWorkspaceMenu(false); setActiveNav("Team"); }}>Manage team <Users size={14} /></button></div>}

        <button className="search-trigger" data-tooltip="Search" aria-label="Search" title="Search" onClick={() => document.getElementById("global-search")?.focus()}>
          <Search size={16} /><span>Search anything</span><kbd>⌘ K</kbd>
        </button>

        <div className="sidebar-section">
          <span className="section-label">WORKSPACE</span>
          <nav className="primary-nav">
            {navItems.map(({ label, icon: Icon }) => (
              <button key={label} className={`nav-item ${activeNav === label ? "selected" : ""}`} onClick={() => { setActiveNav(label); setActiveFilter("All tasks"); setSearch(""); }} data-tooltip={label} aria-label={label} title={label}>
                <Icon size={17} /><span>{label}</span>{label === "My tasks" && <span className="nav-count">{myTasks.length}</span>}
              </button>
            ))}
          </nav>
        </div>

        <div className="sidebar-section projects-section">
          <div className="section-row"><span className="section-label">YOUR PROJECTS</span><button className="icon-button subtle" aria-label="Add project" onClick={() => setIsProjectModalOpen(true)}><Plus size={16} /></button></div>
          {projects.map((project) => <button key={project.id} className="project-link" onClick={() => { setActiveNav("Projects"); setSearch(""); }}><span className={`project-dot ${project.color}`}>{project.name.charAt(0)}</span><span>{project.name}</span></button>)}
          <button className="add-project" onClick={() => setIsProjectModalOpen(true)}><Plus size={15} />Add project</button>
        </div>

        <div className="sidebar-bottom">
          <div className="upgrade-card"><span className="upgrade-icon"><Sparkles size={16} /></span><strong>Workspace plan</strong><p>{members.length} member{members.length === 1 ? "" : "s"} · {projects.length} project{projects.length === 1 ? "" : "s"}</p><button onClick={() => setActiveNav("Team")}>Manage workspace <ArrowRight size={14} /></button></div>
          <button className="nav-item" data-tooltip="Help & support" aria-label="Help & support" title="Help & support" onClick={() => window.open("mailto:support@devflow.local", "_blank")}><CircleHelp size={17} /><span>Help & support</span></button>
          <button className="nav-item" data-tooltip="Settings" aria-label="Settings" title="Settings" onClick={() => setActiveNav("Team")}><Settings2 size={17} /><span>Settings</span></button>
          <button className="profile-button" data-tooltip={user.name} aria-label={`${user.name} profile`} title={user.name} onClick={() => { setProfileMenuAnchor(profileMenuAnchor === "sidebar" ? null : "sidebar"); setShowWorkspaceMenu(false); }}>
            <span className="avatar avatar-user">{user.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span><span className="profile-copy"><strong>{user.name}</strong><small>{user.email}</small></span><Ellipsis size={18} />
          </button>
          {profileMenuAnchor === "sidebar" && <div className="profile-menu profile-menu-sidebar"><div className="profile-menu-header"><span className="avatar avatar-user">{user.name.slice(0, 2).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div><button onClick={() => { setProfileMenuAnchor(null); setActiveNav("Team"); }}>My profile</button><button onClick={() => { setProfileMenuAnchor(null); setActiveNav("Team"); }}>Account settings <Settings2 size={14} /></button><button className="profile-signout" onClick={signOut}><LogOut size={14} />Sign out</button></div>}
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={15} /><strong>{activeNav}</strong></div>
          <div className="topbar-actions">
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setShowNotifications(!showNotifications)}><Bell size={18} />{notifications.some((item) => !item.readAt) && <i />}</button>
            <button className="top-avatar avatar-user" aria-label="Open profile" aria-expanded={profileMenuAnchor === "topbar"} onClick={() => { setProfileMenuAnchor(profileMenuAnchor === "topbar" ? null : "topbar"); setShowWorkspaceMenu(false); }}>{user.name.slice(0, 2).toUpperCase()}</button>
            {profileMenuAnchor === "topbar" && <div className="profile-menu profile-menu-topbar"><div className="profile-menu-header"><span className="avatar avatar-user">{user.name.slice(0, 2).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div><button onClick={() => { setProfileMenuAnchor(null); setActiveNav("Team"); }}>My profile</button><button onClick={() => { setProfileMenuAnchor(null); setActiveNav("Team"); }}>Account settings <Settings2 size={14} /></button><button className="profile-signout" onClick={signOut}><LogOut size={14} />Sign out</button></div>}
            {showNotifications && <div className="notification-popover"><div className="popover-heading"><strong>Notifications</strong><button onClick={() => setShowNotifications(false)} aria-label="Close notifications"><X size={15} /></button></div>{notifications.length ? notifications.slice(0, 8).map((notification) => <div className="notification-item" key={notification.id}><span className={`notification-dot ${notification.readAt ? "muted" : ""}`} /><p>{notification.message}<small>{timeAgo(notification.createdAt)}</small></p></div>) : <div className="notification-empty">You’re all caught up.</div>}<button className="all-notifications" onClick={markNotificationsRead}>Mark all as read</button></div>}
          </div>
        </header>

        <div className="page-content">
          {activeNav === "Overview" && <>
          {requestError && <div role="alert" className="request-error">{requestError}<button onClick={async () => { try { await loadWorkspaceData(); setRequestError(""); } catch (error) { setRequestError(error instanceof Error ? error.message : "Could not reload workspace data."); } }}>Retry</button></div>}
          <section className="welcome-row">
            <div><div className="eyebrow"><span className="live-dot" /> {new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()).toUpperCase()}</div><h1>Good morning, {user.name.split(" ")[0]} <span className="wave">✳</span></h1><p className="welcome-subtitle">Here’s what’s happening in {user.workspaceName} today.</p></div>
            <div className="welcome-actions"><button className="button button-secondary" onClick={() => setActiveNav("Sprint board")}><KanbanSquare size={16} />Sprint board</button>{canWrite && <button className="button button-primary" onClick={() => setIsModalOpen(true)}><Plus size={17} />Create task</button>}</div>
          </section>

          <section className="stats-grid" aria-label="Project statistics">
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-lilac"><ListTodo size={18} /></span><span className="stat-trend">{projects.length} projects</span></div><span className="stat-label">Total tasks</span><div className="stat-value">{String(tasks.length).padStart(2, "0")}<span className="stat-comparison">in this workspace</span></div><div className="sparkline spark-purple"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-mint"><Activity size={18} /></span><span className="stat-trend">{activeSprint ? "Active sprint" : "No active sprint"}</span></div><span className="stat-label">In progress</span><div className="stat-value">{String(tasks.filter((task) => task.status === "In progress").length).padStart(2, "0")}<span className="stat-comparison">tasks underway</span></div><div className="sparkline spark-green"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-peach"><Check size={18} /></span><span className="stat-trend">{tasks.length ? `${Math.round(tasks.filter((task) => task.status === "Done").length / tasks.length * 100)}% of tasks` : "No tasks yet"}</span></div><span className="stat-label">Completed</span><div className="stat-value">{String(tasks.filter((task) => task.status === "Done").length).padStart(2, "0")}<span className="stat-comparison">completed tasks</span></div><div className="sparkline spark-orange"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-blue"><Users size={18} /></span><span className="stat-trend">{user.role}</span></div><span className="stat-label">Team members</span><div className="stat-value">{String(members.length).padStart(2, "0")}<span className="stat-comparison">in workspace</span></div><div className="team-avatars">{members.slice(0, 3).map((member) => <span key={member.id} className="avatar avatar-user" title={member.name}>{member.name.slice(0, 2).toUpperCase()}</span>)}</div></article>
          </section>

          <section className="overview-grid">
            <article className="panel sprint-panel">
              <div className="panel-heading"><div><div className="panel-title-row"><h2>Current sprint</h2>{activeSprint && <span className="sprint-status"><span />Active</span>}</div><p>{activeSprint ? `${activeSprint.name} · ${activeSprint.project}` : "No active sprint"}</p></div><button className="icon-button" aria-label="Create sprint" title="Create sprint" onClick={() => setIsSprintModalOpen(true)}><Plus size={18} /></button></div>
              {activeSprint ? <><div className="sprint-progress"><div className="progress-copy"><span>Sprint progress</span><strong>{progress}%</strong></div><div className="progress-track"><span style={{ width: `${Math.min(progress, 100)}%` }} /></div><div className="progress-foot"><span>{activeSprint.completedCount} of {activeSprint.taskCount} tasks completed</span><span>Capacity {activeSprint.capacityPoints} pts</span></div></div>
              <div className="sprint-details"><div className="sprint-detail"><span className="detail-icon"><CalendarDays size={16} /></span><div><small>SPRINT DATES</small><strong>{dateLabel(activeSprint.startsOn)} – {dateLabel(activeSprint.endsOn)}</strong></div></div><div className="sprint-detail"><span className="detail-icon"><Users size={16} /></span><div><small>TEAM CAPACITY</small><strong>{activeSprint.taskCount} / {activeSprint.capacityPoints} tasks</strong></div></div><div className="sprint-detail"><span className="detail-icon"><Clock3 size={16} /></span><div><small>SPRINT GOAL</small><strong>{activeSprint.goal || "No sprint goal set"}</strong></div></div></div></> : <button className="button button-secondary sprint-create" onClick={() => setIsSprintModalOpen(true)}>Plan a sprint <ArrowRight size={14} /></button>}
            </article>
            <article className="panel activity-panel">
              <div className="panel-heading"><div><h2>Team activity</h2><p>What your team’s been up to</p></div><button className="text-button" onClick={() => setToast("You’re viewing the latest team activity")}>View all <ArrowRight size={14} /></button></div>
              <div className="activity-list">{activities.slice(0, 3).map((activity) => <div className="activity-item" key={activity.id}><span className="avatar avatar-lilac">{(activity.actor || "DF").slice(0, 2).toUpperCase()}</span><div className="activity-copy"><p><strong>{activity.actor || "A teammate"}</strong> {activityDescription(activity)}</p><span>{timeAgo(activity.createdAt)}</span></div></div>)}{activities.length === 0 && <div className="notification-empty">Workspace activity will appear here.</div>}</div>
              <div className="activity-footer"><span className="activity-live"><i /> Live updates</span><span>All times in your timezone</span></div>
            </article>
          </section>
          </>}

          {activeNav === "My tasks" && <section className="my-tasks-page">
            <div className="page-heading-row"><div><span className="eyebrow"><span className="live-dot" /> YOUR WORKSPACE</span><h1>My tasks</h1><p className="welcome-subtitle">A focused view of the work assigned to you.</p></div>{canWrite && <button className="button button-primary" onClick={() => setIsModalOpen(true)}><Plus size={17} />Create task</button>}</div>
            <div className="personal-stats">
              <article><span>Assigned to me</span><strong>{myTasks.length}</strong><small>Across all projects</small></article>
              <article><span>In progress</span><strong>{myTasks.filter((task) => task.status === "In progress").length}</strong><small>Work underway</small></article>
              <article><span>Due today</span><strong>{myTasks.filter((task) => task.dueDate?.slice(0, 10) === new Date().toISOString().slice(0, 10)).length}</strong><small>Keep an eye on these</small></article>
              <article><span>Completed</span><strong>{myTasks.filter((task) => task.status === "Done").length}</strong><small>Nice work</small></article>
            </div>
          </section>}

          {activeNav === "Projects" && <section className="projects-page">
            <div className="page-heading-row"><div><span className="eyebrow"><span className="live-dot" /> TEAM WORKSPACE</span><h1>Projects</h1><p className="welcome-subtitle">Your team’s projects, progress, and next milestones.</p></div>{canWrite && <button className="button button-primary" onClick={() => { setEditingProject(null); setIsProjectModalOpen(true); }}><Plus size={17} />New project</button>}</div>
            <div className="projects-summary"><strong>{projects.length}</strong><span>Active projects</span><i /><span>{tasks.length} tracked tasks</span></div>
            <div className="project-cards">{projects.map((project) => {
              const projectProgress = project.taskCount ? Math.round((project.completedCount / project.taskCount) * 100) : 0;
              return <article className="project-card" key={project.name}>
                <div className="project-card-top"><span className={`project-card-mark ${project.color}`}>{project.name.charAt(0)}</span>{canWrite && <button className="icon-button" aria-label={`Edit ${project.name}`} onClick={() => { setEditingProject(project); setIsProjectModalOpen(true); }}><MoreHorizontal size={19} /></button>}</div>
                <h2>{project.name}</h2><p>{project.description}</p>
                <div className="project-card-progress"><div><span>Completion</span><strong>{projectProgress}%</strong></div><div className="progress-track"><span style={{ width: `${projectProgress}%` }} /></div></div>
                <div className="project-card-meta"><span><ListTodo size={14} />{project.taskCount} {project.taskCount === 1 ? "task" : "tasks"}</span><span><CalendarDays size={14} />Due {dateLabel(project.dueDate)}</span></div>
                <div className="project-card-footer"><span className="project-lead"><span className="avatar avatar-user">{project.leadName.slice(0, 2).toUpperCase() || "UN"}</span><span><small>PROJECT LEAD</small><strong>{project.leadName || "Unassigned"}</strong></span></span><button className="text-button" onClick={() => { setActiveNav("Overview"); setActiveFilter("All tasks"); setSearch(project.name); }}>View tasks <ArrowRight size={14} /></button></div>
              </article>;
            })}</div>
          </section>}

          {activeNav === "Sprint board" && <section className="sprint-board-page">
            <div className="page-heading-row"><div><span className="eyebrow"><span className="live-dot" /> {boardSprint ? `${boardSprint.name.toUpperCase()} · ${boardSprint.project.toUpperCase()}` : "SPRINT PLANNING"}</span><h1>Sprint board</h1><p className="welcome-subtitle">{boardSprint ? boardSprint.goal : "Create an active sprint and add tasks to the board."}</p></div><div className="welcome-actions">{sprints.length > 1 && <select className="sprint-select" aria-label="Select sprint" value={boardSprint?.id || ""} onChange={(event) => setSelectedSprintId(event.target.value)}>{sprints.map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name} · {sprint.project}</option>)}</select>}{boardSprint?.status === "active" && canWrite && <button className="button button-secondary" onClick={() => finishSprint(boardSprint)}>Complete sprint</button>}{canWrite && <button className="button button-primary" onClick={() => setIsSprintModalOpen(true)}><Plus size={17} />New sprint</button>}</div></div>
            {boardSprint ? <div className="kanban-board">{columns.map((column) => <section className="kanban-column" key={column.name}><div className="kanban-heading"><span className={`kanban-dot ${column.tone}`} /><h2>{column.name}</h2><span className="kanban-count">{boardSprintTasks.filter((task) => task.status === column.name).length}</span></div>{boardSprintTasks.filter((task) => task.status === column.name).map((task) => <article className="kanban-card" key={task.uuid}><span className="kanban-task-key">{task.id}</span><h3>{task.title}</h3><div className="kanban-card-footer"><span className={`priority priority-${task.priority.toLowerCase()}`}>{task.priority}</span><span className="avatar avatar-user">{task.avatar}</span><select className="kanban-status-select" aria-label={`Change ${task.id} status`} disabled={!canWrite} value={task.status} onChange={(event) => changeTaskStatus(task, event.target.value as ApiTask["status"])}>{columns.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}</select></div></article>)}</section>)}</div> : <div className="empty-state"><KanbanSquare size={22} /><strong>No sprint yet</strong><span>Plan a sprint to start organizing your team’s work.</span>{canWrite && <button onClick={() => setIsSprintModalOpen(true)}>Create sprint</button>}</div>}
          </section>}

          {activeNav === "Team" && <section className="team-page">
            <div className="page-heading-row"><div><span className="eyebrow"><span className="live-dot" /> {user.workspaceName.toUpperCase()}</span><h1>Team & settings</h1><p className="welcome-subtitle">Manage workspace members and access roles.</p></div>{canManageWorkspace && <button className="button button-primary" onClick={() => { setInvitationLink(""); setIsInviteModalOpen(true); }}><Plus size={17} />Invite member</button>}</div>
            <div className="team-summary"><span className="stat-icon icon-blue"><Users size={18} /></span><div><strong>{members.length} members</strong><span>Workspace roles control who can create and manage projects.</span></div></div>
            <section className="panel member-panel"><div className="member-panel-heading"><h2>Workspace members</h2><span>{members.length} people</span></div>{members.map((member) => <div className="member-row" key={member.id}><span className="avatar avatar-user">{member.name.slice(0, 2).toUpperCase()}</span><div className="member-copy"><strong>{member.name}{member.id === user.id ? " (you)" : ""}</strong><small>{member.email}</small></div><span className={`role-pill role-${member.role}`}>{member.role}</span></div>)}</section>
            <section className="panel profile-settings-panel"><div className="member-panel-heading"><h2>My profile</h2><span>{user.role}</span></div><form className="profile-settings-form" onSubmit={updateProfile}><label className="form-field"><span>Display name</span><input name="name" required maxLength={80} defaultValue={user.name} /></label><label className="form-field"><span>Email</span><input value={user.email} readOnly /></label><button className="button button-primary button-small" type="submit">Save profile</button></form></section>
          </section>}

          {(activeNav === "Overview" || activeNav === "My tasks") && <>
          <section className="panel tasks-panel">
            <div className="tasks-heading"><div><h2>{activeNav === "My tasks" ? "Assigned to me" : "Tasks"}</h2><p>{activeNav === "My tasks" ? "Your assigned tasks across all projects." : "Keep track of everything your team is working on."}</p></div>{activeNav === "Overview" && canWrite && <button className="button button-primary button-small" onClick={() => setIsModalOpen(true)}><Plus size={16} />Add task</button>}</div>
            <div className="task-toolbar">
              <div className="filter-tabs">{["All tasks", "In progress", "In review", "Todo", "Done"].map((filter) => <button key={filter} className={activeFilter === filter ? "active-tab" : ""} onClick={() => setActiveFilter(filter)}>{filter}{filter === "All tasks" && <span className="filter-count">{activeNav === "My tasks" ? myTasks.length : tasks.length}</span>}</button>)}</div>
              <div className="task-tools"><label className="table-search"><Search size={15} /><input id="global-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks..." /></label><button className={`icon-button filter-button ${showFilters ? "filter-active" : ""}`} aria-label="Filter tasks" onClick={() => setShowFilters(!showFilters)}><Filter size={16} /></button><button className="icon-button" aria-label="Task settings" onClick={() => setToast("Table preferences are coming soon")}><Settings2 size={16} /></button></div>
            </div>
            {showFilters && <div className="filter-note"><Filter size={14} /> Use the status tabs above and search to narrow down tasks.<button onClick={() => { setSearch(""); setActiveFilter("All tasks"); setShowFilters(false); }}>Clear filters <X size={13} /></button></div>}
            <div className="task-table-wrap"><table className="task-table"><thead><tr><th>TASK NAME</th><th>STATUS</th><th>PRIORITY</th><th>ASSIGNEE</th><th>DUE DATE</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
              {visibleTasks.map((task) => <tr key={task.uuid}>
                <td><div className="task-name-cell"><span className={`task-project-icon ${task.accent}`}>{task.project.charAt(0)}</span><div className="task-title-wrap"><button className="task-title-button" onClick={() => openTaskComments(task)}>{task.title}</button><span>{task.id} <i /> {task.project} <button className="task-comment-link" onClick={() => openTaskComments(task)}><MessageCircle size={11} />{task.comments}</button></span></div></div></td>
                <td><span className={`status-pill status-${task.status.toLowerCase().replace(" ", "-")}`}><i />{task.status}</span></td>
                <td><span className={`priority priority-${task.priority.toLowerCase()}`}>{task.priority === "High" ? <ArrowUp size={14} /> : task.priority === "Low" ? <ArrowDown size={14} /> : <ArrowRight size={14} />}{task.priority}</span></td>
                <td><span className="assignee"><span className={`avatar avatar-${task.accent}`}>{task.avatar}</span>{task.assignee}</span></td>
                <td><span className={`due-date ${task.dueDate?.slice(0, 10) === new Date().toISOString().slice(0, 10) ? "due-today" : ""}`}>{dateLabel(task.dueDate)}</span></td>
                <td><button className="row-action" aria-label={`Move ${task.id} to next status`} title={`Move ${task.id} to next status`} disabled={!canWrite} onClick={() => moveTask(task, 1)}><MoreHorizontal size={17} /></button></td>
              </tr>)}
            </tbody></table>
            {visibleTasks.length === 0 && <div className="empty-state"><Search size={20} /><strong>{activeNav === "My tasks" && myTasks.length === 0 ? "Nothing assigned to you yet" : "No tasks found"}</strong><span>{activeNav === "My tasks" && myTasks.length === 0 ? "Create a task to start building your personal task list." : "Try a different search or clear the selected filters."}</span>{activeNav === "My tasks" && myTasks.length === 0 ? <button onClick={() => setIsModalOpen(true)}>Create a task</button> : <button onClick={() => { setSearch(""); setActiveFilter("All tasks"); }}>Clear filters</button>}</div>}</div>
            <div className="table-footer"><span>{dataLoading ? "Refreshing…" : <>Showing <strong>{visibleTasks.length}</strong> tasks</>}</span><button className="text-button" onClick={() => { void loadWorkspaceData().catch((error: unknown) => setToast(error instanceof Error ? error.message : "Could not refresh data.")); }}>Refresh <ArrowRight size={14} /></button></div>
          </section>
          </>}

          <footer className="page-footer"><span>© 2026 Layers, Inc.</span><div><button onClick={() => setToast("Documentation is coming soon")}>Documentation</button><button onClick={() => setToast("Contact support at hello@layers.design")}>Support</button><span className="footer-status"><i /> All systems operational</span></div></footer>
        </div>
      </main>

      {toast && <div className="toast"><Check size={16} />{toast}<button aria-label="Dismiss" onClick={() => setToast("")}><X size={14} /></button></div>}

      {isModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsModalOpen(false); }}><form className="task-modal" onSubmit={createTask}>
        <div className="modal-heading"><div><span className="modal-icon"><Plus size={18} /></span><h2>Create a task</h2><p>Add a new task to your workspace.</p></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => setIsModalOpen(false)}><X size={18} /></button></div>
        <label className="form-field"><span>Task name</span><input name="title" autoFocus required maxLength={200} placeholder="e.g. Build the new settings page" /></label>
        <div className="form-row"><label className="form-field"><span>Project</span><select name="project" required>{projects.map((project) => <option key={project.id} value={project.name}>{project.name}</option>)}</select></label><label className="form-field"><span>Status</span><select name="status"><option>Todo</option><option>In progress</option><option>In review</option><option>Done</option></select></label></div>
        <div className="form-row"><label className="form-field"><span>Assign to</span><select name="assigneeId">{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label><label className="form-field"><span>Priority</span><select name="priority"><option>Medium</option><option>High</option><option>Low</option></select></label></div>
        <label className="form-field"><span>Due date</span><input type="date" name="due" /></label>
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setIsModalOpen(false)}>Cancel</button><button type="submit" disabled={!projects.length} className="button button-primary"><Plus size={16} />Create task</button></div>
      </form></div>}

      {isProjectModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setIsProjectModalOpen(false); setEditingProject(null); } }}><form className="task-modal" onSubmit={createProject}>
        <div className="modal-heading"><div><span className="modal-icon"><Activity size={18} /></span><h2>{editingProject ? "Edit project" : "Create a project"}</h2><p>{editingProject ? "Update project details." : "Set up a shared space for a team initiative."}</p></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => { setIsProjectModalOpen(false); setEditingProject(null); }}><X size={18} /></button></div>
        <label className="form-field"><span>Project name</span><input name="name" required maxLength={80} defaultValue={editingProject?.name} placeholder="e.g. Customer portal" /></label>
        <label className="form-field"><span>Project key</span><input name="projectKey" required minLength={2} maxLength={8} pattern="[A-Za-z][A-Za-z0-9]*" defaultValue={editingProject?.projectKey} placeholder="e.g. PORTAL" /></label>
        <label className="form-field"><span>Description</span><input name="description" maxLength={1000} defaultValue={editingProject?.description} placeholder="What is this project about?" /></label>
        <label className="form-field"><span>Target date</span><input type="date" name="dueDate" defaultValue={editingProject?.dueDate?.slice(0, 10) || ""} /></label>
        <div className="modal-actions">{editingProject && ["owner", "admin"].includes(user.role) && <button type="button" className="text-button delete-task" onClick={() => archiveProject(editingProject)}>Archive</button>}<span className="modal-actions-spacer" /><button type="button" className="button button-secondary" onClick={() => { setIsProjectModalOpen(false); setEditingProject(null); }}>Cancel</button><button type="submit" className="button button-primary">{editingProject ? "Save changes" : <><Plus size={16} />Create project</>}</button></div>
      </form></div>}

      {isSprintModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsSprintModalOpen(false); }}><form className="task-modal" onSubmit={createSprint}>
        <div className="modal-heading"><div><span className="modal-icon"><KanbanSquare size={18} /></span><h2>Plan a sprint</h2><p>Set a project goal and the sprint dates.</p></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => setIsSprintModalOpen(false)}><X size={18} /></button></div>
        <label className="form-field"><span>Project</span><select name="projectId" required>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        <label className="form-field"><span>Sprint name</span><input name="name" required maxLength={80} placeholder="e.g. Sprint 2" /></label>
        <label className="form-field"><span>Sprint goal</span><input name="goal" maxLength={500} placeholder="What should the team deliver?" /></label>
        <div className="form-row"><label className="form-field"><span>Starts</span><input type="date" name="startsOn" required defaultValue={new Date().toISOString().slice(0, 10)} /></label><label className="form-field"><span>Ends</span><input type="date" name="endsOn" required defaultValue={new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)} /></label></div>
        <label className="form-field"><span>Capacity (points)</span><input type="number" name="capacityPoints" min="1" max="1000" defaultValue="40" required /></label>
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setIsSprintModalOpen(false)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} />Create sprint</button></div>
      </form></div>}

      {isInviteModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setIsInviteModalOpen(false); setInvitationLink(""); } }}><section className="task-modal">
        <div className="modal-heading"><div><span className="modal-icon"><Users size={18} /></span><h2>Invite a teammate</h2><p>Create a secure, 7-day invitation link.</p></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => { setIsInviteModalOpen(false); setInvitationLink(""); }}><X size={18} /></button></div>
        {invitationLink ? <div className="invite-result"><strong>Invitation link created</strong><p>Share this link with your teammate. It expires in 7 days.</p><input readOnly value={invitationLink} onFocus={(event) => event.currentTarget.select()} /><div className="modal-actions"><button className="button button-secondary" onClick={() => { setIsInviteModalOpen(false); setInvitationLink(""); }}>Done</button><button className="button button-primary" onClick={async () => { try { await navigator.clipboard.writeText(invitationLink); setToast("Invitation link copied"); } catch { setToast("Select and copy the invitation link above."); } }}>Copy link</button></div></div> : <form onSubmit={inviteMember}><label className="form-field"><span>Email address</span><input type="email" name="email" required maxLength={254} placeholder="teammate@company.com" /></label><label className="form-field"><span>Workspace role</span><select name="role"><option value="member">Member — create and update work</option><option value="admin">Admin — manage workspace and members</option><option value="viewer">Viewer — read-only access</option></select></label><div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setIsInviteModalOpen(false)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} />Create invite</button></div></form>}
      </section></div>}

      {selectedTask && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedTask(null); }}><section className="task-modal comments-modal">
        <div className="modal-heading"><div><span className="modal-icon"><MessageCircle size={18} /></span><h2>{selectedTask.id} · {selectedTask.title}</h2><p>{selectedTask.project} · {selectedTask.status} · {selectedTask.priority} priority</p></div><button type="button" className="icon-button" aria-label="Close task details" onClick={() => setSelectedTask(null)}><X size={18} /></button></div>
        {["owner", "admin", "member"].includes(user.role) && <form className="task-edit-form" onSubmit={updateTask}><label className="form-field"><span>Task name</span><input name="title" required maxLength={200} defaultValue={selectedTask.title} /></label><label className="form-field"><span>Description</span><textarea name="description" maxLength={5000} defaultValue={selectedTask.description} placeholder="Add task details…" /></label><div className="form-row"><label className="form-field"><span>Status</span><select name="status" defaultValue={selectedTask.status}>{columns.map((column) => <option key={column.name}>{column.name}</option>)}</select></label><label className="form-field"><span>Priority</span><select name="priority" defaultValue={selectedTask.priority}><option>High</option><option>Medium</option><option>Low</option></select></label></div><div className="form-row"><label className="form-field"><span>Assignee</span><select name="assigneeId" defaultValue={selectedTask.assigneeId || ""}><option value="">Unassigned</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label><label className="form-field"><span>Due date</span><input type="date" name="dueDate" defaultValue={selectedTask.dueDate?.slice(0, 10) || ""} /></label></div><div className="task-edit-actions"><button className="button button-primary button-small" type="submit">Save task</button></div></form>}
        <div className="comments-list">{comments.map((comment) => <article className="comment-item" key={comment.id}><span className="avatar avatar-user">{comment.author.slice(0, 2).toUpperCase()}</span><div><strong>{comment.author}</strong><small>{timeAgo(comment.createdAt)}</small><p>{comment.body}</p></div></article>)}{comments.length === 0 && <div className="notification-empty">No comments yet. Start the conversation.</div>}</div>
        {["owner", "admin", "member"].includes(user.role) && <form className="comment-form" onSubmit={submitComment}><textarea name="body" required maxLength={3000} placeholder="Write a comment…" /><div className="comment-form-footer"><button type="button" className="text-button delete-task" onClick={() => removeTask(selectedTask)}>Delete task</button><button className="button button-primary button-small" type="submit"><MessageCircle size={14} />Add comment</button></div></form>}
      </section></div>}
    </div>
  );
}

export default App;
