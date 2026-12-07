export { ByteRange, type ContentRange } from "./byte-range.ts";
export { authenticated, connect, type Connection, protocolVersion } from "./client.ts";
export { Credentials } from "./credentials.ts";
export { MissingEnvelope, ProtocolFailure, unwrap } from "./envelope.ts";
export {
  type AudioStream,
  RangeNotSatisfiable,
  type StreamFailure,
  UnexpectedResponse,
} from "./stream.ts";
