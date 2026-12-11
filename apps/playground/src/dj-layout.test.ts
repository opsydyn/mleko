import { expect, it } from "vitest";
import fc from "fast-check";
import { comfortableType, deskDesign, fitDesk, programColumns, worthSwitching } from "./dj-layout";

it("lays a landscape space out wide, a squarish one square, a portrait one tall and a short one low", () => {
  // The desk's share of a laptop, a short laptop, a 4:3 tablet and a phone on its side.
  expect(fitDesk(1416, 780).layout).toBe("Wide");
  expect(fitDesk(1256, 605).layout).toBe("Wide");
  expect(fitDesk(1000, 650).layout).toBe("Wide");
  // A square window and a tablet held upright.
  expect(fitDesk(684, 620).layout).toBe("Square");
  expect(fitDesk(752, 940).layout).toBe("Square");
  // A phone on its side, and a small landscape window.
  expect(fitDesk(828, 310).layout).toBe("Low");
  expect(fitDesk(900, 500).layout).toBe("Low");
  // A phone held upright.
  expect(fitDesk(374, 750).layout).toBe("Tall");
  expect(fitDesk(414, 800).layout).toBe("Tall");
});

it("folds to the low desk only when no full arrangement reads comfortably", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 200, max: 4000 }),
      fc.integer({ min: 200, max: 4000 }),
      (w, h) => {
        const type = (layout: keyof typeof deskDesign) =>
          deskDesign[layout].type *
          Math.min(w / deskDesign[layout].width, h / deskDesign[layout].height);
        const chosen = fitDesk(w, h).layout;
        const full = ["Wide", "Square", "Tall"] as const;
        const best = Math.max(...full.map(type));
        if (chosen === "Low") {
          expect(best).toBeLessThan(comfortableType * worthSwitching);
          expect(type("Low")).toBeGreaterThan(best / worthSwitching ** 2);
        } else {
          // No full arrangement is passed over for one only a little larger, twice at most.
          expect(type(chosen) * worthSwitching ** 2).toBeGreaterThanOrEqual(best - 1e-9);
          expect(type(chosen) >= comfortableType || type("Low") <= type(chosen)).toBe(true);
        }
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

it("does not lose a hundredth of a unit to floating point", () => {
  // 918 / 180 is 5.1, which times 100 is 509.99… in floating point.
  expect(fitDesk(460, 918)).toEqual({ layout: "Tall", unit: 5.1, spare: 0 });
});

it("grows in proportion with its space", () => {
  expect(fitDesk(1600, 880)).toEqual({ layout: "Wide", unit: 10, spare: 0 });
  expect(fitDesk(3200, 1760)).toEqual({ layout: "Wide", unit: 20, spare: 0 });
  expect(fitDesk(1200, 1340)).toEqual({ layout: "Square", unit: 10, spare: 0 });
  expect(fitDesk(900, 1800)).toEqual({ layout: "Tall", unit: 10, spare: 0 });
  // Height binds a wide desk on a very wide screen, and width a tall one on a very tall screen.
  expect(fitDesk(4000, 880)).toEqual({ layout: "Wide", unit: 10, spare: 0 });
  expect(fitDesk(1000, 380)).toEqual({ layout: "Low", unit: 5, spare: 0 });
  expect(fitDesk(450, 4000)).toEqual({ layout: "Tall", unit: 5, spare: 620 });
});

it("keeps a floor under the unit when there is almost no space, or none yet", () => {
  expect(fitDesk(0, 0).unit).toBe(2);
  expect(fitDesk(100, 50).unit).toBe(2);
});

it("counts the whole units of height a space has over what the desk was drawn for", () => {
  // A tablet held upright: the square desk fills its width, with height to spare.
  expect(fitDesk(750, 943)).toEqual({ layout: "Square", unit: 6.25, spare: 16 });
  // A phone held upright, and the same phone with its browser's bars showing.
  expect(fitDesk(374, 769).spare).toBe(5);
  expect(fitDesk(374, 598).spare).toBe(0);
  fc.assert(
    fc.property(
      fc.integer({ min: 400, max: 4000 }),
      fc.integer({ min: 400, max: 4000 }),
      (w, h) => {
        const { layout, unit, spare } = fitDesk(w, h);
        expect(Number.isInteger(spare)).toBe(true);
        expect(spare).toBeGreaterThanOrEqual(0);
        // All of it is height the desk does not use.
        expect((deskDesign[layout].height + spare) * unit).toBeLessThanOrEqual(h + 1e-6);
      },
    ),
  );
});

it("stands the program keys in two rows of five wherever the desk has the height", () => {
  // Beside the wide desk's readings, and under the low desk's waveform, there always is.
  expect(programColumns("Wide", 0)).toBe(5);
  expect(programColumns("Low", 0)).toBe(5);
  // On the upright desks a second row is taken from the picture, which keeps its height
  // in a space with none to spare.
  expect(programColumns("Square", 0)).toBe(10);
  expect(programColumns("Square", 7)).toBe(10);
  expect(programColumns("Square", 8)).toBe(5);
  expect(programColumns("Tall", 4)).toBe(10);
  expect(programColumns("Tall", 5)).toBe(5);
});
