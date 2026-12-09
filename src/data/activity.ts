import { useMemo } from "react";
import type { Activity, ActivityType, CaseEvent, ClaimCase } from "./types";
import { addActivity, useCase } from "./store";

/**
 * activity.ts: the per-claim activity feed (MA drawer "Activity" panel).
 *
 *   addActivity(caseId, { type, text, author? })   type: activity | comment | call | email | note | document
 *   useActivities(caseId)                          manual entries only, newest first
 *   useCaseFeed(caseId)                            manual entries merged with timeline events, newest first
 *   buildFeed(case)                                the same merge as a pure function
 *
 * Manual entries are stored on the claim (`ClaimCase.activities`) and persist with the case state.
 * Timeline events (CaseEvent, incl. "Stage moved to X") are not copied; they are merged in at read time.
 */
export { addActivity };
export type { Activity, ActivityType };

export type FeedItemType = ActivityType | "stage_change" | "clinic" | "payer" | "system" | "team";

export interface FeedItem {
  id: string;
  at: number;
  author: string;
  type: FeedItemType;
  text: string;
  source: "activity" | "event";
  /** Timeline events flagged for the Payer comms tab. */
  payerComm?: boolean;
}

const fromEvent = (e: CaseEvent): FeedItem => ({
  id: e.id,
  at: e.at,
  author: e.actor,
  type: /^Stage moved to /.test(e.text) ? "stage_change" : e.kind === "team" ? "activity" : e.kind,
  text: e.text,
  source: "event",
  payerComm: e.payerComm,
});

export function buildFeed(c: ClaimCase | undefined): FeedItem[] {
  if (!c) return [];
  const manual: FeedItem[] = (c.activities ?? []).map((a) => ({ id: a.id, at: a.at, author: a.author, type: a.type, text: a.text, source: "activity" }));
  return [...manual, ...c.events.map(fromEvent)].sort((a, b) => b.at - a.at);
}

export function useActivities(caseId: string | undefined): Activity[] {
  const c = useCase(caseId);
  return useMemo(() => [...(c?.activities ?? [])].sort((a, b) => b.at - a.at), [c?.activities]);
}

export function useCaseFeed(caseId: string | undefined): FeedItem[] {
  const c = useCase(caseId);
  return useMemo(() => buildFeed(c), [c]);
}
