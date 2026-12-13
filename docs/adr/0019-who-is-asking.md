# Who is asking: login for Mleko's own server

Accepted, 13 December 2026: option A, as proposed, and built the same day. It sets who may do what on a server that holds someone's music, and it was the last thing between the server of [ADR 0014](0014-own-server-feasibility.md) to [ADR 0018](0018-tags-on-import.md) and a deploy. The server is still not deployed; that waits for its own decision.

## Context

Every route on the server answers anyone who can reach it. That includes importing a track, rewriting a track's details, and streaming every file in the bucket. On this machine that harms nobody. Deployed, it would be an open upload to a paid bucket and an open music library.

### Who the callers are

1. **A listener, in the Player.** A page in a browser, which may be served from a different address than the server. It searches, reads a track's details and streams its audio by byte range. Later it sends its stars and playlists ([ADR 0015](0015-listener-log.md)), which only mean anything if the server knows which listener they belong to.
2. **The owner, importing.** A script or command line that sends files and asks for tags to be read again. It is not a browser.
3. **Later, other music apps.** The server is meant to answer OpenSubsonic. Those apps sign in the OpenSubsonic way, and cannot be sent through a browser to sign in.

### Does Effect have OAuth?

No. Effect 4.2.1, which this repository uses, has no OAuth or OpenID Connect flow, as a client or as a server. I searched its source. What it does have is most of what a login is built from:

- `effect/jose` signs and verifies tokens (JWT), and can fetch and cache a provider's public keys.
- `effect/http-api` declares bearer, API-key and basic schemes, and middleware that turns one into "who is asking".
- `Redacted` and `Config.redacted` keep a secret out of logs.

The sign-in flow itself, with its redirects, state and provider quirks, would come from somewhere else. Alchemy Domain's own guidance points at the better-auth library for that, and Alchemy can declare Cloudflare Access in front of a Worker.

### What OpenSubsonic needs

The older OpenSubsonic sign-in sends a hash of the password and a salt. To check it, a server must keep each password in a form it can read back, which is exactly what a server should not do. The newer `apiKeyAuthentication` extension sends a key instead. The Player's OpenSubsonic client already knows both.

So whatever a listener uses to sign in, an app that speaks OpenSubsonic to our server needs a key. Keys are needed sooner or later whichever way the rest goes.

## Options

**A. Keys the server issues.** The owner has one key, set when the server is deployed. With it they make a key for each listener or app. A caller sends its key with every request. The server keeps only a hash of each.

- For: small, no new dependency, works for all three callers, and is what OpenSubsonic apps need anyway. No passwords exist to leak.
- Against: a key is typed or pasted once into the Player, which is less familiar than "sign in". Sharing a library means handing someone a key. A leaked key works until it is revoked.

**B. A sign-in library (better-auth), with OAuth providers.** Listeners sign in with a password, or with Google, GitHub and the like. The library keeps users and sessions in D1.

- For: familiar sign-in, password reset, many listeners, and the path Alchemy Domain documents.
- Against: a sizeable dependency in the one place that must be right. Sessions are cookies, which are awkward between a Player and a server at different addresses. It does nothing for the importer or for OpenSubsonic apps, which still need keys. OAuth providers each need an application registered and its secret kept.

**C. Cloudflare Access in front of the server.** Cloudflare signs people in before a request reaches the Worker, and the Worker checks the token Cloudflare attaches, with `effect/jose`.

- For: no login code of ours at all, and strong sign-in.
- Against: it ties the server to one Cloudflare product and its setup. A browser page calling a server behind Access from another address is fragile. OpenSubsonic apps cannot pass through it. Listeners must be people the owner's Cloudflare account knows.

## Decision

**Build A now, in a shape that B or C can be added to without changing the model.**

- **The model knows an actor, not a credential.** A request reaches the model with who is asking and what they are: the owner, or a listener with an id. Importing and re-reading tags are for the owner. Searching, reading and streaming are for any actor. This is Alchemy Domain's request context and middleware, and `decide` will not type-check for a command that has no actor.
- **A key is one way to become an actor.** The Worker turns a bearer key into an actor and hands it to the model. A session from a sign-in library, or a token from Cloudflare Access, would be a second and third way to make the same actor, added beside it.
- **Keys are random, shown once and kept as a hash.** The owner's key is a secret of the deploy. Listener and app keys are made and revoked by the owner through the model, so each has a record of when it was made and revoked.
- **Every route asks, including audio.** The Player already fetches audio itself, so it can send a key with each range. A track's address is then no use to anyone without a key.
- **The Player keeps a key only for the visit unless told otherwise.** Today it keeps no password at all. Remembering a key on a device is a choice the listener makes, since anything a page stores can be read by a script on that page.
- **OAuth is not built now.** It becomes worth its weight when there are listeners who should sign themselves up. It would then make actors the same way, and keys would remain for apps and the importer.

## What would change my mind

