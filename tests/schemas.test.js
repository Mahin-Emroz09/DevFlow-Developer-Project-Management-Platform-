import test from "node:test";
import assert from "node:assert/strict";
import { loginSchema, projectSchema, registerSchema, sprintSchema, taskCreateSchema, taskUpdateSchema } from "../server/schemas.js";

test("registration normalizes email and enforces a strong minimum password", () => {
  const parsed = registerSchema.parse({ name: "Alex Rivera", email: "  Alex@Example.com ", password: "correct-horse-42" });
  assert.equal(parsed.email, "alex@example.com");
  assert.equal(registerSchema.safeParse({ name: "Alex", email: "a@example.com", password: "short" }).success, false);
});

test("login rejects malformed email and empty passwords", () => {
  assert.equal(loginSchema.safeParse({ email: "not-an-email", password: "abc" }).success, false);
  assert.equal(loginSchema.safeParse({ email: "a@example.com", password: "" }).success, false);
});

test("projects normalize a valid key and reject unsafe characters", () => {
  const parsed = projectSchema.parse({ name: "Roadmap", projectKey: "road2", description: "" });
  assert.equal(parsed.projectKey, "ROAD2");
  assert.equal(projectSchema.safeParse({ name: "Roadmap", projectKey: "R-1" }).success, false);
});

test("task validation enforces workspace identifiers and allowed states", () => {
  const valid = { title: "Ship task", projectId: "ab5d7e9c-9e3a-4c18-a8f7-26daa6413e39", status: "In progress", priority: "High" };
  assert.equal(taskCreateSchema.safeParse(valid).success, true);
  assert.equal(taskCreateSchema.safeParse({ ...valid, status: "Blocked" }).success, false);
  assert.equal(taskUpdateSchema.safeParse({ assigneeId: "not-a-uuid" }).success, false);
});

test("sprint dates must be valid and ordered", () => {
  const sprint = { projectId: "ab5d7e9c-9e3a-4c18-a8f7-26daa6413e39", name: "Sprint 1", startsOn: "2026-12-10", endsOn: "2026-12-20" };
  assert.equal(sprintSchema.safeParse(sprint).success, true);
  assert.equal(sprintSchema.safeParse({ ...sprint, endsOn: "2026-12-01" }).success, false);
});
