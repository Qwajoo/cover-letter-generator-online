// Pure browser-side text analysis for the free Cover Letter Word Counter and
// the AI Cliche Checker. Zero network calls, zero token spend.

export type ClicheEntry = {
  phrase: string;
  category: string;
  suggestion: string;
};

export const CLICHE_DICTIONARY: ClicheEntry[] = [
  { phrase: "delve", category: "AI-favorite verb", suggestion: "examine, study, or name the specific task" },
  { phrase: "delve into", category: "AI-favorite phrase", suggestion: "look closely at, or describe what you actually did" },
  { phrase: "synergistic", category: "Corporate buzzword", suggestion: "state the team result in plain words" },
  { phrase: "synergy", category: "Corporate buzzword", suggestion: "name how two teams or people worked together" },
  { phrase: "thrilled", category: "Overused enthusiasm", suggestion: "interested, glad, or describe why the role fits" },
  { phrase: "excited to apply", category: "Template opener", suggestion: "open with the role and one relevant achievement" },
  { phrase: "i am writing to express my interest", category: "Template opener", suggestion: "lead with the position and your strongest matching result" },
  { phrase: "i am writing to apply", category: "Template opener", suggestion: "name the role and a concrete credential" },
  { phrase: "fast-paced environment", category: "Vague cliché", suggestion: "describe the real pace, volume, or deadline" },
  { phrase: "team player", category: "Unproven trait", suggestion: "show a time you helped a team ship or solve a problem" },
  { phrase: "hardworking", category: "Unproven trait", suggestion: "replace with a measured result or project scope" },
  { phrase: "results-driven", category: "Corporate buzzword", suggestion: "cite one metric or concrete outcome" },
  { phrase: "results-oriented", category: "Corporate buzzword", suggestion: "cite one metric or concrete outcome" },
  { phrase: "detail-oriented", category: "Unproven trait", suggestion: "show an example where accuracy mattered" },
  { phrase: "think outside the box", category: "Vague cliché", suggestion: "describe the unusual fix you made" },
  { phrase: "outside the box", category: "Vague cliché", suggestion: "name the creative solution directly" },
  { phrase: "leverage", category: "Corporate buzzword", suggestion: "use, apply, or build on" },
  { phrase: "utilize", category: "Inflated verb", suggestion: "use" },
  { phrase: "utilized", category: "Inflated verb", suggestion: "used" },
  { phrase: "cutting-edge", category: "Marketing cliché", suggestion: "name the specific method or technology" },
  { phrase: "state-of-the-art", category: "Marketing cliché", suggestion: "name the specific tool or standard" },
  { phrase: "best-in-class", category: "Marketing cliché", suggestion: "give a comparison or benchmark number" },
  { phrase: "passionate about", category: "Overused enthusiasm", suggestion: "describe a project you chose to spend time on" },
  { phrase: "passion for", category: "Overused enthusiasm", suggestion: "show sustained effort or a concrete example" },
  { phrase: "proven track record", category: "Template phrase", suggestion: "give the track record itself with numbers" },
  { phrase: "track record of excellence", category: "Template phrase", suggestion: "cite a verifiable achievement" },
  { phrase: "dynamic", category: "Empty adjective", suggestion: "name the pace, scope, or change you handled" },
  { phrase: "go-getter", category: "Empty adjective", suggestion: "name an initiative you started" },
  { phrase: "self-starter", category: "Unproven trait", suggestion: "describe a project you began without being asked" },
  { phrase: "wear many hats", category: "Template phrase", suggestion: "list the actual roles or duties you covered" },
  { phrase: "hit the ground running", category: "Template phrase", suggestion: "say how quickly you ramped up and what you shipped" },
  { phrase: "at the end of the day", category: "Filler phrase", suggestion: "delete or start with the conclusion" },
  { phrase: "in today's fast-paced world", category: "Filler opener", suggestion: "delete and start with the hiring manager's problem" },
  { phrase: "in today's competitive", category: "Filler opener", suggestion: "delete and state the company's actual need" },
  { phrase: "ever-changing", category: "Filler adjective", suggestion: "name what specifically changed" },
  { phrase: "seamless", category: "Inflated adjective", suggestion: "describe how many steps, errors, or hours it saved" },
  { phrase: "seamlessly", category: "Inflated adverb", suggestion: "say how the handoff or integration worked" },
  { phrase: "robust", category: "Inflated adjective", suggestion: "state the reliability, load, or test result" },
  { phrase: "game-changer", category: "Marketing cliché", suggestion: "state the before-and-after difference" },
  { phrase: "game-changing", category: "Marketing cliché", suggestion: "state the before-and-after difference" },
  { phrase: "spearhead", category: "Overdone verb", suggestion: "led, started, or owned" },
  { phrase: "spearheaded", category: "Overdone verb", suggestion: "led, started, or owned" },
  { phrase: "foster", category: "Overdone verb", suggestion: "build, grow, or support" },
  { phrase: "fostered", category: "Overdone verb", suggestion: "built, grew, or supported" },
  { phrase: "unparalleled", category: "Empty superlative", suggestion: "give a comparison or a concrete scope" },
  { phrase: "world-class", category: "Empty superlative", suggestion: "name the standard or result achieved" },
  { phrase: "second to none", category: "Empty superlative", suggestion: "cite an outcome or award instead" },
  { phrase: "make a difference", category: "Vague phrase", suggestion: "say who benefited and by how much" },
  { phrase: "perfect fit", category: "Template phrase", suggestion: "name two matching requirements and your proof" },
  { phrase: "ideal candidate", category: "Template phrase", suggestion: "let the evidence show the fit" },
  { phrase: "dear hiring manager", category: "Generic salutation", suggestion: "use the manager's name or team name when known" },
  { phrase: "to whom it may concern", category: "Generic salutation", suggestion: "address the hiring team or department by name" },
  { phrase: "please find attached", category: "Dated filler", suggestion: "reference the attached resume naturally in a sentence" },
  { phrase: "enclosed please find", category: "Dated filler", suggestion: "mention the resume naturally in a sentence" },
  { phrase: "do not hesitate to contact me", category: "Template closer", suggestion: "close with a simple interview invitation" },
  { phrase: "i look forward to hearing from you at your earliest convenience", category: "Template closer", suggestion: "say you would welcome a conversation this week" },
  { phrase: "at your earliest convenience", category: "Template phrase", suggestion: "name a clear, polite timeframe" },
  { phrase: "valuable asset", category: "Template phrase", suggestion: "state the exact contribution you would bring" },
  { phrase: "grow and learn", category: "Candidate-first cliché", suggestion: "focus on what you will deliver for the employer" },
  { phrase: "further my career", category: "Candidate-first cliché", suggestion: "tie your goals to the team's goals" },
  { phrase: "multitask", category: "Vague skill", suggestion: "name the parallel workstreams and outcomes" },
  { phrase: "juggle", category: "Informal cliché", suggestion: "managed or coordinated" },
  { phrase: "thought leader", category: "Corporate buzzword", suggestion: "describe what you wrote, taught, or built" },
  { phrase: "move the needle", category: "Corporate buzzword", suggestion: "give the metric that moved and by how much" },
  { phrase: "low-hanging fruit", category: "Corporate buzzword", suggestion: "name the quick win directly" },
  { phrase: "boil the ocean", category: "Corporate buzzword", suggestion: "describe the realistic scope you set" },
  { phrase: "paradigm shift", category: "Corporate buzzword", suggestion: "describe the concrete change" },
  { phrase: "circle back", category: "Corporate buzzword", suggestion: "follow up or revisit" },
  { phrase: "touch base", category: "Corporate buzzword", suggestion: "check in or discuss" },
  { phrase: "deep dive", category: "Corporate buzzword", suggestion: "analysis or detailed review" },
  { phrase: "take it to the next level", category: "Vague cliché", suggestion: "state the specific improvement" },
  { phrase: "raise the bar", category: "Vague cliché", suggestion: "state the higher standard you set" },
];

