import { Navigate, useSearchParams } from "react-router";

/** /queues?q=<key>&who=<id> became /claims?view=<key>&who=<id>. Queues are filter chips on the Claims page now. */
export default function QueuesRedirect() {
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  const q = next.get("q");
  next.delete("q");
  if (q) next.set("view", q);
  const qs = next.toString();
  return <Navigate to={`/claims${qs ? `?${qs}` : ""}`} replace />;
}
