# The server's keys are read through varlock

Accepted, 17 December 2026.

## Context

The music server has keys of two kinds. Its owner's key is in `infra/server/.env` for the server run on this machine, and in `.env.deploy` for the deployed one. The listener's key, with the deployed server's address, is in `.env.listener`. All three files are git-ignored, and the rule is that a key is never pasted into a chat, a command line or a commit.

That rule has kept the keys safe. It has also kept them out of reach. Each check of the deployed server needed a script, written for that check, that read a file and passed the key to `curl` by a pipe. Nothing said which keys a file must hold. A missing or mistyped one showed up as a refusal from the server, which could also be a revoked key. And nothing stopped a key from being printed: the guard was care.

## Decision

The server's keys are read through [varlock](https://varlock.dev), pinned at 1.26.0 as a development dependency of `@mleko/server`:

- **A committed `infra/server/.env.schema` says which keys there are,** and which of them are secret, holding no value of any. Every key is sensitive unless marked public. The owner's key is required. The address, the listener's name and the key's id are public. The listener's key is required only where it is used.
- **`MLEKO_ENV` picks the file read over `.env`,** as `.env.[MLEKO_ENV]`: `local` (the default) reads `.env` alone, `deploy` reads `.env.deploy`, and `listener` reads `.env.listener`. The three files keep their names and their places.
- **A command that needs a key is run by `varlock run`,** which hands the key to that command alone. Where the command's output is piped or written to a file, as it is for an agent, varlock masks each secret value in it: only its first two characters show.
- **`bun run listen`,** from `infra/server`, asks the deployed server, as the listener, for what the Player's albums and artists screens ask for, and says what came back. It is the first check made this way.

The rule stands: a key is never pasted into a chat, a command line or a commit. Varlock is how a command gets one without anyone pasting it.

## Alternatives

- **Keep the scripts that source a file and pipe the key.** They work, and they add no dependency. They say nothing of what a file should hold, mask nothing, and each check writes its own.
- **Rename the files to varlock's own names** (`.env.production` and the like). That would move keys about for no gain: `@currentEnv` reads them where they are.
- **A secrets manager** (1Password, Cloudflare's secrets store) behind varlock's plugins. It is worth having once more than one person holds a key. For one owner it is more to run than the keys it guards.

## Consequences

- A command run by `varlock run` can still print a key in a form varlock does not know: encoded, cut short, or split by a long pause. It can also write one to a file, or hand it to a process started outside it. Varlock guards against slips by code we trust, and is no sandbox.
- Masking applies only where output is piped or written to a file, not on a terminal.
- `plan`, `deploy` and `destroy` still read `.env.deploy` through Alchemy's own `--env-file`. Moving them onto varlock is left until they need more than the one key.
- `.gitignore` ignores `.env.*`, and now makes an exception of `.env.schema`.
- A page still never has a live key typed into it, by hand or by a tool. Signing in to the deployed Player is the owner's own.

## What would show it

`varlock load --agent` in each of the three environments lists every key, with the secret ones masked. `bun run listen` lists the deployed server's albums and artists, and each album whole, with no key in its output.

## To be reviewed when

A second person holds a key, the deploy needs a second secret, or varlock's masking is wanted for a process it does not start.
