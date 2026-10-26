import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/expenses")({
  head: () => ({ meta: [{ title: "Ledgerly · expenses" }, { name: "description", content: "Ledgerly expenses" }, { property: "og:title", content: "Ledgerly · expenses" }, { property: "og:description", content: "Ledgerly expenses" }] }),
  component: () => <div className="p-6 text-muted-foreground">Coming soon</div>,
});
