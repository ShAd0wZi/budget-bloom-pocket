package com.shad0wzi.budgetbloom;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        handleIntent(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(Intent intent) {
        if (intent != null && intent.getData() != null) {
            Uri data = intent.getData();
            if ("ledgerly".equalsIgnoreCase(data.getScheme())) {
                String path = data.getPath();
                if (path != null) {
                    if (path.contains("expense")) WidgetBridgePlugin.pendingAction = "expense";
                    else if (path.contains("transfer")) WidgetBridgePlugin.pendingAction = "transfer";
                    else if (path.contains("profile")) WidgetBridgePlugin.pendingAction = "profiles";
                }
            }
        }
    }
}
