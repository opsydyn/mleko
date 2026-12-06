import { Array as Arr, Option } from "effect";

// What a track's genre looks like when it has no artwork to show. A tag may name any
// genre it likes, so the names are gathered into a few families, each with a face of
// its own, and whatever fits none of them is drawn plainly under its own name.
export const genreFamilies = [
  "Electronic",
  "Bass",
  "Ambient",
  "HipHop",
  "Soul",
  "Rock",
  "Metal",
  "Pop",
  "Jazz",
  "Classical",
  "Folk",
  "Reggae",
  "Latin",
  "Spoken",
  "Unknown",
] as const;
export type GenreFamily = (typeof genreFamilies)[number];

// Each family's keywords, as they read once a name has been normalised. The order is
// the order they are tried in, and settles a name that two families could claim: Pop
// is above Electronic so that "Dance Pop" is Pop, and Soul above Jazz so that "Rhythm
// and Blues" is Soul. A phrase is tried before any single word, whichever family it
// belongs to, so "garage rock" is Rock though "garage" alone is Bass.
const rules: ReadonlyArray<readonly [GenreFamily, ReadonlyArray<string>]> = [
  [
    "Spoken",
    [
      "speech",
      "spoken",
      "spoken word",
      "audiobook",
      "audio book",
      "audio theatre",
      "podcast",
      "comedy",
      "humour",
      "humor",
      "satire",
      "interview",
    ],
  ],
  [
    "Bass",
    [
      "drum and bass",
      "drum n bass",
      "dnb",
      "jungle",
      "dubstep",
      "breakbeat",
      "breaks",
      "breakz",
      "big beat",
      "grime",
      "garage",
      "bass",
      "footwork",
      "leftfield",
    ],
  ],
  [
    "Ambient",
    [
      "ambient",
      "psybient",
      "illbient",
      "downtempo",
      "chillout",
      "chill out",
      "chill",
      "new age",
      "trip hop",
      "lounge",
      "easy listening",
      "meditative",
      "space",
      "drone",
      "dream",
    ],
  ],
  [
    "Pop",
    [
      "pop",
      "synthpop",
      "electropop",
      "britpop",
      "jpop",
      "kpop",
      "top 40",
      "showtunes",
      "musical",
      "bubblegum",
      "new romantic",
      "ballad",
    ],
  ],
  [
    "Electronic",
    [
      "techno",
      "house",
      "trance",
      "psytrance",
      "electro",
      "electroclash",
      "electronic",
      "electronica",
      "edm",
      "dance",
      "eurodance",
      "club",
      "rave",
      "acid",
      "idm",
      "goa",
      "terror",
      "gabber",
      "minimal",
      "synthwave",
      "hardcore techno",
    ],
  ],
  [
    "HipHop",
    ["hip hop", "hiphop", "rap", "trap", "gangsta", "g funk", "turntablism", "freestyle", "crunk"],
  ],
  [
    "Soul",
    [
      "soul",
      "neo soul",
      "funk",
      "r and b",
      "r n b",
      "rnb",
      "rhythm and blues",
      "disco",
      "motown",
      "gospel",
      "boogie",
      "slow jam",
    ],
  ],
  ["Reggae", ["reggae", "dub", "ska", "dancehall", "dance hall", "rocksteady", "ragga"]],
  [
    "Latin",
    [
      "latin",
      "salsa",
      "samba",
      "bossa",
      "tango",
      "merengue",
      "cumbia",
      "flamenco",
      "reggaeton",
      "afrobeat",
      "afro",
      "bhangra",
      "world",
      "worldbeat",
      "global",
      "ethnic",
      "tribal",
      "polka",
    ],
  ],
  [
    "Jazz",
    [
      "jazz",
      "acid jazz",
      "jazz funk",
      "blues",
      "swing",
      "bebop",
      "bebob",
      "big band",
      "fusion",
      "dixieland",
      "ragtime",
      "cabaret",
    ],
  ],
  [
    "Classical",
    [
      "classical",
      "neoclassical",
      "opera",
      "baroque",
      "chamber",
      "symphony",
      "symphonic",
      "sonata",
      "orchestral",
      "choral",
      "chorus",
      "a cappella",
      "a capella",
    ],
  ],
  [
    "Folk",
    [
      "folk",
      "folklore",
      "folk rock",
      "country",
      "country rock",
      "southern rock",
      "bluegrass",
      "acoustic",
      "singer songwriter",
      "americana",
      "celtic",
      "chanson",
      "bard",
    ],
  ],
  [
    "Metal",
    [
      "metal",
      "thrash",
      "grindcore",
      "death",
      "doom",
      "industrial",
      "hardcore",
      "noise",
      "gothic",
      "goth",
      "darkwave",
      "ebm",
    ],
  ],
  [
    "Rock",
    [
      "rock",
      "alternrock",
      "krautrock",
      "alternative",
      "indie",
      "punk",
      "acid punk",
      "grunge",
      "shoegaze",
      "psychedelic",
      "psychadelic",
      "garage rock",
      "space rock",
      "symphonic rock",
      "new wave",
      "neue deutsche welle",
      "afro punk",
      "jam band",
      "emo",
      "surf",
      "oldies",
    ],
  ],
];

