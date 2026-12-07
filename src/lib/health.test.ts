import { describe, expect, it } from "vitest";
import { EXPECTED_SCHEMA_VERSION, interpretHealth } from "./health";

describe("interpretHealth", () => {
  const good = { ok: true, schema_version: EXPECTED_SCHEMA_VERSION, server_time: "2027-05-01T12:00:00Z", tables: 16 };

  it("reports a connected, up-to-date database", () => {
    expect(interpretHealth(good, null)).toEqual({ status: "connected", health: good, upToDate: true });
  });

  it("flags a database with older migrations", () => {
    const result = interpretHealth({ ...good, schema_version: "20260101000000" }, null);
    expect(result).toMatchObject({ status: "connected", upToDate: false });
  });

  it("passes through a connection error", () => {
    expect(interpretHealth(null, { message: "Could not find the function" })).toEqual({
      status: "error",
      message: "Could not find the function",
    });
  });

  it("rejects an unexpected response", () => {
    expect(interpretHealth({ hello: "world" }, null).status).toBe("error");
  });
});
