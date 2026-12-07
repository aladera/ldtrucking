import { randomBytes } from "node:crypto";
/** 24-character URL-safe random id (collision-resistant, sortable enough for our needs). */
export function createId(): string {
  const t = Date.now().toString(36).padStart(9, "0");
  return (t + randomBytes(12).toString("hex")).slice(0, 24);
}
