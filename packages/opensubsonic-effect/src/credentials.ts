import { Data, Redacted } from "effect";

/**
 * The three ways the protocol lets a client say who it is. A server that advertises
 * `apiKeyAuthentication` takes an API key; the others take a token made from the password
 * and a salt, or, for old servers and tests only, the password itself.
 */
export type Credentials = Data.TaggedEnum<{
  /** A key the server issued. The protocol forbids sending a username with it. */
  ApiKey: { readonly apiKey: Redacted.Redacted };
  /** `token` is the hex MD5 of the password followed by `salt`. The caller computes it. */
  Token: {
    readonly username: string;
    readonly token: Redacted.Redacted;
    readonly salt: Redacted.Redacted;
  };
  /** The password, sent hex-encoded. That hides it from a glance and from nothing else. */
  Password: { readonly username: string; readonly password: Redacted.Redacted };
}>;

export const Credentials = Data.taggedEnum<Credentials>();

const hex = (text: string) =>
  Array.from(new TextEncoder().encode(text), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * The query parameters that carry the credentials. The secret ones stay `Redacted`: the
 * HTTP client sends what is inside and prints `<redacted>` in errors, logs and traces.
 */
export const authParams = Credentials.$match({
  ApiKey: ({ apiKey }) => ({ apiKey }),
  Token: ({ username, token, salt }) => ({ u: username, t: token, s: salt }),
  Password: ({ username, password }) => ({
    u: username,
    p: Redacted.make(`enc:${hex(Redacted.value(password))}`),
  }),
});
