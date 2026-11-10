import { registerPlugin, Capacitor } from "@capacitor/core";

export interface WidgetData {
  spent: string;
  cash: string;
  account: string;
  budgetPct: string;
  month: string;
  total: string;
  income: string;
  net: string;
  budgetProgress: number;
  budgetAmounts: string;
  budgetLabel: string;
  safeToSpend: string;
  safeToSpendByDay?: Record<string, string> | undefined;
  safeToSpendMonth?: string | undefined;
  lowBalanceText: string;
  cashNegative: boolean;
  accountNegative: boolean;
  overBudget: boolean;
}

interface WidgetBridgePluginType {
  updateWidget(data: WidgetData): Promise<{ success: boolean }>;
  getLaunchIntent(): Promise<{ action?: string | null }>;
  clearLaunchIntent(): Promise<void>;
}

export const WidgetBridge = registerPlugin<WidgetBridgePluginType>("WidgetBridge");

/**
 * Pushes updated financial totals to Android SharedPreferences & refreshes the Home Screen Widget.
 */
export async function syncNativeWidget(data: WidgetData) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await WidgetBridge.updateWidget(data);
  } catch (e) {
    console.warn("Widget sync error:", e);
  }
}

/**
 * Checks if the app was opened via the Home Screen Widget or App Icon shortcut.
 */
export async function checkLaunchIntent(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await WidgetBridge.getLaunchIntent();
    if (res?.action) {
      await WidgetBridge.clearLaunchIntent();
      return res.action;
    }
  } catch (e) {
    console.warn("Launch intent check error:", e);
  }
  return null;
}
