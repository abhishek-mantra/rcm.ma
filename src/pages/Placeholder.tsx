import type { NavItem } from "../nav";

/** Stands in for a page until it is built. Shows what the page is for, straight from the product plan. */
export default function Placeholder({ item }: { item: NavItem }) {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">{item.label}</h1>
      <p className="mt-1 text-[var(--muted-foreground)]">{item.purpose}</p>
      <div className="mt-6 rounded-xl border border-dashed border-[var(--border)] bg-white p-5">
        <div className="text-xs font-medium uppercase tracking-wide text-[var(--muted-foreground)]">
          Will contain
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {item.contents.map((c) => (
            <li key={c} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--primary)]" />
              {c}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
