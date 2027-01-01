// The on-device draft engine for the tailored-draft-generator (tool id in
// tool-specs.json). Pure string work: no DOM, no network, no imports. The
// free draft is assembled in the visitor's browser from the resume's own
// numbers and the posting's stated requirements, so nothing pasted leaves
// the device and every run is deterministic for a given input.

export type Tone = "professional" | "warm" | "direct";

export type Requirement = { phrase: string; terms: string[] };

export type ClicheHit = { phrase: string; suggestion: string };

export type DraftParagraph = { text: string; note: string | null };

export type DraftResult = {
  greeting: string;
  paragraphs: DraftParagraph[];
  letter: string;
  score: number;
  wordCount: number;
  cliches: ClicheHit[];
  covered: string[];
  partial: string[];
  missing: string[];
  company: string;
  role: string;
};

export type GenerateInput = {
  resume: string;
  job: string;
  tone: Tone;
  name: string;
  company: string;
  role: string;
};

const STOP = new Set([
  "the", "a", "an", "and", "or", "but", "we", "our", "you", "your", "with", "for", "to", "of", "in", "on", "at",
  "is", "are", "be", "as", "this", "that", "will", "have", "has", "must", "need", "needs", "also", "about",
  "from", "by", "it", "its", "who", "what", "how", "not", "can", "should", "would", "was", "were", "they",
]);

// The AI-cliché list the checker flags, with a concrete suggestion each.
const CLICHES: [string, string][] = [
  ["thrilled", "say what you did instead"],
  ["passionate about", "name the project you carried"],
  ["delve", "look at"],
  ["synergistic", "describe the collaboration plainly"],
  ["synergy", "describe the collaboration plainly"],
  ["leverage", "use"],
  ["game-changer", "say what changed, with a number"],
  ["results-driven", "give the result, with its number"],
  ["self-starter", "describe something you started unprompted"],
  ["team player", "name a collaboration and what it produced"],
  ["go-getter", "say what you went and got"],
  ["think outside the box", "describe the unusual choice you made"],
  ["hit the ground running", "describe the first week's work"],
  ["detail-oriented", "name the detail you caught"],
  ["wide range of", "list two specifics instead"],
  ["proven track record", "give one result with its number"],
  ["dynamic", "say what was actually happening"],
  ["cutting-edge", "name the tool or method"],
  ["best-in-class", "give the number that ranks it"],
  ["rockstar", "drop the word"],
  ["guru", "drop the word"],
  ["ninja", "drop the word"],
];

const NUMBER = /\$?\d[\d,.]*\s*(?:%|percent|points|x\b|k\b)?/;
const VERB =
  /\b(manag|led|grew|ran|built|launch|increas|decreas|reduc|improv|sav|drove|wrot|designed|taught|rais|present|organiz|coordinat|analy|develop|deliver|achiev|own|start|creat|train|mentor|support|operat|process|handle|maintain|report|test|optimiz|campaign|allocat|budget|run)\b/i;

