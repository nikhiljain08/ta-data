using System;
using System.Numerics;
using System.Security.Cryptography;

namespace TallySync.Setup
{
    /// <summary>
    /// Checks an Ed25519 signature (RFC 8032). .NET Framework has no Ed25519 of its own.
    /// Only public values are handled here, so this does not have to run in constant time. It cannot sign.
    /// </summary>
    internal static class Ed25519
    {
        private static readonly BigInteger P = BigInteger.Pow(2, 255) - 19;
        private static readonly BigInteger L = BigInteger.Pow(2, 252) + BigInteger.Parse("27742317777372353535851937790883648493");
        private static readonly BigInteger D = Mod(-121665 * Inverse(121666));
        private static readonly BigInteger SqrtMinus1 = BigInteger.ModPow(2, (P - 1) / 4, P);
        private static readonly Point Base = MakeBase();

        /// <summary>Extended coordinates: x = X/Z, y = Y/Z, T = XY/Z.</summary>
        private struct Point
        {
            public BigInteger X, Y, Z, T;
            public Point(BigInteger x, BigInteger y) { X = x; Y = y; Z = 1; T = Mod(x * y); }
        }

        public static bool Verify(byte[] key, byte[] message, byte[] signature)
        {
            if (key == null || message == null || signature == null || key.Length != 32 || signature.Length != 64) return false;
            byte[] r = Slice(signature, 0), s = Slice(signature, 32);
            BigInteger scalar = Number(s);
            // Without this a second valid signature could be made from the first.
            if (scalar >= L) return false;
            Point a;
            if (!Decode(key, out a)) return false;

            byte[] all = new byte[64 + message.Length];
            Buffer.BlockCopy(r, 0, all, 0, 32);
            Buffer.BlockCopy(key, 0, all, 32, 32);
            Buffer.BlockCopy(message, 0, all, 64, message.Length);
            byte[] hash;
            using (SHA512 sha = SHA512.Create()) hash = sha.ComputeHash(all);

            Point minusA = new Point(Mod(-a.X), a.Y);
            byte[] expected = Encode(Add(Multiply(Base, scalar), Multiply(minusA, Number(hash) % L)));
            for (int i = 0; i < 32; i++) if (expected[i] != r[i]) return false;
            return true;
        }

        private static BigInteger Mod(BigInteger v) { v %= P; return v.Sign < 0 ? v + P : v; }
        private static BigInteger Inverse(BigInteger v) { return BigInteger.ModPow(Mod(v), P - 2, P); }

        private static Point MakeBase()
        {
            BigInteger y = Mod(4 * Inverse(5)), x;
            Recover(y, false, out x);
            return new Point(x, y);
        }

        private static bool Recover(BigInteger y, bool odd, out BigInteger x)
        {
            BigInteger yy = Mod(y * y);
            BigInteger xx = Mod((yy - 1) * Inverse(D * yy + 1));
            x = BigInteger.ModPow(xx, (P + 3) / 8, P);
            if (Mod(x * x) != xx) x = Mod(x * SqrtMinus1);
            if (Mod(x * x) != xx) return false;
            if (x.IsZero && odd) return false;
            if (!x.IsEven != odd) x = P - x;
            return true;
        }

        private static bool Decode(byte[] bytes, out Point point)
        {
            byte[] b = (byte[])bytes.Clone();
            bool odd = (b[31] & 0x80) != 0;
            b[31] &= 0x7f;
            BigInteger y = Number(b), x;
            point = new Point();
            if (y >= P || !Recover(y, odd, out x)) return false;
            point = new Point(x, y);
            return true;
        }

        private static byte[] Encode(Point p)
        {
            BigInteger inv = Inverse(p.Z), x = Mod(p.X * inv), y = Mod(p.Y * inv);
            byte[] raw = y.ToByteArray(), o = new byte[32];
            Buffer.BlockCopy(raw, 0, o, 0, Math.Min(32, raw.Length));
            if (!x.IsEven) o[31] |= 0x80;
            return o;
        }

        private static Point Add(Point p, Point q)
        {
            BigInteger a = Mod((p.Y - p.X) * (q.Y - q.X)), b = Mod((p.Y + p.X) * (q.Y + q.X));
            BigInteger c = Mod(2 * p.T * q.T * D), d = Mod(2 * p.Z * q.Z);
            BigInteger e = b - a, f = d - c, g = d + c, h = b + a;
            Point o = new Point();
            o.X = Mod(e * f); o.Y = Mod(g * h); o.T = Mod(e * h); o.Z = Mod(f * g);
            return o;
        }

        private static Point Multiply(Point p, BigInteger n)
        {
            Point o = new Point(0, 1);
            while (!n.IsZero)
            {
                if (!n.IsEven) o = Add(o, p);
                p = Add(p, p);
                n >>= 1;
            }
            return o;
        }

        /// <summary>Little-endian and never negative.</summary>
        private static BigInteger Number(byte[] b)
        {
            byte[] c = new byte[b.Length + 1];
            Buffer.BlockCopy(b, 0, c, 0, b.Length);
            return new BigInteger(c);
        }

        private static byte[] Slice(byte[] b, int from)
        {
            byte[] o = new byte[32];
            Buffer.BlockCopy(b, from, o, 0, 32);
            return o;
        }
    }
}
