import type { BridgeDoc, CaseEvent, ChecklistItem, ClaimCase, DocKind } from "./types";
import { DOC_KIND_LABEL, docKindOf, itemForKind, kindOfLabel, readinessOf } from "./checklist";
import { clinicById, payerById } from "./refdata";

export const DOC_KINDS: DocKind[] = ["card", "kyc", "prescription", "reports", "discharge", "bill", "preauth_form", "claim_form", "consent", "cheque", "implant", "referral", "eob", "other"];
const KINDS = DOC_KINDS;

export const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export const isImage = (d: BridgeDoc) => d.mime.startsWith("image/") || (d.dataUrl ?? "").startsWith("data:image/");
export const isPdf = (d: BridgeDoc) => d.mime === "application/pdf" || (d.dataUrl ?? "").startsWith("data:application/pdf");

/** Accepts whatever MA sent and returns a safe BridgeDoc, or null if it is not a document at all. */
export function normDoc(x: unknown, now: number): BridgeDoc | null {
  const d = x as Partial<BridgeDoc> | null | undefined;
  if (!d || typeof d !== "object" || typeof d.id !== "string" || !d.id) return null;
  const dataUrl = typeof d.dataUrl === "string" && d.dataUrl.startsWith("data:") ? d.dataUrl : undefined;
  return {
    id: d.id,
    name: typeof d.name === "string" && d.name ? d.name : "Document",
    kind: KINDS.includes(d.kind as DocKind) ? (d.kind as DocKind) : "other",
    mime: typeof d.mime === "string" ? d.mime : dataUrl?.slice(5, dataUrl.indexOf(";")) ?? "",
    size: typeof d.size === "number" && d.size >= 0 ? d.size : dataUrl?.length ?? 0,
    dataUrl,
    at: typeof d.at === "number" ? d.at : now,
  };
}

/** The most recent document of the kind a checklist item asks for. */
export const docFor = (c: ClaimCase, item: ChecklistItem | string): BridgeDoc | undefined => {
  const kind = typeof item === "string" ? kindOfLabel(item) : docKindOf(item);
  return [...c.documents].filter((d) => d.kind === kind || (kind === "bill" && d.kind === "other")).sort((a, b) => b.at - a.at)[0];
};

/**
 * Adds documents to a case, merging by id (so MA can re-send the same list safely), and ticks the
 * checklist item each kind completes. Returns the same object when nothing changed.
 */
export function addDocuments(c: ClaimCase, incoming: BridgeDoc[], now: number, log = true): ClaimCase {
  const removed = new Set(c.removedDocs ?? []);
  let docs = c.documents ?? [];
  let changed = false;
  const events: CaseEvent[] = [];
  const checklist = c.checklist.map((i) => ({ ...i }));
  for (const d of incoming) {
    if (removed.has(d.id)) continue;
    const old = docs.find((x) => x.id === d.id);
    if (old) {
      const next = { ...old, ...d, dataUrl: d.dataUrl ?? old.dataUrl };
      if (JSON.stringify(next) !== JSON.stringify(old)) {
        docs = docs.map((x) => (x.id === d.id ? next : x));
        changed = true;
      }
    } else {
      docs = [...docs, d];
      changed = true;
      events.push({ id: `${c.id}-doc-${d.id}`, at: now, actor: "Clinic", kind: "clinic", text: `Clinic uploaded ${d.name} (${DOC_KIND_LABEL[d.kind]})` });
    }
    const item = itemForKind(checklist, d.kind);
    if (item && !item.done) {
      item.done = true;
      changed = true;
    }
  }
  if (!changed) return c;
  return { ...c, documents: docs, checklist, readiness: readinessOf(checklist), events: log ? [...c.events, ...events] : c.events };
}

/* ---------- Sample documents (demo): small inline SVGs drawn per kind ---------- */

