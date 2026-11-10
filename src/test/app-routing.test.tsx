import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches every app page instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    for (const url of [
      "/",
      "/expenses",
      "/expenses?cat=food",
      "/insights",
      "/savings",
      "/commitments",
      "/settings",
    ]) {
      const parsed = new URL(url, "http://localhost");
      const search = Object.fromEntries(parsed.searchParams);
      const matches = router.matchRoutes(parsed.pathname, search);
      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    }
  });
});
