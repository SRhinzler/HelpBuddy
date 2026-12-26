package com.helpbuddy.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Icon;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.WindowManager;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.concurrent.atomic.AtomicReference;

public class ScreenCaptureService extends Service {
    private static final String TAG = "HelpBuddyCapture";
    private static final String CHANNEL_ID = "helpbuddy_screen_sharing";
    private static final int NOTIFICATION_ID = 4201;

    public static final String ACTION_START = "com.helpbuddy.app.action.START_CAPTURE";
    public static final String ACTION_STOP = "com.helpbuddy.app.action.STOP_CAPTURE";
    public static final String EXTRA_RESULT_CODE = "resultCode";
    public static final String EXTRA_RESULT_DATA = "resultData";

    private static final AtomicReference<String> latestFrame = new AtomicReference<>(null);
    private static volatile boolean running = false;

    private MediaProjection mediaProjection;
    private MediaProjection.Callback projectionCallback;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;
    private Handler captureHandler;
    private boolean cleanedUp = false;
    private long lastFrameAt = 0L;

    public static String takeLatestFrame() {
        return latestFrame.getAndSet(null);
    }

    public static void clearLatestFrame() {
        latestFrame.set(null);
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            cleanup("Screen sharing was stopped from the notification.");
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        startForegroundCompat();
        if (running) return START_NOT_STICKY;

        cleanedUp = false;
        int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
        Intent permissionData = intent.getParcelableExtra(EXTRA_RESULT_DATA);
        if (resultCode != Activity.RESULT_OK || permissionData == null) {
            cleanup("Android did not grant screen sharing.");
            stopSelf();
            return START_NOT_STICKY;
        }

        try {
            MediaProjectionManager manager =
                    (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            mediaProjection = manager.getMediaProjection(resultCode, permissionData);
            if (mediaProjection == null) throw new IllegalStateException("No screen capture permission.");

            projectionCallback = new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    cleanup("Screen sharing was stopped by Android.");
                    stopForeground(STOP_FOREGROUND_REMOVE);
                    stopSelf();
                }
            };
            mediaProjection.registerCallback(projectionCallback, new Handler(Looper.getMainLooper()));

            running = true;
            latestFrame.set(null);
            startCapture();
        } catch (Throwable error) {
            Log.e(TAG, "Could not start screen capture", error);
            cleanup("Android could not start screen sharing.");
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void startCapture() {
        WindowManager windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        int screenWidth;
        int screenHeight;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Rect bounds = windowManager.getMaximumWindowMetrics().getBounds();
            screenWidth = bounds.width();
            screenHeight = bounds.height();
        } else {
            DisplayMetrics real = new DisplayMetrics();
            windowManager.getDefaultDisplay().getRealMetrics(real);
            screenWidth = real.widthPixels;
            screenHeight = real.heightPixels;
        }

        if (screenWidth <= 0 || screenHeight <= 0) {
            DisplayMetrics fallback = getResources().getDisplayMetrics();
            screenWidth = fallback.widthPixels;
            screenHeight = fallback.heightPixels;
        }

        int densityDpi = Math.max(120, getResources().getDisplayMetrics().densityDpi);

        imageReader = ImageReader.newInstance(screenWidth, screenHeight, PixelFormat.RGBA_8888, 2);
        captureThread = new HandlerThread("HelpBuddyScreenCapture");
        captureThread.start();
        captureHandler = new Handler(captureThread.getLooper());
        imageReader.setOnImageAvailableListener(this::onImageAvailable, captureHandler);

        virtualDisplay = mediaProjection.createVirtualDisplay(
                "HelpBuddyScreen",
                screenWidth,
                screenHeight,
                densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                imageReader.getSurface(),
                null,
                captureHandler);
    }

