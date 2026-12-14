import { useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Command,
  Ellipsis,
  Filter,
  LayoutDashboard,
  ListTodo,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Users,
  X,
} from "lucide-react";

type Status = "In progress" | "In review" | "Todo" | "Done";
type Priority = "High" | "Medium" | "Low";
type Task = {
  id: string;
  title: string;
  project: string;
  status: Status;
  priority: Priority;
  assignee: string;
  avatar: string;
  due: string;
  comments: number;
  accent: string;
};

const initialTasks: Task[] = [
  { id: "DF-248", title: "Design new onboarding flow", project: "Website redesign", status: "In progress", priority: "High", assignee: "Alex Rivera", avatar: "AR", due: "Today", comments: 4, accent: "lilac" },
  { id: "DF-246", title: "Set up authentication endpoints", project: "Mobile app", status: "In review", priority: "High", assignee: "Phoenix Baker", avatar: "PB", due: "Today", comments: 2, accent: "mint" },
  { id: "DF-243", title: "Update dashboard analytics", project: "Website redesign", status: "In progress", priority: "Medium", assignee: "Lana Steiner", avatar: "LS", due: "Tomorrow", comments: 6, accent: "peach" },
  { id: "DF-241", title: "Write API documentation", project: "Developer portal", status: "Todo", priority: "Low", assignee: "Demi Wilkinson", avatar: "DW", due: "Dec 18", comments: 1, accent: "blue" },
  { id: "DF-239", title: "Review component library", project: "Website redesign", status: "Done", priority: "Medium", assignee: "Candice Wu", avatar: "CW", due: "Dec 12", comments: 3, accent: "rose" },
  { id: "DF-236", title: "Optimize image loading", project: "Mobile app", status: "In progress", priority: "Medium", assignee: "Natali Craig", avatar: "NC", due: "Dec 19", comments: 0, accent: "gold" },
];

const columns: { name: Status; tone: string }[] = [
  { name: "In progress", tone: "violet" },
  { name: "In review", tone: "amber" },
  { name: "Todo", tone: "slate" },
  { name: "Done", tone: "green" },
];

const navItems = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My tasks", icon: ListTodo },
  { label: "Projects", icon: Activity },
];

const projects = [
  { name: "Website redesign", description: "A fresh look and feel for the Layers marketing site.", accent: "dot-purple", lead: "Olivia Rhye", initials: "OR", due: "Dec 20, 2026" },
  { name: "Mobile app", description: "A more useful, more delightful mobile experience.", accent: "dot-green", lead: "Phoenix Baker", initials: "PB", due: "Jan 12, 2027" },
  { name: "Developer portal", description: "Documentation and tools for teams building with Layers.", accent: "dot-orange", lead: "Demi Wilkinson", initials: "DW", due: "Jan 28, 2027" },
];