interface SampleCtx {
  patient: string;
  doctor: string;
  policyNo: string;
  payerName: string;
  clinicName: string;
  service: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const lines = (x: number, y0: number, widths: number[], gap = 22, color = "#cbd5e1") =>
  widths.map((w, i) => `<rect x="${x}" y="${y0 + i * gap}" width="${w}" height="8" rx="4" fill="${color}"/>`).join("");

function drawSample(kind: DocKind, s: SampleCtx): { svg: string; name: string } {
  const head = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Helvetica, Arial, sans-serif">`;
  const first = s.patient.split(" ")[0];
  switch (kind) {
    case "card":
      return {
        name: `Insurance card - ${s.patient}.svg`,
        svg:
          head(640, 400) +
          `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs>` +
          `<rect width="640" height="400" rx="28" fill="url(#g)"/><circle cx="560" cy="60" r="120" fill="#fff" opacity=".08"/><circle cx="600" cy="360" r="160" fill="#fff" opacity=".06"/>` +
          `<text x="36" y="64" font-size="30" font-weight="700" fill="#fff">${esc(s.payerName)}</text>` +
          `<text x="36" y="92" font-size="14" fill="#bfdbfe">Health insurance member card</text>` +
          `<rect x="36" y="130" width="64" height="48" rx="8" fill="#fde68a"/><rect x="36" y="146" width="64" height="2" fill="#b45309" opacity=".5"/><rect x="66" y="130" width="2" height="48" fill="#b45309" opacity=".5"/>` +
          `<text x="36" y="250" font-size="13" fill="#bfdbfe">POLICY NUMBER</text><text x="36" y="282" font-size="30" letter-spacing="3" font-family="Courier New, monospace" fill="#fff">${esc(s.policyNo)}</text>` +
          `<text x="36" y="338" font-size="13" fill="#bfdbfe">MEMBER</text><text x="36" y="364" font-size="22" font-weight="600" fill="#fff">${esc(s.patient.toUpperCase())}</text>` +
          `<text x="604" y="364" font-size="12" text-anchor="end" fill="#bfdbfe">Sample scan</text></svg>`,
      };
    case "kyc":
      return {
        name: `KYC - ${s.patient}.svg`,
        svg:
          head(640, 400) +
          `<rect width="640" height="400" rx="24" fill="#f1f5f9"/><rect x="2" y="2" width="636" height="396" rx="22" fill="none" stroke="#94a3b8" stroke-width="2"/>` +
          `<rect width="640" height="64" rx="24" fill="#f97316"/><rect y="40" width="640" height="24" fill="#f97316"/><rect y="64" width="640" height="8" fill="#fff"/><rect y="72" width="640" height="8" fill="#16a34a"/>` +
          `<text x="32" y="42" font-size="22" font-weight="700" fill="#fff">Government ID (sample)</text>` +
          `<rect x="32" y="112" width="140" height="170" rx="12" fill="#cbd5e1"/><circle cx="102" cy="170" r="32" fill="#94a3b8"/><path d="M42 282c4-52 36-70 60-70s56 18 60 70z" fill="#94a3b8"/>` +
          `<text x="200" y="140" font-size="13" fill="#64748b">NAME</text><text x="200" y="168" font-size="26" font-weight="600" fill="#0f172a">${esc(s.patient)}</text>` +
          `<text x="200" y="210" font-size="13" fill="#64748b">ID NUMBER</text><text x="200" y="238" font-size="24" font-family="Courier New, monospace" fill="#0f172a">XXXX XXXX ${String(Math.abs(first.length * 7919) % 9000 + 1000)}</text>` +
          lines(200, 262, [210, 150], 18) +
          `<text x="608" y="372" font-size="12" text-anchor="end" fill="#64748b">Sample scan</text></svg>`,
      };
    case "prescription":
      return {
        name: `Clinical note - ${s.patient}.svg`,
        svg:
          head(480, 640) +
          `<rect width="480" height="640" fill="#fffdf7"/><rect x="0" y="0" width="480" height="8" fill="#0ea5e9"/>` +
          `<text x="36" y="56" font-size="22" font-weight="700" fill="#0f172a">${esc(s.clinicName)}</text><text x="36" y="78" font-size="13" fill="#64748b">${esc(s.doctor)} · Ophthalmology</text>` +
          `<line x1="36" y1="96" x2="444" y2="96" stroke="#e2e8f0"/>` +
          `<text x="36" y="128" font-size="13" fill="#64748b">Patient</text><text x="110" y="128" font-size="14" font-weight="600" fill="#0f172a">${esc(s.patient)}</text>` +
          `<text x="36" y="152" font-size="13" fill="#64748b">Advice</text><text x="110" y="152" font-size="14" fill="#0f172a">${esc(s.service.slice(0, 38))}</text>` +
          `<text x="36" y="214" font-size="46" font-style="italic" font-family="Georgia, serif" fill="#0ea5e9">Rx</text>` +
          lines(100, 206, [250, 190], 26, "#94a3b8") + lines(100, 262, [280, 220, 170], 26, "#cbd5e1") +
          `<text x="36" y="410" font-size="13" fill="#64748b">Clinical notes</text>` + lines(36, 428, [390, 360, 380, 300, 340], 24) +
          `<path d="M300 570c20-30 40 10 55-18s30 6 45-10" fill="none" stroke="#1e3a8a" stroke-width="2.5"/><line x1="290" y1="582" x2="444" y2="582" stroke="#94a3b8"/>` +
          `<text x="444" y="600" font-size="12" text-anchor="end" fill="#64748b">${esc(s.doctor)}, signed</text></svg>`,
      };
    case "reports":
      return {
        name: `OCT report - ${s.patient}.svg`,
        svg:
          head(640, 480) +
          `<rect width="640" height="480" fill="#0b1220"/><text x="24" y="36" font-size="16" font-weight="600" fill="#e2e8f0">OCT macula · ${esc(s.patient)}</text><text x="616" y="36" font-size="12" text-anchor="end" fill="#94a3b8">Right eye · pre-op</text>` +
          `<rect x="24" y="56" width="592" height="300" rx="12" fill="#111c33"/>` +
          [0, 1, 2, 3, 4].map((i) => `<path d="M24 ${196 + i * 16} C 160 ${150 + i * 18}, 260 ${252 + i * 10}, 330 ${200 + i * 14} S 520 ${170 + i * 16}, 616 ${210 + i * 14}" fill="none" stroke="${["#fde68a", "#fb923c", "#f43f5e", "#a855f7", "#38bdf8"][i]}" stroke-width="${5 - i * 0.6}" opacity=".9"/>`).join("") +
          `<path d="M270 80 C 300 150, 330 150, 360 80" fill="none" stroke="#e2e8f0" stroke-width="1" opacity=".4"/>` +
          `<text x="24" y="392" font-size="13" fill="#94a3b8">Central subfield thickness</text><text x="24" y="420" font-size="26" font-weight="600" fill="#fff">312 µm</text>` +
          `<text x="220" y="392" font-size="13" fill="#94a3b8">Signal strength</text><text x="220" y="420" font-size="26" font-weight="600" fill="#fff">8 / 10</text>` +
          `<text x="616" y="460" font-size="12" text-anchor="end" fill="#64748b">Sample scan</text></svg>`,
      };
    case "discharge":
      return {
        name: `Discharge summary - ${s.patient}.svg`,
        svg:
          head(480, 640) +
          `<rect width="480" height="640" fill="#fff"/><rect width="480" height="64" fill="#1e3a8a"/><text x="36" y="40" font-size="20" font-weight="700" fill="#fff">Discharge summary</text>` +
          `<text x="36" y="100" font-size="13" fill="#64748b">Patient</text><text x="110" y="100" font-size="14" font-weight="600" fill="#0f172a">${esc(s.patient)}</text>` +
          `<text x="36" y="124" font-size="13" fill="#64748b">Procedure</text><text x="110" y="124" font-size="14" fill="#0f172a">${esc(s.service.slice(0, 38))}</text>` +
          `<text x="36" y="148" font-size="13" fill="#64748b">Surgeon</text><text x="110" y="148" font-size="14" fill="#0f172a">${esc(s.doctor)}</text>` +
          `<line x1="36" y1="168" x2="444" y2="168" stroke="#e2e8f0"/>` +
          `<text x="36" y="198" font-size="13" font-weight="600" fill="#1e3a8a">Course in hospital</text>` + lines(36, 212, [400, 380, 396, 260], 22) +
          `<text x="36" y="326" font-size="13" font-weight="600" fill="#1e3a8a">Condition at discharge</text>` + lines(36, 340, [390, 320], 22) +
          `<text x="36" y="410" font-size="13" font-weight="600" fill="#1e3a8a">Advice and follow-up</text>` + lines(36, 424, [396, 370, 392, 240], 22) +
          `<path d="M300 570c20-30 40 10 55-18s30 6 45-10" fill="none" stroke="#1e3a8a" stroke-width="2.5"/><line x1="290" y1="582" x2="444" y2="582" stroke="#94a3b8"/>` +
          `<text x="444" y="600" font-size="12" text-anchor="end" fill="#64748b">Reg. no. on file</text></svg>`,
      };
    case "preauth_form":
    case "claim_form":
    case "consent":
    case "referral":
    case "eob": {
      const T = {
        preauth_form: { name: "Pre-auth request form", title: "Cashless pre-authorisation request", color: "#0f766e", rows: ["Patient", "Policy no.", "Insurer / TPA", "Treatment"], foot: "signed & stamped" },
        claim_form: { name: "Claim form", title: "Reimbursement claim form", color: "#7c3aed", rows: ["Policy holder", "Policy no.", "Hospital", "Treatment"], foot: "signed by policy holder" },
        consent: { name: "Consent and assignment of benefits", title: "Assignment of benefits & HIPAA consent", color: "#0369a1", rows: ["Patient", "Practice", "Plan", "Service"], foot: "signed" },
        referral: { name: "Referral", title: "Referral / prior authorization", color: "#d97706", rows: ["Member", "Plan", "Referred to", "Service"], foot: "authorization on file" },
        eob: { name: "Primary payer EOB", title: "Explanation of benefits", color: "#475569", rows: ["Patient", "Primary payer", "Service", "Patient responsibility"], foot: "sample EOB" },
      }[kind];
      const vals = [s.patient, kind === "claim_form" || kind === "preauth_form" ? s.policyNo : s.clinicName, s.payerName, s.service.slice(0, 30)];
      return {
        name: `${T.name} - ${s.patient}.svg`,
        svg:
          head(480, 640) +
          `<rect width="480" height="640" fill="#fff"/><rect width="480" height="64" fill="${T.color}"/><text x="36" y="40" font-size="19" font-weight="700" fill="#fff">${esc(T.title)}</text>` +
          T.rows.map((r, i) => `<text x="36" y="${98 + i * 26}" font-size="13" fill="#64748b">${esc(r)}</text><text x="170" y="${98 + i * 26}" font-size="14" fill="#0f172a">${esc(vals[i])}</text>`).join("") +
          `<line x1="36" y1="212" x2="444" y2="212" stroke="#e2e8f0"/>` + lines(36, 232, [400, 360, 392, 300, 380, 240], 24) +
          `<rect x="36" y="420" width="408" height="38" rx="6" fill="none" stroke="#cbd5e1"/><rect x="36" y="470" width="408" height="38" rx="6" fill="none" stroke="#cbd5e1"/>` +
          `<path d="M300 560c20-30 40 10 55-18s30 6 45-10" fill="none" stroke="#1e3a8a" stroke-width="2.5"/><line x1="290" y1="572" x2="444" y2="572" stroke="#94a3b8"/><text x="444" y="592" font-size="12" text-anchor="end" fill="#64748b">${esc(T.foot)}</text></svg>`,
      };
    }
    case "cheque":
      return {
        name: `Cancelled cheque - ${s.patient}.svg`,
        svg:
          head(640, 280) +
          `<rect width="640" height="280" rx="10" fill="#ecfeff"/><rect x="1.5" y="1.5" width="637" height="277" rx="9" fill="none" stroke="#0891b2" stroke-width="3"/>` +
          `<text x="28" y="44" font-size="18" font-weight="700" fill="#0e7490">Sample Bank</text><text x="612" y="44" font-size="13" text-anchor="end" fill="#64748b">Date __ / __ / ____</text>` +
          `<text x="28" y="92" font-size="13" fill="#64748b">Pay</text><line x1="64" y1="94" x2="600" y2="94" stroke="#94a3b8"/><text x="72" y="88" font-size="16" fill="#0f172a">${esc(s.patient)}</text>` +
          `<line x1="120" y1="110" x2="520" y2="230" stroke="#0e7490" stroke-width="2" opacity=".6"/><line x1="124" y1="106" x2="524" y2="226" stroke="#0e7490" stroke-width="2" opacity=".6"/>` +
          `<text x="320" y="170" font-size="34" font-weight="700" text-anchor="middle" fill="#0e7490" opacity=".7">CANCELLED</text>` +
          `<text x="28" y="258" font-size="14" font-family="Courier New, monospace" fill="#0f172a">A/C XXXXXXXX${String((Math.abs(s.patient.length * 7919) % 9000) + 1000)}  IFSC SMPL0000000</text></svg>`,
      };
    case "implant":
      return {
        name: `Implant invoice and sticker - ${s.patient}.svg`,
        svg:
          head(480, 640) +
          `<rect width="480" height="640" fill="#fff"/><text x="36" y="56" font-size="20" font-weight="700" fill="#0f172a">Implant / IOL invoice</text><text x="36" y="80" font-size="13" fill="#64748b">${esc(s.clinicName)} · ${esc(s.patient)}</text>` +
          `<line x1="36" y1="100" x2="444" y2="100" stroke="#0f172a"/><text x="36" y="132" font-size="14" fill="#0f172a">Intraocular lens, foldable</text><rect x="344" y="122" width="70" height="8" rx="4" fill="#cbd5e1"/>` +
          `<text x="36" y="170" font-size="14" fill="#0f172a">Injector cartridge</text><rect x="354" y="160" width="60" height="8" rx="4" fill="#cbd5e1"/><line x1="36" y1="200" x2="444" y2="200" stroke="#e2e8f0"/>` +
          `<rect x="36" y="250" width="200" height="130" rx="8" fill="#fef9c3" stroke="#ca8a04" stroke-dasharray="6 4"/><text x="52" y="278" font-size="12" font-weight="700" fill="#854d0e">IMPLANT STICKER</text>` +
          `<rect x="52" y="292" width="168" height="28" fill="#0f172a" opacity=".85"/><text x="52" y="344" font-size="12" font-family="Courier New, monospace" fill="#0f172a">LOT ${String((Math.abs(s.policyNo.length * 104729) % 90000) + 10000)}</text><text x="52" y="362" font-size="12" font-family="Courier New, monospace" fill="#0f172a">+22.0 D</text>` +
          `<text x="444" y="600" font-size="12" text-anchor="end" fill="#64748b">Sample scan</text></svg>`,
      };
    default:
      return {
        name: `Itemized bill - ${s.patient}.svg`,
        svg:
          head(480, 640) +
          `<rect width="480" height="640" fill="#fff"/><text x="36" y="56" font-size="22" font-weight="700" fill="#0f172a">${esc(s.clinicName)}</text><text x="36" y="80" font-size="13" fill="#64748b">Itemized bill · ${esc(s.patient)}</text>` +
          `<line x1="36" y1="100" x2="444" y2="100" stroke="#0f172a"/>` +
          ["Procedure / surgeon fee", "OT & facility charges", "Implant / consumables", "Medicines & other"].map((l, i) => `<text x="36" y="${136 + i * 38}" font-size="14" fill="#0f172a">${esc(l)}</text><rect x="344" y="${126 + i * 38}" width="${70 - i * 8}" height="8" rx="4" fill="#cbd5e1"/>`).join("") +
          `<line x1="36" y1="300" x2="444" y2="300" stroke="#e2e8f0"/><text x="36" y="332" font-size="15" font-weight="700" fill="#0f172a">Total</text><rect x="334" y="322" width="80" height="10" rx="5" fill="#0f172a"/>` +
          `<text x="444" y="600" font-size="12" text-anchor="end" fill="#64748b">Sample scan</text></svg>`,
      };
  }
}

/** A drawn sample document of this kind for a case. `id` should be stable if the same sample can be made twice. */
export function sampleDoc(c: Pick<ClaimCase, "patient" | "doctor" | "policyNo" | "payerId" | "clinicId" | "service">, kind: DocKind, at: number, id: string): BridgeDoc {
  const { svg, name } = drawSample(kind, {
    patient: c.patient,
    doctor: c.doctor,
    policyNo: c.policyNo,
    payerName: payerById(c.payerId).name,
    clinicName: clinicById(c.clinicId).name,
    service: c.service,
  });
  const dataUrl = svgUrl(svg);
  return { id, name, kind, mime: "image/svg+xml", size: new Blob([svg]).size, dataUrl, at };
}

/** Sample documents for each document item already ticked on a case, so demo cases are not empty. */
export function sampleDocsFor(c: ClaimCase, at: number): BridgeDoc[] {
  return c.checklist
    .filter((i) => i.kind === "doc" && i.done)
    .map((i, n) => {
      const kind = docKindOf(i) ?? kindOfLabel(i.label);
      return sampleDoc(c, kind, at + n * 60_000, `${c.id}-doc-${kind}`);
    });
}
