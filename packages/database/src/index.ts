// @makola/database: generated types and connection settings. The secret-key client
// lives in the separate `@makola/database/admin` entry point (server only).
export type { Database, Json } from "./types.gen";
export {
  browserUrl,
  parseSupabasePublicEnv,
  readSupabasePublicEnv,
  readSupabaseServerEnv,
  supabaseServerEnvProblems,
  SupabaseEnvError,
  type SupabasePublicEnv,
} from "./env";

import type { Database } from "./types.gen";

type PublicSchema = Database["public"];

/** Row type of a public table, e.g. `Row<"divisions">`. */
export type Row<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];

/** A public enum, e.g. `Enum<"fulfillment_method">`. */
export type Enum<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];

/** Arguments and result of an api.* function, e.g. `ApiFunction<"my_access">`. */
export type ApiFunction<T extends keyof Database["api"]["Functions"]> = Database["api"]["Functions"][T];
