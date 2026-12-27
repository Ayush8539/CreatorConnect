const ALL_COVERS = [
  "/images/cover-pantry.jpg",
  "/images/cover-study.jpg",
  "/images/cover-transit.jpg",
  "/images/cover-audio.jpg",
  "/images/cover-mobile.jpg",
  "/images/cover-climate.jpg",
  "/images/cover-design.jpg",
  "/images/cover-data.jpg",
  "/images/cover-engineering.jpg",
  "/images/hero-collab.jpg",
] as const;

export function resolveCoverImage(category?: string, title = ""): string {
  const t = title.toLowerCase();
  const c = (category ?? "").toLowerCase();

  // Match each distinct project archetype first so sibling cards never share the same cover
  if (t.includes("pantry") || t.includes("meal") || t.includes("food")) {
    return "/images/cover-pantry.jpg";
  }
  if (t.includes("study") || t.includes("sprint") || t.includes("exam")) {
    return "/images/cover-study.jpg";
  }
  if (t.includes("transit") || t.includes("bus") || t.includes("map") || t.includes("route")) {
    return "/images/cover-transit.jpg";
  }
  if (t.includes("sound") || t.includes("audio") || t.includes("foley") || t.includes("music")) {
    return "/images/cover-audio.jpg";
  }
  if (t.includes("habit") || t.includes("garden") || t.includes("wellness")) {
    return "/images/cover-mobile.jpg";
  }
  if (
    t.includes("carbon") ||
    t.includes("ledger") ||
    t.includes("climate") ||
    t.includes("cloud")
  ) {
    return "/images/cover-climate.jpg";
  }
  if (t.includes("grid") || t.includes("token") || t.includes("wireframe") || t.includes("craft")) {
    return "/images/cover-design.jpg";
  }
  if (t.includes("query") || t.includes("lens") || t.includes("postgres") || t.includes("sql")) {
    return "/images/cover-data.jpg";
  }
  if (
    t.includes("patch") ||
    t.includes("note") ||
    t.includes("release") ||
    t.includes("changelog")
  ) {
    return "/images/cover-engineering.jpg";
  }
  if (
    t.includes("mentor") ||
    t.includes("loop") ||
    t.includes("portfolio") ||
    t.includes("review")
  ) {
    return "/images/hero-collab.jpg";
  }

  // Fallback hash across all 10 distinct covers
  const key = `${t}:${c}`;
  const hash = key.split("").reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 3), 0);
  return ALL_COVERS[hash % ALL_COVERS.length] ?? "/images/cover-engineering.jpg";
}
