import "dotenv/config";
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { pool } from "./db.js";

if (!process.env.REDIS_URL) {
  console.log("REDIS_URL is unset; notification writes are handled by the API in local development.");
  await pool.end();
  process.exit(0);
}

const worker = new Worker("devflow-notifications", async (job) => {
  const { workspaceId, actorId, recipientId, taskId, message } = job.data;
  await pool.query(
    `INSERT INTO notifications (workspace_id, recipient_id, actor_id, task_id, message)
     VALUES ($1, $2, $3, $4, $5)`,
    [workspaceId, recipientId, actorId, taskId || null, message],
  );
}, { connection: new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null }) });

worker.on("failed", (job, error) => console.error(`Notification job ${job?.id} failed:`, error));
worker.on("error", (error) => console.error("Notification worker error:", error));
console.log("DevFlow notification worker is running.");

async function shutdown() {
  await worker.close();
  await pool.end();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