export type ClicheMatch = {
  phrase: string;
  category: string;
  suggestion: string;
  count: number;
  positions: number[];
};

export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

export function countSyllablesWord(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const stripped = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/i, "")
    .replace(/^y/i, "");
  const groups = stripped.match(/[aeiouy]{1,2}/g);
  return groups ? Math.max(1, groups.length) : 1;
}

export function findCliches(text: string, extraPhrases: string[] = []): {
  matches: ClicheMatch[];
  totalHits: number;
  bannedHits: number;
} {
  const lower = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
  const matches: ClicheMatch[] = [];
  const banned = new Set(["delve", "synergistic", "thrilled"]);
  let bannedHits = 0;
  for (const entry of CLICHE_DICTIONARY) {
    const escaped = entry.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    const re = new RegExp(`(?<![a-z])${escaped}(?![a-z])`, "gi");
    const positions: number[] = [];
    let m: RegExpExecArray | null;
    const src = text;
    while ((m = re.exec(src)) !== null) {
      positions.push(m.index);
      if (m.index === re.lastIndex) re.lastIndex += 1;
    }
    if (positions.length) {
      matches.push({ ...entry, count: positions.length, positions });
      if (banned.has(entry.phrase)) bannedHits += positions.length;
    }
  }
  for (const extra of extraPhrases) {
    const clean = extra.trim().toLowerCase();
    if (!clean || CLICHE_DICTIONARY.some((d) => d.phrase === clean)) continue;
    const count = lower.split(` ${clean} `).length - 1;
    if (count > 0) {
      matches.push({
        phrase: clean,
        category: "Your banned list",
        suggestion: "rewrite in plain words from your own experience",
        count,
        positions: [],
      });
    }
  }
  matches.sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase));
  const totalHits = matches.reduce((sum, item) => sum + item.count, 0);
  return { matches, totalHits, bannedHits };
}

