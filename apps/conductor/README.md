# Synapse Spectrum

Standalone browser lab for acoustic genre and section recognition, agent review and listening experiments. The desktop application has no dependency on this project.

Start with the [Mac handoff and local agent prompt](MAC-HANDOFF.md) and [Spectrum score guide](synapse/spectrum/README.md).

From this directory with Node 24, run `npm run setup`, `npm run build` and `npm start`. Use the printed local URL. Run `npm test` for the Node suite. With Python Playwright and Chromium installed, `npm run verify` adds the Spectrum browser check.
