using System;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

namespace TallySync.Setup
{
    internal static class Program
    {
        /// <summary>/S: no window, the exit code says how it went (0 done, 1 failed). /LOG=file: writes the steps there.</summary>
        [STAThread]
        private static int Main(string[] args)
        {
            bool quiet = false;
            string log = null;
            foreach (string a in args)
            {
                if (a.Equals("/S", StringComparison.OrdinalIgnoreCase)) quiet = true;
                else if (a.StartsWith("/LOG=", StringComparison.OrdinalIgnoreCase)) log = a.Substring(5);
            }
            // Old .NET versions start with protocols that servers refuse. 0 means that Windows chooses.
            if (ServicePointManager.SecurityProtocol != 0) ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;

            bool first;
            using (new Mutex(true, "TallySyncSetup", out first))
            {
                if (!first) return 1;
                if (quiet) return RunQuiet(log);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (SetupWindow w = new SetupWindow(log))
                {
                    Application.Run(w);
                    return w.Done ? 0 : 1;
                }
            }
        }

        private static int RunQuiet(string log)
        {
            SetupRun run = new SetupRun();
            string last = null;
            run.Report = delegate(string step, int percent) { if (percent < 0 && step != last) Log(log, last = step); };
            string problem = Try(run);
            Log(log, problem ?? "Done");
            return problem == null ? 0 : 1;
        }

        /// <summary>Null when it worked, else what to tell the user.</summary>
        public static string Try(SetupRun run)
        {
            try { run.Go(); return null; }
            catch (OperationCanceledException) { return "Stopped. Nothing was installed."; }
            catch (SetupException e) { return e.Message; }
            catch (UnauthorizedAccessException) { return "Windows did not allow TallySync to write to your own folders."; }
            catch (IOException) { return "A file could not be written. Check that there is free space on the disk, and try again."; }
            catch (Exception e) { return "Something unexpected went wrong (" + e.GetType().Name + "). Please try again."; }
        }

        public static void Log(string file, string line)
        {
            if (file == null) return;
            try { File.AppendAllText(file, DateTime.Now.ToString("HH:mm:ss ") + line + Environment.NewLine); }
            catch (Exception) { /* A log that cannot be written must not stop the installation. */ }
        }
    }

    internal sealed class SetupWindow : Form
    {
        private readonly Label title = new Label(), step = new Label(), note = new Label();
        private readonly ProgressBar bar = new ProgressBar();
        private readonly Button button = new Button();
        private readonly string log;
        private SetupRun run;
        private bool failed;
        public bool Done { get; private set; }

        public SetupWindow(string log)
        {
            this.log = log;
            AutoScaleDimensions = new SizeF(96, 96);
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = new Font("Segoe UI", 9.75f);
            Text = "TallySync Setup";
            ClientSize = new Size(460, 224);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.White;
            ForeColor = Color.FromArgb(28, 32, 38);

            title.SetBounds(24, 20, 412, 32);
            title.Font = new Font("Segoe UI Semibold", 14f);
            step.SetBounds(24, 64, 412, 44);
            bar.SetBounds(24, 112, 412, 10);
            note.SetBounds(24, 132, 412, 38);
            note.ForeColor = Color.FromArgb(90, 98, 110);
            note.Text = "Syncing only reads from Tally. Tally changes only when you import from Excel and confirm.";
            button.SetBounds(336, 178, 100, 30);
            button.FlatStyle = FlatStyle.System;
            button.Click += delegate { if (failed) Begin(); else Close(); };
            Controls.AddRange(new Control[] { title, step, bar, note, button });
            Shown += delegate { Begin(); };
        }

        private void Begin()
        {
            failed = false;
            title.Text = "Installing TallySync";
            button.Text = "Cancel";
            button.Enabled = true;
            bar.Visible = true;
            SetupRun mine = run = new SetupRun();
            mine.Report = delegate(string text, int percent) { Post(delegate { Show(text, percent); }); };
            mine.NoWayBack = delegate { Post(delegate { button.Enabled = false; }); };
            Thread t = new Thread(delegate()
            {
                string problem = Program.Try(mine);
                Program.Log(log, problem ?? "Done");
                Post(delegate { Finish(problem); });
            });
            t.IsBackground = true;
            t.Start();
        }

        private void Post(Action what)
        {
            try { BeginInvoke(what); }
            catch (InvalidOperationException) { /* The window is already gone. */ }
        }

        private void Show(string text, int percent)
        {
            step.Text = text;
            bar.Style = percent < 0 ? ProgressBarStyle.Marquee : ProgressBarStyle.Continuous;
            if (percent >= 0) bar.Value = Math.Min(100, percent);
        }

        private void Finish(string problem)
        {
            Done = problem == null;
            if (Done) { Close(); return; }
            failed = true;
            title.Text = "TallySync was not installed";
            step.Text = problem;
            bar.Visible = false;
            button.Text = "Try again";
            button.Enabled = true;
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // Closing in the middle of an installation would leave half an app behind.
            if (!Done && !failed && !button.Enabled && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
            else if (run != null) run.Cancelled = true;
            base.OnFormClosing(e);
        }
    }
}
