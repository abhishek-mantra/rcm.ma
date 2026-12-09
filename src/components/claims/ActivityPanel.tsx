import { ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";
import { Badge, type BadgeTone } from "../../kit";
import { useCaseFeed, type FeedItemType } from "../../data/activity";
import Composer from "./Composer";
import { fmtWhen, relTime } from "./shared";

const CHIP: Record<FeedItemType, { label: string; tone: BadgeTone }> = {
  activity: { label: "Activity", tone: "gray" },
  comment: { label: "Comment", tone: "blue" },
  call: { label: "Call", tone: "green" },
  email: { label: "Email", tone: "violet" },
  note: { label: "Note", tone: "amber" },
  document: { label: "Document", tone: "navy" },
  stage_change: { label: "Stage", tone: "navy" },
  clinic: { label: "Clinic message", tone: "amber" },
  payer: { label: "Payer", tone: "violet" },
  system: { label: "System", tone: "gray" },
  team: { label: "Team", tone: "blue" },
};

/** Collapsible right-hand activity panel (shutter animation). */
export default function ActivityPanel({ caseId, author, collapsed, onToggle, canPost, why, now }: {
  caseId: string; author: string; collapsed: boolean; onToggle: () => void; canPost: boolean; why?: string; now: number;
}) {
  const feed = useCaseFeed(caseId);
  return (
    <div className="relative shrink-0 transition-[width] duration-[350ms]" style={{ width: collapsed ? 28 : "41%", transitionTimingFunction: "cubic-bezier(.22,1,.36,1)" }}>
      <button
        type="button"
        onClick={onToggle}
        title={collapsed ? "Expand Activity" : "Collapse Activity"}
        aria-label={collapsed ? "Expand Activity" : "Collapse Activity"}
        className={clsx("absolute z-10 flex cursor-pointer items-center justify-center border border-[#E2E8F0] bg-white text-slate-500 shadow-xs hover:text-[#1E293B]", collapsed ? "right-0 top-6 h-8 w-6 rounded-l-lg" : "-left-3.5 top-6 h-7 w-7 rounded-full")}
      >
        {collapsed ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>
      <div className={clsx("h-full overflow-hidden transition-opacity duration-300", collapsed ? "pointer-events-none opacity-0" : "opacity-100")}>
        <div className="flex h-full min-w-[300px] flex-col border-l border-[#E2E8F0] bg-white">
          <div className="px-4 pb-1 pt-4 text-xs font-bold uppercase tracking-wider text-[#1E293B]" style={{ fontFamily: "Outfit, sans-serif" }}>Activity</div>
          <Composer caseId={caseId} author={author} disabled={!canPost} why={why} />
          <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-thin-clean">
            {feed.length === 0 && <p className="py-6 text-center text-xs text-slate-400">Nothing yet. Comments, calls and stage changes show up here.</p>}
            <ol className="space-y-4">
              {feed.map((f) => {
                const chip = CHIP[f.type] ?? CHIP.activity;
                return (
                  <li key={f.id} className="text-xs">
                    <div className="mb-1 flex items-center gap-2">
                      <Badge tone={chip.tone}>{chip.label}</Badge>
                      <span className="font-semibold text-slate-700">{f.author}</span>
                      <span className="text-[11px] text-slate-400" title={fmtWhen(f.at)}>{relTime(f.at, now)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-slate-700">{f.text}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
