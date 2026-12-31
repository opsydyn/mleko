# 0079 · Track the standalone player in monorepo analysis

The player, its native dials and the renderer probe have separate dependency installations. Fallow now reads their package manifests as workspaces. The root Bun workspace and the audio engine are unchanged.

Register the browser entry points, worker scripts and embedded styles loaded by the player builders with Fallow. Register command-line demos and checks as support entries. Keep ordinary modules reachable through their imports. Python runs the parity trace through a small JavaScript entry point so its dependency is visible to the analyser.

The renderer probe keeps its pinned packages in tools/package.json. [The isolated probe procedure](../research/native-ui.md) installs them in a temporary directory. The studio does not install these native host alternatives.
