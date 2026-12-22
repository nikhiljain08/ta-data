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

        /// <summary>Downloads into <paramref name="file"/> and checks size and hash. A broken connection goes on from where it stopped.</summary>
        public static void Download(string url, Release release, FileStream file, Action<long> progress, Func<bool> cancelled)
        {
            byte[] buffer = new byte[64 * 1024];
            for (int attempt = 1; ; attempt++)
            {
                try
                {
                    HttpWebRequest r = Request(url);
                    if (file.Length > 0) r.AddRange(file.Length);
                    using (HttpWebResponse res = (HttpWebResponse)r.GetResponse())
                    {
                        if (res.StatusCode != HttpStatusCode.PartialContent) file.SetLength(0);
                        file.Seek(0, SeekOrigin.End);
                        using (Stream s = res.GetResponseStream())
                        {
                            int n;
                            while ((n = s.Read(buffer, 0, buffer.Length)) > 0)
                            {
                                if (cancelled()) { r.Abort(); throw new OperationCanceledException(); }
                                if (file.Length + n > release.Size) throw new SetupException("The download is not the expected file.");
                                Save(file, buffer, n);
                                progress(file.Length);
                            }
                        }
                    }
                    if (file.Length == release.Size) break;
                }
                catch (WebException e)
                {
                    HttpWebResponse res = e.Response as HttpWebResponse;
                    if (res != null && res.StatusCode == HttpStatusCode.NotFound) throw new SetupException("The download is not available right now. Please try again later.");
                    if (cancelled()) throw new OperationCanceledException();
                }
                catch (IOException) { if (cancelled()) throw new OperationCanceledException(); }
                if (attempt == Attempts) throw new SetupException("The download was interrupted. Check the internet connection and try again.");
                for (int i = 0; i < attempt * 10; i++) { if (cancelled()) throw new OperationCanceledException(); Thread.Sleep(100); }
            }
            file.Flush();
            CheckHash(file, release);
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
