import { useRef, useState, type ReactNode } from "react";
import { Check, Download, Eye, FileText, Image as ImageIcon, Send, Trash2 } from "lucide-react";
import type { BridgeDoc, ClaimCase, DocKind } from "../data/types";
import { DOC_KIND_LABEL, docKindOf, itemForKind, labelForKind, missingDocItems, optionalDocItems, profileName } from "../data/checklist";
import { fmtSize, isImage, isPdf } from "../data/documents";
import { PLAYBOOKS } from "../data/playbooks";
import { Button, Chip, Modal } from "./ui";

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
    <div className={`flex items-center justify-center overflow-hidden bg-[var(--muted)] text-[var(--muted-foreground)] ${className}`}>
      {isImage(doc) && doc.dataUrl ? <img src={doc.dataUrl} alt={doc.name} className="h-full w-full object-cover" loading="lazy" /> : isPdf(doc) ? <FileText className="h-9 w-9" /> : <ImageIcon className="h-9 w-9" />}
    </div>
  );
}

function DownloadLink({ doc, size = "sm" }: { doc: BridgeDoc; size?: "sm" | "md" }) {
  if (!doc.dataUrl) return <Button size={size} disabled title="The file content was not sent with this document">Download</Button>;
  return (
    <a href={doc.dataUrl} download={doc.name} className={`btn btn-ghost ${size === "sm" ? "btn-sm" : ""}`}>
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
      open={!!doc}
      onClose={onClose}
      title={d?.name ?? "Document"}
      subtitle={d ? `${DOC_KIND_LABEL[d.kind]} · ${fmtSize(d.size)} · received ${fmtWhen(d.at)}` : undefined}
      width={920}
      footer={
        <>
          {d && <DownloadLink doc={d} size="md" />}
          <Button variant="primary" onClick={onClose}>Close</Button>
        </>
      }
    >
      {d && d.dataUrl && isImage(d) ? (
        <img src={d.dataUrl} alt={d.name} className="mx-auto max-h-[68vh] max-w-full rounded-xl border border-[var(--border)] bg-white object-contain" />
      ) : d && d.dataUrl && isPdf(d) ? (
        <object data={d.dataUrl} type="application/pdf" className="h-[68vh] w-full rounded-xl border border-[var(--border)]">
          <p className="p-6 text-sm text-[var(--muted-foreground)]">Your browser cannot show this PDF here. Use Download to open it.</p>
        </object>
      ) : (
        <div className="flex flex-col items-center gap-2 py-14 text-center text-sm text-[var(--muted-foreground)]">
          <FileText className="h-10 w-10" />
          <b className="text-[var(--foreground)]">Preview not available</b>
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
      open={!!doc}
      onClose={onClose}
      title="Remove document"
      subtitle={d?.name}
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onConfirm(reason, canAsk && resend)}>
            {canAsk && resend ? "Remove and ask clinic" : "Remove"}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-[var(--muted-foreground)]">Why</span>
          <select className="field" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option>Illegible or unreadable</option>
            <option>Wrong document</option>
            <option>Wrong patient</option>
            <option>Duplicate</option>
          </select>
        </label>
        {canAsk ? (
          <label className="flex cursor-pointer items-center gap-2.5">
            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={resend} onChange={(e) => setResend(e.target.checked)} />
            Ask the clinic to resend it
          </label>
        ) : (
          <p className="text-xs text-[var(--muted-foreground)]">Your role cannot ask the clinic; someone else on the team will need to request it again.</p>
        )}
        <p className="text-xs text-[var(--muted-foreground)]">The removal is logged on the timeline and its checklist item is marked missing again.</p>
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
    <div className="space-y-6 text-sm">
      <section>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--muted-foreground)]">
            Received from clinic <Chip tone="blue">{profileName(c)}</Chip>
          </div>
          <Chip tone={docs.length ? "green" : "gray"}>{docs.length} {docs.length === 1 ? "document" : "documents"}</Chip>
        </div>
        {docs.length === 0 ? (
          <p className="rounded-2xl bg-[var(--muted)] px-4 py-6 text-center text-[var(--muted-foreground)]">Nothing has come in from the clinic yet. Documents they add in MA appear here.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {docs.map((d) => (
              <li key={d.id} className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white/60">
                <button onClick={() => onPreview(d)} className="block w-full cursor-pointer" aria-label={`Preview ${d.name}`}>
                  <Thumb doc={d} className="h-32 w-full" />
                </button>
                <div className="space-y-2 p-3">
                  <div>
                    <div className="truncate font-medium" title={d.name}>{d.name}</div>
                    <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                      {fmtSize(d.size)} · {fmtWhen(d.at)}
                    </div>
                  </div>
                  <Chip tone={KIND_TONE[d.kind]}>{DOC_KIND_LABEL[d.kind]}</Chip>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" onClick={() => onPreview(d)}>
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </Button>
                    <DownloadLink doc={d} />
                    <Button size="sm" className="ml-auto" disabled={!!removeWhy} title={removeWhy ?? "Remove or mark illegible"} onClick={() => setRemoving(d)} aria-label="Remove or mark illegible">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {noFile.length > 0 && (
          <p className="mt-2.5 text-xs text-[var(--muted-foreground)]">Marked received without a file: {noFile.map((i) => i.label).join(", ")}.</p>
        )}
      </section>

      <section>
        <div className="mb-2.5 text-xs font-medium text-[var(--muted-foreground)]">Still missing</div>
        {missing.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl bg-[var(--success-bg)] px-4 py-3.5 text-[var(--success)]">
            <Check className="h-5 w-5 rounded-full bg-emerald-500 p-1 text-white" />
            <span className="font-medium">All documents are in</span>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)]">
            {missing.map((i) => {
              const asked = openAsk(i);
              return (
                <li key={i.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-[var(--warning)]" />
                    {i.label}
                    {asked && <Chip tone="amber">Asked {fmtWhen(asked.at)}</Chip>}
                  </span>
                  <Button size="sm" disabled={!!askWhy} title={askWhy ?? undefined} onClick={() => onAsk(i.label)}>
                    <Send className="h-3.5 w-3.5" /> {asked ? "Remind" : "Ask clinic"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {optional.length > 0 && (
          <ul className="mt-3 divide-y divide-[var(--border)] rounded-2xl border border-dashed border-[var(--border)]">
            {optional.map((i) => {
              const asked = openAsk(i);
              return (
                <li key={i.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="flex items-center gap-2.5 text-[var(--muted-foreground)]">
                    <FileText className="h-4 w-4" />
                    {i.label}
                    <Chip>Optional</Chip>
                    {asked && <Chip tone="amber">Asked {fmtWhen(asked.at)}</Chip>}
                  </span>
                  <Button size="sm" disabled={!!askWhy} title={askWhy ?? undefined} onClick={() => onAsk(i.label)}>
                    <Send className="h-3.5 w-3.5" /> {asked ? "Remind" : "Ask clinic"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {extra.length > 0 && <p className="mt-2.5 text-xs text-[var(--muted-foreground)]">This payer also needs: {extra.join("; ")}.</p>}
      </section>

      <section className="border-t border-[var(--border)] pt-4">{packRow}</section>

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
