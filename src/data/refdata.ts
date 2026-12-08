import type { Clinic, Payer, Staff } from "./types";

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

export const STAFF: Staff[] = [
  { id: "priya", name: "Priya Nair", role: "Claims executive" },
  { id: "sana", name: "Sana Qureshi", role: "Claims executive" },
  { id: "arjun", name: "Arjun Mehta", role: "TPA coordinator" },
  { id: "rahul", name: "Rahul Verma", role: "Team lead" },
  { id: "neha", name: "Neha Kapoor", role: "Account manager" },
];

/** People who can be assigned cases. */
export const WORKERS = STAFF.filter((s) => s.role === "Claims executive" || s.role === "TPA coordinator");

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

export const clinicById = (id: string) => CLINICS.find((c) => c.id === id)!;
export const payerById = (id: string) => PAYERS.find((p) => p.id === id)!;
export const staffById = (id: string | null) => STAFF.find((s) => s.id === id) ?? null;
