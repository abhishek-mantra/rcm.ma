import { Link } from "react-router";
import type { ClaimCase } from "../../data/types";
import { stageLabel } from "../../data/pipeline";
import { Badge, SectionCard } from "../../kit";

export function LinkedClaims({ cases, viewAll, onNavigate }: { cases: ClaimCase[]; viewAll: string; onNavigate: () => void }) {
  const shown = [...cases].sort((a, b) => b.raisedAt - a.raisedAt).slice(0, 8);
  return (
    <SectionCard
      title={`Linked claims (${cases.length})`}
      actions={
        <Link to={viewAll} onClick={onNavigate} className="text-xs font-semibold text-[#1456f0] hover:underline">
          View all in Claims
        </Link>
      }
    >
      {shown.length === 0 ? (
        <p className="text-xs text-slate-400">No claims you can see yet.</p>
      ) : (
        <ul className="space-y-1">
          {shown.map((c) => (
            <li key={c.id}>
              <Link to={`/claims/${c.id}`} onClick={onNavigate} className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs hover:bg-[#F1F5F9]">
                <span className="font-mono text-slate-500">{c.id}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-[#1E293B]">{c.patient}</span>
                <Badge tone={c.stage === "rejected" ? "red" : c.stage === "closed" ? "green" : "blue"}>{stageLabel(c.stage)}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
