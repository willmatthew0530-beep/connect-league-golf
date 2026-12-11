import { z } from "zod";

// Shape of public.app_health(), the database's connection check.
export const healthSchema = z.object({
  ok: z.literal(true),
  schema_version: z.string(),
  server_time: z.string(),
  tables: z.number().int(),
});

export type Health = z.infer<typeof healthSchema>;

export const EXPECTED_SCHEMA_VERSION = "20261211000000";

export type HealthResult =
  | { status: "connected"; health: Health; upToDate: boolean }
  | { status: "error"; message: string };

export function interpretHealth(data: unknown, error: { message: string } | null): HealthResult {
  if (error) {
    return { status: "error", message: error.message };
  }
  const parsed = healthSchema.safeParse(data);
  if (!parsed.success) {
    return { status: "error", message: "The database answered, but not with the expected health check." };
  }
  return {
    status: "connected",
    health: parsed.data,
    upToDate: parsed.data.schema_version === EXPECTED_SCHEMA_VERSION,
  };
}
