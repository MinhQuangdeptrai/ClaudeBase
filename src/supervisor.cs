// Put this launcher in the job before spawning Claude. The sole job handle
// stays here. A forced shutdown of this launcher kills the entire tree.
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

internal static class Supervisor {
    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimits {
        internal long processTime, jobTime;
        internal uint flags;
        internal UIntPtr minSet, maxSet;
        internal uint processes;
        internal UIntPtr affinity;
        internal uint priority, scheduling;
        internal ulong reads, writes, other, bytesRead, bytesWritten, bytesOther;
        internal UIntPtr processMemory, jobMemory, peakProcess, peakJob;
    }

    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool SetInformationJobObject(IntPtr job, int kind, ref ExtendedLimits limits, int size);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    private static void Contain() {
        const uint killOnClose = 0x2000;
        const int extendedLimitInformation = 9;
        var limits = new ExtendedLimits { flags = killOnClose };
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero ||
            !SetInformationJobObject(job, extendedLimitInformation, ref limits, Marshal.SizeOf(limits)) ||
            !AssignProcessToJobObject(job, Process.GetCurrentProcess().Handle))
            throw new Win32Exception();
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Startup {
        internal int size;
        internal IntPtr reserved, desktop, title;
        internal int x, y, width, height, xCount, yCount, fill, flags;
        internal short show, reservedCount;
        internal IntPtr reservedData, stdin, stdout, stderr;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct Child {
        internal IntPtr process, thread;
        internal int id, tid;
    }
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
    private static extern bool CreateProcess(string file, StringBuilder args, IntPtr processSecurity,
        IntPtr threadSecurity, bool inheritHandles, uint flags, IntPtr env, string cwd,
        ref Startup startup, out Child child);
    [DllImport("kernel32.dll")]
    private static extern IntPtr GetStdHandle(int kind);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
    [DllImport("kernel32.dll")]
    private static extern uint WaitForMultipleObjects(uint n, IntPtr[] handles, bool all, uint timeout);
    [DllImport("kernel32.dll")]
    private static extern bool GetExitCodeProcess(IntPtr process, out int code);

    private static IntPtr Pipe(int kind) {
        IntPtr pipe = GetStdHandle(kind);
        if (!SetHandleInformation(pipe, 1, 1)) throw new Win32Exception();
        return pipe;
    }

    // .NET Framework lacks ArgumentList. Apply Windows argv quoting rules to
    // each argument separately. No command interpreter is involved.
    private static StringBuilder Arguments(string[] args) {
        var s = new StringBuilder();
        for (int i = 1; i < args.Length; i++) {
            if (i > 1) s.Append(' ');
            s.Append('"');
            int slashes = 0;
            foreach (char c in args[i]) {
                if (c == '\\') { slashes++; continue; }
                s.Append('\\', c == '"' ? 2 * slashes + 1 : slashes);
                s.Append(c);
                slashes = 0;
            }
            s.Append('\\', 2 * slashes);
            s.Append('"');
        }
        return s;
    }

    private static int Main(string[] args) {
        try {
            // An explicitly opened interactive CLI owns its Windows console. Do not
            // inherit Electron's redirected stdin or put this independent window in the job.
            if (args[0] == "--console") {
                var si = new Startup { size = Marshal.SizeOf(typeof(Startup)) };
                Child console;
                if (!CreateProcess(args[1], Arguments(args), IntPtr.Zero, IntPtr.Zero, false,
                        0x00000010, IntPtr.Zero, null, ref si, out console)) throw new Win32Exception();
                WaitForMultipleObjects(1, new[] { console.process }, true, UInt32.MaxValue);
                return 0;
            }
            bool pty = args[0].StartsWith("pty:", StringComparison.Ordinal);
            using (var parent = Process.GetProcessById(Int32.Parse(pty ? args[0].Substring(4) : args[0]))) {
                Contain();
                if (parent.HasExited) return 1;
                var startup = new Startup { size = Marshal.SizeOf(typeof(Startup)) };
                if (!pty) {
                    startup.flags = 0x100;
                    startup.stdin = Pipe(-10);
                    startup.stdout = Pipe(-11);
                    startup.stderr = Pipe(-12);
                }
                Child child;
                if (!CreateProcess(args[1], Arguments(args), IntPtr.Zero, IntPtr.Zero, true,
                        pty ? 0u : 0x08000000u, IntPtr.Zero, null, ref startup, out child)) throw new Win32Exception();
                int code;
                // All native handles are process-scoped and close at launcher exit.
                if (WaitForMultipleObjects(2, new[] { child.process, parent.Handle }, false, UInt32.MaxValue) == 0
                    && GetExitCodeProcess(child.process, out code)) return code;
                return 1;
            }
        } catch (Exception error) {
            Console.Error.WriteLine("CLI supervisor: " + error.GetType().Name + " " + error.HResult);
            return 125;
        }
    }
}
