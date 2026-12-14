// The browser and the Worker accept the same links. Demo is never a URL action.
export function linkedMode(query: URLSearchParams) {
  const value = query.get("mode")?.toLowerCase();
  if (value === "video") return "player";
  return value === "dj" || value === "rack" || value === "player" ? value : undefined;
}

export const modeTitles = {
  dj: "Mleko DJ · Mix sound and vision",
  rack: "Mleko Rack · Patch your own visuals",
  player: "Mleko Player · See your music",
};
