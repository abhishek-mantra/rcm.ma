import { useRef, useState, type ReactNode } from "react";
import { Check, Download, Eye, FileText, Image as ImageIcon, Send, Trash2 } from "lucide-react";
import type { BridgeDoc, ClaimCase, DocKind } from "../data/types";
import { DOC_KIND_LABEL, docKindOf, itemForKind, labelForKind, missingDocItems, optionalDocItems, profileName } from "../data/checklist";
import { fmtSize, isImage, isPdf } from "../data/documents";
import { PLAYBOOKS } from "../data/playbooks";
import { Badge as Chip, Button, Modal, INPUT_BOX, INPUT_TEXT, FIELD_LABEL } from "../kit";

const fmtWhen = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const KIND_TONE: Record<DocKind, "blue" | "violet" | "green" | "amber" | "navy" | "gray" | "red"> = {
  card: "blue",
  kyc: "violet",
  prescription: "green",
  reports: "amber",
  discharge: "navy",
  bill: "gray",
  preauth_form: "blue",
  claim_form: "violet",
  consent: "green",
  cheque: "amber",
  implant: "navy",
  referral: "amber",
  eob: "gray",
  other: "gray",
};

function Thumb({ doc, className = "" }: { doc: BridgeDoc; className?: string }) {
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-slate-100 text-slate-400 ${className}`}>
      {isImage(doc) && doc.dataUrl ? <img src={doc.dataUrl} alt={doc.name} className="h-full w-full object-cover" loading="lazy" /> : isPdf(doc) ? <FileText className="h-9 w-9" /> : <ImageIcon className="h-9 w-9" />}
    </div>
  );
}

function DownloadLink({ doc, size = "sm" }: { doc: BridgeDoc; size?: "sm" | "md" }) {
  if (!doc.dataUrl) return <Button variant="outline" size={size} disabled title="The file content was not sent with this document">Download</Button>;
  return (
    <a href={doc.dataUrl} download={doc.name} className={`inline-flex items-center justify-center gap-2 rounded-full border border-slate-200/90 bg-white/60 font-semibold text-[#45515e] hover:bg-white hover:text-[#222222] shadow-2xs transition-all ${size === "sm" ? "px-3.5 text-xs h-8" : "px-4 text-xs h-9"}`}>
      <Download className="h-3.5 w-3.5" /> Download
    </a>
  );
}

/** Large viewer for one document. Pass null to close. */
export function DocViewer({ doc, onClose }: { doc: BridgeDoc | null; onClose: () => void }) {
  const last = useRef(doc);
  if (doc) last.current = doc;
  const d = doc ?? last.current;
  return (
    <Modal
      isOpen={!!doc}
      onClose={onClose}
      title={d?.name ?? "Document"}
      maxWidth="xl"
      footer={
        <>
          {d && <DownloadLink doc={d} size="md" />}
          <Button variant="primary" onClick={onClose}>Close</Button>
        </>
      }
    >
      {d && <p className="-mt-2 mb-3 text-xs text-slate-400">{`${DOC_KIND_LABEL[d.kind]} · ${fmtSize(d.size)} · received ${fmtWhen(d.at)}`}</p>}
      {d && d.dataUrl && isImage(d) ? (
        <img src={d.dataUrl} alt={d.name} className="mx-auto max-h-[68vh] max-w-full rounded-xl border border-[#E2E8F0] bg-white object-contain" />
      ) : d && d.dataUrl && isPdf(d) ? (
        <object data={d.dataUrl} type="application/pdf" className="h-[68vh] w-full rounded-xl border border-[#E2E8F0]">
          <p className="p-6 text-xs text-slate-500">Your browser cannot show this PDF here. Use Download to open it.</p>
        </object>
      ) : (
        <div className="flex flex-col items-center gap-2 py-14 text-center text-xs text-slate-500">
          <FileText className="h-10 w-10" />
          <b className="text-slate-800">Preview not available</b>
          {d?.dataUrl ? "This file type cannot be shown in the browser. Download it to open it." : "The clinic's app sent the details of this document but not the file itself."}
        </div>
      )}
    </Modal>
  );
}

/** Confirmation for removing a document, with the option to ask the clinic to send it again. */
function RemoveDialog({ doc, canAsk, onClose, onConfirm }: { doc: BridgeDoc | null; canAsk: boolean; onClose: () => void; onConfirm: (reason: string, resend: boolean) => void }) {
  const last = useRef(doc);
  if (doc) last.current = doc;
  const d = doc ?? last.current;
  const [reason, setReason] = useState("Illegible or unreadable");
  const [resend, setResend] = useState(true);
  return (
    <Modal
      isOpen={!!doc}
      onClose={onClose}
      title="Remove document"
      maxWidth="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onConfirm(reason, canAsk && resend)}>
            {canAsk && resend ? "Remove and ask clinic" : "Remove"}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <p className="-mt-2 text-slate-400 truncate">{d?.name}</p>
        <label className="block">
          <span className={FIELD_LABEL}>Why</span>
          <div className={INPUT_BOX}>
            <select className={`${INPUT_TEXT} cursor-pointer`} value={reason} onChange={(e) => setReason(e.target.value)}>
              <option>Illegible or unreadable</option>
              <option>Wrong document</option>
              <option>Wrong patient</option>
              <option>Duplicate</option>
            </select>
          </div>
        </label>
        {canAsk ? (
          <label className="flex cursor-pointer items-center gap-2.5">
            <input type="checkbox" className="h-4 w-4 accent-[#1E293B]" checked={resend} onChange={(e) => setResend(e.target.checked)} />
            Ask the clinic to resend it
          </label>
        ) : (
          <p className="text-xs text-slate-500">Your role cannot ask the clinic; someone else on the team will need to request it again.</p>
        )}
        <p className="text-xs text-slate-500">The removal is logged on the timeline and its checklist item is marked missing again.</p>
      </div>
    </Modal>
  );
}

