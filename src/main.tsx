import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { router } from "./routes";
import "./styles.css";
import { startBridge } from "./lib/bridge";
import { fromClinic, intake, syncAll } from "./data/store";
import { initDataLayer } from "./data/init";

initDataLayer();

startBridge((m) => {
  if (m.kind === "claim.raise") intake(m.claim);
  else if (m.kind === "clinic.responded") fromClinic(m.externalId, "response", m);
  else if (m.kind === "clinic.message") fromClinic(m.externalId, "message", m);
  else if (m.kind === "hello") syncAll();
});

createRoot(document.getElementById("root")!).render(<RouterProvider router={router} />);
