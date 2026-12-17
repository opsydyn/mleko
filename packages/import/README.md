# @mleko/import

Imports a folder of music to one of Mleko's own servers ([ADR 0028](../../docs/adr/0028-importing-a-folder.md)). Run commands from the [workspace root](../../README.md).

## Import a folder

The command needs the server's owner key in the environment, as `MLEKO_OWNER_KEY`. Never put the key on the command line: a shell keeps what is typed. For the deployed server the key is in `infra/server/.env.deploy`, which this loads without showing it:

```sh
set -a; . infra/server/.env.deploy; set +a
```

First ask what it would do. This reads the folder and the server's list, and sends nothing:

```sh
bun packages/import/src/cli.ts ~/Music/some-folder https://your-server.example
```

It prints each file it would import, with the cover it would give it, then what the server has already, what is the same file twice, and what it passes over and why. When that is what you want, run it again with `--go`:

```sh
bun packages/import/src/cli.ts ~/Music/some-folder https://your-server.example --go
```

It ends with how many tracks went in, how many covers were given and how many failed, and exits with 1 if any failed. Run it again to do what is left: it sends nothing the server has.

## What it does

- **Imports** MP3, FLAC and WAV files in the folder and every folder under it. A file whose bytes do not begin as its name says is passed over, and so is one over 60 MB, the most the deployed server was seen to take three of at once.
- **Passes over what the server has,** by the file's bytes, whatever the track is called there. Moving or renaming a folder imports nothing again.
- **Names a track's id from its bytes:** `t-` and sixteen hex digits. The same file in two folders is one track.
- **Sends a title only where the tags have none:** the file's name without its extension.
- **Gives a cover only to a track whose file has no picture of its own,** from the file's own folder: an image named `cover`, `folder` or `front`, in that order, or else the folder's only image. A folder with several images and none so named gives none.
- **Never removes anything.** Take a track out with `DELETE /tracks/<id>`.

Files and folders whose names begin with a dot are not read.

## Reference

| File                                 | What it is                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------ |
| [plan.ts](src/plan.ts)               | What to send, from what was read and what the server has. No disk and no network.    |
| [read.ts](src/read.ts)               | A folder read: each file's hash, kind, and whether its tags give a title or picture. |
| [send.ts](src/send.ts)               | The server's list, an import, a picture given. Three files at once.                  |
| [cli.ts](src/cli.ts)                 | The command.                                                                         |
| [import.check.mjs](import.check.mjs) | The command run against the server in workerd: `bun moon run import:command`.        |
