import type { Persona } from "../../data/refdata";
import { PERSONAS, EXTRA_PERSONAS, staffById } from "../../data/refdata";
import { memberById } from "../../data/teamStore";
import { canEditPipeline, canSee, scopeOf } from "../../data/permissions";
import type { ClaimCase } from "../../data/types";

/** Every persona the demo role switcher offers (the four working roles, then admin and observer). */
export const ALL_PERSONAS: Persona[] = [...PERSONAS, ...EXTRA_PERSONAS];

/** Display name of the person behind a persona (admin and observer are team members, not staff). */
export const personaName = (p: Persona) => staffById(p.userId)?.name ?? memberById(p.userId)?.name ?? p.label;

/** Route gate used by the sidebar, the search and the Layout guard. */
export function canSeeRoute(p: Persona, path: string): boolean {
  if (path === "/pipeline" || path.startsWith("/pipeline/")) return canEditPipeline(p);
  return canSee(p, path);
}

/** Cases this persona may see (claims read scope: own = assigned to them). */
export function visibleCases(all: ClaimCase[], p: Persona): ClaimCase[] {
  const scope = scopeOf(p, "claims", "read");
  if (scope === "none") return [];
  if (scope === "own") return all.filter((c) => c.assignedTo === p.userId);
  return all;
}

export const timeAgo = (at: number, now = Date.now()): string => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "Just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "Yesterday";
  return `${d} days ago`;
};
