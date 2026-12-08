import {
  LayoutDashboard,
  ListChecks,
  FileStack,
  Building2,
  Landmark,
  BarChart3,
  Zap,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** One line from the product plan: what this page is for. Shown on the placeholder until it is built. */
  purpose: string;
  /** What the page will contain. */
  contents: string[];
}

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
    path: "/queues",
    label: "My queues",
    icon: ListChecks,
    purpose: "Work lists named by the action to take, each with an SLA timer.",
    contents: [
      "New cases to check · To verify · Pre-auth to request · Ready to submit",
      "Waiting on clinic · Follow-up due · Payer queries",
      "Rejected / denied · Settlement to log · Patient balance",
      "Bulk assign, saved views, group by reason",
    ],
  },
  {
    path: "/claims",
    label: "All claims",
    icon: FileStack,
    purpose: "Every claim case across clinics, with the claim workbench one click away.",
    contents: [
      "Filter by clinic, payer/TPA, stage, ball in whose court, age",
      "Claim workbench: summary, documents, codes and bill, payer comms, timeline",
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
      "Manual → assisted → automated ladder per step",
    ],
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
