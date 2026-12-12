export { ByteRange, type ContentRange, parseContentRange, rangeHeader } from "./byte-range.ts";
export { authenticated, connect, type Connection, protocolVersion } from "./client.ts";
export { Credentials, saltedToken, tokenWithSalt } from "./credentials.ts";
export { MissingEnvelope, ProtocolFailure, unwrap } from "./envelope.ts";
export {
  type MediaFailure,
  type MediaResponse,
  RangeNotSatisfiable,
  UnexpectedResponse,
} from "./stream.ts";
export { type Client, songFile, songFileOf } from "./song-file.ts";