export function countWords(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

function sentences(text: string): string[] {
  return text
    .split(/\r?\n+/)
    .flatMap((line) => line.split(/(?<=[.!?;])\s+/))
    .map((s) => s.trim().replace(/^[-•*\u2022\u2013\u2014]\s*/, ""))
    .filter((s) => s.length > 3);
}

function extractCompany(job: string, given: string): string {
  if (given.trim()) return given.trim();
  const m = job.match(/\b(?:at|with|join|for)\s+([A-Z][A-Za-z0-9&'.-]*(?:\s+[A-Z][A-Za-z0-9&'.-]*){0,2})/);
  if (m) return m[1].replace(/[.,;:]$/, "");
  const m2 = job.match(/\b([A-Z][A-Za-z0-9&'.-]*(?:Software|Labs|Technologies|Systems|Group|Partners|Studio|Health|Bank|Media|Works|Digital))\b/);
  return m2 ? m2[1] : "";
}

function extractRole(job: string, given: string): string {
  if (given.trim()) return given.trim();
  const first = sentences(job)[0] ?? job;
  const m = first.match(/^([A-Z][A-Za-z0-9/,&'.-]*(?:\s+[A-Z][A-Za-z0-9/,&'.-]*){0,3})\s+(?:[-–—]\s*)?(?:at|with|@|,|\|)/);
  if (m) return m[1];
  const m2 = job.match(/\b(?:for the|a|an|as)\s+([A-Z][A-Za-z0-9/,&'.-]*(?:\s+[A-Za-z0-9/,&'.-]+){0,2})\s+(?:at|with|position|role|opening)/);
  return m2 ? m2[1] : "";
}

function extractName(resume: string, given: string): string {
  if (given.trim()) return given.trim();
  const firstLine = resume.split(/\r?\n/)[0]?.trim() ?? "";
  const m = firstLine.match(/^([A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+){1,2})\b/);
  return m && !/resume|curriculum|cv/i.test(m[1]) ? m[1] : "";
}

const REQ_MARK =
  /\b(requir\w*|we need|needs?|must[- ]have|must be|looking for|you will|responsible|experience (?:with|in|of)|familiarity|familiar with|proficien\w*|strong (?:understanding|grasp|knowledge)|knowledge of|understanding of|skilled|skills?|abilities?|competenc\w*|qualification\w*|ideal candidate|should have|would need|expected to|able to)\b/i;

function requirementSegments(job: string): string[] {
  const out: string[] = [];
  for (const line of sentences(job)) {
    const colon = line.match(
      /^(?:requirements?|what you(?:'ll| will) need|qualifications?|skills?(?: and experience)?|we(?:'re| are) looking for|about you|you(?:'ll| will))\s*[:\-]\s*(.+)$/i,
    );
    if (colon) {
      for (const item of colon[1].split(/;|\u2022|,\s*(?=[A-Za-z$(])/)) {
        const t = item.trim().replace(/^and\s+/i, "").replace(/[.;]$/, "");
        if (t.length >= 3 && t.length <= 160) out.push(t);
      }
      continue;
    }
    if (REQ_MARK.test(line) && line.length >= 15) out.push(line);
  }
  return out;
}

function cleanPhrase(seg: string): string {
  let p = seg
    .trim()
    .replace(/^(?:we\s+need|we are looking for|we're looking for|you will|you must|the role requires|this role requires|requirements?[:]?|qualifications?[:]?|we expect|ideally)\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (p.length > 140) {
    const cut = p.slice(0, 140);
    p = cut.slice(0, cut.lastIndexOf(" ")) || cut;
  }
  return p.replace(/[,;:]$/, "").replace(/\.$/, "");
}

function termsOf(phrase: string): string[] {
  const words = phrase.toLowerCase().match(/[a-z][a-z0-9+#./-]{2,}/g) ?? [];
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const w of words) {
    if (STOP.has(w) || seen.has(w)) continue;
    seen.add(w);
    terms.push(w);
  }
  return terms.slice(0, 6);
}

function extractRequirements(job: string): Requirement[] {
  const out: Requirement[] = [];
  const seen = new Set<string>();
  for (const seg of requirementSegments(job)) {
    const phrase = cleanPhrase(seg);
    const key = phrase.toLowerCase();
    if (phrase.length < 4 || seen.has(key)) continue;
    seen.add(key);
    out.push({ phrase, terms: termsOf(phrase) });
    if (out.length >= 6) break;
  }
  return out;
}

function winsOf(resume: string): string[] {
  const scored: { s: string; rank: number }[] = [];
  for (const s of sentences(resume)) {
    const m = s.match(NUMBER);
    if (!m) continue;
    if (!VERB.test(s) && !/\$|%|percent/.test(s)) continue;
    const raw = m[0];
    let rank = 1;
    if (/\$/.test(raw)) rank += 2;
    if (/%|percent/.test(raw)) rank += 2;
    const digits = Number(raw.replace(/[^0-9.]/g, ""));
    if (Number.isFinite(digits) && digits >= 100) rank += 1;
    if (VERB.test(s)) rank += 1;
    scored.push({ s: s.replace(/\s+/g, " ").trim(), rank });
  }
  return scored.sort((a, b) => b.rank - a.rank || a.s.length - b.s.length).map((x) => x.s);
}

function supportsOf(resume: string): string[] {
  const out: string[] = [];
  for (const s of sentences(resume)) {
    const clean = s.replace(/\s+/g, " ").trim();
    if (clean.length >= 30 && clean.length <= 220 && VERB.test(clean) && !NUMBER.test(clean) && !/^skills\s*:/i.test(clean)) {
      out.push(clean);
    }
  }
  return out;
}

function skillsLine(resume: string): string {
  const m = resume.match(/skills?\s*[:\-]\s*([^\n]+)/i);
  return m ? m[1].replace(/\s+/g, " ").trim().replace(/\.$/, "") : "";
}

// Trim a long win to the clause that carries its number.
function clauseWith(s: string): string {
  if (s.length <= 170) return s;
  const m = s.match(NUMBER);
  if (!m || m.index === undefined) return s.slice(0, 167) + "…";
  const before = s.slice(0, m.index);
  const start = Math.max(before.lastIndexOf(","), before.lastIndexOf(";"), before.lastIndexOf(" — ")) + 1;
  let end = s.indexOf(",", m.index + m[0].length);
  if (end < 0) end = Math.min(s.length, m.index + m[0].length + 120);
  let clause = s.slice(start, end).trim();
  if (!clause) clause = s.slice(0, 167);
  return (clause.length > 170 ? clause.slice(0, 167) + "…" : clause).replace(/^./, (c) => c.toUpperCase());
}

function lowerFirst(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

function requirementLine(reqs: Requirement[], from: number, to: number): string {
  const list = reqs.slice(from, to).map((r) => r.phrase.toLowerCase());
  if (list.length === 0) return "";
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ")} `;

function termPresent(haystack: string, term: string): boolean {
  return haystack.includes(` ${term} `) || haystack.includes(` ${term}.`) || haystack.includes(` ${term},`);
}

/** The posting's stated requirements, as the generator matches them — exported so live edits can re-score against the same list. */
export function requirementsOf(job: string): Requirement[] {
  return extractRequirements(job);
}

export function coverageOf(letter: string, reqs: Requirement[]): { covered: string[]; partial: string[]; missing: string[] } {
  const hay = norm(letter);
  const covered: string[] = [];
  const partial: string[] = [];
  const missing: string[] = [];
  for (const req of reqs) {
    const hits = req.terms.filter((t) => termPresent(hay, t) || hay.includes(` ${t} `)).length;
    if (req.terms.length === 0 || hits === req.terms.length) covered.push(req.phrase);
    else if (hits > 0) partial.push(req.phrase);
    else missing.push(req.phrase);
  }
  return { covered, partial, missing };
}

export function clichesOf(text: string): ClicheHit[] {
  const hay = text.toLowerCase();
  const out: ClicheHit[] = [];
  for (const [phrase, suggestion] of CLICHES) {
    if (hay.includes(phrase)) out.push({ phrase, suggestion });
  }
  return out;
}

function scoreOf(letter: string, reqs: Requirement[], winsCount: number): number {
  const words = countWords(letter);
  let score = 40;
  score += Math.min(18, winsCount * 6);
  const { covered } = coverageOf(letter, reqs);
  score += Math.round(24 * (reqs.length ? covered.length / reqs.length : 0.7));
  score += words >= 250 && words <= 400 ? 8 : -6;
  const cliches = clichesOf(letter);
  score += cliches.length === 0 ? 8 : -8 * cliches.length;
  const paras = letter.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  const firstWords = paras.map((p) => (p.split(/\s+/)[0] ?? "").toLowerCase().replace(/[^a-z]/g, ""));
  if (paras.length > 1 && new Set(firstWords).size === firstWords.length) score += 4;
  return Math.max(35, Math.min(96, Math.round(score)));
}

export function generateDraft(input: GenerateInput): DraftResult {
  const resume = (input.resume || "").slice(0, 20000);
  const job = (input.job || "").slice(0, 20000);
  const reqs = extractRequirements(job);
  const wins = winsOf(resume);
  const supports = supportsOf(resume);
  const skills = skillsLine(resume);
  const company = extractCompany(job, input.company);
  const role = extractRole(job, input.role);
  const name = extractName(resume, input.name);
  const greeting = company ? `Dear ${company} hiring team,` : "Dear hiring manager,";

  const w0 = wins[0] ? clauseWith(wins[0]) : "";
  const w1 = wins[1] ? clauseWith(wins[1]) : "";
  const w2 = wins[2] ? clauseWith(wins[2]) : "";
  const s0 = supports[0] ?? "";
  const s1 = supports[1] ?? "";
  const r0 = reqs[0]?.phrase.toLowerCase() ?? "";
  const r1 = reqs[1]?.phrase.toLowerCase() ?? "";
  const rest = requirementLine(reqs, 2, reqs.length);
  const roleRef = role ? `${role} role` : "role";
  const atCompany = company ? ` at ${company}` : "";
  const openRole = `${roleRef}${atCompany}`;
  const tone = input.tone;

  const paragraphs: DraftParagraph[] = [];
  const note0 = r0 ? `answers: ${r0}` : null;

  if (tone === "direct") {
    paragraphs.push({
      text: `${greeting} The posting's first requirement is ${r0 || "stated in the listing"}; my record: ${w0 || lowerFirst(s0) || "in the resume above, with the numbers marked"}. That is the shortest version of why I am applying for the ${openRole}.`,
      note: note0,
    });
    paragraphs.push({
      text: w1
        ? `The next requirement${r1 ? `, ${r1},` : ""} maps to work I have already shipped: ${lowerFirst(w1)}`
        : r1
          ? `On ${r1}: ${lowerFirst(s0) || skills || "my background covers the same ground, and I would show it in the first conversation"}.`
          : `On the posting's other requirements: ${lowerFirst(s0) || skills || "my background covers the same ground"}.`,
      note: r1 ? `answers: ${r1}` : null,
    });
    paragraphs.push({
      text: `On the remaining list${rest ? ` — ${rest}` : ""} — I have done versions of this work, not watched it happen${skills ? `: ${lowerFirst(skills)}` : s1 ? `: ${lowerFirst(s1)}` : "."}`.replace(/\.$/, "."),
      note: rest ? `answers: ${rest}` : null,
    });
  } else if (tone === "warm") {
    paragraphs.push({
      text: `${greeting} I was glad to see the ${role ? `${role} opening` : "opening"}${atCompany}${r0 ? ` — your posting asks for ${r0}, and here is the evidence I would point to first` : ""}${w0 ? `: ${lowerFirst(w0)}` : s0 ? `: ${lowerFirst(s0)}` : "."}`,
      note: note0,
    });
    paragraphs.push({
      text: w1
        ? `What drew me in particular${r1 ? ` was the emphasis on ${r1}` : ""}. Alongside that: ${lowerFirst(w1)}`
        : r1
          ? `What drew me in particular was the emphasis on ${r1}${s0 ? ` — ${lowerFirst(s0)}` : ""}.`
          : `What drew me in particular${s0 ? `: ${lowerFirst(s0)}` : " was the fit between the posting and the work I already do."}`,
      note: r1 ? `answers: ${r1}` : null,
    });
    paragraphs.push({
      text: `The rest of the posting${rest ? ` — ${rest} — ` : " "}reads like a list of what I already do day to day${skills ? `: ${lowerFirst(skills)}` : s1 ? `: ${lowerFirst(s1)}` : "."}`,
      note: rest ? `answers: ${rest}` : null,
    });
  } else {
    paragraphs.push({
      text: `${greeting} I am applying for the ${openRole}. Your posting asks for ${r0 || "a focused, hands-on contributor"}${w0 ? ` — ${lowerFirst(w0)}` : s0 ? ` — ${lowerFirst(s0)}` : ", and my resume speaks to exactly that"}.`,
      note: note0,
    });
    paragraphs.push({
      text: w1
        ? `More recently, ${lowerFirst(w1)} It maps directly to ${r1 ? `your requirement for ${r1}` : "the day-to-day of the role"}.`
        : r1
          ? `On your requirement for ${r1}: ${lowerFirst(s0) || skills || "my background covers the same ground, and I would be glad to show how in a conversation"}.`
          : `On the posting's other requirements: ${lowerFirst(s0) || skills || "my background covers the same ground"}.`,
      note: r1 ? `answers: ${r1}` : null,
    });
    paragraphs.push({
      text: `The rest of the list${rest ? ` — ${rest} — ` : " "}matches the work I already do${skills ? `: ${lowerFirst(skills)}` : s1 ? `: ${lowerFirst(s1)}` : ", and I would bring the same discipline to it"}.`,
      note: rest ? `answers: ${rest}` : null,
    });
  }

  // Honest meta-commentary only: this paragraph references the input, it
  // invents no facts.
  paragraphs.push({
    text: `I would welcome a conversation about the ${roleRef}${atCompany}. If it is useful, I am happy to walk through the numbers behind ${w0 ? "the results above" : "the work on my resume"} or to start on a short trial task if that is easier to judge.`,
    note: null,
  });

  if (w2) {
    paragraphs.splice(3, 0, {
      text: `Elsewhere on my resume: ${lowerFirst(w2)}`,
      note: null,
    });
  }

  const fitParagraph = paragraphs[paragraphs.length - 1].text;
  let letter = paragraphs.map((p) => p.text).join("\n\n");
  let words = countWords(letter);

  // Hold the letter inside the 250–400 word range recruiters expect.
  if (words < 250) {
    const extra: string[] = [];
    if (s1) extra.push(`Related background: ${lowerFirst(s1)}`);
    else if (s0) extra.push(`Related background: ${lowerFirst(s0)}`);
    if (skills) extra.push(`Tools and strengths I would bring: ${skills}.`);
    extra.push("I am glad to expand on any of the points above, and the draft is yours to edit from the first word.");
    for (const sentence of extra) {
      if (countWords(letter) >= 250) break;
      paragraphs.splice(paragraphs.length - 1, 0, { text: sentence, note: null });
      letter = paragraphs.map((p) => p.text).join("\n\n");
    }
  } else if (words > 400) {
    while (paragraphs.length > 4 && countWords(paragraphs.map((p) => p.text).join("\n\n")) > 400) {
      paragraphs.splice(3, 1);
    }
    letter = paragraphs.map((p) => p.text).join("\n\n");
    if (countWords(letter) > 400) {
      paragraphs[paragraphs.length - 1].text = fitParagraph.replace(/ If it is useful.*$/, ".");
      letter = paragraphs.map((p) => p.text).join("\n\n");
    }
  }

  letter = `${greeting}\n\n${letter}\n\nSincerely,${name ? `\n${name}` : ""}`;
  const body = paragraphs.map((p) => p.text).join("\n\n");
  const { covered, partial, missing } = coverageOf(body, reqs);
  const cliches = clichesOf(letter);

  return {
    greeting,
    paragraphs,
    letter,
    score: scoreOf(body, reqs, wins.length),
    wordCount: countWords(letter),
    cliches,
    covered,
    partial,
    missing,
    company,
    role,
  };
}

/** Recount an edited draft: word count and the cliché list move, the score is re-rated. */
export function recountDraft(text: string, reqs: Requirement[]): { wordCount: number; cliches: ClicheHit[]; score: number } {
  const body = text;
  const { covered } = coverageOf(body, reqs);
  let score = 40;
  score += Math.round(24 * (reqs.length ? covered.length / reqs.length : 0.7));
  const words = countWords(text);
  score += words >= 250 && words <= 400 ? 8 : -6;
  const cliches = clichesOf(text);
  score += cliches.length === 0 ? 8 : -8 * cliches.length;
  return { wordCount: words, cliches, score: Math.max(35, Math.min(96, Math.round(score))) };
}

export type { Requirement as DraftRequirement };

/** The sample the tool loads in one press (tool-specs acceptance sample "marketing-specialist"). */
export const SAMPLE_INPUT: GenerateInput = {
  resume:
    "Jordan Reyes — Marketing Coordinator, 2022–2025. Managed a $40,000 annual email budget, grew the subscriber list from 9,000 to 24,000, ran 60+ campaign sends in Mailchimp. Skills: copywriting, A/B testing, reporting.",
  job: "Marketing Specialist at Northwind Software. We need hands-on email marketing experience, HubSpot familiarity and a data-driven approach to campaign optimization. You will own lifecycle campaigns, report on results and partner with design.",
  tone: "professional",
  name: "Jordan Reyes",
  company: "Northwind Software",
  role: "Marketing Specialist",
};

export const SAMPLE_JOB_TEXT = SAMPLE_INPUT.job;
export const SAMPLE_RESUME_TEXT = SAMPLE_INPUT.resume;
