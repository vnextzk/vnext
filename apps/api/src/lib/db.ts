import * as schema from "@vnext/shared/db/schema";
import { drizzle } from "drizzle-orm/d1";
import type { Env } from "../types.js";

export function createDb(env: Env) {
  return drizzle(env.DB, { schema });
}

export type Db = ReturnType<typeof createDb>;
