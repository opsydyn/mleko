import { Data } from "effect";

// Which bytes of a file a request's Range header asks for. A player fetches a track's
// opening, seeks, and resumes with these, so they are answered exactly: RFC 9110, section 14.

/** What to send of a file `size` bytes long. */
type Asked = Data.TaggedEnum<{
  /** All of it, with 200: no Range header, or one this server does not act on. */
  Whole: {};
  /** `length` bytes from `offset`, with 206. */
  Part: { readonly offset: number; readonly length: number };
  /** Nothing, with 416: the range starts at or past the file's end. */
  Unsatisfiable: {};
}>;
export const Asked = Data.taggedEnum<Asked>();

const single = /^bytes=(\d*)-(\d*)$/;

/**
 * The part of a file a Range header asks for. A header that is not one range of bytes,
 * such as several ranges at once, is not acted on, and the whole file is sent, as the
 * RFC allows.
 */
export const asked = (header: string | undefined, size: number): Asked => {
  const match = header === undefined ? null : single.exec(header.trim());
  if (match === null) return Asked.Whole();
  const [, first = "", last = ""] = match;
  if (first === "" && last === "") return Asked.Whole();
  // `bytes=-n`: the last n bytes, or the whole file if it is shorter than that.
  if (first === "") {
    const length = Math.min(Number(last), size);
    return length === 0 ? Asked.Unsatisfiable() : Asked.Part({ offset: size - length, length });
  }
  const offset = Number(first);
  if (offset >= size) return Asked.Unsatisfiable();
  const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
  // An end before its start is not a range at all, and is not acted on.
  return end < offset ? Asked.Whole() : Asked.Part({ offset, length: end - offset + 1 });
};

/** The Content-Range that goes with a part. */
export const contentRange = (part: { offset: number; length: number }, size: number) =>
  `bytes ${part.offset}-${part.offset + part.length - 1}/${size}`;
