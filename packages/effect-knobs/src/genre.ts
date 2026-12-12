import { Array as Arr, Option } from "effect";

// What a track's genre looks like when it has no artwork to show. A tag may name any
// genre it likes, so the names are gathered into families, each with a face of its own,
// and whatever fits none of them is drawn plainly under its own name. Electronic music
// and metal are drawn by their kinds as well: a kind's family stands after the family it
// came out of, which still draws whatever names no kind.
export const genreFamilies = [
  "Electronic",
  "Techno",
  "House",
  "Trance",
  "Acid",
  "Electro",
  "Synthwave",
  "IDM",
  "Rave",
  "Bass",
  "DrumAndBass",
  "Dubstep",
  "Ambient",
  "HipHop",
  "Soul",
  "Rock",
  "Metal",
  "Thrash",
  "DeathMetal",
  "BlackMetal",
  "Doom",
  "PowerMetal",
  "Industrial",
  "Gothic",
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
// and Blues" is Soul. A kind stands above the family it came out of, so "Thrash Metal"
// is Thrash and "Deep House" is House, and above any kind it borrows a word from: Acid
// above House, House above Electro. A phrase is tried before any single word, whichever
// family it belongs to, so "garage rock" is Rock though "garage" alone is Bass, and
// "hardcore techno" is Rave though "hardcore" alone is Metal.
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
    "DrumAndBass",
    [
      "drum and bass",
      "drum n bass",
      "dnb",
      "jungle",
      "liquid funk",
      "jump up",
      "neurofunk",
      "techstep",
      "drumfunk",
    ],
  ],
  ["Dubstep", ["dubstep", "post dubstep", "brostep"]],
  [
    "Bass",
    [
      "breakbeat",
      "breaks",
      "breakz",
      "big beat",
      "grime",
      "garage",
      "uk garage",
      "speed garage",
      "2 step",
      "bassline",
      "bass",
      "footwork",
      "juke",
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
    "Rave",
    [
      "rave",
      "hardcore techno",
      "happy hardcore",
      "breakbeat hardcore",
      "uk hardcore",
      "hard dance",
      "old skool",
      "oldskool",
      "gabber",
      "gabba",
      "terror",
      "terrorcore",
      "speedcore",
      "frenchcore",
      "hardstyle",
      "jumpstyle",
      "makina",
    ],
  ],
  ["Acid", ["acid", "acid house", "acid techno", "acid trance"]],
  ["Techno", ["techno", "detroit techno", "dub techno", "industrial techno", "minimal", "schranz"]],
  ["House", ["house", "garage house", "microhouse"]],
  ["Trance", ["trance", "psytrance", "psy", "goa", "dream trance", "uplifting"]],
  ["Electro", ["electro", "electroclash", "electrofunk", "electro funk", "miami bass"]],
  [
    "Synthwave",
    [
      "synthwave",
      "retrowave",
      "new retro wave",
      "outrun",
      "darksynth",
      "dreamwave",
      "vaporwave",
      "chillwave",
    ],
  ],
  [
    "IDM",
    [
      "idm",
      "intelligent dance music",
      "braindance",
      "glitch",
      "clicks and cuts",
      "microsound",
      "breakcore",
    ],
  ],
  [
    "Electronic",
    ["electronic", "electronica", "edm", "dance", "eurodance", "eurobeat", "hi nrg", "club"],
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
      "electro swing",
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
  ["Thrash", ["thrash", "thrash metal", "speed metal", "thrashcore"]],
  ["DeathMetal", ["death metal", "death", "deathcore", "deathgrind", "grindcore", "goregrind"]],
  ["BlackMetal", ["black metal", "blackgaze", "blackened", "pagan metal", "viking metal"]],
  [
    "Doom",
    ["doom", "doom metal", "drone metal", "sludge", "stoner", "stoner rock", "stoner metal"],
  ],
  ["PowerMetal", ["power metal", "symphonic metal", "epic metal", "folk metal"]],
  [
    "Industrial",
    [
      "industrial",
      "electro industrial",
      "ebm",
      "aggrotech",
      "noise",
      "power noise",
      "power electronics",
    ],
  ],
  [
    "Gothic",
    ["gothic", "goth", "darkwave", "dark wave", "coldwave", "deathrock", "death rock", "ethereal"],
  ],
  ["Metal", ["metal", "metalcore", "hardcore"]],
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
      "acid rock",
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
  Techno: { plate: "#0a0a0b", ink: "#f2f2f0" },
  House: { plate: "#1a0b2e", ink: "#ffd9a0" },
  Trance: { plate: "#071236", ink: "#c9f3ff" },
  Acid: { plate: "#0c0c0c", ink: "#f6e21a" },
  Electro: { plate: "#08090c", ink: "#ffb020" },
  Synthwave: { plate: "#12062b", ink: "#ff9be0" },
  IDM: { plate: "#e9e9e4", ink: "#1a1d21" },
  Rave: { plate: "#0b0b0b", ink: "#39ff88" },
  Bass: { plate: "#120818", ink: "#c6ff3d" },
  DrumAndBass: { plate: "#101a0c", ink: "#ff9a1f" },
  Dubstep: { plate: "#0c0714", ink: "#d7b6ff" },
  Ambient: { plate: "#101827", ink: "#d8f3f0" },
  HipHop: { plate: "#111111", ink: "#f2b61b" },
  Soul: { plate: "#4a2412", ink: "#ffe2a8" },
  Rock: { plate: "#17171a", ink: "#f4efe6" },
  Metal: { plate: "#0d0d0f", ink: "#e6e8eb" },
  Thrash: { plate: "#101010", ink: "#d7ff2e" },
  DeathMetal: { plate: "#2a0507", ink: "#f0e2cf" },
  BlackMetal: { plate: "#050608", ink: "#d9dee3" },
  Doom: { plate: "#1a1208", ink: "#e8b04a" },
  PowerMetal: { plate: "#0d1b4a", ink: "#ffd66b" },
  Industrial: { plate: "#f2c200", ink: "#111111" },
  Gothic: { plate: "#12061c", ink: "#e3c8ff" },
  Pop: { plate: "#ffffff", ink: "#3a0a24" },
  Jazz: { plate: "#0f1b3d", ink: "#f1e6c8" },
  Classical: { plate: "#f3ead6", ink: "#6b1f2a" },
  Folk: { plate: "#2f2416", ink: "#f3e3c3" },
  Reggae: { plate: "#111111", ink: "#f2c230" },
  Latin: { plate: "#3a1710", ink: "#f0d9a8" },
  Spoken: { plate: "#ece9e2", ink: "#1f2a36" },
  Unknown: { plate: "#17181b", ink: "#8ff7e0" },
};
