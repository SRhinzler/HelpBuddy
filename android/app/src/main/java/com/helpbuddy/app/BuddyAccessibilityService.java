package com.helpbuddy.app;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Intent;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;

public class BuddyAccessibilityService extends AccessibilityService {
    public static volatile BuddyAccessibilityService instance;

    private Handler mainHandler;

    public static boolean isReady() {
        return instance != null;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        mainHandler = new Handler(Looper.getMainLooper());
        instance = this;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // HelpBuddy only uses this service to inject remote touch gestures.
    }

    @Override
    public void onInterrupt() {
        // No continuous feedback to interrupt.
    }

    @Override
    public boolean onUnbind(Intent intent) {
        if (instance == this) instance = null;
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        super.onDestroy();
    }

    public void tap(final float normalizedX, final float normalizedY) {
        final Handler handler = mainHandler;
        if (handler == null) return;
        handler.post(() -> {
            float x = toPixels(normalizedX, true);
            float y = toPixels(normalizedY, false);
            Path path = new Path();
            path.moveTo(x, y);
            GestureDescription.StrokeDescription stroke =
                    new GestureDescription.StrokeDescription(path, 0L, 65L);
            dispatchGesture(new GestureDescription.Builder().addStroke(stroke).build(), null, null);
        });
    }

    public void swipe(
            final float x1,
            final float y1,
            final float x2,
            final float y2,
            final int durationMs) {
        final Handler handler = mainHandler;
        if (handler == null) return;
        handler.post(() -> {
            Path path = new Path();
            path.moveTo(toPixels(x1, true), toPixels(y1, false));
            path.lineTo(toPixels(x2, true), toPixels(y2, false));
            int duration = Math.max(60, Math.min(1500, durationMs));
            GestureDescription.StrokeDescription stroke =
                    new GestureDescription.StrokeDescription(path, 0L, duration);
            dispatchGesture(new GestureDescription.Builder().addStroke(stroke).build(), null, null);
        });
    }

    private float toPixels(float normalized, boolean horizontal) {
        float value = Float.isFinite(normalized) ? normalized : 0f;
        value = Math.max(0f, Math.min(1f, value));

        int size = 0;
        WindowManager windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        if (windowManager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Rect bounds = windowManager.getMaximumWindowMetrics().getBounds();
                size = horizontal ? bounds.width() : bounds.height();
            } else {
                DisplayMetrics real = new DisplayMetrics();
                windowManager.getDefaultDisplay().getRealMetrics(real);
                size = horizontal ? real.widthPixels : real.heightPixels;
            }
        }
        if (size <= 0) {
            DisplayMetrics metrics = getResources().getDisplayMetrics();
            size = horizontal ? metrics.widthPixels : metrics.heightPixels;
        }
        return Math.min(size - 1, Math.max(0, value * size));
    }
}
