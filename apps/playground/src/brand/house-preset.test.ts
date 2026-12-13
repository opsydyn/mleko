import { expect, it } from "vitest";
import fc from "fast-check";
import { importMilk } from "@mleko/visuals";
import { skins } from "./brand";
import { houseFile, housePresets, takesHousePreset, type PresetOrigin } from "./house-preset";

const skin = fc.constantFrom(...skins);
const origin = fc.constantFrom<PresetOrigin>(...skins, "Chosen");

it("imports the Mleko preset with its orange dot and flare drawn as shapes", () => {
  const mleko = importMilk(housePresets.Mleko.text);
  const plain = importMilk(housePresets.Mleko.text.replaceAll(/_enabled=1/g, "_enabled=0"));
  if (mleko.kind !== "graph" || plain.kind !== "graph") throw new Error("expected a graph");
  // Each shape draws its fill, on projectM's rows between two row copies, and its outline.
  expect(mleko.scene.stages.length - plain.scene.stages.length).toBe(8);
  // The standard theme's is drawn by its own shapes, waves and composite shader too.
  expect(importMilk(housePresets.Standard.text).kind).toBe("graph");
});

it("hands each theme's own preset over as a .milk file", async () => {
  for (const name of skins) {
    const file = houseFile(name);
    expect(file.name).toBe(housePresets[name].name);
    expect(file.name).toMatch(/\.milk$/);
    expect(await file.text()).toBe(housePresets[name].text);
  }
});

it("swaps one theme's own preset for the other's and never a chosen one", () => {
  expect(takesHousePreset("Mleko", "Standard")).toBe(true);
  expect(takesHousePreset("Standard", "Mleko")).toBe(true);
  expect(takesHousePreset("Mleko", "Mleko")).toBe(false);
  fc.assert(fc.property(skin, (to) => !takesHousePreset(to, "Chosen")));
});

it("asks for nothing more once deck A wears the theme's preset", () => {
  fc.assert(
    fc.property(skin, origin, (to, from) => {
      const after = takesHousePreset(to, from) ? to : from;
      expect(takesHousePreset(to, after)).toBe(false);
    }),
  );
});
