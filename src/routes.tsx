import type { ReactElement } from "react";
import { createBrowserRouter } from "react-router";
import Layout from "./components/Layout";
import Placeholder from "./pages/Placeholder";
import Home from "./pages/Home";
import Queues from "./pages/Queues";
import AllClaims from "./pages/AllClaims";
import Workbench from "./pages/Workbench";
import Clinics from "./pages/Clinics";
import Payers from "./pages/Payers";
import Reports from "./pages/Reports";
import Automations from "./pages/Automations";
import Settings from "./pages/Settings";
import { NAV } from "./nav";

const BUILT: Record<string, ReactElement> = {
  "/": <Home />,
  "/queues": <Queues />,
  "/claims": <AllClaims />,
  "/clinics": <Clinics />,
  "/payers": <Payers />,
  "/reports": <Reports />,
  "/automations": <Automations />,
  "/settings": <Settings />,
};

export const router = createBrowserRouter([
  {
    path: "/",
    Component: Layout,
    children: [
      ...NAV.map((item) => ({
        index: item.path === "/",
        path: item.path === "/" ? undefined : item.path.slice(1),
        element: BUILT[item.path] ?? <Placeholder item={item} />,
      })),
      { path: "claims/:id", element: <Workbench /> },
    ],
  },
]);