export default function DocumentsPanel({
  c,
  askWhy,
  removeWhy,
  onPreview,
  onAsk,
  onRemove,
  packRow,
}: {
  c: ClaimCase;
  /** Why this person cannot ask the clinic (null when they can); shown as the disabled button's tooltip. */
  askWhy: string | null;
  removeWhy: string | null;
  onPreview: (d: BridgeDoc) => void;
  /** Open the Ask clinic dialog for a checklist item, optionally with a ready message. */
  onAsk: (item: string, message?: string) => void;
  onRemove: (d: BridgeDoc, reason: string) => void;
  packRow: ReactNode;
}) {
  const [removing, setRemoving] = useState<BridgeDoc | null>(null);
  const missing = missingDocItems(c.checklist);
  const optional = optionalDocItems(c.checklist);
  const docs = [...c.documents].sort((a, b) => b.at - a.at);
  const noFile = c.checklist.filter((i) => i.kind === "doc" && i.done && !c.documents.some((d) => itemForKind(c.checklist, d.kind) === i));
  const extra = PLAYBOOKS[c.payerId]?.extraDocs ?? [];
  const openAsk = (item: (typeof missing)[number]) => (c.asks ?? []).find((a) => !a.resolved && a.docKind === docKindOf(item));

  return (
    <div className="space-y-6 text-xs">
      <section>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#475569]">
            Received from clinic <Chip tone="blue">{profileName(c)}</Chip>
          </div>
          <Chip tone={docs.length ? "green" : "gray"}>{docs.length} {docs.length === 1 ? "document" : "documents"}</Chip>
        </div>
        {docs.length === 0 ? (
          <p className="rounded-xl bg-slate-50 border border-[#E2E8F0] px-4 py-6 text-center text-slate-500">Nothing has come in from the clinic yet. Documents they add in MA appear here.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {docs.map((d) => (
              <li key={d.id} className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                <button onClick={() => onPreview(d)} className="block w-full cursor-pointer" aria-label={`Preview ${d.name}`}>
                  <Thumb doc={d} className="h-32 w-full" />
                </button>
                <div className="space-y-2 p-3">
                  <div>
                    <div className="truncate font-medium" title={d.name}>{d.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {fmtSize(d.size)} · {fmtWhen(d.at)}
                    </div>
                  </div>
                  <Chip tone={KIND_TONE[d.kind]}>{DOC_KIND_LABEL[d.kind]}</Chip>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => onPreview(d)}>
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </Button>
                    <DownloadLink doc={d} />
                    <Button variant="outline" size="sm" className="ml-auto" disabled={!!removeWhy} title={removeWhy ?? "Remove or mark illegible"} onClick={() => setRemoving(d)} aria-label="Remove or mark illegible">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {noFile.length > 0 && (
          <p className="mt-2.5 text-xs text-slate-500">Marked received without a file: {noFile.map((i) => i.label).join(", ")}.</p>
        )}
      </section>

      <section>
        <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#475569]">Still missing</div>
        {missing.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-700">
            <Check className="h-5 w-5 rounded-full bg-emerald-500 p-1 text-white" />
            <span className="font-medium">All documents are in</span>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-[#E2E8F0] bg-white">
            {missing.map((i) => {
              const asked = openAsk(i);
              return (
                <li key={i.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-amber-600" />
                    {i.label}
                    {asked && <Chip tone="amber">Asked {fmtWhen(asked.at)}</Chip>}
                  </span>
                  <Button variant="outline" size="sm" disabled={!!askWhy} title={askWhy ?? undefined} onClick={() => onAsk(i.label)}>
                    <Send className="h-3.5 w-3.5" /> {asked ? "Remind" : "Ask clinic"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {optional.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-dashed border-[#E2E8F0] bg-white">
            {optional.map((i) => {
              const asked = openAsk(i);
              return (
                <li key={i.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="flex items-center gap-2.5 text-slate-500">
                    <FileText className="h-4 w-4" />
                    {i.label}
                    <Chip>Optional</Chip>
                    {asked && <Chip tone="amber">Asked {fmtWhen(asked.at)}</Chip>}
                  </span>
                  <Button variant="outline" size="sm" disabled={!!askWhy} title={askWhy ?? undefined} onClick={() => onAsk(i.label)}>
                    <Send className="h-3.5 w-3.5" /> {asked ? "Remind" : "Ask clinic"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {extra.length > 0 && <p className="mt-2.5 text-xs text-slate-500">This payer also needs: {extra.join("; ")}.</p>}
      </section>

      <section className="border-t border-[#E2E8F0] pt-4">{packRow}</section>

      <RemoveDialog
        doc={removing}
        canAsk={!askWhy}
        onClose={() => setRemoving(null)}
        onConfirm={(reason, resend) => {
          const d = removing!;
          setRemoving(null);
          onRemove(d, reason);
          if (resend) onAsk(labelForKind(c, d.kind), `The ${DOC_KIND_LABEL[d.kind].toLowerCase()} we received (${d.name}) is not usable: ${reason.toLowerCase()}. Please upload a clear copy.`);
        }}
      />
    </div>
  );
}