const keywords = (phrase: boolean) =>
  rules.flatMap(([family, words]) =>
    words.filter((word) => word.includes(" ") === phrase).map((word) => [family, word] as const),
  );
// Every keyword with its family, in the order it is tried: the phrases, then the words.
const tried = [...keywords(true), ...keywords(false)];

// A name as the keywords are written: unaccented, lower case, "&" spelled out, and one
// space wherever anything but a letter or a digit stood. A space stands at each end
// too, so that a whole word can be looked for as " word ".
const normalised = (name: string) =>
  ` ${name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/**
 * The family a genre is drawn as, from its name as a tag gives it, e.g. "Deep House".
 * A name that fits no family, and no name at all, is `Unknown`.
 */
export const genreFamily = (name: string | undefined): GenreFamily =>
  Option.fromUndefinedOr(name).pipe(
    Option.map(normalised),
    Option.flatMap((text) => Arr.findFirst(tried, ([, word]) => text.includes(` ${word} `))),
    Option.match({ onNone: () => "Unknown", onSome: ([family]) => family }),
  );

/**
 * The plate each family's name is printed on, and the ink it is printed in. The name
 * sits on the plate and never on the family's pattern, so these two colours are all
 * that has to contrast: each pair is 7:1 or better.
 */
export const genrePlates: Readonly<Record<GenreFamily, { plate: string; ink: string }>> = {
  Electronic: { plate: "#0b0d1a", ink: "#eaffff" },
  Bass: { plate: "#120818", ink: "#c6ff3d" },
  Ambient: { plate: "#101827", ink: "#d8f3f0" },
  HipHop: { plate: "#111111", ink: "#f2b61b" },
  Soul: { plate: "#4a2412", ink: "#ffe2a8" },
  Rock: { plate: "#17171a", ink: "#f4efe6" },
  Metal: { plate: "#0d0d0f", ink: "#e6e8eb" },
  Pop: { plate: "#ffffff", ink: "#3a0a24" },
  Jazz: { plate: "#0f1b3d", ink: "#f1e6c8" },
  Classical: { plate: "#f3ead6", ink: "#6b1f2a" },
  Folk: { plate: "#2f2416", ink: "#f3e3c3" },
  Reggae: { plate: "#111111", ink: "#f2c230" },
  Latin: { plate: "#3a1710", ink: "#f0d9a8" },
  Spoken: { plate: "#ece9e2", ink: "#1f2a36" },
  Unknown: { plate: "#17181b", ink: "#8ff7e0" },
};
