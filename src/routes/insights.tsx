import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/insights")({
  head: () => ({ meta: [{ title: "Ledgerly · insights" }, { name: "description", content: "Ledgerly insights" }, { property: "og:title", content: "Ledgerly · insights" }, { property: "og:description", content: "Ledgerly insights" }] }),
  component: () => <div className="p-6 text-muted-foreground">Coming soon</div>,
});
