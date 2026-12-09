import type { ReactElement } from "react";
import { createBrowserRouter } from "react-router";
import Layout from "./components/Layout";
import Placeholder from "./pages/Placeholder";
import Home from "./pages/Home";
import Claims from "./pages/Claims";
import QueuesRedirect from "./pages/QueuesRedirect";
import Clinics from "./pages/Clinics";
import Payers from "./pages/Payers";
import Reports from "./pages/Reports";
import Automations from "./pages/Automations";
import Fields from "./pages/Fields";
import Settings from "./pages/Settings";
import Pipeline from "./pages/Pipeline";
import Audit from "./pages/Audit";
import { NAV } from "./nav";

/**
 * Pages not yet rebuilt in the MA look get a padded wrapper. Rebuilt pages own their padding
 * (`px-10 sm:px-12 py-8 w-full space-y-7`, like MA) and should be registered WITHOUT `legacy()`.
 */
const legacy = (el: ReactElement) => <div className="px-10 sm:px-12 py-8 w-full">{el}</div>;

const BUILT: Record<string, ReactElement> = {
  "/": <Home />,
  "/claims": <Claims />,
  "/clinics": <Clinics />,
  "/payers": <Payers />,
  "/reports": <Reports />,
  "/automations": <Automations />,
  "/fields": <Fields />,
  "/pipeline": <Pipeline />,
  "/audit": <Audit />,
  "/settings": <Settings />,
};

export const router = createBrowserRouter([
  { path: "/queues", Component: QueuesRedirect },
  {
    path: "/",
    Component: Layout,
    children: [
      ...NAV.map((item) => ({
        index: item.path === "/",
        // /claims and /claims/:id are ONE route so the Claims page (filters, scroll) is not remounted when a drawer opens.
        path: item.path === "/" ? undefined : item.path === "/claims" ? "claims/:id?" : item.path.slice(1),
        element: BUILT[item.path] ?? <Placeholder item={item} />,
      })),
    ],
  },
]);
