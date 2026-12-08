/** The team's notes on each payer or TPA. Prototype content, to be replaced with the real playbooks. */
export interface Playbook {
  submit: string;
  contacts: { name: string; role: string; via: string }[];
  rejectionReasons: string[];
  notes: string[];
  /** Documents the payer insists on, on top of the standard checklist. */
  extraDocs: string[];
  /** US payers: whether prior authorization is required for these services. Not used in India. */
  priorAuth?: boolean;
}

/** Whether a payer's playbook says prior authorization is required. */
export const payerNeedsPriorAuth = (payerId: string) => !!PLAYBOOKS[payerId]?.priorAuth;

export const PLAYBOOKS: Record<string, Playbook> = {
  star: {
    submit: "Provider portal. Upload the pack as one PDF under 10 MB and note the acknowledgement number.",
    contacts: [{ name: "Provider desk, Mumbai", role: "Pre-auth and status", via: "Phone, 9am to 8pm" }],
    rejectionReasons: ["Documents illegible", "Room rent above policy cap", "Pre-auth amount lower than final bill"],
    notes: ["Scan at 300 dpi; blurry scans are their top reason for a query.", "Discharge summary must carry the doctor's registration number."],
    extraDocs: ["Doctor registration number on the summary"],
  },
  hdfc: {
    submit: "Provider portal. Cashless pre-auth usually answers within the hour; final claim is uploaded after discharge.",
    contacts: [{ name: "Cashless cell", role: "Pre-auth", via: "Email and portal chat" }],
    rejectionReasons: ["Documents illegible", "Diagnosis does not match procedure", "Policy waiting period"],
    notes: ["Resubmission window is short. Act on a rejection within 2 days.", "Attach the investigation reports in the order of the bill."],
    extraDocs: [],
  },
  mediassist: {
    submit: "TPA portal. One login per hospital; claims for several insurers go through the same portal.",
    contacts: [{ name: "Network desk", role: "Escalations", via: "Email" }],
    rejectionReasons: ["KYC does not match policy details", "Missing pre-auth reference", "Package rate not agreed"],
    notes: ["Check which insurer the TPA is acting for; rules differ per insurer.", "Slowest turnaround of our payers, so chase on day 8."],
    extraDocs: ["Name on the KYC must match the policy holder"],
  },
  aetna: {
    submit: "Payer portal for claims and eligibility. Claims go with CPT and ICD-10 codes and the signed clinical note.",
    contacts: [{ name: "Provider services", role: "Claims status", via: "Phone, 8am to 6pm ET" }],
    rejectionReasons: ["Eligibility not active on date of service", "Missing prior authorization", "Modifier error"],
    notes: ["Check eligibility the day before the visit.", "Appeals go in writing within 180 days."],
    extraDocs: [],
    priorAuth: true,
  },
  uhc: {
    submit: "Payer portal. Claims are checked against the member's plan at submission.",
    contacts: [{ name: "Provider services", role: "Claims and appeals", via: "Portal messaging" }],
    rejectionReasons: ["Duplicate claim", "Service not covered under plan", "Timely filing limit passed"],
    notes: ["Longest turnaround, so chase at day 25.", "Timely filing is strict; do not let a case sit past 90 days."],
    extraDocs: [],
  },
};

export interface Onboarding {
  step: string;
  done: boolean;
}

export interface ClinicProfile {
  onboarding: Onboarding[];
  /** Payers the clinic is enrolled with. */
  payerIds: string[];
  feeModel: string;
  notes: string[];
  contact: string;
}

export const CLINIC_PROFILES: Record<string, ClinicProfile> = {
  "eye-mantra": {
    onboarding: [
      { step: "Contract signed", done: true },
      { step: "Payer enrolment (Star, HDFC Ergo, Medi Assist)", done: true },
      { step: "Bank details for settlements", done: true },
      { step: "Doctor registration numbers on file", done: true },
      { step: "Claims team trained on MA's Raise claim", done: true },
    ],
    payerIds: ["star", "hdfc", "mediassist"],
    feeModel: "To be confirmed with the founders",
    notes: ["Raises most claims for cataract surgery; the package rate is agreed per insurer.", "Front desk is the usual contact for missing documents."],
    contact: "Front desk, Eye Mantra",
  },
  westside: {
    onboarding: [
      { step: "Contract signed", done: true },
      { step: "Payer enrolment (Aetna, UnitedHealthcare)", done: true },
      { step: "Bank details for settlements", done: true },
      { step: "Credentialing with each payer", done: false },
      { step: "Claims team trained on MA's Raise claim", done: true },
    ],
    payerIds: ["aetna", "uhc"],
    feeModel: "To be confirmed with the founders",
    notes: ["Credentialing with UnitedHealthcare is still open; claims may be held until it clears.", "Office manager signs off patient balances."],
    contact: "Office manager, Westside Eye Care",
  },
};
