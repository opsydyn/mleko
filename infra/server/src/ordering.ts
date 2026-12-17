// How the library's names are matched and ordered, by tracks, albums and artists alike.

/** How a name is ordered, and text matched: without regard to case, or to space around it. */
export const sortOf = (title: string) => title.trim().toLowerCase();

/** A name as it is matched, or nothing where none is given. */
export const sorted = (said: string | undefined) => (said === undefined ? undefined : sortOf(said));

/** A year as a number: the first four digits of what the tags gave, or nothing. */
export const yearOf = (year: string | undefined): number | undefined => {
  const digits = /^\d{4}/.exec(year ?? "")?.[0];
  return digits === undefined ? undefined : Number(digits);
};

export const level = <A>(a: A, b: A) => (a === b ? 0 : a < b ? -1 : 1);

/**
 * A thing's place in an order: what it says in the order's column, or null where it says
 * nothing, then two names that settle things the column leaves level.
 */
export type Place = readonly [key: string | number | null, first: string, second: string];

/**
 * How two places stand in an order: -1 where the first comes first. One that says
 * nothing in the column comes last whichever way the order runs.
 */
export const standing =
  ({ descending }: { readonly descending: boolean }) =>
  (a: Place, b: Place) =>
    a[0] === null || b[0] === null
      ? Number(a[0] === null) - Number(b[0] === null) || level(a[1], b[1]) || level(a[2], b[2])
      : level(a[0], b[0]) * (descending ? -1 : 1) || level(a[1], b[1]) || level(a[2], b[2]);
