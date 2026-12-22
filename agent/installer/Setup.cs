using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using Microsoft.Win32;

namespace TallySync.Setup
{
    /// <summary>The steps, without any window. Everything goes into the user's own folders; no administrator rights, and nothing near Tally.</summary>
    internal sealed class SetupRun
    {
        /// <summary>What is happening, and how far in percent; -1 when that is not known.</summary>
        public Action<string, int> Report = delegate { };
        /// <summary>From here on the user cannot stop it.</summary>
        public Action NoWayBack = delegate { };
        public volatile bool Cancelled;

        public void Go()
        {
            if (!Environment.Is64BitOperatingSystem) throw new SetupException("TallySync needs a 64-bit version of Windows.");
            Report("Looking for the newest version", -1);
            Release release = Releases.Choose(Releases.Ask(Config.Endpoint, Config.Channel, Config.Platform), Config.Platform, Config.Keys);
            if (Cancelled) throw new OperationCanceledException();
            // An older version is never put over a newer one.
            Version have = InstalledVersion();
            if (have == null || have < new Version(release.Version)) Install(release);
            string app = AppPath();
            if (app == null) throw new SetupException("TallySync was installed, but could not be found. Restart the computer and try again.");
            NoWayBack();
            StartAndWait(app);
        }

        private void Install(Release release)
        {
            // Left behind when an earlier run was cut off. Only one copy of this program runs at a time.
            foreach (string old in Directory.GetDirectories(Path.GetTempPath(), "TallySyncSetup-*")) Remove(old);
            string dir = Path.Combine(Path.GetTempPath(), "TallySyncSetup-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(dir);
            try
            {
                string path = Path.Combine(dir, "TallySyncAgentSetup.exe");
                using (FileStream file = new FileStream(path, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None))
                {
                    string total = Megabytes(release.Size);
                    Releases.Download(Config.RuntimeUrl.Replace("{version}", release.Version), release, file,
                        delegate(long got) { Report("Downloading TallySync " + release.Version + " (" + Megabytes(got) + " of " + total + " MB)", (int)(got * 100 / release.Size)); },
                        delegate { return Cancelled; });
                }
                // Checked again through a handle that nobody can write past, because the file was closed in between.
                using (FileStream held = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    Releases.CheckHash(held, release);
                    NoWayBack();
                    Report("Installing", -1);
                    ProcessStartInfo start = new ProcessStartInfo(path, "/S");
                    start.UseShellExecute = false;
                    using (Process p = Process.Start(start))
                    {
                        if (!p.WaitForExit(10 * 60 * 1000)) throw new SetupException("The installation is taking too long. Restart the computer and try again.");
                        if (p.ExitCode != 0) throw new SetupException("The installation did not finish (code " + p.ExitCode + "). Please try again.");
                    }
                }
            }
            catch (System.ComponentModel.Win32Exception) { throw new SetupException("Windows did not allow the installation to start. An antivirus program may have blocked it."); }
            finally
            {
                Remove(dir);
            }
        }

        // Windows and antivirus programs can hold a file for a moment after its program has ended.
        private static void Remove(string dir)
        {
            for (int i = 0; i < 10; i++)
            {
                try { Directory.Delete(dir, true); return; }
                catch (DirectoryNotFoundException) { return; }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
                Thread.Sleep(200);
            }
        }

        /// <summary>
        /// The app sees the file, gets the newest website and agent before it opens the browser, writes its steps into the file and deletes it
        /// at the end (agent/src/main/first-setup.ts).
        /// </summary>
        private void StartAndWait(string app)
        {
            Report("Starting TallySync", -1);
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), Config.DataFolder);
            string note = Path.Combine(dir, "first-setup.txt");
            Directory.CreateDirectory(dir);
            File.WriteAllText(note, "Starting TallySync");
            ProcessStartInfo start = new ProcessStartInfo(app);
            start.UseShellExecute = false;
            start.WorkingDirectory = Path.GetDirectoryName(app);
            using (Process.Start(start)) { }
            Stopwatch clock = Stopwatch.StartNew();
            // The app goes on by itself after this; the user only stops seeing the steps.
            while (File.Exists(note) && clock.Elapsed < TimeSpan.FromMinutes(5))
            {
                Thread.Sleep(300);
                try
                {
                    using (StreamReader r = new StreamReader(new FileStream(note, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)))
                    {
                        string line = r.ReadLine();
                        if (!string.IsNullOrEmpty(line)) Report(line.Length > 100 ? line.Substring(0, 100) : line, -1);
                    }
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }

        private static string Megabytes(long bytes) { return (bytes / 1048576.0).ToString("0"); }

        private static string ReadUser(string key, string name)
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(key)) return k == null ? null : k.GetValue(name) as string;
        }

        private static string AppPath()
        {
            string dir = ReadUser(@"Software\" + Config.AppGuid, "InstallLocation");
            if (string.IsNullOrEmpty(dir)) return null;
            string app = Path.Combine(dir, Config.AppExe);
            return File.Exists(app) ? app : null;
        }

        private static Version InstalledVersion()
        {
            Version v;
            string text = ReadUser(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + Config.AppGuid, "DisplayVersion");
            return AppPath() != null && Version.TryParse(text, out v) ? v : null;
        }
    }
}