- If the server is meant for many listeners who sign themselves up, B should come first, since handing out keys does not scale to strangers.
- If the server will only ever be reached by its owner, from addresses Cloudflare already guards, C alone is less code than A.
- If a key check on every byte range proves slow, since each is a lookup, the Worker would exchange a key for a short-lived signed token and check that instead. `effect/jose` does this without a lookup.

## What this design does not settle

- **Limits.** How large an upload may be, and how many requests a key may make. An open server needs both; a keyed one still wants the first.
- **Which listener a star belongs to.** The actor's id is what the listener log would be filed under. That joins ADR 0015 to this one and is not worked out here.
- **Answering OpenSubsonic.** Keys make it possible. The routes are their own piece of work.
- **Sharing one track or playlist with someone who has no key.**

## What was built

- **An actor.** `actor.ts` declares the owner and a listener with an id, the request context that carries one to wherever a command is decided, and the middleware that says a command or query needs one. Every command, and the track search, declares it. A command sent without an actor does not compile, in the Worker or in a story.
- **Owner-only commands.** Importing a track, reading its tags again, issuing a key and revoking one each reject with `NotOwner` for anyone else. The check is in `decide`, so it holds however the command arrives.
- **A ring of keys.** `keys.ts` is one aggregate that holds every key the owner has issued: its id, its listener, when it was made and when it was revoked. A key's id is the SHA-256 of the key. The key itself is never stored, so nothing the model holds can be sent back as a key. A revoked key stays on the ring and can never be issued again.
- **A door.** `door.ts` names each request as one of eleven things and says who each is for: nobody (a browser's preflight only), any actor, or the owner. The Worker answers nothing that was not named there, so a route cannot be added without saying who it is for. The owner's uploads are refused at the door, before a byte is stored, as well as in the model.
- **Keys over HTTP, for the owner.** `POST /keys?listener=<name>` makes a key of 256 random bits and answers with it once. `GET /keys` lists ids, never keys. `DELETE /keys/<id>` revokes one. A revoked key stops working on the next request, because the ring is read from the aggregate itself and not from a view that lags.
- **The owner's key is a secret of the deploy**, `MLEKO_OWNER_KEY`. A key shorter than 32 characters matches nothing, so a careless one locks the owner out instead of letting a guesser in. Locally it lives in `infra/server/.env`, which git ignores.
- **What a stranger is told.** Every route answers a caller it does not know with `401` and `{"mleko":{"asks":"key"}}`, a route that does not exist included. That says what kind of server this is and nothing else.
- **The Player.** A Mleko server takes what is typed where the password goes as its key, and the field now says so. The Player first asks the address what it is, with no key. Only an address that answers as a Mleko server is then sent the key, so a password typed for some other server is never sent in the clear. It says "did not accept that key", "asks for a key" or "no longer accepts that key" as the case is. The key is held only while the page is open, as a password already was. A username is no longer demanded, since a Mleko server has no use for one.

One thing differs from the proposal. Reading one track's summary is guarded at the door and not also in the model, because the Worker reads the view directly and a view's own check would need a second handler. The search and every command are guarded in both places.

After this was built, the library was put behind a flag. The Player shows its Library key, its panel and its mention on the empty display only with `?library` in the address. Without it the Player looks as it did before there was a library. A browser test checks both.

## Evidence

- 67 tests of the server pass, 16 of them new for the door and 6 new stories for keys and owner-only commands. They cover every route's name, who each is for, a listener refused each owner's command, a key issued, taken, revoked and never reissued, and names such as `__proto__` sent as a key's id.
- 21 tests of the Player's library and its sources pass, 5 of them new: the order requests go in, that the first carries no key, that four kinds of other server are never sent what was typed, and each of the three refusals.
- 26 deliberate breakages of the door, the ring, the commands and the Player's connecting were each caught by a test. Among them: any owner's route opened to a listener, a revoked key accepted, an empty owner's key matching, and the key sent before the server said what it was.
- On the local server, 60 checks passed. All eleven routes refused a caller with no key and one with an unknown key. A listener's key read the library and a byte range, and was refused all five owner's routes with nothing stored. The owner imported, re-read tags, issued, listed and revoked. The revoked key was refused on the very next request.
- In a real browser, the Player on one origin reached the local server on another with a listener's key, searched, and loaded a track. That exercises the browser's preflight for the `Authorization` header, which no stand-in does. Every request after the first question carried the key.

## What this did not show

- **The Worker's wiring is not in the gate.** The door's rules and the model's are tested. That the Worker passes every request through them was shown by hand against the local server, and would have to be shown again after a change to `worker.ts`.
- **Nothing is deployed**, so the owner's key as a real Cloudflare secret is untried.
- **One lookup for every byte range.** Each request reads the ring from its Durable Object. It was not timed. The remedy if it is slow is the signed token named above.
- **No limit on how often a key may be guessed or used.** A key is 256 random bits, so guessing is not the worry; a flood of requests is.
- **A listener's key reaches the whole library.** There is no narrower grant.
