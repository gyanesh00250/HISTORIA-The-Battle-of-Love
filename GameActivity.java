package com.gyaneshpathak.historia;
import android.app.Activity;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.net.Uri;
import java.io.*;
import java.util.Collections;

@SuppressWarnings("deprecation")
public final class GameActivity extends Activity {
 private WebView game;
 private boolean fullscreen=true;
 private static final String BASE = "https://appassets.androidplatform.net/assets/";
 private void immersive(){
  if(!fullscreen){ getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);return;}
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
  getWindow().getDecorView().setSystemUiVisibility(
    View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION|
    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|
    View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
 }
 @Override public void onWindowFocusChanged(boolean focused){
  super.onWindowFocusChanged(focused);
  if(focused) immersive();
 }
 private WebResourceResponse denied(){
  return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",
    Collections.<String,String>emptyMap(),new ByteArrayInputStream(new byte[0]));
 }
 @Override protected void onCreate(Bundle state){
  super.onCreate(state);
  immersive();
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  game=new WebView(this);
  game.setBackgroundColor(0xff0c1729);
  game.setOverScrollMode(View.OVER_SCROLL_NEVER);
  game.setVerticalScrollBarEnabled(false);
  game.setHorizontalScrollBarEnabled(false);
  WebSettings settings=game.getSettings();
  settings.setAllowFileAccess(false);
  settings.setAllowContentAccess(false);
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setMediaPlaybackRequiresUserGesture(false);
  settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
  settings.setSupportZoom(false);
  game.setWebChromeClient(new WebChromeClient());
  game.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){
    String url=req.getUrl().toString();
    if(req.isForMainFrame() && (url.equals("historia://bars")||url.equals("historia://full"))){fullscreen=url.endsWith("full");immersive();return true;}
    if(req.isForMainFrame()&&url.equals("historia://exit")) finish();
    return !url.equals(BASE+"index.html");
   }
   @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
    Uri uri=req.getUrl();
    if(!uri.toString().startsWith(BASE)||!"GET".equals(req.getMethod()))return denied();
    String path=uri.getPath().substring(8);
    if(path.contains("..")||path.contains("\\")||path.startsWith("/"))return denied();
    String mime=path.endsWith(".png")?"image/png":path.endsWith(".js")?"application/javascript":path.equals("index.html")?"text/html":null;
    if(mime==null)return denied();
    try{return new WebResourceResponse(mime,mime.startsWith("image/")?null:"UTF-8",getAssets().open(path));}
    catch(IOException ex){return denied();}
   }
  });
  setContentView(game);
  game.loadUrl(BASE+"index.html");
 }
 @Override public void onBackPressed(){
  game.evaluateJavascript("typeof appBack==='function'?appBack():'exit'",new ValueCallback<String>(){
   @Override public void onReceiveValue(String value){if("\"exit\"".equals(value))finish();}
  });
 }
 @Override protected void onPause(){
  if(game!=null){game.evaluateJavascript("if(typeof appSleep==='function')appSleep()",null);game.onPause();}
  super.onPause();
 }
 @Override protected void onResume(){
  super.onResume();immersive();
  if(game!=null){game.onResume();game.evaluateJavascript("if(typeof appWake==='function')appWake()",null);}
 }
 @Override protected void onDestroy(){
  if(game!=null){((ViewGroup)game.getParent()).removeView(game);game.destroy();game=null;}
  super.onDestroy();
 }
}
