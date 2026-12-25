package io.github.iliasennajmi.reader;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

import java.io.IOException;

/**
 * Settings → App → Home-screen widget opens reader-widget://connect?key=…, addressed to this
 * app by name. Stores the key, offers to place the widget when there is none, and closes.
 */
public class WidgetConnectActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri uri = getIntent().getData();
        String key = uri == null || uri.isOpaque() ? null : uri.getQueryParameter("key");
        // Exactly what the website makes: nothing else is ever stored or sent.
        if (key != null && key.matches("rw_[A-Za-z0-9_-]{43}")) {
            try {
                ReaderWidget.saveKey(this, key);
                place();
                ReaderWidget.requestUpdate(this);
                Toast.makeText(this, R.string.widgetConnected, Toast.LENGTH_LONG).show();
            } catch (IOException e) {
                Toast.makeText(this, R.string.widgetOffline, Toast.LENGTH_LONG).show();
            }
        }
        finish();
    }

    private void place() {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        ComponentName widget = new ComponentName(this, ReaderWidget.class);
        if (manager.getAppWidgetIds(widget).length == 0 && manager.isRequestPinAppWidgetSupported()) {
            manager.requestPinAppWidget(widget, null, null);
        }
    }
}