function App() {
  const [tasks, setTasks] = useState<Task[]>(() => {
    try {
      const saved = localStorage.getItem("devflow-tasks");
      return saved ? JSON.parse(saved) as Task[] : initialTasks;
    } catch {
      return initialTasks;
    }
  });
  const [activeNav, setActiveNav] = useState("Overview");
  const [activeFilter, setActiveFilter] = useState("All tasks");
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [profileMenuAnchor, setProfileMenuAnchor] = useState<"sidebar" | "topbar" | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [toast, setToast] = useState("");

  const myTasks = useMemo(() => tasks.filter((task) => task.assignee === "Alex Rivera" || task.assignee === "You"), [tasks]);
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    if (activeNav === "My tasks" && task.assignee !== "Alex Rivera" && task.assignee !== "You") return false;
    const matchesSearch = `${task.title} ${task.id} ${task.project} ${task.assignee}`.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = activeFilter === "All tasks" || task.status === activeFilter;
    return matchesSearch && matchesFilter;
  }), [tasks, search, activeFilter, activeNav]);

  const persistTasks = (next: Task[]) => {
    setTasks(next);
    try {
      localStorage.setItem("devflow-tasks", JSON.stringify(next));
    } catch {
      setToast("Changes could not be saved in this browser.");
    }
  };

  const createTask = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title")).trim();
    if (!title) return;
    const nextTask: Task = {
      id: `DF-${Math.max(...tasks.map((task) => Number(task.id.slice(3))), 248) + 1}`,
      title,
      project: String(formData.get("project")),
      status: String(formData.get("status")) as Status,
      priority: String(formData.get("priority")) as Priority,
      assignee: "You",
      avatar: "YO",
      due: String(formData.get("due")) || "No date",
      comments: 0,
      accent: "lilac",
    };
    persistTasks([nextTask, ...tasks]);
    setIsModalOpen(false);
    setToast("Task created successfully");
    window.setTimeout(() => setToast(""), 2800);
  };

  const moveTask = (task: Task, direction: -1 | 1) => {
    const index = columns.findIndex((column) => column.name === task.status);
    const nextStatus = columns[index + direction]?.name;
    if (nextStatus) persistTasks(tasks.map((item) => item.id === task.id ? { ...item, status: nextStatus } : item));
  };

  const progress = Math.round((tasks.filter((task) => task.status === "Done").length / Math.max(tasks.length, 1)) * 100);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="workspace-picker" onClick={() => { setShowWorkspaceMenu(!showWorkspaceMenu); setProfileMenuAnchor(null); }}>
          <span className="brand-mark"><Command size={17} strokeWidth={2.5} /></span>
          <span className="workspace-label"><strong>Layers</strong><small>Free workspace</small></span>
          <ChevronDown size={16} className="workspace-chevron" />
        </button>
        {showWorkspaceMenu && <div className="workspace-menu"><strong>Layers workspace</strong><span>Personal workspace</span><button onClick={() => { setShowWorkspaceMenu(false); setToast("Workspace settings are coming soon"); }}>Workspace settings <Settings2 size={14} /></button></div>}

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
          <div className="section-row"><span className="section-label">YOUR PROJECTS</span><button className="icon-button subtle" aria-label="Add project" onClick={() => setToast("Project creation is coming soon")}><Plus size={16} /></button></div>
          <button className="project-link active-project" onClick={() => setActiveNav("Overview")}><span className="project-dot dot-purple">W</span><span>Website redesign</span><MoreHorizontal size={16} /></button>
          <button className="project-link" onClick={() => setActiveNav("Projects")}><span className="project-dot dot-green">M</span><span>Mobile app</span></button>
          <button className="project-link" onClick={() => setActiveNav("Projects")}><span className="project-dot dot-orange">D</span><span>Developer portal</span></button>
          <button className="add-project" onClick={() => setToast("Project creation is coming soon")}><Plus size={15} />Add project</button>
        </div>

        <div className="sidebar-bottom">
          <div className="upgrade-card"><span className="upgrade-icon"><Sparkles size={16} /></span><strong>Upgrade your plan</strong><p>Get more out of your workspace with Pro.</p><button onClick={() => setToast("Plan upgrades are coming soon")}>Explore plans <ArrowRight size={14} /></button></div>
          <button className="nav-item" data-tooltip="Help & support" aria-label="Help & support" title="Help & support" onClick={() => setToast("Help and support are coming soon")}><CircleHelp size={17} /><span>Help & support</span></button>
          <button className="nav-item" data-tooltip="Settings" aria-label="Settings" title="Settings" onClick={() => setToast("Settings are coming soon")}><Settings2 size={17} /><span>Settings</span></button>
          <button className="profile-button" data-tooltip="Alex Rivera" aria-label="Alex Rivera profile" title="Alex Rivera" onClick={() => { setProfileMenuAnchor(profileMenuAnchor === "sidebar" ? null : "sidebar"); setShowWorkspaceMenu(false); }}>
            <span className="avatar avatar-user">AR</span><span className="profile-copy"><strong>Alex Rivera</strong><small>alex@layers.design</small></span><Ellipsis size={18} />
          </button>
          {profileMenuAnchor === "sidebar" && <div className="profile-menu profile-menu-sidebar"><div className="profile-menu-header"><span className="avatar avatar-user">AR</span><span><strong>Alex Rivera</strong><small>alex@layers.design</small></span></div><button onClick={() => { setProfileMenuAnchor(null); setToast("Your profile is coming soon"); }}>My profile</button><button onClick={() => { setProfileMenuAnchor(null); setToast("Account settings are coming soon"); }}>Account settings <Settings2 size={14} /></button><button className="profile-signout" onClick={() => { setProfileMenuAnchor(null); setToast("You’re already signed in"); }}>Sign out</button></div>}
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={15} /><strong>{activeNav}</strong></div>
          <div className="topbar-actions">
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setShowNotifications(!showNotifications)}><Bell size={18} /><i /></button>
            <button className="top-avatar avatar-user" aria-label="Open profile" aria-expanded={profileMenuAnchor === "topbar"} onClick={() => { setProfileMenuAnchor(profileMenuAnchor === "topbar" ? null : "topbar"); setShowWorkspaceMenu(false); }}>AR</button>
            {profileMenuAnchor === "topbar" && <div className="profile-menu profile-menu-topbar"><div className="profile-menu-header"><span className="avatar avatar-user">AR</span><span><strong>Alex Rivera</strong><small>alex@layers.design</small></span></div><button onClick={() => { setProfileMenuAnchor(null); setToast("Your profile is coming soon"); }}>My profile</button><button onClick={() => { setProfileMenuAnchor(null); setToast("Account settings are coming soon"); }}>Account settings <Settings2 size={14} /></button><button className="profile-signout" onClick={() => { setProfileMenuAnchor(null); setToast("You’re already signed in"); }}>Sign out</button></div>}
            {showNotifications && <div className="notification-popover"><div className="popover-heading"><strong>Notifications</strong><button onClick={() => setShowNotifications(false)} aria-label="Close notifications"><X size={15} /></button></div><div className="notification-item"><span className="notification-dot" /><p><strong>Phoenix</strong> mentioned you in <b>DF-246</b><small>12 minutes ago</small></p></div><div className="notification-item"><span className="notification-dot muted" /><p><strong>Website redesign</strong> sprint ends in 2 days<small>1 hour ago</small></p></div><button className="all-notifications" onClick={() => { setShowNotifications(false); setToast("You’re all caught up"); }}>Mark all as read</button></div>}
          </div>
        </header>

        <div className="page-content">
          {activeNav === "Overview" && <>
          <section className="welcome-row">
            <div><div className="eyebrow"><span className="live-dot" /> {new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()).toUpperCase()}</div><h1>Good morning, Alex <span className="wave">✳</span></h1><p className="welcome-subtitle">Here’s what’s happening with your projects today.</p></div>
            <div className="welcome-actions"><button className="button button-secondary" onClick={() => setToast("Your sprint report is ready to view")}><CalendarDays size={16} />Sprint report</button><button className="button button-primary" onClick={() => setIsModalOpen(true)}><Plus size={17} />Create task</button></div>
          </section>

          <section className="stats-grid" aria-label="Project statistics">
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-lilac"><ListTodo size={18} /></span><span className="stat-trend positive"><ArrowUpRight size={14} /> 12.5%</span></div><span className="stat-label">Total tasks</span><div className="stat-value">{String(tasks.length + 36).padStart(2, "0")}<span className="stat-comparison">vs. last month</span></div><div className="sparkline spark-purple"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-mint"><Activity size={18} /></span><span className="stat-trend positive"><ArrowUpRight size={14} /> 8.2%</span></div><span className="stat-label">In progress</span><div className="stat-value">{String(tasks.filter((task) => task.status === "In progress").length + 9).padStart(2, "0")}<span className="stat-comparison">vs. last month</span></div><div className="sparkline spark-green"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-peach"><Check size={18} /></span><span className="stat-trend positive"><ArrowUpRight size={14} /> 4.3%</span></div><span className="stat-label">Completed</span><div className="stat-value">{String(tasks.filter((task) => task.status === "Done").length + 24).padStart(2, "0")}<span className="stat-comparison">vs. last month</span></div><div className="sparkline spark-orange"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-blue"><Users size={18} /></span><span className="stat-trend negative"><ArrowDownRight size={14} /> 2.4%</span></div><span className="stat-label">Team members</span><div className="stat-value">08<span className="stat-comparison">active this week</span></div><div className="team-avatars"><span className="avatar avatar-lilac">OR</span><span className="avatar avatar-green">PB</span><span className="avatar avatar-peach">LS</span><span className="avatar avatar-blue">+5</span></div></article>
          </section>

          <section className="overview-grid">
            <article className="panel sprint-panel">
              <div className="panel-heading"><div><div className="panel-title-row"><h2>Current sprint</h2><span className="sprint-status"><span />Active</span></div><p>Sprint 12 · Website redesign</p></div><button className="icon-button" aria-label="Sprint options" onClick={() => setToast("Sprint settings are coming soon")}><MoreHorizontal size={19} /></button></div>
              <div className="sprint-progress"><div className="progress-copy"><span>Sprint progress</span><strong>{progress}%</strong></div><div className="progress-track"><span style={{ width: `${Math.min(progress, 100)}%` }} /></div><div className="progress-foot"><span>{tasks.filter((task) => task.status === "Done").length + 24} of 40 tasks completed</span><span>5 days left</span></div></div>
              <div className="sprint-details"><div className="sprint-detail"><span className="detail-icon"><CalendarDays size={16} /></span><div><small>SPRINT DATES</small><strong>Dec 8 – Dec 20, 2026</strong></div></div><div className="sprint-detail"><span className="detail-icon"><Users size={16} /></span><div><small>TEAM CAPACITY</small><strong>32 / 40 points</strong></div></div><div className="sprint-detail"><span className="detail-icon"><Clock3 size={16} /></span><div><small>SPRINT GOAL</small><strong>Launch new homepage</strong></div></div></div>
            </article>
            <article className="panel activity-panel">
              <div className="panel-heading"><div><h2>Team activity</h2><p>What your team’s been up to</p></div><button className="text-button" onClick={() => setToast("You’re viewing the latest team activity")}>View all <ArrowRight size={14} /></button></div>
              <div className="activity-list">
                <div className="activity-item"><span className="avatar avatar-lilac">OR</span><div className="activity-copy"><p><strong>Olivia Rhye</strong> moved <b>DF-248</b> to <span className="inline-status violet-text">In progress</span></p><span>10 minutes ago</span></div></div>
                <div className="activity-item"><span className="avatar avatar-green">PB</span><div className="activity-copy"><p><strong>Phoenix Baker</strong> completed <b>DF-245</b></p><span>38 minutes ago</span></div></div>
                <div className="activity-item"><span className="avatar avatar-peach">LS</span><div className="activity-copy"><p><strong>Lana Steiner</strong> left a comment on <b>DF-243</b></p><span>2 hours ago</span></div></div>
              </div>
              <div className="activity-footer"><span className="activity-live"><i /> Live updates</span><span>All times in your timezone</span></div>
            </article>
          </section>
          </>}

          {activeNav === "My tasks" && <section className="my-tasks-page">
            <div className="page-heading-row"><div><span className="eyebrow"><span className="live-dot" /> YOUR WORKSPACE</span><h1>My tasks</h1><p className="welcome-subtitle">A focused view of the work assigned to you.</p></div><button className="button button-primary" onClick={() => setIsModalOpen(true)}><Plus size={17} />Create task</button></div>
            <div className="personal-stats">
              <article><span>Assigned to me</span><strong>{myTasks.length}</strong><small>Across all projects</small></article>
              <article><span>In progress</span><strong>{myTasks.filter((task) => task.status === "In progress").length}</strong><small>Work underway</small></article>
              <article><span>Due today</span><strong>{myTasks.filter((task) => task.due === "Today").length}</strong><small>Keep an eye on these</small></article>
              <article><span>Completed</span><strong>{myTasks.filter((task) => task.status === "Done").length}</strong><small>Nice work</small></article>
            </div>
          </section>}

          {activeNav === "Projects" && <section className="projects-page">
            <div className="page-heading-row"><div><span className="eyebrow"><span className="live-dot" /> TEAM WORKSPACE</span><h1>Projects</h1><p className="welcome-subtitle">Your team’s projects, progress, and next milestones.</p></div><button className="button button-primary" onClick={() => setToast("Project creation is coming soon")}><Plus size={17} />New project</button></div>
            <div className="projects-summary"><strong>{projects.length}</strong><span>Active projects</span><i /><span>{tasks.length} tracked tasks</span></div>
            <div className="project-cards">{projects.map((project) => {
              const projectTasks = tasks.filter((task) => task.project === project.name);
              const completedCount = projectTasks.filter((task) => task.status === "Done").length;
              const projectProgress = projectTasks.length ? Math.round((completedCount / projectTasks.length) * 100) : 0;
              return <article className="project-card" key={project.name}>
                <div className="project-card-top"><span className={`project-card-mark ${project.accent}`}>{project.name.charAt(0)}</span><button className="icon-button" aria-label={`${project.name} options`} onClick={() => setToast(`${project.name} settings are coming soon`)}><MoreHorizontal size={19} /></button></div>
                <h2>{project.name}</h2><p>{project.description}</p>
                <div className="project-card-progress"><div><span>Completion</span><strong>{projectProgress}%</strong></div><div className="progress-track"><span style={{ width: `${projectProgress}%` }} /></div></div>
                <div className="project-card-meta"><span><ListTodo size={14} />{projectTasks.length} {projectTasks.length === 1 ? "task" : "tasks"}</span><span><CalendarDays size={14} />Due {project.due}</span></div>
                <div className="project-card-footer"><span className="project-lead"><span className="avatar avatar-user">{project.initials}</span><span><small>PROJECT LEAD</small><strong>{project.lead}</strong></span></span><button className="text-button" onClick={() => { setActiveNav("Overview"); setActiveFilter("All tasks"); setSearch(project.name); }}>View tasks <ArrowRight size={14} /></button></div>
              </article>;
            })}</div>
          </section>}

          {activeNav !== "Projects" && <>
          <section className="panel tasks-panel">
            <div className="tasks-heading"><div><h2>{activeNav === "My tasks" ? "Assigned to me" : "Tasks"}</h2><p>{activeNav === "My tasks" ? "Your assigned tasks across all projects." : "Keep track of everything your team is working on."}</p></div>{activeNav === "Overview" && <button className="button button-primary button-small" onClick={() => setIsModalOpen(true)}><Plus size={16} />Add task</button>}</div>
            <div className="task-toolbar">
              <div className="filter-tabs">{["All tasks", "In progress", "In review", "Todo", "Done"].map((filter) => <button key={filter} className={activeFilter === filter ? "active-tab" : ""} onClick={() => setActiveFilter(filter)}>{filter}{filter === "All tasks" && <span className="filter-count">{activeNav === "My tasks" ? myTasks.length : tasks.length}</span>}</button>)}</div>
              <div className="task-tools"><label className="table-search"><Search size={15} /><input id="global-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks..." /></label><button className={`icon-button filter-button ${showFilters ? "filter-active" : ""}`} aria-label="Filter tasks" onClick={() => setShowFilters(!showFilters)}><Filter size={16} /></button><button className="icon-button" aria-label="Task settings" onClick={() => setToast("Table preferences are coming soon")}><Settings2 size={16} /></button></div>
            </div>
            {showFilters && <div className="filter-note"><Filter size={14} /> Use the status tabs above and search to narrow down tasks.<button onClick={() => { setSearch(""); setActiveFilter("All tasks"); setShowFilters(false); }}>Clear filters <X size={13} /></button></div>}
            <div className="task-table-wrap"><table className="task-table"><thead><tr><th>TASK NAME</th><th>STATUS</th><th>PRIORITY</th><th>ASSIGNEE</th><th>DUE DATE</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
              {visibleTasks.slice(0, 6).map((task) => <tr key={task.id}>
                <td><div className="task-name-cell"><span className={`task-project-icon ${task.accent}`}>{task.project.charAt(0)}</span><div className="task-title-wrap"><strong>{task.title}</strong><span>{task.id} <i /> {task.project}</span></div></div></td>
                <td><span className={`status-pill status-${task.status.toLowerCase().replace(" ", "-")}`}><i />{task.status}</span></td>
                <td><span className={`priority priority-${task.priority.toLowerCase()}`}>{task.priority === "High" ? <ArrowUp size={14} /> : task.priority === "Low" ? <ArrowDown size={14} /> : <ArrowRight size={14} />}{task.priority}</span></td>
                <td><span className="assignee"><span className={`avatar avatar-${task.accent}`}>{task.avatar}</span>{task.assignee}</span></td>
                <td><span className={`due-date ${task.due === "Today" ? "due-today" : ""}`}>{task.due}</span></td>
                <td><button className="row-action" aria-label={`Move ${task.id} to next status`} title={`Move ${task.id} to next status`} onClick={() => { moveTask(task, 1); setToast(`${task.id} moved to next status`); }}><MoreHorizontal size={17} /></button></td>
              </tr>)}
            </tbody></table>
            {visibleTasks.length === 0 && <div className="empty-state"><Search size={20} /><strong>{activeNav === "My tasks" && myTasks.length === 0 ? "Nothing assigned to you yet" : "No tasks found"}</strong><span>{activeNav === "My tasks" && myTasks.length === 0 ? "Create a task to start building your personal task list." : "Try a different search or clear the selected filters."}</span>{activeNav === "My tasks" && myTasks.length === 0 ? <button onClick={() => setIsModalOpen(true)}>Create a task</button> : <button onClick={() => { setSearch(""); setActiveFilter("All tasks"); }}>Clear filters</button>}</div>}</div>
            <div className="table-footer"><span>Showing <strong>{Math.min(visibleTasks.length, 6)}</strong> of <strong>{visibleTasks.length}</strong> tasks</span><div className="pagination"><button aria-label="Previous page" disabled><ChevronLeft size={16} /></button><button className="current-page">1</button><button disabled aria-label="Next page"><ChevronRight size={16} /></button></div></div>
          </section>
          </>}

          <footer className="page-footer"><span>© 2026 Layers, Inc.</span><div><button onClick={() => setToast("Documentation is coming soon")}>Documentation</button><button onClick={() => setToast("Contact support at hello@layers.design")}>Support</button><span className="footer-status"><i /> All systems operational</span></div></footer>
        </div>
      </main>

      {toast && <div className="toast"><Check size={16} />{toast}<button aria-label="Dismiss" onClick={() => setToast("")}><X size={14} /></button></div>}

      {isModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsModalOpen(false); }}><form className="task-modal" onSubmit={createTask}>
        <div className="modal-heading"><div><span className="modal-icon"><Plus size={18} /></span><h2>Create a task</h2><p>Add a new task to your workspace.</p></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => setIsModalOpen(false)}><X size={18} /></button></div>
        <label className="form-field"><span>Task name</span><input name="title" autoFocus required placeholder="e.g. Build the new settings page" /></label>
        <div className="form-row"><label className="form-field"><span>Project</span><select name="project"><option>Website redesign</option><option>Mobile app</option><option>Developer portal</option></select></label><label className="form-field"><span>Status</span><select name="status"><option>Todo</option><option>In progress</option><option>In review</option></select></label></div>
        <div className="form-row"><label className="form-field"><span>Priority</span><select name="priority"><option>Medium</option><option>High</option><option>Low</option></select></label><label className="form-field"><span>Due date</span><input type="date" name="due" /></label></div>
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setIsModalOpen(false)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} />Create task</button></div>
      </form></div>}
    </div>
  );
}

export default App;
