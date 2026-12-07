import { Data, Option } from "effect";

/** Which bytes of a file to ask for. Offsets count from 0 and `last` is included. */
export type ByteRange = Data.TaggedEnum<{
  /** From `first` to the end of the file. */
  From: { readonly first: number };
  /** From `first` to `last`, both included. */
  Span: { readonly first: number; readonly last: number };
  /** The final `length` bytes. */
  Suffix: { readonly length: number };
}>;

export const ByteRange = Data.taggedEnum<ByteRange>();

/** The `Range` request header for one range. This client never asks for several at once. */
export const rangeHeader = ByteRange.$match({
  From: ({ first }) => `bytes=${first}-`,
  Span: ({ first, last }) => `bytes=${first}-${last}`,
  Suffix: ({ length }) => `bytes=-${length}`,
});

/** What a 206 says it sent: bytes `first` to `last` of a file `total` long, if it knows. */
export type ContentRange = {
  readonly first: number;
  readonly last: number;
  readonly total: Option.Option<number>;
};

const sent = /^bytes (\d+)-(\d+)\/(\d+|\*)$/;
const unsatisfied = /^bytes \*\/(\d+)$/;

/** Reads a 206's `Content-Range`. A header in any other form reads as none. */
export const parseContentRange = (header: string): Option.Option<ContentRange> => {
  const [, first, last, total] = sent.exec(header) ?? [];
  if (first === undefined || last === undefined || total === undefined) return Option.none();
  return Option.some({
    first: Number(first),
    last: Number(last),
    total: total === "*" ? Option.none() : Option.some(Number(total)),
  });
};

/** Reads the file's length from a 416's `Content-Range`, which is `bytes *` and the length. */
export const parseUnsatisfiedLength = (header: string): Option.Option<number> =>
  Option.map(Option.fromNullishOr(unsatisfied.exec(header)?.[1]), Number);
