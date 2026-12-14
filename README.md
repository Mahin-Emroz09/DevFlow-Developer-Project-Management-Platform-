# DevFlow

DevFlow is a project-management workspace MVP built with React, TypeScript, and Vite. It includes separate Overview, My tasks, and Projects pages, a responsive team dashboard, sprint overview, task list, status filters, search, notifications, and a task-creation flow. The collapsed sidebar shows labels on hover and keyboard focus. Tasks are saved in browser local storage.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build`, then preview it with `npm run preview`.

## Current scope

This starter is a frontend MVP: sample projects, sprint metrics, activity, and notifications are currently presentation data. Task creation, status changes, filtering, and search work locally in the browser. Node.js API services, PostgreSQL persistence, Redis-backed jobs/notifications, and authentication/team permissions are not wired up yet.
