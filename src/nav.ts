import {
  LayoutDashboard,
  FileStack,
  Building2,
  Landmark,
  BarChart3,
  Zap,
  Settings,
  SlidersHorizontal,
  Users,
  FileText,
  GitBranch,
  ScrollText,
  Clock,
  Globe,
  Bell,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  /** Route path, unique per route. */
  path: string;
  label: string;
  icon: LucideIcon;
  /** One line from the product plan: what this page is for. Shown on the placeholder until it is built. */
  purpose: string;
  /** What the page will contain. */
  contents: string[];
}

/** A sidebar entry. Several entries may point at the same route (e.g. two tabs of /settings). */
export interface SidebarItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Route path (used for role gating and active state). */
  path: string;
  /** Optional query string appended to the link, e.g. "?tab=team". The entry is active only when it matches. */
  search?: string;
}
export interface SidebarSection {
  id: string;
  /** Uppercase accordion title, as in MA. */
  title: string;
  items: SidebarItem[];
}

export const SIDEBAR: SidebarSection[] = [
  {
    id: "workspace",
    title: "WORKSPACE",
    items: [
      { id: "home", label: "Home", icon: LayoutDashboard, path: "/" },
      { id: "claims", label: "Claims", icon: FileStack, path: "/claims" },
      { id: "clinics", label: "Clinics", icon: Building2, path: "/clinics" },
      { id: "payers", label: "Payers & TPAs", icon: Landmark, path: "/payers" },
    ],
  },
  {
    id: "revenue",
    title: "REVENUE & INSIGHTS",
    items: [{ id: "reports", label: "Reports", icon: BarChart3, path: "/reports" }],
  },
  {
    id: "customizations",
    title: "CUSTOMIZATIONS",
    items: [
      { id: "pipeline", label: "Claim Pipeline", icon: GitBranch, path: "/pipeline" },
      { id: "automations", label: "Automations", icon: Zap, path: "/automations" },
      { id: "fields", label: "Sections & Fields", icon: SlidersHorizontal, path: "/fields" },
    ],
  },
  {
    id: "settings",
    title: "SETTINGS",
    items: [
      { id: "team", label: "Team & roles", icon: Users, path: "/settings", search: "?tab=team" },
      { id: "sla", label: "SLAs", icon: Clock, path: "/settings", search: "?tab=sla" },
      { id: "templates", label: "Templates", icon: FileText, path: "/settings", search: "?tab=templates" },
      { id: "regions", label: "Regions", icon: Globe, path: "/settings", search: "?tab=regions" },
      { id: "notifications", label: "Notifications", icon: Bell, path: "/settings", search: "?tab=notifications" },
      { id: "audit", label: "Audit log", icon: ScrollText, path: "/audit" },
    ],
  },
];

/** One entry per route (used by routes.tsx and the placeholder). */
export const NAV: NavItem[] = [
  {
    path: "/",
    label: "Home",
    icon: LayoutDashboard,
    purpose: "Command center for the claims team and the team lead.",
    contents: [
      "My day: cases due today, SLA at risk, new intakes",
      "Money: submitted, awaiting, settled, rejected, with aging buckets",
      "Team lead view: workload per executive, SLA breaches, stuck cases",
      "Health: first-pass acceptance, rejection rate, average days to settle",
    ],
  },
  {
    path: "/claims",
    label: "Claims",
    icon: FileStack,
    purpose: "The claims pipeline: every case across clinics, with the claim drawer one click away.",
    contents: [
      "Pipeline stage bar with counts; work queues are filter chips",
      "Filter by clinic, payer/TPA, stage, ball in whose court, age",
      "Claim drawer: summary, documents, codes and bill, payer comms, timeline",
      "Manual actions: verify, pre-auth, build pack, submit, ask clinic, query, settle, appeal, close",
    ],
  },
  {
    path: "/clinics",
    label: "Clinics",
    icon: Building2,
    purpose: "One row per clinic we serve: onboarding, performance, health.",
    contents: [
      "Onboarding: payers enrolled, credentialing, bank",
      "Open cases, cases waiting on the clinic, rejection rate, days to settle",
      "Account notes and contract (fee model)",
    ],
  },
  {
    path: "/payers",
    label: "Payers & TPAs",
    icon: Landmark,
    purpose: "The team's playbook for each payer or TPA.",
    contents: [
      "How to submit: portal, email, courier, API, exchange",
      "Required documents checklist (drives the readiness score)",
      "Usual turnaround, contacts, common rejection reasons, team notes",
    ],
  },
  {
    path: "/reports",
    label: "Reports",
    icon: BarChart3,
    purpose: "How the operation is performing.",
    contents: [
      "First-pass acceptance, rejection reasons by payer and clinic",
      "Days to settle, aging, money recovered",
      "Executive productivity and SLA compliance",
    ],
  },
  {
    path: "/automations",
    label: "Automations",
    icon: Zap,
    purpose: "The roadmap made visible: which manual steps to automate next.",
    contents: [
      "Every manual action ranked by volume and time spent",
      "Integrations as cards: eligibility API, clearinghouse, NHCX, payer-call voice AI, remittance feed",
      "Manual to assisted to automated ladder per step",
    ],
  },
  {
    path: "/fields",
    label: "Sections & Fields",
    icon: SlidersHorizontal,
    purpose: "Customize the sections and fields shown in the claim drawer.",
    contents: ["Sections and their order", "Fields per section: type, required, options", "+ Add Field / + Add Section"],
  },
  {
    path: "/pipeline",
    label: "Claim Pipeline",
    icon: GitBranch,
    purpose: "Edit the stages claims move through and the fields each stage requires.",
    contents: ["Stages: rename, recolor, reorder, add, delete", "Required fields per stage"],
  },
  {
    path: "/audit",
    label: "Audit log",
    icon: ScrollText,
    purpose: "Who changed what, and when.",
    contents: ["Filter by module, action, person and date", "Export CSV"],
  },
  {
    path: "/settings",
    label: "Settings",
    icon: Settings,
    purpose: "Team, SLAs, templates.",
    contents: [
      "Team members and roles: claims executive, TPA coordinator, team lead, account manager",
      "SLA targets per queue",
      "Clinic-request templates and claim-pack templates",
    ],
  },
];
