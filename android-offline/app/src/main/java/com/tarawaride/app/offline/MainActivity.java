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
    private int injectionAttempts;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            int inset = windowInsets.getInsets(
                WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.displayCutout()
            ).top;
            if (inset != statusInsetTop) {
                statusInsetTop = inset;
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

        String script = "(function(){if(document.readyState==='loading')return false;" +
            "document.documentElement.style.setProperty('--android-status-inset-top','" +
            Math.max(0, statusInsetTop) + "px');return true;})()";
        webView.evaluateJavascript(script, result -> {
            if ("false".equals(result) && injectionAttempts++ < 20) {
                mainHandler.postDelayed(this::applyStatusInsetToWebView, 100);
            }
        });
    }
}
