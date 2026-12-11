// Team colours. Each team in the current season gets its own colour, in
// alphabetical order of team name, so four teams never share one. Teams from
// other seasons fall back to a colour picked from their name.

export const TEAM_COLORS = [
  { bg: "#1d5a41", ring: "#b8964e", text: "#f3e6c4" }, // forest
  { bg: "#1e3a5f", ring: "#9fb4cf", text: "#e6eef8" }, // navy
  { bg: "#7a2e3a", ring: "#d9a3ab", text: "#f8e7ea" }, // claret
  { bg: "#8a6a2b", ring: "#e8d3a2", text: "#fff6e0" }, // gold
  { bg: "#1f5f63", ring: "#9ccfd2", text: "#e3f4f5" }, // teal
  { bg: "#4b3366", ring: "#c2afd8", text: "#efe8f7" }, // plum
  { bg: "#3f4a54", ring: "#b9c3cc", text: "#eef1f4" }, // slate
  { bg: "#8a4b22", ring: "#e6b892", text: "#fbeee3" }, // rust
] as const;

export type TeamColor = (typeof TEAM_COLORS)[number];

const key = (name: string) => name.trim().toLowerCase();

/** Colour index for each current-season team name. */
export function assignTeamColors(names: string[]): Record<string, number> {
  const sorted = [...new Set(names.map(key))].sort();
  return Object.fromEntries(sorted.map((n, i) => [n, i % TEAM_COLORS.length]));
}

export function teamColor(name: string, assigned: Record<string, number>): TeamColor {
  const k = key(name);
  if (k in assigned) return TEAM_COLORS[assigned[k]];
  let h = 0;
  for (const c of k) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TEAM_COLORS[h % TEAM_COLORS.length];
}
