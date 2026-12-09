import type { Clinic, Payer, Staff } from "./types";
import { getMembers, memberStaffRole, subscribeTeam } from "./teamStore";

export const CLINICS: Clinic[] = [
  { id: "eye-mantra", name: "Eye Mantra", country: "India", currency: "INR" },
  { id: "westside", name: "Westside Eye Care", country: "US", currency: "USD" },
];

export const PAYERS: Payer[] = [
  { id: "star", name: "Star Health", kind: "Insurer", country: "India", channel: "Portal", tatDays: 7 },
  { id: "hdfc", name: "HDFC Ergo", kind: "Insurer", country: "India", channel: "Portal", tatDays: 5 },
  { id: "mediassist", name: "Medi Assist", kind: "TPA", country: "India", channel: "Portal", tatDays: 10 },
  { id: "aetna", name: "Aetna", kind: "Insurer", country: "US", channel: "Portal", tatDays: 21 },
  { id: "uhc", name: "UnitedHealthcare", kind: "Insurer", country: "US", channel: "Portal", tatDays: 30 },
];

/**
 * Staff with one of the four legacy roles, read from the team store (teamStore.ts). The arrays are updated IN PLACE when
 * the team changes, so existing imports keep working; call useTeam() in a component to re-render on changes.
 * Invited members are not listed until they are Active; suspended members stay (so names on old cases still resolve).
 * Admins and observers are not staff (see memberById in teamStore.ts).
 */
export const STAFF: Staff[] = [];

/** People who can be assigned cases (Active claims executives and TPA coordinators). */
export const WORKERS: Staff[] = [];

function syncStaff() {
  const all = getMembers().flatMap((m): Staff[] => {
    const role = memberStaffRole(m);
    return role && m.status !== "Invited" ? [{ id: m.id, name: m.name, role }] : [];
  });
  STAFF.splice(0, STAFF.length, ...all);
  const active = new Set(getMembers().filter((m) => m.status === "Active").map((m) => m.id));
  WORKERS.splice(0, WORKERS.length, ...all.filter((s) => (s.role === "Claims executive" || s.role === "TPA coordinator") && active.has(s.id)));
}
syncStaff();
subscribeTeam(syncStaff);

export interface Persona {
  id: string;
  label: string;
  /** The staff member this persona acts as. */
  userId: string;
}

export const PERSONAS: Persona[] = [
  { id: "exec", label: "Claims executive", userId: "priya" },
  { id: "tpa", label: "TPA coordinator", userId: "arjun" },
  { id: "lead", label: "Team lead", userId: "rahul" },
  { id: "am", label: "Account manager", userId: "neha" },
];

/** Extra personas for the role switcher: an admin and a view-only observer (not in PERSONAS so existing UI is unchanged). */
export const EXTRA_PERSONAS: Persona[] = [
  { id: "admin", label: "Admin", userId: "ananya" },
  { id: "observer", label: "Auditor / Observer", userId: "vikram" },
];

export const clinicById = (id: string) => CLINICS.find((c) => c.id === id)!;
export const payerById = (id: string) => PAYERS.find((p) => p.id === id)!;
export const staffById = (id: string | null) => STAFF.find((s) => s.id === id) ?? null;
