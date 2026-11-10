package com.shad0wzi.budgetbloom;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONObject;

/** A second launcher entry, sharing the balance widget's display snapshot only. */
public class LedgerlySummaryWidget extends LedgerlyWidget {
    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent != null ? intent.getAction() : null;
        if (Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, LedgerlySummaryWidget.class));
            for (int id : ids) updateSummary(context, manager, id);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateSummary(context, manager, id);
    }

    static void updateSummary(Context context, AppWidgetManager manager, int id) {
        SharedPreferences prefs = context.getSharedPreferences("LedgerlyWidgetData", Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_monthly_summary);
        Date now = new Date();
        String todayKey = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now);
        String thisMonth = new SimpleDateFormat("yyyy-MM", Locale.US).format(now);
        String savedMonth = prefs.getString("safeToSpendMonth", "");
        String safeToSpend = prefs.getString("safeToSpend", "Open Ledgerly");
        String byDayJson = prefs.getString("safeToSpendByDay", "");
        if (!savedMonth.isEmpty() && !savedMonth.equals(thisMonth)) {
            safeToSpend = "Open Ledgerly";
        } else if (byDayJson != null && !byDayJson.isEmpty()) {
            try {
                JSONObject byDay = new JSONObject(byDayJson);
                String forToday = byDay.optString(todayKey, "");
                if (!forToday.isEmpty()) safeToSpend = forToday;
            } catch (Exception ignored) {
            }
        }
        views.setTextViewText(R.id.widget_month, prefs.getString("month", "This month"));
        views.setTextViewText(R.id.widget_spent_amount, prefs.getString("spent", "—"));
        views.setTextViewText(R.id.widget_income, prefs.getString("income", "—"));
        views.setTextViewText(R.id.widget_net, prefs.getString("net", "—"));
        views.setTextViewText(R.id.widget_budget_label, prefs.getString("budgetLabel", "Monthly budget"));
        views.setTextViewText(R.id.widget_budget_amounts, prefs.getString("budgetAmounts", "—"));
        views.setTextViewText(R.id.widget_safe_amount, safeToSpend);
        views.setProgressBar(R.id.widget_budget_progress, 100, prefs.getInt("budgetProgress", 0), false);
        views.setContentDescription(R.id.widget_budget_progress, prefs.getString("budgetPct", "No budget set"));
        views.setTextColor(R.id.widget_budget_amounts, context.getColor(prefs.getBoolean("overBudget", false) ? R.color.widget_alert_text : R.color.widget_text_title));
        views.setOnClickPendingIntent(R.id.widget_root, actionIntent(context, "home", 0));
        manager.updateAppWidget(id, views);
    }
}
