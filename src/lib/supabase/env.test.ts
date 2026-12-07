import { describe, expect, it } from "vitest";
import { cleanKey, normalizeSupabaseUrl } from "./env";

describe("normalizeSupabaseUrl", () => {
  it("keeps a full URL", () => {
    expect(normalizeSupabaseUrl("https://abcdefghijklmnopqrst.supabase.co")).toBe("https://abcdefghijklmnopqrst.supabase.co");
  });
  it("builds the URL from a bare project ID", () => {
    expect(normalizeSupabaseUrl("ptumazmvqskcjkvbvcqb")).toBe("https://ptumazmvqskcjkvbvcqb.supabase.co");
  });
  it("adds https:// when missing", () => {
    expect(normalizeSupabaseUrl("ptumazmvqskcjkvbvcqb.supabase.co")).toBe("https://ptumazmvqskcjkvbvcqb.supabase.co");
  });
  it("strips spaces, quotes and trailing slashes", () => {
    expect(normalizeSupabaseUrl(" `https://x.supabase.co/` ")).toBe("https://x.supabase.co");
  });
  it("treats empty values as missing", () => {
    expect(normalizeSupabaseUrl("  ")).toBeUndefined();
    expect(normalizeSupabaseUrl(undefined)).toBeUndefined();
  });
});

describe("cleanKey", () => {
  it("strips spaces and quotes", () => {
    expect(cleanKey(' "sb_publishable_abc" ')).toBe("sb_publishable_abc");
  });
});
