// Runs parts of the small installer for installer.test.ts: one command per line on standard input, one JSON answer per line.
using System;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;

namespace TallySync.Setup
{
    internal static class InstallerCheck
    {
        private static void Main()
        {
            // The test server has a certificate of its own. The real program has no such line.
            ServicePointManager.ServerCertificateValidationCallback = delegate { return true; };
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                string[] a = line.Split(' ');
                string result;
                try { result = Run(a); }
                catch (SetupException e) { result = "problem: " + e.Message; }
                catch (OperationCanceledException) { result = "cancelled"; }
                Console.WriteLine(new JavaScriptSerializer().Serialize(result));
            }
        }

        private static string Run(string[] a)
        {
            if (a[0] == "verify") return Ed25519.Verify(Convert.FromBase64String(a[1]), Convert.FromBase64String(a[2]), Convert.FromBase64String(a[3])) ? "yes" : "no";
            if (a[0] == "choose") return Releases.Choose(Encoding.UTF8.GetString(Convert.FromBase64String(a[1])), Config.Platform, Config.Keys).Version;
            if (a[0] == "ask") return Releases.Ask(a[1], Config.Channel, Config.Platform);
            Release r = new Release { Version = "1.0.0", Sha256 = a[2], Size = long.Parse(a[3]) };
            string path = Path.GetTempFileName();
            try
            {
                long seen = 0;
                using (FileStream f = new FileStream(path, FileMode.Open, FileAccess.ReadWrite))
                    Releases.Download(a[1], r, f, delegate(long n) { seen = n; }, delegate { return a.Length > 4 && seen > long.Parse(a[4]); });
                return "saved " + new FileInfo(path).Length;
            }
            finally { File.Delete(path); }
        }
    }
}