export function humanVoiceScore(text: string, extraPhrases: string[] = []): {
  score: number;
  words: number;
  sentences: number;
  cliches: ReturnType<typeof findCliches>;
  longSentences: number;
  passiveCount: number;
  label: string;
} {
  const words = countWords(text);
  const sentences = text.match(/[^.!?]+[.!?]+/g)?.length || (text.trim() ? 1 : 0);
  const cliches = findCliches(text, extraPhrases);
  const sentenceList = (text.match(/[^.!?]+[.!?]+/g) || []).map((s) => countWords(s));
  const longSentences = sentenceList.filter((len) => len > 30).length;
  const passiveCount = (text.match(/\b(?:was|were|been|being)\s+[a-z]+(?:ed|en)\b/gi) || []).length;
  if (!words) {
    return { score: 100, words: 0, sentences: 0, cliches, longSentences: 0, passiveCount: 0, label: "Paste a letter to score it" };
  }
  const per100 = (cliches.totalHits / words) * 100;
  let score = 100;
  score -= Math.min(45, per100 * 18);
  score -= Math.min(15, cliches.bannedHits * 6);
  score -= Math.min(15, (longSentences / Math.max(1, sentences)) * 35);
  score -= Math.min(10, (passiveCount / Math.max(1, sentences)) * 25);
  score = Math.max(10, Math.min(100, Math.round(score)));
  const label = score >= 85 ? "Natural human voice" : score >= 65 ? "Mostly natural, a few stock phrases" : score >= 45 ? "Noticeably templated" : "Heavy cliché density";
  return { score, words, sentences, cliches, longSentences, passiveCount, label };
}

export function rewriteClichesLocally(text: string): string {
  const replacements: Array<[RegExp, string]> = [
    [/\bi am writing to express my interest in\b/gi, "I am applying for"],
    [/\bi am writing to apply for\b/gi, "I am applying for"],
    [/\bdelve into\b/gi, "examine"],
    [/\bdelve\b/gi, "examine"],
    [/\bsynergistic\b/gi, "collaborative"],
    [/\bsynergies\b/gi, "shared workflows"],
    [/\bsynergy\b/gi, "teamwork"],
    [/\bthrilled\b/gi, "glad"],
    [/\bexcited to apply\b/gi, "applying"],
    [/\bpassionate about\b/gi, "experienced in"],
    [/\butilize\b/gi, "use"],
    [/\butilized\b/gi, "used"],
    [/\bleverage\b/gi, "use"],
    [/\bspearheaded\b/gi, "led"],
    [/\bspearhead\b/gi, "lead"],
    [/\bfostered\b/gi, "built"],
    [/\bfoster\b/gi, "build"],
    [/\bin today's fast-paced world,?\s*/gi, ""],
    [/\bin a fast-paced environment\b/gi, "under tight deadlines"],
    [/\bfast-paced environment\b/gi, "high-volume team"],
    [/\bteam player\b/gi, "reliable collaborator"],
    [/\bresults-driven\b/gi, "outcome-focused"],
    [/\bproven track record\b/gi, "record of results"],
    [/\bto whom it may concern\b/gi, "Dear Hiring Team"],
    [/\bplease find attached\b/gi, "attached is"],
    [/\bdo not hesitate to contact me\b/gi, "contact me to arrange a conversation"],
  ];
  let out = text;
  for (const [re, replacement] of replacements) out = out.replace(re, replacement);
  return out;
}

export function wordFrequency(text: string, limit = 15): Array<{ word: string; count: number }> {
  const stop = new Set([
    "the", "and", "for", "with", "that", "this", "from", "have", "your", "you", "are", "was", "were",
    "will", "our", "their", "they", "them", "his", "her", "its", "into", "about", "over", "after", "been",
    "can", "all", "not", "but", "who", "what", "when", "where", "which", "how", "than", "then", "there",
  ]);
  const words = (text.toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !stop.has(w));
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  return [...counts.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, limit);
}
