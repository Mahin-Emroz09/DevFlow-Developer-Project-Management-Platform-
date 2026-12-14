import "dotenv/config";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RedisStore } from "connect-redis";
import connectPgSimple from "connect-pg-simple";
import express from "express";
import session from "express-session";
import helmet from "helmet";
import { pool } from "./db.js";
import { redisClient } from "./redis.js";
import { requireAuth } from "./http.js";
import authRoutes from "./routes/auth.js";
import workspaceRoutes from "./routes/workspace.js";
import projectRoutes from "./routes/projects.js";
import taskRoutes from "./routes/tasks.js";
import sprintRoutes from "./routes/sprints.js";
import activityRoutes from "./routes/activity.js";

const app = express();
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET;

if (isProduction && !process.env.REDIS_URL) throw new Error("REDIS_URL must be set in production.");
if (!sessionSecret || sessionSecret.length < 32) {
  if (isProduction) throw new Error("SESSION_SECRET must be set to at least 32 characters in production.");
  console.warn("Using a development-only session secret. Set SESSION_SECRET in .env before deployment.");
}

app.set("trust proxy", isProduction ? 1 : false);
app.use(helmet({ contentSecurityPolicy: isProduction ? undefined : false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  name: "devflow.sid",
  store: redisClient
    ? new RedisStore({ client: redisClient, prefix: "devflow:session:" })
    : new (connectPgSimple(session))({ pool, tableName: "user_sessions", createTableIfMissing: true }),
  secret: sessionSecret || "devflow-development-session-secret-do-not-deploy",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: isProduction, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 7 },
}));

app.get("/api/health", async (_req, res, next) => {
  try {
    await pool.query("SELECT 1");
    if (redisClient) await redisClient.ping();
    res.json({ status: "ok", database: "connected", redis: redisClient ? "connected" : "disabled", sessions: redisClient ? "redis" : "postgres" });
  } catch (error) { next(error); }
});
app.use("/api/auth", authRoutes);
app.use("/api", requireAuth);
app.use("/api", workspaceRoutes);
app.use("/api", projectRoutes);
app.use("/api", taskRoutes);
app.use("/api", sprintRoutes);
app.use("/api", activityRoutes);

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(currentDir, "../dist");
if (isProduction && existsSync(distPath)) {
  app.use(express.static(distPath, { index: false }));
  app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
}

app.use((error, _req, res, _next) => {
  console.error("Request failed:", error);
  if (res.headersSent) return;
  const status = error.status || (error.code === "23505" ? 409 : 500);
  res.status(status).json({ error: status >= 500 ? "The request could not be completed. Please try again." : error.message });
});

if (redisClient) await redisClient.connect();
else console.warn("REDIS_URL is unset; using PostgreSQL sessions and inline notification delivery for local development.");
const server = app.listen(port, () => console.log(`DevFlow API listening on http://localhost:${port}`));

async function shutdown() {
  server.close();
  const { notificationQueue } = await import("./redis.js");
  if (notificationQueue) await notificationQueue.close();
  if (redisClient?.isOpen) await redisClient.quit();
  await pool.end();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
