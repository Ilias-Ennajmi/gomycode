package io.github.iliasennajmi.reader;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * The home-screen widget: three stories and how much is waiting in Later. It can't use the
 * site's sign-in, so it has a key of its own that can only read these few lines (made in
 * Settings, see WidgetConnectActivity and the website's lib/widget.ts). Refreshed every half
 * hour by Android and by its refresh button; without a connection it keeps what it last had.
 */
public class ReaderWidget extends AppWidgetProvider {
    private static final String ACTION_REFRESH = "io.github.iliasennajmi.reader.WIDGET_REFRESH";
    private static final String KEY_FILE = "widget-key";
    private static final String LAST_FILE = "widget-last";
    private static final int[] ROWS = {R.id.story1, R.id.story2, R.id.story3};
    private static final int[] TITLES = {R.id.title1, R.id.title2, R.id.title3};
    private static final int[] SOURCES = {R.id.source1, R.id.source2, R.id.source3};
    private static final int MAX_BYTES = 64 * 1024;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context.getApplicationContext(), goAsync());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_REFRESH.equals(intent.getAction())) {
            refresh(context.getApplicationContext(), goAsync());
            return;
        }
        super.onReceive(context, intent);
    }

    /** Asks for an update from outside the widget (after connecting it). */
    static void requestUpdate(Context context) {
        context.sendBroadcast(new Intent(context, ReaderWidget.class).setAction(ACTION_REFRESH));
    }

    static void saveKey(Context context, String key) throws IOException {
        write(context, KEY_FILE, key);
        write(context, LAST_FILE, "");
    }

    private static void refresh(Context context, PendingResult pending) {
        new Thread(() -> {
            try {
                String key = read(context, KEY_FILE);
                if (key.isEmpty()) {
                    draw(context, null, R.string.widgetConnect);
                    return;
                }
                String last = read(context, LAST_FILE);
                if (!last.isEmpty()) draw(context, last, 0);
                int[] status = new int[1];
                String fresh = download(context, key, status);
                if (fresh != null) {
                    write(context, LAST_FILE, fresh);
                    draw(context, fresh, 0);
                } else if (status[0] == HttpURLConnection.HTTP_UNAUTHORIZED) {
                    // The key was removed in Settings: what it showed goes too.
                    write(context, LAST_FILE, "");
                    draw(context, null, R.string.widgetConnect);
                } else if (last.isEmpty()) {
                    draw(context, null, R.string.widgetOffline);
                }
            } catch (IOException e) {
                draw(context, null, R.string.widgetOffline);
            } finally {
                if (pending != null) pending.finish();
            }
        }).start();
    }

    /** The website's answer, or null; the HTTP status goes in status[0]. */
    private static String download(Context context, String key, int[] status) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(context.getString(R.string.siteUrl) + "/api/widget");
            connection = (HttpURLConnection) url.openConnection();
            // A broadcast has about ten seconds in all.
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(4000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Authorization", "Bearer " + key);
            status[0] = connection.getResponseCode();
            if (status[0] != HttpURLConnection.HTTP_OK) return null;
            try (InputStream in = connection.getInputStream()) {
                String body = readAll(in);
                new JSONObject(body);
                return body;
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** Draws every copy of the widget: the stories, or one line saying why there are none. */
    private static void draw(Context context, String json, int message) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        views.setOnClickPendingIntent(R.id.header, open(context, 0, "/reader"));
        views.setOnClickPendingIntent(R.id.later, open(context, 1, "/reader?view=later"));
        views.setOnClickPendingIntent(
                R.id.refresh,
                PendingIntent.getBroadcast(
                        context,
                        2,
                        new Intent(context, ReaderWidget.class).setAction(ACTION_REFRESH),
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        JSONArray stories = null;
        int later = 0;
        try {
            if (json != null) {
                JSONObject data = new JSONObject(json);
                stories = data.getJSONArray("stories");
                later = data.optInt("later");
            }
        } catch (org.json.JSONException e) {
            message = R.string.widgetOffline;
        }
        int count = stories == null ? 0 : Math.min(stories.length(), ROWS.length);
        for (int i = 0; i < ROWS.length; i++) {
            JSONObject story = i < count ? stories.optJSONObject(i) : null;
            views.setViewVisibility(ROWS[i], story == null ? View.GONE : View.VISIBLE);
            if (story == null) continue;
            views.setTextViewText(TITLES[i], story.optString("title"));
            views.setTextViewText(SOURCES[i], story.optString("source"));
            views.setOnClickPendingIntent(
                    ROWS[i],
                    open(context, 10 + i, "/reader?article=" + Uri.encode(story.optString("id"))));
        }
        if (count == 0 && message == 0) message = R.string.widgetEmpty;
        views.setViewVisibility(R.id.message, count == 0 ? View.VISIBLE : View.GONE);
        if (message != 0) views.setTextViewText(R.id.message, context.getString(message));
        // Not connected yet: the line opens the setting that connects it.
        views.setOnClickPendingIntent(
                R.id.message,
                open(context, 3, message == R.string.widgetConnect ? "/reader?view=settings" : "/reader"));
        views.setViewVisibility(R.id.later, later > 0 ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.later, context.getString(R.string.widgetLater, later));

        AppWidgetManager.getInstance(context)
                .updateAppWidget(new ComponentName(context, ReaderWidget.class), views);
    }

    /** Opens a page of the site in the app. Each needs its own request code to stay apart. */
    private static PendingIntent open(Context context, int code, String path) {
        String join = path.contains("?") ? "&" : "?";
        Uri uri = Uri.parse(context.getString(R.string.siteUrl) + path + join + "source=android");
        Intent intent =
                new Intent(Intent.ACTION_VIEW, uri)
                        .setClassName(
                                context,
                                "com.google.androidbrowserhelper.trusted.LauncherActivity")
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(
                context,
                code,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // Kept out of Android's cloud backup: the key belongs to this phone only.
    private static void write(Context context, String name, String text) throws IOException {
        try (FileOutputStream out =
                new FileOutputStream(new File(context.getNoBackupFilesDir(), name))) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String read(Context context, String name) throws IOException {
        File file = new File(context.getNoBackupFilesDir(), name);
        if (!file.exists()) return "";
        try (InputStream in = new FileInputStream(file)) {
            return readAll(in);
        }
    }

    private static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int n;
        while ((n = in.read(buffer)) > 0) {
            out.write(buffer, 0, n);
            if (out.size() > MAX_BYTES) throw new IOException("Too long");
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
}
