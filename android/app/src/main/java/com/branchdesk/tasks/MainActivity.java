package com.branchdesk.tasks;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int DARK = Color.rgb(19, 43, 42);
    private static final int GREEN = Color.rgb(20, 88, 73);
    private static final int CANVAS = Color.rgb(245, 247, 243);
    private static final int MUTED = Color.rgb(83, 103, 92);
    private static final int ERROR = Color.rgb(161, 72, 53);

    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private LinearLayout root;
    private WebView webView;
    private String server = "";
    private int requestId;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        server = getPreferences(MODE_PRIVATE).getString("server", "");
        if (server.isEmpty()) showConnection("");
        else openWorkspace(server);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private TextView text(String label, int size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(label);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private GradientDrawable rounded(int color, int radius) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(radius));
        return background;
    }

    private void resetContent() {
        if (webView != null) {
            webView.stopLoading();
            ((ViewGroup) webView.getParent()).removeView(webView);
            webView.destroy();
            webView = null;
        }
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(CANVAS);
        setContentView(root);
    }

    private void showConnection(String errorText) {
        requestId++;
        resetContent();
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, -1));

        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setGravity(Gravity.CENTER_VERTICAL);
        form.setPadding(dp(25), dp(28), dp(25), dp(38));
        scroll.addView(form, new ScrollView.LayoutParams(-1, -2));

        TextView brand = text("Branch Desk", 16, GREEN, true);
        form.addView(brand);
        TextView title = text("Connect to your branch", 28, DARK, true);
        title.setPadding(0, dp(9), 0, dp(8));
        form.addView(title);
        TextView description = text("Enter the server address provided by your branch manager.", 15, MUTED, false);
        description.setPadding(0, 0, 0, dp(22));
        form.addView(description);

        TextView label = text("Server address", 14, DARK, true);
        form.addView(label);
        EditText input = new EditText(this);
        input.setId(View.generateViewId());
        label.setLabelFor(input.getId());
        input.setSingleLine();
        input.setTextSize(16);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("http://192.168.1.10:3070");
        input.setText(server);
        form.addView(input, new LinearLayout.LayoutParams(-1, dp(53)));

        TextView error = text(errorText, 14, ERROR, false);
        error.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        error.setPadding(0, dp(3), 0, dp(8));
        error.setVisibility(errorText.isEmpty() ? View.GONE : View.VISIBLE);
        form.addView(error);

        Button connect = new Button(this);
        connect.setText("Connect");
        connect.setAllCaps(false);
        connect.setTextColor(Color.WHITE);
        connect.setBackground(rounded(GREEN, 10));
        LinearLayout.LayoutParams buttonSize = new LinearLayout.LayoutParams(-1, dp(49));
        buttonSize.topMargin = dp(14);
        form.addView(connect, buttonSize);
        connect.setOnClickListener(view -> {
            String entered;
            try {
                entered = normalize(input.getText().toString());
            } catch (IllegalArgumentException issue) {
                error.setText(issue.getMessage());
                error.setVisibility(View.VISIBLE);
                return;
            }
            hideKeyboard(input);
            error.setVisibility(View.GONE);
            connect.setEnabled(false);
            connect.setText("Connecting…");
            int attempt = ++requestId;
            network.execute(() -> {
                boolean found = isBranchDesk(entered);
                runOnUiThread(() -> {
                    if (isDestroyed() || attempt != requestId) return;
                    if (found) {
                        server = entered;
                        getPreferences(MODE_PRIVATE).edit().putString("server", server).apply();
                        openWorkspace(server);
                    } else {
                        error.setText("Couldn’t reach Branch Desk. Check the address and make sure the server is running.");
                        error.setVisibility(View.VISIBLE);
                        connect.setEnabled(true);
                        connect.setText("Connect");
                    }
                });
            });
        });
        form.setFocusableInTouchMode(true);
        form.requestFocus();
    }

    private void hideKeyboard(View view) {
        InputMethodManager keyboard = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        keyboard.hideSoftInputFromWindow(view.getWindowToken(), 0);
    }

    private static String normalize(String value) {
        String address = value.trim();
        if (!address.contains("://")) address = "https://" + address;
        final URI uri;
        try {
            uri = URI.create(address).parseServerAuthority();
        } catch (Exception issue) {
            throw new IllegalArgumentException("Enter a valid server address.");
        }
        String host = uri.getHost();
        String scheme = uri.getScheme();
        if (host == null || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null
                || uri.getPort() == 0 || uri.getPort() > 65535
                || (!uri.getPath().isEmpty() && !uri.getPath().equals("/"))) {
            throw new IllegalArgumentException("Enter the server address without a page path.");
        }
        if (!scheme.equalsIgnoreCase("https") && !(scheme.equalsIgnoreCase("http") && privateIpv4(host))) {
            throw new IllegalArgumentException("Use HTTPS, or the private Wi-Fi address shown by the local server launcher.");
        }
        return scheme.toLowerCase(java.util.Locale.ROOT) + "://" + uri.getRawAuthority();
    }

    private static boolean privateIpv4(String host) {
        if (!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) return false;
        String[] parts = host.split("\\.");
        int[] octets = new int[4];
        for (int i = 0; i < octets.length; i++) {
            octets[i] = Integer.parseInt(parts[i]);
            if (octets[i] > 255 || !parts[i].equals(Integer.toString(octets[i]))) return false;
        }
        return octets[0] == 10 || octets[0] == 127
                || (octets[0] == 192 && octets[1] == 168)
                || (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31);
    }

    private static boolean isBranchDesk(String address) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) URI.create(address + "/api/settings").toURL().openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setInstanceFollowRedirects(false);
            if (connection.getResponseCode() != 200) return false;
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                char[] buffer = new char[1024];
                int length = 0;
                int count;
                while (length < buffer.length && (count = reader.read(buffer, length, buffer.length - length)) != -1) length += count;
                return "branch-desk".equals(new JSONObject(new String(buffer, 0, length)).optString("app"));
            }
        } catch (Exception issue) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static boolean sameOrigin(Uri expected, Uri actual) {
        return Objects.equals(expected.getScheme(), actual.getScheme())
                && expected.getHost() != null && expected.getHost().equalsIgnoreCase(actual.getHost())
                && effectivePort(expected) == effectivePort(actual);
    }

    private static int effectivePort(Uri address) {
        return address.getPort() >= 0 ? address.getPort() : ("https".equals(address.getScheme()) ? 443 : 80);
    }

    private void openWorkspace(String address) {
        resetContent();
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(14), 0, dp(10), 0);
        bar.setBackgroundColor(DARK);
        root.addView(bar, new LinearLayout.LayoutParams(-1, dp(44)));

        TextView name = text("Branch Desk", 14, Color.WHITE, true);
        bar.addView(name, new LinearLayout.LayoutParams(0, -2, 1));
        Button settings = new Button(this, null, android.R.attr.borderlessButtonStyle);
        settings.setText("Server");
        settings.setAllCaps(false);
        settings.setTextColor(Color.rgb(196, 235, 190));
        bar.addView(settings, new LinearLayout.LayoutParams(-2, -1));
        settings.setOnClickListener(view -> new AlertDialog.Builder(this)
                .setTitle("Branch server")
                .setMessage(address)
                .setPositiveButton("Change server", (prompt, which) -> showConnection(""))
                .setNeutralButton("Reload", (prompt, which) -> webView.reload())
                .setNegativeButton("Close", null)
                .show());

        webView = new WebView(this);
        root.addView(webView, new LinearLayout.LayoutParams(-1, 0, 1));
        WebSettings preferences = webView.getSettings();
        preferences.setJavaScriptEnabled(true);
        preferences.setAllowFileAccess(false);
        preferences.setAllowContentAccess(false);
        preferences.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        preferences.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);
        Uri origin = Uri.parse(address);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !sameOrigin(origin, request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (sameOrigin(origin, request.getUrl())) return null;
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) view.post(() -> {
                    if (view == webView) showConnection("Can’t reach the saved server. Check that it’s running and reconnect.");
                });
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame()) view.post(() -> {
                    if (view == webView) showConnection("The saved server couldn’t open Branch Desk. Check the address and reconnect.");
                });
            }
        });
        webView.loadUrl(address + "/");
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else if (webView == null && !server.isEmpty()) openWorkspace(server);
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        requestId++;
        network.shutdownNow();
        if (webView != null) {
            webView.stopLoading();
            ((ViewGroup) webView.getParent()).removeView(webView);
            webView.destroy();
        }
        super.onDestroy();
    }
}
