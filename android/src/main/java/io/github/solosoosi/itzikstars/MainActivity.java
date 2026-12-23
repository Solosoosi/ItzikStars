package io.github.solosoosi.itzikstars;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup.LayoutParams;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

/**
 * The Android app: a web page that fills the whole screen.
 *
 * <p>The page is the game. A copy of it is packed into the app, so it opens at once and works
 * without internet. When the game website has a newer version, the page asks to go there. That way
 * nobody has to install the app again when there is a new brawler.
 */
public final class MainActivity extends Activity {
  /** A made-up address for the copy inside the app. Google keeps this name free for exactly this. */
  private static final String PACKED_HOST = "appassets.androidplatform.net";

  private static final String PACKED = "https://" + PACKED_HOST + "/index.html";

  private FrameLayout frame;
  private WebView page;
  private SharedPreferences memory;

  /** The game website, such as itzikstars.onrender.com. Empty until the game asks for it. */
  private String websiteHost = "";

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    memory = getSharedPreferences("game", MODE_PRIVATE);
    Window window = getWindow();
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 28) {
      // Use the strip next to the camera as well. The game keeps its buttons out of it.
      WindowManager.LayoutParams look = window.getAttributes();
      look.layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      window.setAttributes(look);
    }

    frame = new FrameLayout(this);
    if (Build.VERSION.SDK_INT >= 30) {
      // Makes room for the keyboard while somebody types a name or a room code.
      frame.setOnApplyWindowInsetsListener(
          (view, insets) -> {
            int keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
            view.setPadding(0, 0, 0, keyboard);
            return insets.inset(0, 0, 0, keyboard);
          });
    }
    setContentView(frame);
    if (Build.VERSION.SDK_INT >= 33) {
      getOnBackInvokedDispatcher()
          .registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
    }
    startGame();
  }

  @SuppressLint("SetJavaScriptEnabled")
  private void startGame() {
    if (page != null) {
      frame.removeView(page);
      page.destroy();
    }
    page = new WebView(this);
    page.setBackgroundColor(getColor(R.color.paper));
    page.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings settings = page.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    // Phones can be set to huge letters. The menus of the game would not fit any more.
    settings.setTextZoom(100);
    page.setWebViewClient(new Browser());
    page.addJavascriptInterface(new Phone(), "ItzikApp");
    frame.addView(page, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
    page.loadUrl(PACKED);
  }

  /** What the game can ask for. The names have to match client/src/phone.ts. */
  private final class Phone {
    @JavascriptInterface
    public void share(String text) {
      Intent message = new Intent(Intent.ACTION_SEND).setType("text/plain");
      startActivity(Intent.createChooser(message.putExtra(Intent.EXTRA_TEXT, text), null));
    }

    @JavascriptInterface
    public void open(String address) {
      Uri website = Uri.parse(address);
      if (!address.startsWith("http") || website.getHost() == null) return;
      runOnUiThread(
          () -> {
            websiteHost = website.getHost();
            page.loadUrl(address);
          });
    }

    @JavascriptInterface
    public String load() {
      return memory.getString("saved", "");
    }

    @JavascriptInterface
    public void save(String text) {
      memory.edit().putString("saved", text).apply();
    }
  }

  private final class Browser extends WebViewClient {
    /** Takes the files of the game out of the app instead of the internet. */
    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
      Uri address = request.getUrl();
      if (!PACKED_HOST.equals(address.getHost())) return null;
      String file = String.valueOf(address.getPath()).replaceFirst("^/", "");
      try {
        return new WebResourceResponse(typeOf(file), null, getAssets().open(file));
      } catch (IOException missing) {
        return new WebResourceResponse(
            "text/plain", null, 404, "Not found", Collections.emptyMap(), nothing());
      }
    }

    /** Links to other websites open in the normal browser. */
    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      String host = request.getUrl().getHost();
      if (PACKED_HOST.equals(host) || websiteHost.equals(host)) return false;
      try {
        startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
      } catch (ActivityNotFoundException noBrowser) {
        // Then nothing happens.
      }
      return true;
    }

    @Override
    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
      useCopyInstead(request);
    }

    @Override
    public void onReceivedHttpError(
        WebView view, WebResourceRequest request, WebResourceResponse response) {
      useCopyInstead(request);
    }

    /** The website did not open. The copy inside the app always does. */
    private void useCopyInstead(WebResourceRequest request) {
      if (!request.isForMainFrame() || PACKED_HOST.equals(request.getUrl().getHost())) return;
      page.loadUrl(PACKED + "?failed");
    }

    /** Android needed the memory for something else. Starts again instead of closing the app. */
    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
      if (view == page) startGame();
      return true;
    }
  }

  private static ByteArrayInputStream nothing() {
    return new ByteArrayInputStream(new byte[0]);
  }

  private static String typeOf(String file) {
    String ending = file.substring(file.lastIndexOf('.') + 1);
    // Old phones have another name for scripts, and then the page refuses to run them.
    if (ending.equals("js")) return "text/javascript";
    String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ending);
    return type != null ? type : "application/octet-stream";
  }

  // ------------------------------------------------------------ the phone itself

  /** Back closes windows and leaves matches. On the start page it leaves the app. */
  private void goBack() {
    page.evaluateJavascript(
        "Boolean(window.goBack && goBack())",
        done -> {
          if (!"true".equals(done)) moveTaskToBack(true);
        });
  }

  /** Phones before Android 13 call this one. */
  @Override
  @SuppressWarnings("deprecation")
  @SuppressLint("GestureBackNavigation")
  public void onBackPressed() {
    goBack();
  }

  @Override
  public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (focused) hideBars();
  }

  /** The game gets the whole screen. A swipe from the edge shows the clock and buttons for a moment. */
  @SuppressWarnings("deprecation")
  private void hideBars() {
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      WindowInsetsController bars = getWindow().getInsetsController();
      if (bars == null) return;
      bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
      bars.hide(WindowInsets.Type.systemBars());
    } else {
      getWindow()
          .getDecorView()
          .setSystemUiVisibility(
              View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                  | View.SYSTEM_UI_FLAG_FULLSCREEN
                  | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                  | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                  | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                  | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
  }

  @Override
  protected void onResume() {
    super.onResume();
    page.onResume();
  }

  @Override
  protected void onPause() {
    page.onPause();
    super.onPause();
  }

  @Override
  protected void onDestroy() {
    page.destroy();
    super.onDestroy();
  }
}
