import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "Ledgerly · settings" }, { name: "description", content: "Ledgerly settings" }, { property: "og:title", content: "Ledgerly · settings" }, { property: "og:description", content: "Ledgerly settings" }] }),
  component: () => <div className="p-6 text-muted-foreground">Coming soon</div>,
});
