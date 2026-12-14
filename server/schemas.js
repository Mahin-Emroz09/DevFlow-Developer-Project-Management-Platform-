import { z } from "zod";

const text = (max = 5000) => z.string().trim().min(1).max(max);

export const registerSchema = z.object({
  name: text(80),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(10).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
});

export const projectSchema = z.object({
  name: text(80),
  description: z.string().trim().max(1000).default(""),
  projectKey: z.string().trim().min(2).max(8).regex(/^[A-Za-z][A-Za-z0-9]*$/).transform((value) => value.toUpperCase()),
  color: z.enum(["lilac", "mint", "peach", "blue", "rose", "gold"]).default("lilac"),
  dueDate: z.iso.date().nullable().optional(),
  leadId: z.uuid().nullable().optional(),
});

export const taskCreateSchema = z.object({
  title: text(200),
  projectId: z.uuid(),
  description: z.string().trim().max(5000).default(""),
  status: z.enum(["In progress", "In review", "Todo", "Done"]).default("Todo"),
  priority: z.enum(["High", "Medium", "Low"]).default("Medium"),
  assigneeId: z.uuid().nullable().optional(),
  sprintId: z.uuid().nullable().optional(),
  dueDate: z.iso.date().nullable().optional(),
});

export const taskUpdateSchema = taskCreateSchema.partial().omit({ projectId: true }).extend({
  assigneeId: z.uuid().nullable().optional(),
  sprintId: z.uuid().nullable().optional(),
  dueDate: z.iso.date().nullable().optional(),
});

export const commentSchema = z.object({ body: text(3000) });
export const profileSchema = z.object({ name: text(80) });

export const sprintSchema = z.object({
  projectId: z.uuid(),
  name: text(80),
  goal: z.string().trim().max(500).default(""),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  capacityPoints: z.number().int().min(1).max(1000).default(40),
}).refine((value) => value.endsOn >= value.startsOn, {
  path: ["endsOn"],
  message: "Sprint end date must be on or after its start date.",
});

export const sprintUpdateSchema = z.object({
  name: text(80).optional(),
  goal: z.string().trim().max(500).optional(),
  status: z.enum(["planned", "active", "completed"]).optional(),
  startsOn: z.iso.date().optional(),
  endsOn: z.iso.date().optional(),
  capacityPoints: z.number().int().min(1).max(1000).optional(),
}).refine((value) => !value.startsOn || !value.endsOn || value.endsOn >= value.startsOn, {
  path: ["endsOn"],
  message: "Sprint end date must be on or after its start date.",
});
