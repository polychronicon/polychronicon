# Watches from outside whether a test window of Polychronicon is seen: on any screen, in front, or as the owner of the clipboard.
# Start it before the tests, from the project folder:
#   powershell -ExecutionPolicy Bypass -File docs\handover\watch-windows.ps1 -Seconds 90
# It stops by itself 8 seconds after the last test window has gone. It looks about 60 times a second, and Windows also reports every window that comes to the front. A test whose window is
# seen is ended at once; -Keep only counts. Of other programs it notes nothing.
# Test programs are the electron.exe that Playwright started (they have --remote-debugging-port), so an app started by hand is left alone.
# To check the watcher itself: -Screen "x,y,width,height" counts that place as a screen too, -Name <program> takes another
# program for the tests (always use it with -Keep).
param([int]$Seconds = 90, [switch]$Keep, [string]$Screen = '', [string]$Name = '')
Add-Type -ReferencedAssemblies System.Management -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Management; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class Watch {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MSG { public IntPtr h; public uint m; public IntPtr w, l; public uint t; public int x, y; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  delegate bool MonProc(IntPtr m, IntPtr dc, ref RECT r, IntPtr d);
  delegate void WinEvent(IntPtr hook, uint e, IntPtr h, int obj, int child, uint thread, uint time);
  [DllImport("user32")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonProc f, IntPtr d);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32")] static extern IntPtr GetClipboardOwner();
  [DllImport("user32")] static extern uint GetClipboardSequenceNumber();
  [DllImport("user32")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32")] static extern IntPtr SetWinEventHook(uint a, uint b, IntPtr mod, WinEvent f, uint pid, uint th, uint flags);
  [DllImport("user32")] static extern bool UnhookWinEvent(IntPtr hook);
  [DllImport("user32")] static extern bool PeekMessage(out MSG m, IntPtr h, uint a, uint b, uint remove);
  [DllImport("dwmapi")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
  [DllImport("winmm")] static extern uint timeBeginPeriod(uint ms);

  static readonly Dictionary<uint, bool> known = new Dictionary<uint, bool>();
  static readonly HashSet<string> told = new HashSet<string>();
  static string name; static bool keep; static int front, onScreen, clip; static readonly HashSet<uint> tests = new HashSet<uint>();

  static bool IsTest(uint pid) {
    bool yes;
    if (known.TryGetValue(pid, out yes)) return yes;
    try {
      using (var p = Process.GetProcessById((int)pid)) {
        if (name != "") yes = string.Equals(p.ProcessName, name, StringComparison.OrdinalIgnoreCase);
        else if (string.Equals(p.ProcessName, "electron", StringComparison.OrdinalIgnoreCase))
          using (var s = new ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE ProcessId=" + pid))
            foreach (ManagementObject o in s.Get()) yes = ("" + o["CommandLine"]).Contains("--remote-debugging-port");
      }
    } catch { return false; }
    known[pid] = yes; if (yes) tests.Add(pid);
    return yes;
  }
  static void Seen(uint pid, string what) {
    if (told.Add(what)) Console.WriteLine("SEEN  " + DateTime.Now.ToString("HH:mm:ss.fff") + "  " + what);
    if (keep) return;
    try { Process.Start(new ProcessStartInfo("taskkill", "/PID " + pid + " /T /F") { CreateNoWindow = true, UseShellExecute = false }); } catch { }
  }
  static string Class(IntPtr h) { var s = new StringBuilder(99); GetClassName(h, s, 99); return s.ToString(); }
  static void InFront(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); if (pid != 0 && IsTest(pid)) { front++; Seen(pid, "in front: " + Class(h)); } }

  public static int Run(int seconds, bool keepThem, string extra, string program) {
    keep = keepThem; name = program;
    SetProcessDpiAwarenessContext((IntPtr)(-4)); SetThreadDpiAwarenessContext((IntPtr)(-4)); timeBeginPeriod(1);
    Func<List<RECT>> screens = () => { var l = new List<RECT>(); EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr dc, ref RECT r, IntPtr d) { l.Add(r); return true; }, IntPtr.Zero);
      if (extra != "") { var n = Array.ConvertAll(extra.Split(','), int.Parse); l.Add(new RECT { L = n[0], T = n[1], R = n[0] + n[2], B = n[1] + n[3] }); } return l; };
    WinEvent ev = (hook, e, h, obj, child, th, time) => InFront(h);
    var hooked = SetWinEventHook(3, 3, IntPtr.Zero, ev, 0, 0, 0);
    var clock = Stopwatch.StartNew(); int looks = 0, withTest = 0, taskbar = 0; var all = screens(); uint seq = GetClipboardSequenceNumber(); var places = new HashSet<string>(); long lastScreens = 0, last = 0;
    while (clock.Elapsed.TotalSeconds < seconds && (withTest == 0 || clock.ElapsedMilliseconds - last < 8000)) {
      MSG msg; while (PeekMessage(out msg, IntPtr.Zero, 0, 0, 1)) { }
      if (clock.ElapsedMilliseconds - lastScreens > 2000) { all = screens(); lastScreens = clock.ElapsedMilliseconds; }
      looks++; bool any = false; InFront(GetForegroundWindow());
      EnumWindows((h, l) => {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (!IsWindowVisible(h) || !IsTest(pid)) return true;
        any = true; RECT r; GetWindowRect(h, out r); int cloaked = 0; DwmGetWindowAttribute(h, 14, out cloaked, 4);
        string at = Class(h) + " at " + r.L + "," + r.T + " size " + (r.R - r.L) + "x" + (r.B - r.T);
        if (places.Add(at)) { int style = GetWindowLong(h, -20); bool button = (style & 0x80) == 0 && (style & 0x08000000) == 0; if (button) taskbar++; Console.WriteLine("window  " + at + (button ? "  HAS A TASKBAR BUTTON" : "")); }
        if (cloaked == 0 && r.R > r.L && r.B > r.T) foreach (var s in all) if (r.L < s.R && r.R > s.L && r.T < s.B && r.B > s.T) { onScreen++; Seen(pid, "on a screen: " + at); break; }
        return true;
      }, IntPtr.Zero);
      if (any) { withTest++; last = clock.ElapsedMilliseconds; }
      uint now = GetClipboardSequenceNumber();
      if (now != seq) { seq = now; uint pid; GetWindowThreadProcessId(GetClipboardOwner(), out pid); if (pid != 0 && IsTest(pid)) { clip++; Console.WriteLine("CLIPBOARD  " + DateTime.Now.ToString("HH:mm:ss.fff") + "  a test wrote to the real clipboard"); } }
      Thread.Sleep(10);
    }
    UnhookWinEvent(hooked); GC.KeepAlive(ev);
    Console.WriteLine("looked " + looks + " times in " + (int)clock.Elapsed.TotalSeconds + " s (" + (int)(looks / clock.Elapsed.TotalSeconds) + " a second), " + withTest + " times with a test window open, " + tests.Count + " test programs");
    Console.WriteLine("on a screen: " + onScreen + "   in front: " + front + "   with a taskbar button: " + taskbar + "   real clipboard written: " + clip);
    return onScreen + front + taskbar == 0 ? 0 : 1;
  }
}
'@
$code = [Watch]::Run($Seconds, [bool]$Keep, $Screen, $Name)
[Environment]::Exit($code) # `exit` sometimes left the program hanging
