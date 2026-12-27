import { describe, expect, it } from "vitest";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function channelLuminance(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Design tokens WCAG 2.1 AA contrast", () => {
  it("meets >= 4.5:1 text contrast across light theme pairs", () => {
    const pairs: [string, string][] = [
      ["#141414", "#FAF9F6"], // primary ink on warm porcelain bg
      ["#141414", "#FFFFFF"], // primary ink on surface
      ["#4A4640", "#FAF9F6"], // secondary on warm bg
      ["#5E5850", "#FAF9F6"], // muted on warm bg
      ["#9A3412", "#FAF9F6"], // burnt-amber accent-text on warm bg
      ["#9A3412", "#FFFFFF"], // burnt-amber accent-text on surface
      ["#FAF9F6", "#141414"], // light text on obsidian CTA
      ["#7D5206", "#FDF4DC"], // warning status text
      ["#9E211B", "#FCE8E6"], // danger status text
      ["#245B17", "#E9F5DF"], // success status text
      ["#1A5191", "#E7F0FB"], // info status text
    ];

    for (const [fg, bg] of pairs) {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("meets >= 4.5:1 text contrast across dark theme pairs", () => {
    const pairs: [string, string][] = [
      ["#F6F3EE", "#11100E"], // primary on dark bg
      ["#F6F3EE", "#1A1815"], // primary on dark surface
      ["#CEC8BE", "#11100E"], // secondary on dark bg
      ["#A1998E", "#11100E"], // muted on dark bg
      ["#A1998E", "#1A1815"], // muted on dark surface
      ["#F4A261", "#11100E"], // warm amber accent-text on dark bg
      ["#141414", "#F4A261"], // dark ink on warm amber CTA
      ["#F2C96B", "#29200A"], // warning status text
      ["#F58982", "#2A1212"], // danger status text
      ["#8EE376", "#162611"], // success status text
      ["#83B8F7", "#101E2E"], // info status text
    ];

    for (const [fg, bg] of pairs) {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
