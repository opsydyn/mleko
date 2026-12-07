import { createHash } from "node:crypto";

import { expect, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";
import fc from "fast-check";

import { authParams, saltedToken, tokenWithSalt } from "./credentials.ts";
import { md5 } from "./md5.ts";

const text = (value: string) => new TextEncoder().encode(value);

it("matches the test suite in RFC 1321", () => {
  expect(md5(text(""))).toBe("d41d8cd98f00b204e9800998ecf8427e");
  expect(md5(text("a"))).toBe("0cc175b9c0f1b6a831c399e269772661");
  expect(md5(text("abc"))).toBe("900150983cd24fb0d6963f7d28e17f72");
  expect(md5(text("message digest"))).toBe("f96b697d7cb7938d525a2f31aaf161d0");
  expect(md5(text("abcdefghijklmnopqrstuvwxyz"))).toBe("c3fcd3d76192e4007dfb496cca67e13b");
  expect(md5(text("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"))).toBe(
    "d174ab98d277d9f5a5611c2c9f419d9f",
  );
  expect(md5(text("12345678901234567890".repeat(4)))).toBe("57edf4a22be3c955ac49da2e2107b67a");
});

// 55, 56 and 64 bytes are where the padding needs one block, then two, then two again.
it("agrees with Node's MD5 at every length around a block's edge", () => {
  for (let length = 0; length <= 130; length++) {
    const message = Uint8Array.from({ length }, (_, i) => (i * 37 + length) & 0xff);
    expect(md5(message)).toBe(createHash("md5").update(message).digest("hex"));
  }
});

it("agrees with Node's MD5 on any bytes", () => {
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 2000 }), (message) => {
      expect(md5(message)).toBe(createHash("md5").update(message).digest("hex"));
    }),
  );
});

// The example in the Subsonic API's own documentation.
it("makes the token the protocol documents for sesame and c19b2d", () => {
  const credentials = tokenWithSalt("joe", Redacted.make("sesame"), Redacted.make("c19b2d"));
  const params = authParams(credentials);
  expect("t" in params && Redacted.value(params.t)).toBe("26719a1196d2a940705a59634eb18eab");
});

it.effect("salts each token afresh, with 16 hexadecimal digits", () =>
  Effect.gen(function* () {
    const password = Redacted.make("sesame");
    const read = (params: ReturnType<typeof authParams>) => ({
      salt: "s" in params ? Redacted.value(params.s) : "",
      token: "t" in params ? Redacted.value(params.t) : "",
    });
    const first = read(authParams(yield* saltedToken("joe", password)));
    const second = read(authParams(yield* saltedToken("joe", password)));
    expect(first.salt).toMatch(/^[0-9a-f]{16}$/);
    expect(first.salt).not.toBe(second.salt);
    expect(first.token).toBe(createHash("md5").update(`sesame${first.salt}`).digest("hex"));
  }),
);
