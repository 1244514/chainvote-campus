package app.chainvote.campus;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOME="https://chainvote-campus-2026.pages.dev/";
    private static final int OPEN=1, SAVE=2;
    private WebView browser;
    private ProgressBar spinner;
    private ValueCallback<Uri[]> chooser;
    private byte[] pendingExport;
    private boolean failed;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(0xfff5f7f8);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        browser=new WebView(this);
        root.addView(browser);
        spinner=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        root.addView(spinner,new FrameLayout.LayoutParams(-1,8,Gravity.TOP));
        setContentView(root);
        WebSettings s=browser.getSettings();
        s.setUserAgentString(s.getUserAgentString()+" ChainVoteAndroid/1.0");
        s.setDomStorageEnabled(true);
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
                Uri uri=req.getUrl();
                if(trusted(uri))return false;
                if(req.isForMainFrame()&&req.hasGesture()&&"https".equals(uri.getScheme())){
                    try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}
                    catch(ActivityNotFoundException e){message("请安装浏览器后再打开链接");}
                }
                return true;
            }
            @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){failed=false;}
            @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError e){
                if(req.isForMainFrame())offline();
            }
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse res){
                if(req.isForMainFrame()&&res.getStatusCode()>=400)offline();
            }
        });
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public void onProgressChanged(WebView v,int n){
                spinner.setProgress(n);
                spinner.setVisibility(n>=100?View.GONE:View.VISIBLE);
            }
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(!trusted(Uri.parse(v.getUrl()))||chooser!=null)return false;
                chooser=cb;
                try{
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json"),OPEN);
                }catch(ActivityNotFoundException e){cb.onReceiveValue(null);chooser=null;}
                return true;
            }
            // Only the signed-in site may request an explicit system Save As dialog.
            @Override public boolean onJsPrompt(WebView v,String url,String msg,String value,JsPromptResult result){
                if(!"ChainVote.Export.v1".equals(msg))return false;
                if(!trusted(Uri.parse(url))||pendingExport!=null||value==null||value.length()>6000000){
                    result.cancel();return true;
                }
                try{
                    JSONObject file=new JSONObject(value);
                    String name=file.getString("name");
                    if(!name.matches("[a-zA-Z0-9_-]{1,120}\\.(json|gif)"))throw new IOException();
                    boolean gif=name.endsWith(".gif");
                    pendingExport=gif?android.util.Base64.decode(file.getString("data"),android.util.Base64.DEFAULT)
                        :file.getString("data").getBytes(StandardCharsets.UTF_8);
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(gif?"image/gif":"application/json")
                        .putExtra(Intent.EXTRA_TITLE,name),SAVE);
                    result.confirm("ok");
                }catch(Exception e){pendingExport=null;message("无法创建文件，请重试");result.cancel();}
                return true;
            }
        });
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::back);
        browser.loadUrl(HOME);
    }
    private boolean trusted(Uri u){
        return "https".equals(u.getScheme())&&"chainvote-campus-2026.pages.dev".equals(u.getAuthority());
    }
    private void offline(){
        if(failed||isFinishing())return;
        failed=true;
        new AlertDialog.Builder(this).setTitle("暂时无法连接校园投票")
            .setMessage("请检查网络连接，然后重试。")
            .setPositiveButton("重新加载",(d,w)->browser.loadUrl(HOME))
            .setNegativeButton("退出",(d,w)->finish()).setCancelable(false).show();
    }
    private void message(String text){Toast.makeText(this,text,Toast.LENGTH_SHORT).show();}
    @Override protected void onActivityResult(int request,int code,Intent data){
        super.onActivityResult(request,code,data);
        Uri uri=code==RESULT_OK&&data!=null?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(request==OPEN&&chooser!=null){
            chooser.onReceiveValue(uri==null?null:new Uri[]{uri});chooser=null;
        }
        if(request==SAVE&&pendingExport!=null){
            byte[] bytes=pendingExport;pendingExport=null;
            if(uri==null){message("已取消保存");return;}
            final Uri dest=uri;
            new Thread(()->{
                try{
                    try(OutputStream out=getContentResolver().openOutputStream(dest,"wt")){out.write(bytes);}
                    runOnUiThread(()->message("文件已保存"));
                }catch(Exception e){runOnUiThread(()->message("保存失败，请重新导出"));}
            }).start();
        }
    }
    private void back(){
        browser.evaluateJavascript("typeof window.chainVoteBack==='function' && window.chainVoteBack()",value->{
            if(!"true".equals(value))moveTaskToBack(true);
        });
    }
    @Override public void onBackPressed(){back();}
    @Override protected void onDestroy(){
        if(chooser!=null)chooser.onReceiveValue(null);
        if(browser!=null)browser.destroy();
        super.onDestroy();
    }
}
