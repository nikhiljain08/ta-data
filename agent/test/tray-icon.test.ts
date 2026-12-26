import { describe, expect, it } from "vitest";
import { TRAY_ICONS } from "../src/main/tray-icon";

describe("tray icon", () => {
  it("has a PNG for 100, 150 and 200 % display scale, each the size it claims", () => {
    expect(TRAY_ICONS.map((i) => [i.scale, i.size])).toEqual([[1, 16], [1.5, 24], [2, 32]]);
    for (const i of TRAY_ICONS) {
      const png = Buffer.from(i.dataUrl.replace(/^data:image\/png;base64,/, ""), "base64");
      expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
      // IHDR: width and height are the first two 4-byte numbers after the 16-byte signature and chunk header.
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([i.size, i.size]);
    }
  });
});
