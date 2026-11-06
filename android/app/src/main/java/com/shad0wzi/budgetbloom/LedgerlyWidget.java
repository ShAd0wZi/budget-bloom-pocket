package com.shad0wzi.budgetbloom;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

public class LedgerlyWidget extends AppWidgetProvider {

    private static final String PREFS_NAME = "LedgerlyWidgetData";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String spent = prefs.getString("spent", "$0.00");
        String cash = prefs.getString("cash", "Cash $0.00");
        String account = prefs.getString("account", "Account $0.00");
        String budgetPct = prefs.getString("budgetPct", "Budget 0%");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_ledgerly);
        views.setTextViewText(R.id.widget_spent_amount, spent);
        // Labels and original icons live in the layout; values stay uncluttered.
        views.setTextViewText(R.id.widget_cash_text, cash.replaceFirst("^Cash\\s+", ""));
        views.setTextViewText(R.id.widget_account_text, account.replaceFirst("^Account\\s+", ""));
        views.setTextViewText(R.id.widget_budget_badge, budgetPct);

        // Tap on widget body -> Open app
        Intent openAppIntent = new Intent(context, MainActivity.class);
        openAppIntent.setAction(Intent.ACTION_VIEW);
        openAppIntent.setData(Uri.parse("ledgerly://action/home"));
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openAppPending = PendingIntent.getActivity(
                context, 0, openAppIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, openAppPending);

        // Tap on + Expense -> Open Add Expense drawer
        Intent expenseIntent = new Intent(context, MainActivity.class);
        expenseIntent.setAction(Intent.ACTION_VIEW);
        expenseIntent.setData(Uri.parse("ledgerly://action/expense"));
        expenseIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent expensePending = PendingIntent.getActivity(
                context, 1, expenseIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_expense, expensePending);

        // Tap on Move Money -> Open Move Money drawer
        Intent transferIntent = new Intent(context, MainActivity.class);
        transferIntent.setAction(Intent.ACTION_VIEW);
        transferIntent.setData(Uri.parse("ledgerly://action/transfer"));
        transferIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent transferPending = PendingIntent.getActivity(
                context, 2, transferIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_transfer, transferPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName widget = new ComponentName(context, LedgerlyWidget.class);
        int[] ids = manager.getAppWidgetIds(widget);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateAppWidget(context, manager, id);
            }
        }
    }
}
