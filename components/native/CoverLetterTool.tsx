"use client";

// The home tool: the comp's tool surface ported one-to-one (ss-tool with an
// input part and a result part) on top of the real draft engine. The free
// path runs entirely in the browser — the resume text never leaves the
// device — and the 3-drafts-a-day meter is a device-side counter, so the
// Generate button itself never greys out: a press always answers with the
// draft, the named missing input, or the limit card.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  countWords,
  coverageOf,
  generateDraft,
  recountDraft,
  requirementsOf,
  SAMPLE_INPUT,
  type GenerateInput,
} from "@/lib/draft-engine";
import type { UiStrings } from "@/lib/ui-strings";
import { PrimaryAction } from "@/components/Layout";
import { LimitCard, OfferCard, type PaywallOffer } from "@/components/Paywall";

type Tone = GenerateInput["tone"];
type ClicheLike = { phrase: string } | string;
const phraseOf = (hit: ClicheLike) => (typeof hit === "string" ? hit : hit.phrase);

const FREE_DAILY = 3;
const QUOTA_KEY = "clgo.free-drafts";
const PARA_COUNT = 4;

const todayKey = () => new Date().toISOString().slice(0, 10);

type Quota = { day: string; used: number };

function readQuota(): Quota {
  try {
    const raw = window.localStorage.getItem(QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Quota;
      if (parsed && parsed.day === todayKey() && typeof parsed.used === "number") return parsed;
    }
  } catch {
    /* a blocked or full store just means no metering */
  }
  return { day: todayKey(), used: 0 };
}

function writeQuota(quota: Quota) {
  try {
    window.localStorage.setItem(QUOTA_KEY, JSON.stringify(quota));
  } catch {
    /* ignore */
  }
}

const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""));

const bodyOf = (letter: string) => {
  const blocks = letter
    .split(/\n\n+/)
    .map((block) => block.trim())
    .filter(Boolean);
  return blocks.length > 2 ? blocks.slice(1, -1).join("\n\n") : letter;
};

/** Paragraph text with each flagged cliché struck on the sheet, like the comp. */
function withStrikes(paragraph: string, phrases: string[]): ReactNode {
  const lower = paragraph.toLowerCase();
  const marks: Array<{ start: number; end: number }> = [];
  for (const phrase of phrases) {
    if (!phrase) continue;
    let at = lower.indexOf(phrase.toLowerCase());
    while (at !== -1) {
      marks.push({ start: at, end: at + phrase.length });
      at = lower.indexOf(phrase.toLowerCase(), at + phrase.length);
    }
  }
  if (!marks.length) return paragraph;
  marks.sort((a, b) => a.start - b.start);
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const mark of marks) {
    if (mark.start < cursor) continue;
    nodes.push(paragraph.slice(cursor, mark.start));
    nodes.push(
      <span className="proof-strike" key={`${mark.start}-${mark.end}`}>
        {paragraph.slice(mark.start, mark.end)}
      </span>,
    );
    cursor = mark.end;
  }
  nodes.push(paragraph.slice(cursor));
  return nodes;
}

