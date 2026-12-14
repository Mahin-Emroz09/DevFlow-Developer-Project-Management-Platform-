import "dotenv/config";
import { createClient } from "redis";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { pool } from "./db.js";

export const redisClient = process.env.REDIS_URL ? createClient({ url: process.env.REDIS_URL }) : null;
redisClient?.on("error", (error) => console.error("Redis client error:", error));

export const notificationQueue = process.env.REDIS_URL ? new Queue("devflow-notifications", {
  connection: new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null }),
}) : null;

export async function enqueueNotification(data) {
  if (!notificationQueue) {
    await pool.query(
      `INSERT INTO notifications (workspace_id, recipient_id, actor_id, task_id, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [data.workspaceId, data.recipientId, data.actorId, data.taskId || null, data.message],
    );
    return;
  }
  try {
    await notificationQueue.add("notify", data, {
      attempts: 5,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  } catch (error) {
    console.error("Could not enqueue notification job:", error);
    throw error;
  }
}
