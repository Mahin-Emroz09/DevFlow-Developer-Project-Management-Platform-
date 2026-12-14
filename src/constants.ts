import type { ApiTask } from "./api";

export const statusColumns: { name: ApiTask["status"] }[] = [
  { name: "In progress" },
  { name: "In review" },
  { name: "Todo" },
  { name: "Done" },
];
