import { describe, expect, it } from "vitest";
import { accentOptions, defaultSettings, normalizeSettings } from "./settings";

describe("appearance settings", () => {
  it("provides three named accent styles and stable defaults", () => {
    expect(accentOptions.map((item) => item.value)).toEqual(["bamboo", "indigo", "cinnabar"]);
    expect(defaultSettings).toMatchObject({
      theme: "system",
      accent: "bamboo",
      fontSize: 15,
      paperTexture: true,
    });
  });

  it("normalizes persisted settings and falls back safely for invalid values", () => {
    expect(
      normalizeSettings({
        theme: "dark",
        accent: "indigo",
        fontSize: 30,
        paperTexture: false,
        closeToTray: true,
        autostart: true,
      }),
    ).toEqual({
      theme: "dark",
      accent: "indigo",
      fontSize: 22,
      paperTexture: false,
      closeToTray: true,
      autostart: true,
    });

    const legacy = normalizeSettings({ fontSize: 9, accent: "unknown" as never, paperTexture: undefined });
    expect(legacy.fontSize).toBe(12);
    expect(legacy.accent).toBe("bamboo");
    expect(legacy.paperTexture).toBe(true);
    expect(normalizeSettings(null)).toEqual(defaultSettings);
  });
});
