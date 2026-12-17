import { describe, expect, it } from "vitest";
import { StreamDecoder, decodeBody } from "../src/tally/decode";

const b = (...n: number[]) => Uint8Array.from(n);
const utf8 = (s: string) => new Uint8Array(Buffer.from(s, "utf8"));
const cat = (...p: Uint8Array[]) => Uint8Array.from(p.flatMap((x) => [...x]));

describe("decodeBody", () => {
  it("decodes plain ASCII and UTF-8 multibyte correctly", () => {
    expect(decodeBody(utf8("<A>héllo ₹ 😀 日本</A>"))).toBe("<A>héllo ₹ 😀 日本</A>");
  });
  it("a valid UTF-8 body is never run through cp1252", () => {
    // C3 A9 is e-acute in UTF-8 but 'Ã©' in cp1252
    expect(decodeBody(b(0xc3, 0xa9))).toBe("é");
  });
  it("falls back to cp1252 for Product® (0xAE alone)", () => {
    expect(decodeBody(cat(utf8("Product"), b(0xae)))).toBe("Product®");
  });
  it("cp1252 0x80-0x9F map: euro, smart quotes, dashes, trademark", () => {
    expect(decodeBody(b(0x80, 0x91, 0x92, 0x93, 0x94, 0x96, 0x97, 0x99, 0x85, 0x95))).toBe("€‘’“”–—™…•");
    expect(decodeBody(b(0x8a, 0x8c, 0x8e, 0x9a, 0x9c, 0x9e, 0x9f))).toBe("ŠŒŽšœžŸ");
  });
  it("cp1252 0xA0-0xFF map to the identical code point", () => {
    const all = Uint8Array.from({ length: 96 }, (_, i) => 0xa0 + i);
    expect(decodeBody(cat(b(0xff), all))).toBe("ÿ" + String.fromCharCode(...Array.from(all)));
  });
  it.each([0x81, 0x8d, 0x8f, 0x90, 0x9d])("undefined cp1252 byte 0x%s maps to U+FFFD", (x) => {
    expect(decodeBody(b(0x41, x, 0x42))).toBe("A\ufffdB");
  });
  it("invalid UTF-8 anywhere makes the whole body cp1252", () => {
    expect(decodeBody(cat(utf8("é"), b(0xae)))).toBe("Ã©®");
  });
  it("strips a UTF-8 BOM (valid UTF-8)", () => {
    expect(decodeBody(cat(b(0xef, 0xbb, 0xbf), utf8("<A/>")))).toBe("<A/>");
  });
  it("strips a UTF-8 BOM before a cp1252 body", () => {
    expect(decodeBody(cat(b(0xef, 0xbb, 0xbf), utf8("<A>"), b(0xae), utf8("</A>")))).toBe("<A>®</A>");
  });
  it("only strips one BOM at the start", () => {
    expect(decodeBody(cat(b(0xef, 0xbb, 0xbf), b(0xef, 0xbb, 0xbf), utf8("x")))).toBe("\ufeffx");
  });
  it("empty input is empty string", () => {
    expect(decodeBody(new Uint8Array())).toBe("");
  });
  it("overlong, surrogate and truncated UTF-8 are invalid (cp1252 path)", () => {
    expect(decodeBody(b(0xc0, 0xaf))).toBe("À¯");
    expect(decodeBody(b(0xed, 0xa0, 0x80))).toBe("í\u00a0\u20ac");
    expect(decodeBody(b(0xe2, 0x82))).toBe("â‚");
  });
  it("NUL and control bytes pass through unchanged", () => {
    expect(decodeBody(b(0, 1, 0x41))).toBe("\u0000\u0001A");
  });
});

describe("StreamDecoder", () => {
  const feed = (chunks: Uint8Array[]) => {
    const d = new StreamDecoder();
    return chunks.map((c) => d.push(c)).join("") + d.end();
  };
  const splitEvery = (bytes: Uint8Array, n: number) => {
    const out: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; i += n) out.push(bytes.subarray(i, i + n));
    return out;
  };
  it.each([1, 2, 3, 5])("multibyte characters split across chunks of %i bytes stay correct", (n) => {
    const s = "a₹b😀c日本é";
    expect(feed(splitEvery(utf8(s), n))).toBe(s);
  });
  it("holds back an incomplete tail and releases it with the next chunk", () => {
    const d = new StreamDecoder();
    expect(d.push(b(0x41, 0xe2, 0x82))).toBe("A");
    expect(d.push(b(0xac))).toBe("€");
    expect(d.end()).toBe("");
  });
  it("first chunk invalid UTF-8 switches the whole stream to cp1252", () => {
    const d = new StreamDecoder();
    expect(d.push(cat(utf8("x"), b(0xae)))).toBe("x®");
    // C3 A9 would be a valid UTF-8 e-acute, but the stream is already cp1252
    expect(d.push(b(0xc3, 0xa9))).toBe("Ã©");
    expect(d.mode).toBe("cp1252");
  });
  it("invalid byte in a later chunk of a UTF-8 stream decodes as cp1252 for that byte only", () => {
    const d = new StreamDecoder();
    expect(d.push(utf8("é"))).toBe("é");
    expect(d.push(cat(utf8("P"), b(0xae), utf8("é")))).toBe("P®é");
    expect(d.mode).toBe("utf8");
  });
  it("truncated sequence at end of stream is decoded leniently, not dropped", () => {
    const d = new StreamDecoder();
    expect(d.push(b(0x41, 0xe2, 0x82))).toBe("A");
    expect(d.end()).toBe("â‚");
  });
  it("BOM at the start is stripped, even when split across chunks", () => {
    expect(feed([b(0xef), b(0xbb), b(0xbf, 0x41)])).toBe("A");
    expect(feed([b(0xef, 0xbb, 0xbf), utf8("<A/>")])).toBe("<A/>");
  });
  it("first chunk of only a lone lead byte is held, then decides the mode on the next push", () => {
    expect(feed([b(0xc3), b(0xa9)])).toBe("é");
  });
  it("empty chunks are harmless; push after end throws", () => {
    const d = new StreamDecoder();
    expect(d.push(new Uint8Array())).toBe("");
    d.end();
    expect(() => d.push(b(1))).toThrow();
  });
  it("matches decodeBody for random valid UTF-8 at random chunk sizes", () => {
    const s = Array.from({ length: 2000 }, (_, i) => String.fromCodePoint([0x41, 0xe9, 0x20b9, 0x1f600, 0x65e5][i % 5]!)).join("");
    for (const n of [1, 7, 64, 1000]) expect(feed(splitEvery(utf8(s), n))).toBe(s);
  });
});
