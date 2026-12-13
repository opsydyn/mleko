import { Global } from "@pleat/core";

/* The Mleko theme lights the panel's controls orange, with cream for the quieter keys. */
Global.rule('main[data-skin="Mleko"] .player', {
  "--knob-accent": "#ff5500",
  "--player-play": "#ff5500",
  "--player-pause": "#faedda",
  "--player-key": "#faedda",
});

/*
 * The Mleko theme dresses a case too. Each keeps how it is built and what it is made of,
 * its wood, metal, cloth and grain, and takes the brand's colours: coverings in its warm
 * blacks, the beat lamp and printed or piped trim in its orange, and the badge in its cream.
 * The case's pieces come from the control library, which knows nothing of the brand: they
 * are found by the pieces they say they are, and the library's own styles sit in a layer
 * beneath these.
 */
Global.rule('main[data-skin="Mleko"]', {
  "--mod-pilot": "#ff5500",
});

/* A warm cast under the covering's own light and shade, so its texture still shows. */
Global.rule('main[data-skin="Mleko"] [data-mod-covering="Vinyl"]', {
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.1), inset 0 -2px 3px rgb(0 0 0 / 0.6), inset 0 0 0 100vmax rgb(48 28 4 / 0.25), 0 30px 50px -30px rgb(0 0 0 / 0.9)",
});
Global.rule('main[data-skin="Mleko"] [data-mod-covering="Moulded"]', {
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.12), inset 0 -1px 0 rgb(0 0 0 / 0.6), inset 0 0 0 100vmax rgb(48 28 4 / 0.25), 0 24px 40px -26px rgb(0 0 0 / 0.9)",
});
Global.rule('main[data-skin="Mleko"] [data-mod-covering="Laminate"]', {
  boxShadow: "inset 0 0 0 100vmax rgb(48 28 4 / 0.25), 0 30px 50px -30px rgb(0 0 0 / 0.9)",
});

/* The grey plastic shell is moulded in the warm black instead. */
Global.rule('main[data-skin="Mleko"] [data-mod-covering="Shell"]', {
  backgroundColor: "#1f1914",
  backgroundImage: "linear-gradient(180deg, #30271f, #15110e)",
  backgroundBlendMode: "normal",
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.14), inset 0 -1px 0 rgb(0 0 0 / 0.6), 0 24px 40px -26px rgb(0 0 0 / 0.9)",
});
Global.rule('main[data-skin="Mleko"] [data-mod-trim="Piping"]::before', {
  borderColor: "#ff9a5c #e04a00 #8a2c00 #e04a00",
});
Global.rule('main[data-skin="Mleko"] [data-mod-trim="Stripe"]::before', {
  backgroundImage: "linear-gradient(#ff5500, #ff5500), linear-gradient(180deg, #a3a5a8, #77797d)",
});
Global.rule('main[data-skin="Mleko"] [data-mod-trim="Bezel"]::before', {
  borderColor: "#fff8ee #e8dbc7 #b3a795 #e8dbc7",
});

/* The brass plate is enamelled cream, its pins and lettering in the warm black. */
Global.rule('main[data-skin="Mleko"] [data-mod-badge="Plate"]', {
  color: "#17130f",
  textShadow: "0 1px 0 rgb(255 255 255 / 0.6)",
  backgroundImage:
    "radial-gradient(circle at 8px 50%, #5f554b 1.6px, transparent 2.2px), radial-gradient(circle at calc(100% - 8px) 50%, #5f554b 1.6px, transparent 2.2px), linear-gradient(180deg, #fff8ee, #faedda 48%, #dccab0)",
});
Global.rule('main[data-skin="Mleko"] [data-mod-badge="Print"]', {
  color: "#ff5500",
  borderBottomColor: "#ff5500",
});
Global.rule('main[data-skin="Mleko"] [data-mod-badge="Stencil"]', {
  color: "#faedda",
  borderColor: "#faedda",
});
Global.rule('main[data-skin="Mleko"] [data-mod-badge="Enamel"]', {
  color: "#faedda",
});
Global.rule('main[data-skin="Mleko"] [data-mod-badge="Etched"]', {
  color: "#faedda",
  textShadow: "0 0 6px rgb(255 85 0 / 0.55)",
});