    private void onImageAvailable(ImageReader reader) {
        if (cleanedUp) return;
        Image image = null;
        try {
            image = reader.acquireLatestImage();
        } catch (Exception error) {
            return;
        }
        if (image == null) return;

        long now = SystemClock.elapsedRealtime();
        if (now - lastFrameAt < 95L) {
            image.close();
            return;
        }
        lastFrameAt = now;

        Bitmap padded = null;
        Bitmap cropped = null;
        Bitmap scaled = null;
        try {
            Image.Plane plane = image.getPlanes()[0];
            ByteBuffer buffer = plane.getBuffer();
            int pixelStride = plane.getPixelStride();
            int rowStride = plane.getRowStride();
            int width = image.getWidth();
            int height = image.getHeight();
            int paddedWidth = width + (rowStride - pixelStride * width) / pixelStride;

            padded = Bitmap.createBitmap(paddedWidth, height, Bitmap.Config.ARGB_8888);
            padded.copyPixelsFromBuffer(buffer);
            cropped = paddedWidth == width ? padded : Bitmap.createBitmap(padded, 0, 0, width, height);

            int maxEdge = 1280;
            float scale = Math.min(1f, maxEdge / (float) Math.max(width, height));
            if (scale < 0.999f) {
                int targetWidth = Math.max(2, Math.round(width * scale));
                int targetHeight = Math.max(2, Math.round(height * scale));
                scaled = Bitmap.createScaledBitmap(cropped, targetWidth, targetHeight, true);
            } else {
                scaled = cropped;
            }

            ByteArrayOutputStream output = new ByteArrayOutputStream(65536);
            scaled.compress(Bitmap.CompressFormat.JPEG, 58, output);
            latestFrame.set(Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP));
        } catch (Throwable error) {
            Log.w(TAG, "Skipping a frame", error);
        } finally {
            if (scaled != null && scaled != cropped && scaled != padded) scaled.recycle();
            if (cropped != null && cropped != padded) cropped.recycle();
            if (padded != null) padded.recycle();
            image.close();
        }
    }

    private void cleanup(String reasonForWebView) {
        if (cleanedUp) return;
        cleanedUp = true;
        running = false;
        latestFrame.set(null);

        if (imageReader != null) {
            try {
                imageReader.setOnImageAvailableListener(null, null);
            } catch (Exception ignored) {
                // The reader may already be closed.
            }
            try {
                imageReader.close();
            } catch (Exception ignored) {
                // Nothing else to release.
            }
            imageReader = null;
        }

        if (virtualDisplay != null) {
            try {
                virtualDisplay.release();
            } catch (Exception ignored) {
                // The display may already be released.
            }
            virtualDisplay = null;
        }

        MediaProjection projection = mediaProjection;
        MediaProjection.Callback callback = projectionCallback;
        mediaProjection = null;
        projectionCallback = null;
        if (projection != null) {
            try {
                if (callback != null) projection.unregisterCallback(callback);
            } catch (Exception ignored) {
                // The callback may already be gone.
            }
            try {
                projection.stop();
            } catch (Exception ignored) {
                // The projection may already be stopped.
            }
        }

        if (captureThread != null) {
            captureThread.quitSafely();
            captureThread = null;
            captureHandler = null;
        }

        if (reasonForWebView != null) {
            MainActivity.notifyCaptureStopped(reasonForWebView);
        }
    }

    @Override
    public void onDestroy() {
        cleanup(null);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startForegroundCompat() {
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void createNotificationChannel() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_LOW);
        channel.setDescription(getString(R.string.notification_channel_description));
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
                this,
                1,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        PendingIntent stopPending = PendingIntent.getService(
                this,
                2,
                new Intent(this, ScreenCaptureService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Action stopAction = new Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_stat_buddy),
                getString(R.string.stop_sharing),
                stopPending).build();

        return new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_buddy)
                .setContentTitle(getString(R.string.sharing_notification_title))
                .setContentText(getString(R.string.sharing_notification_text))
                .setContentIntent(openPending)
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_SERVICE)
                .addAction(stopAction)
                .build();
    }
}
