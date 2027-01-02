using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Text;
using System.Security.Cryptography;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
[assembly:System.Reflection.AssemblyVersion("9.1.0.0")]
[assembly:System.Reflection.AssemblyFileVersion("9.1.0.0")]
[assembly:System.Reflection.AssemblyProduct("SteamFarmer")]
[assembly:System.Reflection.AssemblyTitle("SteamFarmer")]
sealed class Host : Form {
    [DllImport("shell32.dll",CharSet=CharSet.Unicode)] static extern int SetCurrentProcessExplicitAppUserModelID(string id);
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint state);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int key,ref int value,int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int key,out int value,int size);
    int captionResult;
    Color caption=Color.FromArgb(17,22,29), ink=Color.FromArgb(242,247,252);
    void PaintFrame(Form win){
        if(win==null||win.IsDisposed||!win.IsHandleCreated||SystemInformation.HighContrast)return;
        int dark=caption.GetBrightness()<0.5f?1:0;
        int bg=ColorTranslator.ToWin32(caption),fg=ColorTranslator.ToWin32(ink);
        if(DwmSetWindowAttribute(win.Handle,20,ref dark,4)!=0)DwmSetWindowAttribute(win.Handle,19,ref dark,4);
        var result=DwmSetWindowAttribute(win.Handle,35,ref bg,4);
        if(win==this)captionResult=result;
        DwmSetWindowAttribute(win.Handle,36,ref fg,4);
        DwmSetWindowAttribute(win.Handle,34,ref bg,4);
        win.BackColor=caption;
    }
    protected override void OnHandleCreated(EventArgs e){base.OnHandleCreated(e);PaintFrame(this);}
    protected override void OnSystemColorsChanged(EventArgs e){base.OnSystemColorsChanged(e);PaintFrame(this);PaintFrame(small);}
    static readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    static string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"SteamFarmer9");
    const string origin="https://steamfarmer.invalid/";
    const string run=@"Software\Microsoft\Windows\CurrentVersion\Run";
    readonly JavaScriptSerializer json = new JavaScriptSerializer {MaxJsonLength=65000000,RecursionLimit=75};
    readonly NotifyIcon tray = new NotifyIcon();
    readonly WebView2 main = new WebView2();
    WebView2 mini;
    Form small;
    Process worker;
    CoreWebView2Environment web;
    static bool check;
    bool hidden, quitting, toTray=true, loaded, full, busy;
    FormWindowState saved;
    string lastTheme;
    EventWaitHandle bring;
    [STAThread] static int Main(string[] args) {
        if(args.Length==1 && (args[0]=="--protect"||args[0]=="--unprotect")) {
            try {
                var bytes=Convert.FromBase64String(Console.ReadLine());
                var result=args[0]=="--protect" ? ProtectedData.Protect(bytes,null,DataProtectionScope.CurrentUser) : ProtectedData.Unprotect(bytes,null,DataProtectionScope.CurrentUser);
                Console.Write(Convert.ToBase64String(result)); return 0;
            } catch { return 2; }
        }
        check=Array.IndexOf(args,"--self-test")>=0;
        if(check)data=Path.Combine(Path.GetTempPath(),"SteamFarmer-check-"+Guid.NewGuid().ToString("N"));
        bool first;
        using(var single=new Mutex(true,@"Local\SteamFarmer9.Desktop"+(check?Guid.NewGuid().ToString():""),out first))
        using(var signal=new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\SteamFarmer9.Show"+(check?Guid.NewGuid().ToString():""))) {
            if(!first){signal.Set();return 0;}
            SetCurrentProcessExplicitAppUserModelID("somelater.SteamFarmer9");
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Directory.CreateDirectory(data);
            var host=new Host();
            host.bring=signal;
            host.hidden=Array.IndexOf(args,"--background")>=0;
            Application.Run(host);
            GC.KeepAlive(single);
            return Environment.ExitCode;
        }
    }
    Host(){
        Text="SteamFarmer"; Width=1300; Height=865; MinimumSize=new Size(940,650);
        StartPosition=FormStartPosition.CenterScreen; BackColor=Color.FromArgb(19,22,29);
        Icon=new Icon(Path.Combine(root,"SteamFarmer.ico"),32,32);
        main.Dock=DockStyle.Fill; main.DefaultBackgroundColor=BackColor; Controls.Add(main);
        tray.Icon=Icon; tray.Text="SteamFarmer"; tray.DoubleClick+=delegate { Restore(); };
        tray.BalloonTipClicked+=delegate { Restore(); };
        VisibleChanged+=delegate { TuneWebMemory(); };
        Resize+=delegate { TuneWebMemory(); };
        MenuFor("en");
        Shown+=async delegate {
            try{
                tray.Visible=!check;
                if(check){Console.WriteLine(data);Console.Out.Flush();}
                if(hidden) Hide();
                ThreadPool.RegisterWaitForSingleObject(bring,delegate { if(!quitting) BeginInvoke((Action)Restore); },null,-1,false);
                var start = new ProcessStartInfo(Path.Combine(root,"engine.exe"),"--no-warnings src/desktop.js"){
                    UseShellExecute=false,WorkingDirectory=root,CreateNoWindow=true,
                    RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
                    StandardOutputEncoding=new UTF8Encoding(false),StandardErrorEncoding=new UTF8Encoding(false)
                };
                start.EnvironmentVariables.Remove("NODE_OPTIONS"); start.EnvironmentVariables.Remove("NODE_PATH");
                start.EnvironmentVariables["SF_HOME"]=data;
                start.EnvironmentVariables["SF_TEST"]=check?"1":"0";
                start.EnvironmentVariables["SF_LANG"]=System.Globalization.CultureInfo.CurrentUICulture.Name;
                start.EnvironmentVariables["SF_AUTO"]=Startup()?"1":"0";
                worker=new Process {StartInfo=start,EnableRaisingEvents=true};
                worker.OutputDataReceived+=(s,e)=>{ if(e.Data!=null&&!quitting && IsHandleCreated)BeginInvoke((Action)(()=>Receive(e.Data))); };
                worker.ErrorDataReceived+=delegate {};
                worker.Exited+=delegate {if(!quitting && IsHandleCreated)BeginInvoke((Action)(()=>{if(!quitting)Fail("SteamFarmer service stopped. Please restart the application.");}));};
                worker.Start();worker.BeginOutputReadLine();worker.BeginErrorReadLine();
                web=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"WebView2"));
                await Browser(main,"main");
                if(check){
                    bool clicked=false,ok=false;
                    for(int i=0;i<80 && !quitting;i++){
                        await System.Threading.Tasks.Task.Delay(200);
                        if(!clicked){
                            if(await main.ExecuteScriptAsync("Boolean(window.Studio && typeof S !== 'undefined' && S && document.getElementById('demo9').onclick)")!="true")continue;
                            await main.ExecuteScriptAsync("document.getElementById('demo9').click()");
                            clicked=true;
                        }
                        if(await main.ExecuteScriptAsync("Boolean(S.demo && document.querySelectorAll('#overview9 .pick9').length)")=="true"){ok=true;break;}
                    }
                    if(!ok){Fail(clicked?"Demo not rendered":"No initial state from service");return;}
                    foreach(string theme in new[]{"light","plum","graphite"}){
                        await main.ExecuteScriptAsync("applyTheme({...S.settings,theme:'"+theme+"'})");
                        await System.Threading.Tasks.Task.Delay(180);
                        int actual,expected=ColorTranslator.ToWin32(ColorTranslator.FromHtml(theme=="graphite"?"#11161d":theme=="light"?"#eeede9":"#19161c"));
                        int hr=DwmGetWindowAttribute(Handle,35,out actual,4);
                        Console.WriteLine("Caption "+theme+" set="+captionResult+" get="+hr+" color="+actual+" requested="+expected);
                        if(captionResult!=0||expected!=ColorTranslator.ToWin32(caption)||(hr==0&&actual!=expected)){Fail("Caption "+theme);return;}
                    }
                    Console.WriteLine("Open "+MemorySnapshot());
                    Hide(); await System.Threading.Tasks.Task.Delay(1700);
                    Console.WriteLine("Tray "+MemorySnapshot());
                    Console.WriteLine("PASSED WebView2");Console.Out.Flush();Quit();
                }
            }catch(Exception ex){Fail(check?ex.ToString():"SteamFarmer could not start. Check Microsoft Edge WebView2. "+ex.Message);}
        };
    }
    bool Startup(){
        try{using(var key=Registry.CurrentUser.OpenSubKey(run))return key!=null&&key.GetValue("SteamFarmer9")!=null;}catch{return false;}
    }
    void MenuFor(string lang){
        bool ru=lang=="ru",uk=lang=="uk";
        var menu=new ContextMenuStrip();
        menu.Items.Add(ru?"Открыть":uk?"Відкрити":"Open",null,delegate{Restore();});
        menu.Items.Add(ru?"Мини-окно":uk?"Міні-вікно":"Mini window",null,delegate{Send("command","mini");});
        menu.Items.Add(ru?"Карточки":uk?"Картки":"Cards",null,delegate{Send("command","cards");});
        menu.Items.Add(ru?"Часы":uk?"Години":"Hours",null,delegate{Send("command","idle");});
        menu.Items.Add(ru?"Стоп":uk?"Стоп":"Stop",null,delegate{Send("command","off");});
        menu.Items.Add(ru?"Выход":uk?"Вийти":"Exit",null,delegate{Quit();});
        var old=tray.ContextMenuStrip;tray.ContextMenuStrip=menu;if(old!=null)old.Dispose();
    }
    async System.Threading.Tasks.Task Browser(WebView2 view,string slot){
        await view.EnsureCoreWebView2Async(web);
        if(view.IsDisposed)return;
        var c=view.CoreWebView2;
        string page=origin+(slot=="main"?"index":"mini")+".html";
        c.SetVirtualHostNameToFolderMapping("steamfarmer.invalid",Path.Combine(root,"ui"),CoreWebView2HostResourceAccessKind.Deny);
        c.Settings.AreDevToolsEnabled=false;c.Settings.AreDefaultContextMenusEnabled=false;
        c.Settings.IsPasswordAutosaveEnabled=false;c.Settings.IsGeneralAutofillEnabled=false;
        c.NavigationStarting+=(s,e)=>{e.Cancel=e.Uri!=page;};
        c.NewWindowRequested+=(s,e)=>{e.Handled=true;};
        c.PermissionRequested+=(s,e)=>{e.State=CoreWebView2PermissionState.Deny;};
        c.DownloadStarting+=(s,e)=>{e.Cancel=true;};
        c.WebMessageReceived+=(s,e)=>{
            if(e.Source!=page)return;
            var message=e.TryGetWebMessageAsString();
            if(slot=="main" && message!=null && System.Text.RegularExpressions.Regex.IsMatch(message,"^frame:#[a-fA-F0-9]{6}:#[a-fA-F0-9]{6}$")){
                caption=ColorTranslator.FromHtml(message.Substring(6,7));ink=ColorTranslator.FromHtml(message.Substring(14,7));
                PaintFrame(this);PaintFrame(small);return;
            }
            if(message!=null && message.Length<16000000) Send(slot,message);
        };
        c.NavigationCompleted+=(s,e)=>{if(!e.IsSuccess && slot=="main")Fail("Could not open SteamFarmer: "+e.WebErrorStatus);};
        if(slot=="main")TuneWebMemory();
        c.Navigate(page);
    }
    void TuneWebMemory(){
        if(quitting||main.IsDisposed||main.CoreWebView2==null)return;
        try{
            main.CoreWebView2.MemoryUsageTargetLevel=Visible&&WindowState!=FormWindowState.Minimized?
                CoreWebView2MemoryUsageTargetLevel.Normal:CoreWebView2MemoryUsageTargetLevel.Low;
        }catch(NotImplementedException){}catch(COMException){}
    }
    string MemorySnapshot(){
        var ids=new HashSet<int>{Process.GetCurrentProcess().Id,worker.Id};
        try{foreach(var info in web.GetProcessInfos())ids.Add(info.ProcessId);}catch{}
        long sum=0;int count=0;
        foreach(int id in ids)try{using(var p=Process.GetProcessById(id)){sum+=p.PrivateMemorySize64;count++;}}catch{}
        return "Private bytes: "+Math.Round(sum/1048576.0)+" MiB ("+count+" processes)";
    }
    void Send(string kind,string text){
        if(worker==null||worker.HasExited)return;
        var bytes=Encoding.UTF8.GetBytes(kind+"\t"+text+"\n");
        try {var stream=worker.StandardInput.BaseStream; stream.Write(bytes,0,bytes.Length);stream.Flush();}catch(IOException){}
    }
    void Restore(){Show();if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;Activate();main.Focus();}
    async void Float(bool visible){
        if(!visible){if(small!=null){small.Close();small=null;mini=null;}return;}
        if(small!=null||web==null)return;
        small=new Form {Text="SteamFarmer",TopMost=true,ClientSize=new Size(320,166),ShowInTaskbar=false,FormBorderStyle=FormBorderStyle.FixedToolWindow,StartPosition=FormStartPosition.Manual,Icon=Icon,BackColor=BackColor};
        var area=Screen.FromControl(this).WorkingArea;small.Location=new Point(area.Right-small.Width-18,area.Bottom-small.Height-18);
        small.FormClosing+=delegate{if(!quitting&&small!=null)Send("command","miniOff");};
        mini=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=BackColor};small.Controls.Add(mini);small.Show();PaintFrame(small);
        try{await Browser(mini,"mini");}catch{if(small!=null)small.Close();}
    }
    void Receive(string line){
        if(quitting)return;
        var parts=line.Split(new[]{'\t'},2);if(parts.Length<2)return;
        if(parts[0]=="main"||parts[0]=="mini"){
            var dest=parts[0]=="main"?main:mini;
            if(dest!=null&&!dest.IsDisposed&&dest.CoreWebView2!=null)dest.CoreWebView2.PostWebMessageAsJson(parts[1]);
            return;
        }
        if(parts[0]!="sys")return;
        int id=0;object answer=null;
        try {
            var req=json.Deserialize<object[]>(parts[1]);
            id=Convert.ToInt32(req[0]);var kind=(string)req[1];var arg=req[2];string str=arg as string;
            switch(kind){
                case "look":{
                    var items=(System.Collections.IList)arg;toTray=(bool)items[0];main.ZoomFactor=Convert.ToDouble(items[1])/100;
                    if(!loaded && (bool)items[2])Hide();loaded=true;Float((bool)items[3]);
                    SetThreadExecutionState((bool)items[4]?0x80000001u:0x80000000u);
                    if(lastTheme!=(string)items[5]){lastTheme=(string)items[5];MenuFor(lastTheme);}
                    Opacity=Math.Min(1,Math.Max(.65,Convert.ToDouble(items[6])/100));
                    break;
                }
                case "show":Restore();break;
                case "reload":main.Reload();if(mini!=null)mini.Reload();break;
                case "quit":Quit();return;
                case "full":
                    if(!full){saved=WindowState;WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;WindowState=FormWindowState.Maximized;}
                    else{FormBorderStyle=FormBorderStyle.Sizable;WindowState=saved;}full=!full;PaintFrame(this);break;
                case "notice":tray.ShowBalloonTip(5000,"SteamFarmer",str,ToolTipIcon.Info);answer=true;break;
                case "startup":
                    using(var k=Registry.CurrentUser.CreateSubKey(run)){
                        if((bool)arg)k.SetValue("SteamFarmer9","\""+Application.ExecutablePath+"\" --background");
                        else k.DeleteValue("SteamFarmer9",false);
                    }answer=Startup();break;
                case "external":
                    if(System.Text.RegularExpressions.Regex.IsMatch(str,@"^(https://(store\.steampowered\.com|steamdb\.info|github\.com)/|steam://run/\d+$)")){
                        Process.Start(new ProcessStartInfo(str){UseShellExecute=true});answer=true;
                    }break;
                case "power":answer=MessageBox.Show(this,str,Text,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;break;
                case "choose":{
                    var saveFile=new SaveFileDialog{FileName=str,Filter="SteamFarmer (*"+Path.GetExtension(str)+")|*"+Path.GetExtension(str)};
                    using(saveFile)if(saveFile.ShowDialog(this)==DialogResult.OK)answer=saveFile.FileName;break;
                }
                case "memory":answer=MemorySnapshot();break;
                case "previous":
                    using(var f=new OpenFileDialog{Filter="SteamFarmer 9.0.0|*.msi"})if(f.ShowDialog(this)==DialogResult.OK)answer=f.FileName;break;
                case "open":
                    using(var f=new OpenFileDialog{Filter="JSON|*.json"})if(f.ShowDialog(this)==DialogResult.OK)answer=f.FileName;break;
                case "clipboard":
                    using(var ms=new MemoryStream(Convert.FromBase64String(str)))
                    using(var image=Image.FromStream(ms))Clipboard.SetImage(image);
                    answer=true;break;
                case "install":
                    if(!busy && Path.GetDirectoryName(str)==Path.Combine(data,"updates") && Path.GetExtension(str)==".msi"){
                        busy=true;
                        Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"msiexec.exe"),"/i \""+str+"\" ROLLBACK9=1"){UseShellExecute=false});
                        Quit();return;
                    }break;
            }
        } catch {answer=null;}
        if(id>0)Send("native",json.Serialize(new object[]{id,answer}));
    }
    void Fail(string text){if(check){Console.WriteLine(Convert.ToBase64String(Encoding.UTF8.GetBytes(text)));Console.Out.Flush();Environment.ExitCode=1;Quit();return;}MessageBox.Show(text,"SteamFarmer",MessageBoxButtons.OK,MessageBoxIcon.Error);Quit();}
    void Quit(){if(quitting)return;quitting=true;Close();}
    protected override void OnFormClosing(FormClosingEventArgs e){
        if(!quitting&&toTray&&e.CloseReason==CloseReason.UserClosing){e.Cancel=true;Hide();return;}
        quitting=true;tray.Visible=false;tray.Dispose();
        if(small!=null)small.Close();
        if(worker!=null)try{Send("command","quit");worker.StandardInput.Close();if(!worker.WaitForExit(4000))worker.Kill();}catch{}
        base.OnFormClosing(e);
    }
}
