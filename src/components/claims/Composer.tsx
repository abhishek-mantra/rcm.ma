import { useState } from "react";
import clsx from "clsx";
import { Button } from "../../kit";
import { addActivity } from "../../data/activity";
import type { ActivityType } from "../../data/types";
import { toast } from "../ui";

const PILLS: { id: ActivityType; label: string; ph: string }[] = [
  { id: "activity", label: "Activity", ph: "Log what happened on this claim..." },
  { id: "comment", label: "Comment", ph: "Write a comment for the team..." },
  { id: "call", label: "Call", ph: "Who did you speak to and what was agreed?" },
  { id: "email", label: "Email", ph: "Summarise the email sent or received..." },
  { id: "note", label: "Note", ph: "Add an internal note..." },
  { id: "document", label: "Document", ph: "Which document, and where is it kept?" },
];

export default function Composer({ caseId, author, disabled, why }: { caseId: string; author: string; disabled: boolean; why?: string }) {
  const [type, setType] = useState<ActivityType>("comment");
  const [text, setText] = useState("");
  const pill = PILLS.find((p) => p.id === type)!;
  const post = () => {
    if (disabled || !text.trim()) return;
    addActivity(caseId, { type, text, author });
    setText("");
    toast(`${pill.label} added`);
  };
  return (
    <div className="border-b border-[#E2E8F0] p-3">
      <div className="mb-2 flex flex-wrap gap-1.5">
        {PILLS.map((p) => (
          <button key={p.id} type="button" onClick={() => setType(p.id)} className={clsx("cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition-colors", type === p.id ? "bg-[#1F2937] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>{p.label}</button>
        ))}
      </div>
      <textarea
        rows={3}
        value={text}
        disabled={disabled}
        title={disabled ? why : undefined}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") post(); }}
        placeholder={disabled ? why ?? "View only" : pill.ph}
        className="w-full resize-none rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#1456f0] disabled:bg-slate-50"
      />
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10px] text-slate-400">Ctrl + Enter to post</span>
        <Button size="sm" variant="primary" disabled={disabled || !text.trim()} onClick={post}>Post {pill.label.toLowerCase()}</Button>
      </div>
    </div>
  );
}
