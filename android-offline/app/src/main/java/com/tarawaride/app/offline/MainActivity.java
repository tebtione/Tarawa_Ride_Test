package com.tarawaride.app.offline;

import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.ViewCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        View content = findViewById(android.R.id.content);
        int initialPaddingLeft = content.getPaddingLeft();
        int initialPaddingTop = content.getPaddingTop();
        int initialPaddingRight = content.getPaddingRight();
        int initialPaddingBottom = content.getPaddingBottom();
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            Insets safeInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            view.setPadding(
                initialPaddingLeft + safeInsets.left,
                initialPaddingTop + safeInsets.top,
                initialPaddingRight + safeInsets.right,
                initialPaddingBottom + safeInsets.bottom
            );
            return windowInsets.inset(
                safeInsets.left,
                safeInsets.top,
                safeInsets.right,
                safeInsets.bottom
            );
        });
        ViewCompat.requestApplyInsets(content);
    }
}
