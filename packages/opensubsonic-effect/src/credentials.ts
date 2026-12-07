import { Data, Effect, Redacted } from "effect";

import { md5 } from "./md5.ts";

/**
 * The three ways the protocol lets a client say who it is. A server that advertises
 * `apiKeyAuthentication` takes an API key; the others take a token made from the password
 * and a salt, or, for old servers and tests only, the password itself.
 */
export type Credentials = Data.TaggedEnum<{
  /** A key the server issued. The protocol forbids sending a username with it. */
  ApiKey: { readonly apiKey: Redacted.Redacted };
  /** `token` is the hex MD5 of the password followed by `salt`. `saltedToken` makes one. */
  Token: {
    readonly username: string;
    readonly token: Redacted.Redacted;
    readonly salt: Redacted.Redacted;
  };
  /** The password, sent hex-encoded. That hides it from a glance and from nothing else. */
  Password: { readonly username: string; readonly password: Redacted.Redacted };
}>;

export const Credentials = Data.taggedEnum<Credentials>();

const hexBytes = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const hex = (text: string) => hexBytes(new TextEncoder().encode(text));

/** Token credentials for `password` with the salt given, which the protocol wants random. */
export const tokenWithSalt = (
  username: string,
  password: Redacted.Redacted,
  salt: Redacted.Redacted,
): Credentials =>
  Credentials.Token({
    username,
    salt,
    token: Redacted.make(
      md5(new TextEncoder().encode(Redacted.value(password) + Redacted.value(salt))),
    ),
  });

/**
 * Token credentials for `password` with a fresh random salt of 16 hexadecimal digits, so
 * the password itself is never sent. A token and its salt still let whoever sees them log
 * in as the user, so they are as secret as the password.
 */
export const saltedToken = (username: string, password: Redacted.Redacted) =>
  Effect.sync(() =>
    tokenWithSalt(
      username,
      password,
      Redacted.make(hexBytes(crypto.getRandomValues(new Uint8Array(8)))),
    ),
  );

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
