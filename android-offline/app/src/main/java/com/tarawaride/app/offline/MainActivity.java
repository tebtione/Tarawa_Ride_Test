package com.tarawaride.app.offline;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.ViewCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private int statusInsetTop;
    private int navigationInsetBottom;
    private int injectionAttempts;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            int insetTop = windowInsets.getInsets(
                WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout()
            ).top;
            int insetBottom = windowInsets.getInsets(
                WindowInsetsCompat.Type.navigationBars() | WindowInsetsCompat.Type.displayCutout()
            ).bottom;
            if (insetTop != statusInsetTop || insetBottom != navigationInsetBottom) {
                statusInsetTop = insetTop;
                navigationInsetBottom = insetBottom;
                injectionAttempts = 0;
            }
            applyStatusInsetToWebView();
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(content);
    }

    private void applyStatusInsetToWebView() {
        Bridge bridge = getBridge();
        WebView webView = bridge == null ? null : bridge.getWebView();
        if (webView == null) return;

        float density = getResources().getDisplayMetrics().density;
        int cssInsetTop = Math.round(Math.max(0, statusInsetTop) / (density > 0 ? density : 1f));
        int cssInsetBottom = Math.round(Math.max(0, navigationInsetBottom) / (density > 0 ? density : 1f));
        String script = "(function(){if(!document.documentElement||!document.getElementById('root'))return false;" +
            "document.documentElement.style.setProperty('--android-status-inset-top','" +
            cssInsetTop + "px');document.documentElement.style.setProperty('--android-safe-area-inset-bottom','" +
            cssInsetBottom + "px');return true;})()";
        webView.evaluateJavascript(script, result -> {
            if ("false".equals(result) && injectionAttempts++ < 20) {
                mainHandler.postDelayed(this::applyStatusInsetToWebView, 100);
            }
        });
    }
}
