import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/commitments")({
  head: () => ({ meta: [{ title: "Ledgerly · commitments" }, { name: "description", content: "Ledgerly commitments" }, { property: "og:title", content: "Ledgerly · commitments" }, { property: "og:description", content: "Ledgerly commitments" }] }),
  component: () => <div className="p-6 text-muted-foreground">Coming soon</div>,
});
