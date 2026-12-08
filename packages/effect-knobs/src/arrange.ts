import { Array as Arr, Boolean as Bool, Data, Match, Option } from "effect";

// Where the modules sit in a rack, and the rules for moving them: a module goes anywhere
// there is room for it, and a row never holds more units than it has. The caller owns the
// order. These say what the user's move would make of it, or why it cannot be made.

/** A module as the rack sees it: how wide it is, in units, and what it is called. */
export interface Module {
  readonly id: string;
  /** What a screen reader calls it, e.g. "Filter". */
  readonly label: string;
  readonly width: number;
}

/** The rack's rows, top to bottom, each left to right. */
export type Rows = ReadonlyArray<ReadonlyArray<Module>>;

export type Arrangement = Data.TaggedEnum<{
  Moved: { readonly rows: Rows };
  Refused: { readonly reason: string };
}>;
export const Arrangement = Data.taggedEnum<Arrangement>();

/** Which way an arrow key asks a lifted module to go. */
export type Nudge = "Left" | "Right" | "Up" | "Down";

/** Where a module is: the module, its row and its place in that row, from 0. */
export interface Place {
  readonly module: Module;
  readonly row: number;
  readonly index: number;
}

const units = (row: ReadonlyArray<Module>) => row.reduce((sum, module) => sum + module.width, 0);

/** How many units a row has left. */
export const unitsFree = (row: ReadonlyArray<Module>, room: number) => room - units(row);

const plural = (count: number, one: string, many: string) =>
  `${count} ${Bool.match(count === 1, { onTrue: () => one, onFalse: () => many })}`;

const inRow = (row: ReadonlyArray<Module>, r: number, id: string): Option.Option<Place> =>
  Option.map(
    Arr.findFirstIndex(row, (module) => module.id === id),
    (index) => ({
      module: row[index]!,
      row: r,
      index,
    }),
  );

/** Where a module is in the rack, if it is there. */
export const findModule = (rows: Rows, id: string): Option.Option<Place> =>
  Arr.findFirst(rows, (row, r) => inRow(row, r, id));

const refuse = (reason: string) => Arrangement.Refused({ reason });

const without = (rows: Rows, place: Place): Rows =>
  rows.map((row, r) =>
    Bool.match(r === place.row, {
      onTrue: () => Arr.remove(row, place.index),
      onFalse: () => row,
    }),
  );

// The module, taken out of its row and put into `row` at `index` if that row has room.
const place = (rows: Rows, room: number, at: Place, row: number, index: number) => {
  const rest = without(rows, at);
  const target = rest[row]!;
  const free = unitsFree(target, room);
  return Bool.match(at.module.width <= free, {
    onTrue: () =>
      Arrangement.Moved({
        rows: rest.map((line, r) =>
          Bool.match(r === row, {
            onTrue: () =>
              Arr.insertAt(line, Math.min(index, line.length), at.module).pipe(
                Option.getOrElse(() => [...line, at.module]),
              ),
            onFalse: () => line,
          }),
        ),
      }),
    onFalse: () =>
      refuse(
        `Row ${row + 1} has ${plural(free, "unit", "units")} free. ` +
          `${at.module.label} needs ${at.module.width}.`,
      ),
  });
};

const located = (rows: Rows, id: string, then: (at: Place) => Arrangement) =>
  Option.match(findModule(rows, id), {
    onNone: () => refuse("There is no such module."),
    onSome: then,
  });

/**
 * The rack with a module moved to `index` in `row`, both counted from 0. An index past
 * the end of the row puts it last.
 */
export const moveModule = (
  rows: Rows,
  room: number,
  id: string,
  row: number,
  index: number,
): Arrangement =>
  located(rows, id, (at) =>
    Bool.match(row >= 0 && row < rows.length, {
      onTrue: () => place(rows, room, at, row, index),
      onFalse: () => refuse(`The rack has ${plural(rows.length, "row", "rows")}.`),
    }),
  );

// Where a module that starts `offset` units in would sit in another row: at the gap
// between modules nearest that offset.
const nearest = (row: ReadonlyArray<Module>, offset: number) => {
  const gaps = row.reduce<ReadonlyArray<number>>(
    (edges, module) => [...edges, edges[edges.length - 1]! + module.width],
    [0],
  );
  return gaps.reduce(
    (best, edge, i) =>
      Bool.match(Math.abs(edge - offset) < Math.abs(gaps[best]! - offset), {
        onTrue: () => i,
        onFalse: () => best,
      }),
    0,
  );
};

/** The rack after an arrow key moves a lifted module one place. */
export const nudgeModule = (rows: Rows, room: number, id: string, nudge: Nudge): Arrangement =>
  located(rows, id, (at) => {
    const name = at.module.label;
    const line = rows[at.row]!;
    const offset = units(line.slice(0, at.index));
    const across = (row: number) => place(rows, room, at, row, nearest(rows[row]!, offset));
    return Match.value(nudge).pipe(
      Match.when("Left", () =>
        Bool.match(at.index === 0, {
          onTrue: () => refuse(`${name} is first in row ${at.row + 1}.`),
          onFalse: () => place(rows, room, at, at.row, at.index - 1),
        }),
      ),
      Match.when("Right", () =>
        Bool.match(at.index === line.length - 1, {
          onTrue: () => refuse(`${name} is last in row ${at.row + 1}.`),
          onFalse: () => place(rows, room, at, at.row, at.index + 1),
        }),
      ),
      Match.when("Up", () =>
        Bool.match(at.row === 0, {
          onTrue: () => refuse(`${name} is in the top row.`),
          onFalse: () => across(at.row - 1),
        }),
      ),
      Match.when("Down", () =>
        Bool.match(at.row === rows.length - 1, {
          onTrue: () => refuse(`${name} is in the bottom row.`),
          onFalse: () => across(at.row + 1),
        }),
      ),
      Match.exhaustive,
    );
  });

/** Where a module is, in words, e.g. "Filter, row 2, position 3 of 5." */
export const placeOf = (rows: Rows, id: string) =>
  Option.match(findModule(rows, id), {
    onNone: () => "",
    onSome: (at) =>
      `${at.module.label}, row ${at.row + 1}, position ${at.index + 1} of ${rows[at.row]!.length}.`,
  });
