package com.shad0wzi.budgetbloom;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    private static final String PREFS_NAME = "LedgerlyWidgetData";
    public static String pendingAction = null;

    @PluginMethod
    public void updateWidget(PluginCall call) {
        String spent = call.getString("spent", "$0.00");
        String cash = call.getString("cash", "Cash $0.00");
        String account = call.getString("account", "Account $0.00");
        String budgetPct = call.getString("budgetPct", "Budget 0%");
        JSObject safeByDay = call.getObject("safeToSpendByDay");

        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit()
            .putString("spent", spent)
            .putString("cash", cash)
            .putString("account", account)
            .putString("budgetPct", budgetPct)
            .putString("month", call.getString("month", "This month"))
            .putString("total", call.getString("total", "—"))
            .putString("income", call.getString("income", "—"))
            .putString("net", call.getString("net", "—"))
            .putString("budgetAmounts", call.getString("budgetAmounts", "—"))
            .putString("budgetLabel", call.getString("budgetLabel", "Monthly budget"))
            .putString("safeToSpend", call.getString("safeToSpend", "No budget set"))
            .putString("safeToSpendMonth", call.getString("safeToSpendMonth", ""))
            .putString("lowBalanceText", call.getString("lowBalanceText", ""))
            .putInt("budgetProgress", call.getInt("budgetProgress", 0))
            .putBoolean("cashNegative", call.getBoolean("cashNegative", false))
            .putBoolean("accountNegative", call.getBoolean("accountNegative", false))
            .putBoolean("overBudget", call.getBoolean("overBudget", false));
        if (safeByDay != null) {
            editor.putString("safeToSpendByDay", safeByDay.toString());
        } else {
            editor.remove("safeToSpendByDay");
        }
        editor.apply();

        LedgerlyWidget.updateAllWidgets(context);

        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getLaunchIntent(PluginCall call) {
        String action = pendingAction;
        if (action == null && getActivity() != null) {
            Intent intent = getActivity().getIntent();
            if (intent != null && intent.getData() != null) {
                Uri data = intent.getData();
                if ("ledgerly".equalsIgnoreCase(data.getScheme())) {
                    String path = data.getPath(); // e.g. /action/expense or /expense
                    if (path != null) {
                        if (path.contains("expense")) action = "expense";
                        else if (path.contains("transfer")) action = "transfer";
                        else if (path.contains("profile")) action = "profiles";
                    }
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("action", action);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearLaunchIntent(PluginCall call) {
        pendingAction = null;
        if (getActivity() != null && getActivity().getIntent() != null) {
            getActivity().getIntent().setData(null);
        }
        call.resolve();
    }
}
