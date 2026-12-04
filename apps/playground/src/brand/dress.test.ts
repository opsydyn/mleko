import { expect, it } from "vitest";
import fc from "fast-check";
import { casedFor, dressedFor, mlekoDress } from "./dress";

const colourways = ["Graphite", "Cream", "Teal", "Signal", "Ash", "Silver"] as const;
const finishes = ["Brushed", "Satin", "Matte"] as const;
const dress = fc.record({
  colourway: fc.constantFrom(...colourways),
  finish: fc.constantFrom(...finishes),
});
const plain = (worn: { colourway: string; finish: string }) => ({ ...worn, undressed: null });

it("dresses any panel in the Mleko cream and puts it back when the theme goes", () => {
  fc.assert(
    fc.property(dress, (worn) => {
      const themed = dressedFor("Mleko", plain(worn));
      expect(themed).toMatchObject(mlekoDress);
      expect(themed.undressed).toEqual(worn);
      expect(dressedFor("Standard", themed)).toEqual(plain(worn));
    }),
  );
});

it("keeps a dress chosen while the theme was on", () => {
  fc.assert(
    fc.property(dress, dress, (worn, chosen) => {
      fc.pre(chosen.colourway !== mlekoDress.colourway || chosen.finish !== mlekoDress.finish);
      const themed = dressedFor("Mleko", plain(worn));
      expect(dressedFor("Standard", { ...themed, ...chosen })).toEqual(plain(chosen));
    }),
  );
});

it("remembers the first dress only, however often the theme is chosen", () => {
  fc.assert(
    fc.property(dress, (worn) => {
      const once = dressedFor("Mleko", plain(worn));
      expect(dressedFor("Mleko", once)).toBe(once);
      expect(dressedFor("Standard", plain(worn))).toEqual(plain(worn));
    }),
  );
});

it("puts the panel a case brings on at once when the theme is off", () => {
  fc.assert(
    fc.property(dress, dress, (worn, brought) => {
      expect(casedFor(brought, plain(worn))).toEqual(plain(brought));
    }),
  );
});

it("keeps the theme's panel in any case, and the case's comes back with the theme off", () => {
  fc.assert(
    fc.property(dress, dress, dress, (worn, brought, chosen) => {
      // However the panel was dressed while the theme was on, a case puts it back in cream.
      const themed = { ...dressedFor("Mleko", plain(worn)), ...chosen };
      const cased = casedFor(brought, themed);
      expect(cased).toMatchObject(mlekoDress);
      expect(dressedFor("Standard", cased)).toEqual(plain(brought));
    }),
  );
});