const sentenceSplit = (paragraph: string) =>
  paragraph.match(/[^.!?]+[.!?]+(\s|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [paragraph];

/** The four rewrite chips: deterministic, local, always reversible. */
function rewrite(
  kind: "shorter" | "professional" | "achievements" | "skills",
  text: string,
  resume: string,
  covered: string[],
): string {
  const blocks = text.split(/\n\n+/).map((b) => b.trim());
  if (kind === "shorter") {
    let drops = 0;
    while (drops < 3 && countWords(blocks.join("\n\n")) > 300) {
      let longest = -1;
      let longestCount = 0;
      blocks.slice(1).forEach((block, index) => {
        const sentences = sentenceSplit(block);
        if (sentences.length > 1 && countWords(block) > longestCount) {
          longest = index + 1;
          longestCount = countWords(block);
        }
      });
      if (longest === -1) break;
      const sentences = sentenceSplit(blocks[longest]);
      blocks[longest] = sentences.slice(0, -1).join(" ");
      drops += 1;
    }
    if (drops > 0) return blocks.join("\n\n");
    return text;
  }
  if (kind === "professional") {
    const next = text
      .replace(/\bI'm\b/g, "I am")
      .replace(/\bI've\b/g, "I have")
      .replace(/\bI'd\b/g, "I would")
      .replace(/\bdon't\b/g, "do not")
      .replace(/\bdoesn't\b/g, "does not")
      .replace(/\bcan't\b/g, "cannot")
      .replace(/\bit's\b/g, "it is")
      .replace(/\bglad to\b/g, "pleased to")
      .replace(/!+/g, ".");
    return next === text ? text : next;
  }
  if (kind === "achievements") {
    const numbers = Array.from(
      new Set(
        (resume.match(/\$\s?\d[\d,.]*|\b\d[\d,.]*\+?\b/g) ?? [])
          .map((value) => value.trim())
          .filter((value) => /\d/.test(value)),
      ),
    ).slice(0, 3);
    if (!numbers.length || numbers.some((value) => text.includes(value))) return text;
    const sentence = ` The numbers behind that record: ${numbers.join(", ")}.`;
    const target = blocks.length > 2 ? 2 : blocks.length - 1;
    blocks[target] = `${blocks[target].replace(/\s+$/, "")}${sentence}`;
    return blocks.join("\n\n");
  }
  // skills: name the covered requirements the draft answers
  const picks = covered.filter((item) => !text.toLowerCase().includes(item.toLowerCase())).slice(0, 3);
  if (!picks.length) return text;
  const sentence = ` On the requirements list: ${picks.join(", ")} — each one is already part of how I work.`;
  const target = blocks.length > 2 ? blocks.length - 2 : 0;
  blocks[target] = `${blocks[target].replace(/\s+$/, "")}${sentence}`;
  return blocks.join("\n\n");
}

export type CoverLetterToolProps = {
  strings: UiStrings;
  offer: PaywallOffer;
  lang?: string;
};

export default function CoverLetterTool({ strings, offer, lang }: CoverLetterToolProps) {
  const [resume, setResume] = useState("");
  const [job, setJob] = useState("");
  const [tone, setTone] = useState<Tone>("professional");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [phase, setPhase] = useState<"idle" | "working" | "result" | "error">("idle");
  const [errorCode, setErrorCode] = useState<"missing_job" | "missing_resume">("missing_job");
  const [draft, setDraft] = useState<ReturnType<typeof generateDraft> | null>(null);
  const [text, setText] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const [progress, setProgress] = useState(0);
  const [workingCount, setWorkingCount] = useState(0);
  const [used, setUsed] = useState(0);
  const [limitOpen, setLimitOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setUsed(readQuota().used);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  // Sales state: the packs only sell when /api/pay/status says the payment
  // account is ready. Until then no checkout control renders — the limit and
  // result moments point at the pricing page's final prices instead.
  const [salesOpen, setSalesOpen] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status")
      .then((res) => res.json())
      .then((data: { ready?: boolean }) => {
        if (alive) setSalesOpen(data.ready === true);
      })
      .catch(() => {
        if (alive) setSalesOpen(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // The pre-rendered sample: the real engine on the real example inputs,
  // shown in the empty result area and loaded by one press.
  const sample = useMemo(() => generateDraft(SAMPLE_INPUT), []);
  const samplePhrases = useMemo(
    () => (sample.cliches as unknown as ClicheLike[]).map(phraseOf),
    [sample],
  );

  const reqs = useMemo(() => requirementsOf(job), [job]);
  const live = useMemo(
    () => (draft ? recountDraft(text, reqs) : null),
    [draft, text, reqs],
  );
  const liveCoverage = useMemo(
    () => (draft ? coverageOf(text, reqs) : null),
    [draft, text, reqs],
  );
  const livePhrases = useMemo(
    () => (live ? (live.cliches as unknown as ClicheLike[]).map(phraseOf) : []),
    [live],
  );

  const resumeWords = countWords(resume);
  const jobWords = countWords(job);
  const words = draft ? live?.wordCount ?? 0 : 0;
  const score = draft ? live?.score ?? draft.score : sample.score;

  const loadExample = useCallback(() => {
    setResume(SAMPLE_INPUT.resume);
    setJob(SAMPLE_INPUT.job);
    setTone("professional");
    setName(SAMPLE_INPUT.name ?? "");
    setCompany(SAMPLE_INPUT.company ?? "");
    setRole(SAMPLE_INPUT.role ?? "");
    setPhase("idle");
    setErrorCode("missing_job");
  }, []);

  const run = useCallback(() => {
    setLimitOpen(false);
    if (!job.trim()) {
      setErrorCode("missing_job");
      setPhase("error");
      return;
    }
    if (!resume.trim()) {
      setErrorCode("missing_resume");
      setPhase("error");
      return;
    }
    const quota = readQuota();
    if (quota.used >= FREE_DAILY) {
      setLimitOpen(true);
      return;
    }
    const input: GenerateInput = {
      resume: resume.trim(),
      job: job.trim(),
      tone,
      name: name.trim(),
      company: company.trim(),
      role: role.trim(),
    };
    const count = Math.max(1, requirementsOf(input.job).length);
    setWorkingCount(count);
    setProgress(0);
    setPhase("working");
    const total = 1000 + Math.min(900, count * 90);
    const started = Date.now();
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      const value = Math.min(100, Math.round(((Date.now() - started) / total) * 100));
      setProgress(value);
      if (value >= 100 && timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
        const result = generateDraft(input);
        setDraft(result);
        setText(result.letter);
        setHistory([]);
        setEditing(false);
        setCopied("idle");
        setPhase("result");
        const next = { day: todayKey(), used: readQuota().used + 1 };
        writeQuota(next);
        setUsed(next.used);
      }
    }, 60);
  }, [resume, job, tone, name, company, role]);

  useEffect(() => {
    if (phase !== "error") return;
    const field = document.getElementById(errorCode === "missing_job" ? "job" : "resume");
    field?.focus();
  }, [phase, errorCode]);

  const pushHistory = (current: string) => setHistory((stack) => [...stack.slice(-9), current]);

  const applyChip = (kind: "shorter" | "professional" | "achievements" | "skills") => {
    if (!draft) return;
    const covered = liveCoverage?.covered ?? draft.covered;
    const next = rewrite(kind, text, resume, covered);
    if (next === text) return;
    pushHistory(text);
    setText(next);
  };

  const undo = () => {
    setHistory((stack) => {
      if (!stack.length) return stack;
      setText(stack[stack.length - 1]);
      return stack.slice(0, -1);
    });
  };

  const resetEdits = () => {
    if (!draft || text === draft.letter) return;
    pushHistory(text);
    setText(draft.letter);
  };

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  };

  const downloadTxt = () => {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "cover-letter.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const renderParas = (
    paragraphs: Array<{ text: string; note: string | null }>,
    phrases: string[],
  ) => (
    <>
      {paragraphs.map((para, index) => (
        <div className="proof-para" key={`${index}-${para.text.slice(0, 24)}`}>
          <p>{withStrikes(para.text, phrases)}</p>
          {para.note ? <span className="proof-note">{para.note}</span> : null}
        </div>
      ))}
    </>
  );

  const pillRow = (coverage: { covered: string[]; partial: string[]; missing: string[] }) => (
    <div className="pill-row">
      {coverage.covered.map((item) => (
        <span className="pill is-covered" key={`c-${item}`}>
          {strings.coveredLabel}: {item}
        </span>
      ))}
      {coverage.partial.map((item) => (
        <span className="pill" key={`p-${item}`}>
          {strings.partialLabel}: {item}
        </span>
      ))}
      {coverage.missing.map((item) => (
        <span className="pill is-missing" key={`m-${item}`}>
          {strings.missingLabel}: {item}
        </span>
      ))}
    </div>
  );

  const paragraphs = draft && live
    ? text
        .split(/\n\n+/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, index) => ({
          text: block,
          note: draft.paragraphs[index]?.note ?? "",
        }))
    : [];

  const inputPart = (
    <>
      <div className={phase === "error" && errorCode === "missing_resume" ? "ss-field is-invalid" : "ss-field"}>
        <label className="ss-field-label" htmlFor="resume">
          <span>{strings.resumeLabel}</span>
          <span className="ss-field-label-meta">
            {resumeWords} {strings.wordsSuffix}
          </span>
        </label>
        <textarea
          id="resume"
          name="resume"
          value={resume}
          onChange={(event) => setResume(event.target.value)}
          placeholder={strings.resumePlaceholder}
          rows={6}
          aria-invalid={phase === "error" && errorCode === "missing_resume" ? true : undefined}
        />
      </div>
      <div className={phase === "error" && errorCode === "missing_job" ? "ss-field is-invalid" : "ss-field"}>
        <label className="ss-field-label" htmlFor="job">
          <span>{strings.jobLabel}</span>
          <span className="ss-field-label-meta">
            {jobWords} {strings.wordsSuffix}
          </span>
        </label>
        <textarea
          id="job"
          name="job"
          value={job}
          onChange={(event) => setJob(event.target.value)}
          placeholder={strings.jobPlaceholder}
          rows={6}
          aria-invalid={phase === "error" && errorCode === "missing_job" ? true : undefined}
        />
      </div>
      <div className="ss-action-row">
        <PrimaryAction type="button" onClick={run} aria-haspopup="false">
          <span className="btn-label-rest">{strings.generate}</span>
          <span className="btn-label-working">{strings.generateWorking}</span>
        </PrimaryAction>
        <p className="proof-meta">{strings.freeNote}</p>
      </div>
      {used > 0 && used < FREE_DAILY ? (
        <p className="clgo-quota">{fill(strings.draftsLeft, { n: FREE_DAILY - used })}</p>
      ) : null}
    </>
  );

  const optionsPart = (
    <>
      <div className="ss-field">
        <span className="ss-field-label">{strings.toneLabel}</span>
        <div className="chip-row" role="group" aria-label={strings.toneLabel}>
          {(
            [
              ["professional", strings.toneProfessional],
              ["warm", strings.toneWarm],
              ["direct", strings.toneDirect],
            ] as Array<[Tone, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="chip"
              aria-pressed={tone === value}
              onClick={() => setTone(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="ss-field">
        <label className="ss-field-label" htmlFor="name">
          {strings.nameLabel}
        </label>
        <input
          id="name"
          name="name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={strings.namePlaceholder}
          autoComplete="name"
        />
      </div>
      <div className="ss-field">
        <label className="ss-field-label" htmlFor="company">
          {strings.companyLabel}
        </label>
        <input
          id="company"
          name="company"
          type="text"
          value={company}
          onChange={(event) => setCompany(event.target.value)}
          placeholder={strings.companyPlaceholder}
          autoComplete="organization"
        />
      </div>
      <div className="ss-field">
        <label className="ss-field-label" htmlFor="role">
          {strings.roleLabel}
        </label>
        <input
          id="role"
          name="role"
          type="text"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          placeholder={strings.rolePlaceholder}
          autoComplete="off"
        />
      </div>
    </>
  );

  const idlePane = (
    <div className="proof-sheet proof-empty">
      <div className="proof-head">
        <span className="sample-flag">{strings.sampleFlag}</span>
        <span className="proof-meta">{strings.idleMeta}</span>
      </div>
      <div className="proof-head" aria-hidden="true">
        <span className="proof-score">{sample.score} / 100</span>
        <span className="proof-meta">{strings.humanVoiceLabel}</span>
      </div>
      {pillRow({
        covered: sample.covered,
        partial: sample.partial,
        missing: sample.missing,
      })}
      {renderParas(sample.paragraphs, samplePhrases)}
      <div className="copy-row">
        <button type="button" className="ss-secondary" onClick={loadExample}>
          {strings.loadExample}
        </button>
        <p className="proof-meta">{strings.idleBody}</p>
      </div>
    </div>
  );

  const workingPane = (
    <div className="proof-sheet" aria-busy="true">
      <div className="proof-head">
        <span className="proof-meta">{strings.workingMeta}</span>
      </div>
      <h3>{fill(strings.workingHead, { n: workingCount })}</h3>
      <div
        className="progress"
        role="progressbar"
        aria-label={strings.draftProgressLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <i style={{ width: `${progress}%` }} />
      </div>
      <p className="proof-meta">
        {fill(strings.workingPara, {
          p: Math.min(PARA_COUNT, Math.max(1, Math.ceil((progress / 100) * PARA_COUNT))),
          n: PARA_COUNT,
        })}
      </p>
      <div className="proof-skel" aria-hidden="true">
        <i /><i /><i /><i /><i />
      </div>
    </div>
  );

  const errorPane = (
    <div className="proof-sheet" role="alert">
      <h3>{errorCode === "missing_job" ? strings.errorMissingJob : strings.errorMissingResume}</h3>
      <p className="proof-meta">
        {errorCode === "missing_job" ? strings.jobPlaceholder : strings.resumePlaceholder}
      </p>
    </div>
  );

  const resultPane = draft && live && liveCoverage ? (
    <div className="proof-sheet">
      <div className="proof-head">
        <span className="proof-score">{score} / 100</span>
        <span className="proof-meta">{strings.humanVoiceLabel}</span>
        <span className="proof-meta">
          {words > 400
            ? fill(strings.wordsOver, { w: words })
            : fill(strings.wordsInside, { w: words })}
        </span>
        <button
          type="button"
          className="ss-secondary"
          onClick={() => setEditing((value) => !value)}
        >
          {editing ? strings.readToggle : strings.editToggle}
        </button>
      </div>
      <div className="proof-scorebar" aria-hidden="true">
        <i style={{ width: `${score}%` }} />
      </div>
      <p className="proof-meta">{strings.editHint}</p>
      {pillRow(liveCoverage)}
      {editing ? (
        <>
          <label className="ss-field-label" htmlFor="draft-editor">
            {strings.editingRegionLabel}
          </label>
          <textarea
            id="draft-editor"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={12}
            aria-describedby="draft-edit-hint"
          />
          <p className="proof-meta" id="draft-edit-hint">
            {score} / 100 · {words} {strings.wordsSuffix}
          </p>
        </>
      ) : (
        renderParas(paragraphs, livePhrases)
      )}
      <div className="copy-row">
        <button type="button" className="ss-secondary" onClick={copyDraft}>
          {copied === "done" ? strings.copied : strings.copyDraft}
        </button>
        <button type="button" className="ss-secondary" onClick={downloadTxt}>
          {strings.downloadTxt}
        </button>
        <p className="proof-meta" role="status">
          {livePhrases.length === 1
            ? fill(strings.clicheMetaOne, { list: livePhrases[0] })
            : livePhrases.length > 1
              ? fill(strings.clicheMetaMany, { n: livePhrases.length, list: livePhrases.join(", ") })
              : strings.clicheNone}
        </p>
        {copied === "failed" ? <p className="ss-alert">{strings.copyFailed}</p> : null}
      </div>
      <div className="chip-row" role="group" aria-label={strings.chipsGroupLabel}>
        <button type="button" className="chip" onClick={() => applyChip("shorter")}>
          {strings.chipShorter}
        </button>
        <button type="button" className="chip" onClick={() => applyChip("professional")}>
          {strings.chipMoreProfessional}
        </button>
        <button type="button" className="chip" onClick={() => applyChip("achievements")}>
          {strings.chipAchievements}
        </button>
        <button type="button" className="chip" onClick={() => applyChip("skills")}>
          {strings.chipSkillsMatch}
        </button>
        <button type="button" className="chip" onClick={undo} disabled={!history.length}>
          {strings.chipUndo}
        </button>
        <button type="button" className="chip" onClick={resetEdits} disabled={!draft || text === draft.letter}>
          {strings.chipResetEdits}
        </button>
      </div>
    </div>
  ) : null;

  const dataState = phase === "result" ? "success" : phase;

  return (
    <>
      <section
        className="ss-tool"
        data-operation="tailored-draft-generator"
        data-state={dataState}
        aria-label={strings.resultRegionLabel}
      >
        <div className="ss-tool-body">
          <div className="ss-tool-part input-part">
            {inputPart}
            <details className="ss-tool-more">
              <summary>{strings.moreOptions}</summary>
              {optionsPart}
            </details>
          </div>
          <div className="ss-tool-part result-part" aria-live="polite">
            {phase === "idle" ? idlePane : null}
            {phase === "working" ? workingPane : null}
            {phase === "error" ? errorPane : null}
            {phase === "result" ? resultPane : null}
          </div>
        </div>
      </section>
      {limitOpen && salesOpen ? (
        <LimitCard
          offer={offer}
          title={strings.limitTitle}
          limit={{ free: FREE_DAILY, paid: 25, unit: strings.draftsUnit }}
          freeLabel={strings.limitFreeLabel}
          paidLabel={strings.limitPaidLabel}
          workaround={strings.draftsOutNote}
          formatValue={(value: number) => `${value} ${strings.draftsUnit}`}
          lang={lang}
        />
      ) : null}
      {limitOpen && salesOpen === false ? (
        <aside className="pay-closed">
          <h2 className="pay-closed-title">{strings.limitTitle}</h2>
          <p>
            {strings.limitClosedText}{" "}
            <a href="/pricing/">{strings.packPricesLink}</a>
          </p>
        </aside>
      ) : null}
      {phase === "result" && !limitOpen && salesOpen ? (
        <OfferCard
          moment="result"
          offer={offer}
          title={strings.kitHeading}
          bullets={strings.kitBullets}
          workaround={strings.kitBody}
        />
      ) : null}
      {phase === "result" && !limitOpen && salesOpen === false ? (
        <aside className="pay-closed">
          <p>
            {strings.kitClosedText}{" "}
            <a href="/pricing/">{strings.packPricesLink}</a>
          </p>
        </aside>
      ) : null}
    </>
  );
}
