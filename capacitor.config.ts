import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.shad0wzi.budgetbloom",
  appName: "Ledgerly",
  webDir: ".output/public",
  server: {
    androidScheme: "https",
  },
};

export default config;
