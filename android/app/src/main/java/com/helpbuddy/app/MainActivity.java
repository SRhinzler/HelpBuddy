package com.helpbuddy.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final String TAG = "HelpBuddy";
    private static final String APP_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final int REQUEST_CAPTURE = 4201;
    private static final String PREFS = "helpbuddy";
    private static final String PREF_DEVICE_ID = "device_id";

    private static volatile MainActivity instance;

    private WebView webView;
    private boolean awaitingCapture = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        instance = this;

        getWindow().setStatusBarColor(Color.parseColor("#0A6A62"));
        getWindow().setNavigationBarColor(Color.parseColor("#0A6A62"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F2F7F6"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " HelpBuddy/1.0");

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse local = assetLoader.shouldInterceptRequest(request.getUrl());
                return local != null ? local : super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("appassets.androidplatform.net".equals(uri.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // No app can open this link.
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG + "Web", message.message() + " @" + message.lineNumber());
                return true;
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        setContentView(webView);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(APP_URL);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onDestroy() {
        if (instance == this) instance = null;
        try {
            stopService(new Intent(this, ScreenCaptureService.class));
        } catch (Exception ignored) {
            // The capture service may not be running.
        }
        ScreenCaptureService.clearLatestFrame();
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_CAPTURE || !awaitingCapture) return;
        awaitingCapture = false;

        if (resultCode == RESULT_OK && data != null) {
            try {
                Intent service = new Intent(this, ScreenCaptureService.class);
                service.setAction(ScreenCaptureService.ACTION_START);
                service.putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, resultCode);
                service.putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, data);
                startForegroundService(service);
                resolveCapture(true, "");
            } catch (Exception error) {
                Log.e(TAG, "Could not start screen capture service", error);
                resolveCapture(false, "Android could not start screen sharing.");
            }
        } else {
            resolveCapture(false, "Screen sharing permission was denied.");
        }
    }

    private void resolveCapture(final boolean ok, final String message) {
        final WebView target = webView;
        if (target == null) return;
        runOnUiThread(() -> {
            if (webView == null) return;
            String script = "window.__hbAndroidCaptureResult && window.__hbAndroidCaptureResult("
                    + (ok ? "true" : "false") + "," + JSONObject.quote(message == null ? "" : message) + ")";
            webView.evaluateJavascript(script, null);
        });
    }

    static void notifyCaptureStopped(final String message) {
        final MainActivity activity = instance;
        if (activity == null) return;
        activity.runOnUiThread(() -> {
            if (activity.webView == null) return;
            String script = "window.__hbAndroidCaptureStopped && window.__hbAndroidCaptureStopped("
                    + JSONObject.quote(message == null ? "Screen sharing stopped." : message) + ")";
            activity.webView.evaluateJavascript(script, null);
        });
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private void setFullscreenInternal(final boolean on) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller == null) return;
            if (on) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            } else {
                controller.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            }
        } else {
            View decor = getWindow().getDecorView();
            if (on) {
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                | View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
            } else {
                decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
            }
        }
    }

    private void setKeepScreenOnInternal(boolean on) {
        if (on) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    private class AndroidBridge {
        @JavascriptInterface
        public void startScreenCapture() {
            runOnUiThread(() -> {
                if (awaitingCapture) return;
                try {
                    MediaProjectionManager manager =
                            (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
                    awaitingCapture = true;
                    startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CAPTURE);
                } catch (Exception error) {
                    awaitingCapture = false;
                    Log.e(TAG, "Screen capture prompt failed", error);
                    resolveCapture(false, "Screen sharing is not available on this device.");
                }
            });
        }

        @JavascriptInterface
        public void stopScreenCapture() {
            runOnUiThread(() -> {
                try {
                    stopService(new Intent(MainActivity.this, ScreenCaptureService.class));
                } catch (Exception ignored) {
                    // The service may not be running.
                }
                ScreenCaptureService.clearLatestFrame();
                setKeepScreenOnInternal(false);
            });
        }

        @JavascriptInterface
        public String getFrame() {
            return ScreenCaptureService.takeLatestFrame();
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean on) {
            runOnUiThread(() -> setKeepScreenOnInternal(on));
        }

        @JavascriptInterface
        public String getDeviceId() {
            return prefs().getString(PREF_DEVICE_ID, "");
        }

        @JavascriptInterface
        public void storeDeviceId(final String id) {
            if (id == null || !id.matches("\\d{9}")) return;
            prefs().edit().putString(PREF_DEVICE_ID, id).apply();
        }

        @JavascriptInterface
        public String getDeviceName() {
            String manufacturer = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.trim();
            String model = Build.MODEL == null ? "" : Build.MODEL.trim();
            if (model.isEmpty()) return "Android device";
            if (!manufacturer.isEmpty() && !model.toLowerCase().startsWith(manufacturer.toLowerCase())) {
                return (manufacturer + " " + model).trim();
            }
            return model;
        }

        @JavascriptInterface
        public void setFullscreen(final boolean on) {
            runOnUiThread(() -> setFullscreenInternal(on));
        }

        @JavascriptInterface
        public boolean isAccessibilityEnabled() {
            return BuddyAccessibilityService.isReady();
        }

        @JavascriptInterface
        public void openAccessibilitySettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception error) {
                    Log.e(TAG, "Could not open Accessibility settings", error);
                }
            });
        }

        @JavascriptInterface
        public void injectTap(final float x, final float y) {
            BuddyAccessibilityService service = BuddyAccessibilityService.instance;
            if (service != null) service.tap(x, y);
        }

        @JavascriptInterface
        public void injectSwipe(final float x1, final float y1, final float x2, final float y2, final int durationMs) {
            BuddyAccessibilityService service = BuddyAccessibilityService.instance;
            if (service != null) service.swipe(x1, y1, x2, y2, durationMs);
        }
    }
}
