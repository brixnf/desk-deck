package app.deskdeck.panel;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.view.Gravity;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String PANEL = "http://127.0.0.1:3000/";
    private static final int CONNECTION_CHECK_INTERVAL = 2500;
    private static final int CONNECTION_TIMEOUT = 950;
    private WebView web;
    private LinearLayout offline;
    private String panel = PANEL;
    private final Handler connectionHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService connectionWorker = Executors.newSingleThreadExecutor();
    private final Runnable connectionCheck = this::checkUsbFallback;
    private boolean resumed;
    private boolean checkingConnection;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout screen = new FrameLayout(this);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        screen.addView(web, new FrameLayout.LayoutParams(-1, -1));

        offline = new LinearLayout(this);
        offline.setOrientation(LinearLayout.VERTICAL);
        offline.setGravity(Gravity.CENTER);
        offline.setPadding(dp(20), dp(12), dp(20), dp(12));
        offline.setBackgroundColor(Color.rgb(9, 9, 11));
        ImageView logo = new ImageView(this);
        logo.setImageResource(getApplicationInfo().icon);
        offline.addView(logo, new LinearLayout.LayoutParams(dp(48), dp(48)));
        TextView title = new TextView(this);
        title.setText("DeskDeck desconectado");
        title.setTextColor(Color.rgb(250, 250, 250));
        title.setTypeface(null, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setTextSize(19);
        offline.addView(title);
        TextView message = new TextView(this);
        message.setGravity(Gravity.CENTER);
        message.setText("Deixe o Desk Deck aberto no PC. Para conectar pelo Wi-Fi, escaneie o QR code do editor com a câmera do celular.");
        message.setTextColor(Color.rgb(181, 190, 203));
        message.setTextSize(14);
        offline.addView(message);
        Button retry = new Button(this);
        retry.setText("Tentar novamente");
        retry.setAllCaps(false);
        retry.setTextColor(Color.rgb(33, 22, 5));
        retry.setMinimumHeight(dp(44));
        GradientDrawable buttonBackground = new GradientDrawable();
        buttonBackground.setColor(Color.rgb(251, 191, 36));
        buttonBackground.setCornerRadius(dp(10));
        retry.setBackground(buttonBackground);
        retry.setPadding(dp(14), 0, dp(14), 0);
        retry.setOnClickListener(view -> loadPanel());
        LinearLayout.LayoutParams retryLayout = new LinearLayout.LayoutParams(-2, -2);
        retryLayout.topMargin = dp(10);
        offline.addView(retry, retryLayout);
        Button usb = new Button(this);
        usb.setText("Usar USB");
        usb.setAllCaps(false);
        usb.setOnClickListener(view -> selectPanel(PANEL));
        offline.addView(usb, new LinearLayout.LayoutParams(-2, -2));
        screen.addView(offline, new FrameLayout.LayoutParams(-1, -1));
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                Uri active = Uri.parse(panel);
                return !"http".equals(target.getScheme()) || !active.getHost().equals(target.getHost())
                    || target.getPort() != active.getPort();
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    web.setVisibility(View.GONE);
                    offline.setVisibility(View.VISIBLE);
                }
            }
        });
        setContentView(screen);
        openForIntent(getIntent());
        confirmLan(getIntent());
    }

    @Override protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        if (Intent.ACTION_VIEW.equals(intent.getAction())) confirmLan(intent);
        else openForIntent(intent);
    }

    private void openForIntent(Intent intent) {
        panel = "app.deskdeck.panel.USB".equals(intent.getAction())
            ? PANEL : getPreferences(MODE_PRIVATE).getString("panel", PANEL);
        loadPanel();
    }

    private void confirmLan(Intent intent) {
        Uri target = intent.getData();
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || target == null ||
            !"deskdeck".equals(target.getScheme()) || target.getPort() != 3000 ||
            !"/".equals(target.getEncodedPath()) || target.getEncodedUserInfo() != null ||
            target.getEncodedQuery() != null || target.getEncodedFragment() != null) return;
        String host = target.getHost();
        if (!isPrivateIpv4(host)) return;
        String address = "http://" + host + ":3000/";
        new AlertDialog.Builder(this)
            .setTitle("Conectar por Wi-Fi")
            .setMessage("Continue se você acabou de escanear o QR code no editor do Desk Deck.")
            .setPositiveButton("Conectar", (dialog, which) -> selectPanel(address))
            .setNegativeButton("Cancelar", null)
            .show();
    }

    private static boolean isPrivateIpv4(String host) {
        if (host == null || !host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) return false;
        String[] parts = host.split("\\.");
        for (String part : parts) {
            if (Integer.parseInt(part) > 255 || (part.length() > 1 && part.startsWith("0"))) return false;
        }
        int second = Integer.parseInt(parts[1]);
        return "10".equals(parts[0]) || ("192".equals(parts[0]) && second == 168) ||
            ("172".equals(parts[0]) && second >= 16 && second <= 31);
    }

    private void selectPanel(String address) {
        panel = address;
        getPreferences(MODE_PRIVATE).edit().putString("panel", panel).apply();
        loadPanel();
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        scheduleConnectionCheck(0);
    }

    @Override protected void onPause() {
        resumed = false;
        connectionHandler.removeCallbacks(connectionCheck);
        super.onPause();
    }

    @Override protected void onDestroy() {
        connectionHandler.removeCallbacks(connectionCheck);
        connectionWorker.shutdownNow();
        super.onDestroy();
    }

    private void scheduleConnectionCheck(int delay) {
        connectionHandler.removeCallbacks(connectionCheck);
        if (resumed && !PANEL.equals(panel) && !checkingConnection) {
            connectionHandler.postDelayed(connectionCheck, delay);
        }
    }

    private void checkUsbFallback() {
        if (!resumed || PANEL.equals(panel) || checkingConnection) return;
        final String wifiPanel = panel;
        checkingConnection = true;
        connectionWorker.execute(() -> {
            boolean usbAvailable = !isPanelReady(wifiPanel) && isPanelReady(PANEL);
            connectionHandler.post(() -> {
                if (isDestroyed()) return;
                checkingConnection = false;
                if (!resumed) return;
                if (usbAvailable && wifiPanel.equals(panel)) {
                    panel = PANEL;
                    loadPanel();
                } else {
                    scheduleConnectionCheck(CONNECTION_CHECK_INTERVAL);
                }
            });
        });
    }

    private static boolean isPanelReady(String address) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(address + "api/health").openConnection(Proxy.NO_PROXY);
            connection.setConnectTimeout(CONNECTION_TIMEOUT);
            connection.setReadTimeout(CONNECTION_TIMEOUT);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) return false;
            try (BufferedReader reply = new BufferedReader(new InputStreamReader(connection.getInputStream(), "UTF-8"))) {
                return "{\"ready\":true}".equals(reply.readLine());
            }
        } catch (IOException error) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN |
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    private void loadPanel() {
        offline.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.loadUrl(panel);
        scheduleConnectionCheck(0);
    }
    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
