import { expect, it } from "vitest";
import fc from "fast-check";
import { deskDesign, fitDesk } from "./dj-layout";

it("lays a landscape space out wide, a squarish one square and a portrait one tall", () => {
  // The desk's share of a laptop, a short laptop, a 4:3 tablet and a phone on its side.
  expect(fitDesk(1416, 780).layout).toBe("Wide");
  expect(fitDesk(1256, 605).layout).toBe("Wide");
  expect(fitDesk(1000, 650).layout).toBe("Wide");
  expect(fitDesk(828, 290).layout).toBe("Wide");
  // A square window and a tablet held upright.
  expect(fitDesk(684, 620).layout).toBe("Square");
  expect(fitDesk(752, 940).layout).toBe("Square");
  // A phone held upright.
  expect(fitDesk(374, 750).layout).toBe("Tall");
  expect(fitDesk(414, 800).layout).toBe("Tall");
});

it("chooses the arrangement with the largest type, unless a preferred one is nearly as large", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 300, max: 4000 }),
      fc.integer({ min: 300, max: 4000 }),
      (w, h) => {
        const type = (layout: keyof typeof deskDesign) =>
          deskDesign[layout].type *
          Math.min(w / deskDesign[layout].width, h / deskDesign[layout].height);
        const chosen = type(fitDesk(w, h).layout);
        for (const layout of ["Wide", "Square", "Tall"] as const)
          expect(chosen * 1.12 ** 2).toBeGreaterThanOrEqual(type(layout) - 1e-9);
      },
    ),
  );
});

it("never draws the desk larger than its space, and fills one of its two dimensions", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 400, max: 4000 }),
      fc.integer({ min: 400, max: 4000 }),
      (w, h) => {
        const { layout, unit } = fitDesk(w, h);
        const design = deskDesign[layout];
        expect(unit * design.width).toBeLessThanOrEqual(w + 1e-6);
        expect(unit * design.height).toBeLessThanOrEqual(h + 1e-6);
        const slack = Math.min(w - unit * design.width, h - unit * design.height);
        // Within the hundredth of a unit it is rounded down by.
        expect(slack).toBeLessThan(0.01 * Math.max(design.width, design.height));
      },
    ),
  );
});

it("grows in proportion with its space", () => {
  expect(fitDesk(1600, 880)).toEqual({ layout: "Wide", unit: 10 });
  expect(fitDesk(3200, 1760)).toEqual({ layout: "Wide", unit: 20 });
  expect(fitDesk(1200, 1340)).toEqual({ layout: "Square", unit: 10 });
  expect(fitDesk(900, 1800)).toEqual({ layout: "Tall", unit: 10 });
  // Height binds a wide desk on a very wide screen, and width a tall one on a very tall screen.
  expect(fitDesk(4000, 880)).toEqual({ layout: "Wide", unit: 10 });
  expect(fitDesk(450, 4000)).toEqual({ layout: "Tall", unit: 5 });
});

it("keeps a floor under the unit when there is almost no space, or none yet", () => {
  expect(fitDesk(0, 0).unit).toBe(2);
  expect(fitDesk(100, 50).unit).toBe(2);
});
