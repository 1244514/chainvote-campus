using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Drawing;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("ChainVote 校园投票")]
[assembly: AssemblyProduct("ChainVote")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

sealed class CampusWindow : Form {
    const string Home="https://chainvote-campus-2026.pages.dev/";
    readonly WebView2 web=new WebView2();
    readonly Label status=new Label();
    [STAThread] static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new CampusWindow());
    }
    CampusWindow() {
        Text="ChainVote · 校园投票";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(245,247,248);
        StartPosition=FormStartPosition.CenterScreen;
        Size=new Size(1260,842); MinimumSize=new Size(420,480);
        status.Dock=DockStyle.Fill;
        status.TextAlign=ContentAlignment.MiddleCenter;
        status.Font=new Font("Microsoft YaHei UI",14);
        status.ForeColor=Color.FromArgb(24,80,65);
        status.Text="ChainVote   正在连接校园投票…";
        web.Dock=DockStyle.Fill;
        Controls.Add(status); Controls.Add(web);
        Shown+=LoadSite;
    }
    static bool IsSite(Uri u) {
        return u.Scheme=="https"&&u.IsDefaultPort&&u.UserInfo.Length==0&&u.Host=="chainvote-campus-2026.pages.dev";
    }
    static void External(Uri u) {
        if(u.Scheme!="https"||!u.IsDefaultPort||u.UserInfo.Length>0)return;
        try{Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});}
        catch{MessageBox.Show("无法打开浏览器，请检查默认浏览器设置。","ChainVote");}
    }
    async void LoadSite(object sender, EventArgs args) {
        try {
            string dataFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ChainVote","WebView");
            var env=await CoreWebView2Environment.CreateAsync(null,dataFolder);
            await web.EnsureCoreWebView2Async(env);
            var view=web.CoreWebView2;
            view.Settings.AreDevToolsEnabled=false;
            view.Settings.AreHostObjectsAllowed=false;
            view.Settings.IsWebMessageEnabled=false;
            view.Settings.IsPasswordAutosaveEnabled=false;
            view.Settings.UserAgent+=" ChainVoteWindows/1.0";
            view.NavigationStarting+=(s,e)=>{
                Uri uri;
                if (!Uri.TryCreate(e.Uri,UriKind.Absolute,out uri)){e.Cancel=true;return;}
                if(IsSite(uri))return;
                e.Cancel=true;
                if(e.IsUserInitiated)External(uri);
            };
            view.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                Uri uri;
                if(e.IsUserInitiated&&Uri.TryCreate(e.Uri,UriKind.Absolute,out uri))External(uri);
            };
            view.NavigationCompleted+=(s,e)=>{
                if(e.IsSuccess){web.BringToFront();status.Visible=false;return;}
                if(e.WebErrorStatus==CoreWebView2WebErrorStatus.OperationCanceled)return;
                status.Visible=true;status.BringToFront();
                status.Text="暂时无法连接，请检查网络后按 F5 重试";
            };
            KeyPreview=true;
            KeyDown+=(s,e)=>{if(e.KeyCode==Keys.F5&&status.Visible)view.Navigate(Home);};
            view.Navigate(Home);
        } catch(Exception ex) {
            if(MessageBox.Show("启动 WebView2 失败，请安装或更新 Microsoft Edge WebView2 运行时。\n"+ex.Message+
                "\n\n打开微软官方下载页面？","ChainVote",MessageBoxButtons.YesNo,MessageBoxIcon.Information)==DialogResult.Yes)
                External(new Uri("https://developer.microsoft.com/microsoft-edge/webview2/"));
            Close();
        }
    }
}
