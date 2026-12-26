using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace TallySync.Setup
{
    /// <summary>A problem with a message that is safe and useful to show.</summary>
    internal sealed class SetupException : Exception
    {
        public SetupException(string message) : base(message) { }
    }

    internal sealed class Release
    {
        public string Version, Sha256;
        public long Size;
    }

    /// <summary>Asks the release service what to install and downloads it. Sends the channel and platform, nothing about this computer.</summary>
    internal static class Releases
    {
        private const int MaxAnswer = 256 * 1024;
        private const long MaxSize = 1024L * 1024 * 1024;
        private const int Attempts = 6;
        public const string Offline = "TallySync could not be reached. Check the internet connection and try again.";

        private static HttpWebRequest Request(string url)
        {
            Uri uri = new Uri(url);
            if (uri.Scheme != Uri.UriSchemeHttps) throw new SetupException("The download address is not secure.");
            HttpWebRequest r = (HttpWebRequest)WebRequest.Create(uri);
            r.UserAgent = "TallySyncSetup";
            r.Timeout = 30000;
            r.ReadWriteTimeout = 30000;
            return r;
        }

        public static string Ask(string endpoint, string channel, string platform)
        {
            try
            {
                HttpWebRequest r = Request(endpoint);
                r.Method = "POST";
                r.ContentType = "application/json";
                r.AllowAutoRedirect = false;
                byte[] body = Encoding.UTF8.GetBytes("{\"installed\":{},\"channel\":\"" + channel + "\",\"platform\":\"" + platform + "\"}");
                using (Stream s = r.GetRequestStream()) s.Write(body, 0, body.Length);
                using (HttpWebResponse res = (HttpWebResponse)r.GetResponse())
                {
                    if (res.StatusCode != HttpStatusCode.OK) throw new SetupException(Offline);
                    using (Stream s = res.GetResponseStream())
                    using (MemoryStream all = new MemoryStream())
                    {
                        byte[] buffer = new byte[8192];
                        int n;
                        while ((n = s.Read(buffer, 0, buffer.Length)) > 0)
                        {
                            all.Write(buffer, 0, n);
                            if (all.Length > MaxAnswer) throw new SetupException("The answer from the release service is not valid.");
                        }
                        return Encoding.UTF8.GetString(all.ToArray());
                    }
                }
            }
            catch (WebException) { throw new SetupException(Offline); }
            catch (IOException) { throw new SetupException(Offline); }
        }

        /// <summary>Picks the app out of the answer. It is accepted only with a signature by one of the keys built into this program.</summary>
        public static Release Choose(string answer, string platform, IDictionary<string, string> keys)
        {
            SetupException invalid = new SetupException("The answer from the release service is not valid.");
            Dictionary<string, object> root;
            try { root = new JavaScriptSerializer().DeserializeObject(answer) as Dictionary<string, object>; }
            catch (ArgumentException) { throw invalid; }
            catch (InvalidOperationException) { throw invalid; }
            object ok, plan;
            if (root == null || !root.TryGetValue("ok", out ok) || !true.Equals(ok) || !root.TryGetValue("plan", out plan) || !(plan is object[])) throw invalid;
            foreach (object raw in (object[])plan)
            {
                Dictionary<string, object> item = raw as Dictionary<string, object>;
                if (item == null) throw invalid;
                if (Text(item, "component") != "runtime") continue;
                Release r = new Release();
                r.Version = Text(item, "version");
                r.Sha256 = Text(item, "sha256");
                object size;
                item.TryGetValue("size", out size);
                r.Size = size is int ? (int)size : size is long ? (long)size : 0;
                if (!Regex.IsMatch(r.Version, @"\A[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}\z") || !Regex.IsMatch(r.Sha256, @"\A[0-9a-f]{64}\z") || r.Size <= 0 || r.Size > MaxSize) throw invalid;
                // The same text as signedText in agent/src/main/components/install.ts.
                string signed = "tallysync-release-v1\nruntime\n" + r.Version + "\n" + platform + "\n" + r.Sha256 + "\n" + r.Size;
                string key;
                if (!keys.TryGetValue(Text(item, "keyId"), out key) || !Ed25519.Verify(Convert.FromBase64String(key), Encoding.UTF8.GetBytes(signed), FromBase64(Text(item, "signature"))))
                    throw new SetupException("This version is not signed by TallySync, so it was not installed.");
                return r;
            }
            throw new SetupException("There is no version to install yet. Please try again later.");
        }

        private static string Text(Dictionary<string, object> item, string name)
        {
            object v;
            return item.TryGetValue(name, out v) && v is string ? (string)v : "";
        }

        private static byte[] FromBase64(string s)
        {
            try { return Convert.FromBase64String(s); }
            catch (FormatException) { return new byte[0]; }
        }

        // One connection to GitHub's file servers is often slow while several together are not, so the file comes in parts.
        private const int Parts = 4;
        // A smaller part is not worth its own connection.
        private const long MinPart = 256 * 1024;
        private static readonly TimeSpan ReportEvery = TimeSpan.FromMilliseconds(200);
        private static readonly Regex ContentRange = new Regex(@"\Abytes ([0-9]+)-([0-9]+)/([0-9]+|\*)\z");

        static Releases()
        {
            // .NET opens only two connections to one server unless told otherwise, which would cap the parts at two.
            if (ServicePointManager.DefaultConnectionLimit < Parts + 1) ServicePointManager.DefaultConnectionLimit = Parts + 1;
        }

        /// <summary>One byte range of the file. <c>At</c> is the next byte to fetch, <c>To</c> the last one. A whole part is the file in one piece.</summary>
        private sealed class Part
        {
            public long From, To, At;
            public bool Whole;
            public Exception Error;
        }

        /// <summary>What the parts of one download share.</summary>
        private sealed class Job
        {
            public string Url;
            public Release Release;
            public FileStream File;
            public Action<long> Progress;
            public Func<bool> Cancelled;
            public readonly object Lock = new object();
            public long Done;
            public DateTime Reported = DateTime.MinValue;
            public volatile bool Stop;
            public bool Stopping() { return Stop || Cancelled(); }
        }

        /// <summary>Downloads into <paramref name="file"/>, in parts at the same time when the server sends byte ranges, and checks size and hash. A broken part goes on from where it stopped.</summary>
        public static void Download(string url, Release release, FileStream file, Action<long> progress, Func<bool> cancelled)
        {
            Job job = new Job { Url = url, Release = release, File = file, Progress = progress, Cancelled = cancelled };
            int count = (int)Math.Min(Parts, Math.Max(1, release.Size / MinPart));
            long each = release.Size / count;
            Part[] parts = new Part[count];
            for (int i = 0; i < count; i++)
                parts[i] = new Part { From = i * each, At = i * each, To = i == count - 1 ? release.Size - 1 : (i + 1) * each - 1, Whole = count == 1 };
            file.SetLength(0);
            Thread[] others = new Thread[count - 1];
            // The first answer shows whether the server sends ranges. Only then do the other parts start; if it does not, the first part becomes the whole file.
            Action ranged = delegate
            {
                file.SetLength(release.Size);
                for (int i = 1; i < count; i++)
                {
                    Part p = parts[i];
                    others[i - 1] = new Thread(delegate() { Run(job, p, null); }) { IsBackground = true };
                    others[i - 1].Start();
                }
            };
            Run(job, parts[0], count > 1 ? ranged : null);
            foreach (Thread t in others) if (t != null) t.Join();
            Exception error = null;
            foreach (Part p in parts) if (error == null && p.Error is SetupException) error = p.Error;
            foreach (Part p in parts) if (error == null && p.Error != null) error = p.Error;
            if (error != null) throw error;
            progress(release.Size);
            file.Flush();
            CheckHash(file, release);
        }

        /// <summary>Fetches one part, trying again where it stopped. Any problem is kept in the part and stops the other parts.</summary>
        private static void Run(Job job, Part part, Action ranged)
        {
            byte[] buffer = new byte[64 * 1024];
            try
            {
                for (int attempt = 1; ; attempt++)
                {
                    try
                    {
                        HttpWebRequest r = Request(job.Url);
                        if (!part.Whole || part.At > 0) r.AddRange(part.At, part.To);
                        using (HttpWebResponse res = (HttpWebResponse)r.GetResponse())
                        {
                            if (res.StatusCode == HttpStatusCode.PartialContent)
                            {
                                if (!Answers(res.Headers[HttpResponseHeader.ContentRange], part, job.Release.Size)) throw new SetupException("The download is not the expected file.");
                                if (ranged != null) { ranged(); ranged = null; }
                            }
                            else if (part.Whole || ranged != null)
                            {
                                ranged = null;
                                Restart(job, part);
                            }
                            // A part that suddenly gets the whole file is tried again; the server may only have stumbled.
                            else throw new IOException("A range was not sent.");
                            using (Stream s = res.GetResponseStream())
                            {
                                int n;
                                while ((n = s.Read(buffer, 0, buffer.Length)) > 0)
                                {
                                    if (job.Stopping()) { r.Abort(); throw new OperationCanceledException(); }
                                    if (part.At + n > part.To + 1) throw new SetupException("The download is not the expected file.");
                                    Write(job, part, buffer, n);
                                }
                            }
                        }
                        if (part.At == part.To + 1) return;
                    }
                    catch (WebException e)
                    {
                        HttpWebResponse res = e.Response as HttpWebResponse;
                        if (res != null && res.StatusCode == HttpStatusCode.NotFound) throw new SetupException("The download is not available right now. Please try again later.");
                        if (job.Stopping()) throw new OperationCanceledException();
                    }
                    catch (IOException) { if (job.Stopping()) throw new OperationCanceledException(); }
                    if (attempt == Attempts) throw new SetupException("The download was interrupted. Check the internet connection and try again.");
                    for (int i = 0; i < attempt * 10; i++) { if (job.Stopping()) throw new OperationCanceledException(); Thread.Sleep(100); }
                }
            }
            catch (Exception e)
            {
                part.Error = e;
                job.Stop = true;
            }
        }

        /// <summary>Whether a Content-Range answer starts exactly where the part goes on, stays inside it and belongs to a file of the expected size.</summary>
        private static bool Answers(string header, Part part, long size)
        {
            Match m = ContentRange.Match(header ?? "");
            long from, to, total;
            if (!m.Success || !long.TryParse(m.Groups[1].Value, out from) || !long.TryParse(m.Groups[2].Value, out to)) return false;
            if (m.Groups[3].Value != "*" && (!long.TryParse(m.Groups[3].Value, out total) || total != size)) return false;
            return from == part.At && to >= from && to <= part.To;
        }

        /// <summary>The server sent the whole file: this part becomes the whole download, from the first byte.</summary>
        private static void Restart(Job job, Part part)
        {
            lock (job.Lock)
            {
                job.Done -= part.At - part.From;
                part.Whole = true;
                part.From = part.At = 0;
                part.To = job.Release.Size - 1;
                job.File.SetLength(0);
            }
        }

        private static void Write(Job job, Part part, byte[] buffer, int n)
        {
            long report = -1;
            lock (job.Lock)
            {
                job.File.Seek(part.At, SeekOrigin.Begin);
                Save(job.File, buffer, n);
                part.At += n;
                job.Done += n;
                // Telling the window about every 64 KB queues more updates than it can draw, and the shown number falls behind.
                DateTime now = DateTime.UtcNow;
                if (now - job.Reported >= ReportEvery) { job.Reported = now; report = job.Done; }
            }
            if (report >= 0) job.Progress(report);
        }

        public static void CheckHash(FileStream file, Release release)
        {
            file.Seek(0, SeekOrigin.Begin);
            using (SHA256 sha = SHA256.Create())
                if (BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant() != release.Sha256) throw new SetupException("The download is damaged or not the expected file. Nothing was installed.");
        }

        // A full disk must not look like a lost connection, which is tried again.
        private static void Save(FileStream file, byte[] buffer, int n)
        {
            try { file.Write(buffer, 0, n); }
            catch (IOException) { throw new SetupException("The download could not be saved. Check that there is free space on the disk."); }
        }
    }
}
