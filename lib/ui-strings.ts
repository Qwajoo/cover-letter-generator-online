// Every visitor-facing word the site's own code writes — chrome labels, tool
// states and errors, form labels, status lines — lives here by key. Pages pass
// uiStringsFor(config.language) into client components as props; a client
// component never imports lib/site-config or lib/content. The values come from
// the approved drafts and the approved copy in content/*.json: this file
// carries them by key, it does not invent wording.

export type UiStrings = {
  // chrome
  skipToContent: string;
  mainNavLabel: string;
  menuOpen: string;
  menuClose: string;
  // tool inputs
  resumeLabel: string;
  resumePlaceholder: string;
  jobLabel: string;
  jobPlaceholder: string;
  wordsSuffix: string;
  moreOptions: string;
  toneLabel: string;
  toneProfessional: string;
  toneWarm: string;
  toneDirect: string;
  nameLabel: string;
  namePlaceholder: string;
  companyLabel: string;
  companyPlaceholder: string;
  // tool action
  needBoth: string;
  needResume: string;
  needJob: string;
  generate: string;
  generateWorking: string;
  freeNote: string;
  draftsLeft: string;
  draftsOutNote: string;
  chipsGroupLabel: string;
  // tool idle pane
  idleMeta: string;
  idleHeading: string;
  idleBody: string;
  loadExample: string;
  // tool working pane
  workingMeta: string;
  workingHead: string;
  draftProgressLabel: string;
  workingPara: string;
  // tool result pane
  resultRegionLabel: string;
  humanVoiceLabel: string;
  wordsInside: string;
  wordsOver: string;
  coveredLabel: string;
  partialLabel: string;
  missingLabel: string;
  copyDraft: string;
  copied: string;
  copyFailed: string;
  downloadTxt: string;
  editHint: string;
  sampleFlag: string;
  noteFallback: string;
  // rewrite chips
  chipShorter: string;
  chipMoreProfessional: string;
  chipAchievements: string;
  chipSkillsMatch: string;
  chipUndo: string;
  chipResetEdits: string;
  // tool errors
  errorMissingJob: string;
  errorMissingResume: string;
  // kit offer (words from the pricing contract)
  kitHeading: string;
  kitBody: string;
  offerButton: string;
  offerTerms: string;
  // contact form
  contactEmailLabel: string;
  contactMessageLabel: string;
  contactSubmit: string;
  contactSending: string;
  contactSent: string;
  contactError: string;
  statusStripFacts: readonly string[];
  onThisPage: string;
  contactFormHeading: string;
  faqHeading: string;
  checkedLabel: string;
  limitClosedText: string;
  kitClosedText: string;
  packPricesLink: string;
  planBuyLabel: string;
  planSoonChip: string;
  // optional role field, edit/read views, cliché meta, limit card, kit bullets
  roleLabel: string;
  rolePlaceholder: string;
  editToggle: string;
  readToggle: string;
  editingRegionLabel: string;
  clicheMetaOne: string;
  clicheMetaMany: string;
  clicheNone: string;
  limitTitle: string;
  limitFreeLabel: string;
  limitPaidLabel: string;
  draftsUnit: string;
  kitBullets: readonly string[];
};

const EN: UiStrings = {
  skipToContent: "Skip to content",
  mainNavLabel: "Primary",
  menuOpen: "Menu",
  menuClose: "Close menu",

  resumeLabel: "Paste your resume text",
  resumePlaceholder: "Paste your resume — roles, dates and measured results (up to 15,000 characters)",
  jobLabel: "Paste the job description",
  jobPlaceholder: "Paste the full posting, including duties and requirements (at least 30 words)",
  wordsSuffix: "words",
  moreOptions: "More options",
  toneLabel: "Tone",
  toneProfessional: "Professional",
  toneWarm: "Warm",
  toneDirect: "Direct",
  nameLabel: "Your name (optional)",
  namePlaceholder: "Jordan Reyes",
  companyLabel: "Company (optional)",
  companyPlaceholder: "Northwind Software",
  roleLabel: "Role title (optional)",
  rolePlaceholder: "Marketing Specialist",

  needBoth: "Add resume and job to generate",
  needResume: "Add resume to generate",
  needJob: "Add 30 job words to generate",
  generate: "Generate my tailored draft",
  generateWorking: "Writing your draft…",
  freeNote: "Free · no sign-up · runs in your browser",
  draftsLeft: "No daily draft limit",
  draftsOutNote:
    "Free drafts run on this device.",
  chipsGroupLabel: "Rewrite the draft",

  idleMeta: "Your letter appears here",
  idleHeading: "Human-Voice — · — words",
  idleBody:
    "Three to four paragraphs, 250–400 words, each one tagged in the margin with the posting requirement it answers.",
  loadExample: "Try this sample",

  workingMeta: "Working on your device",
  workingHead: "Matching {n} posting requirements to your resume…",
  draftProgressLabel: "Draft progress",
  workingPara: "Writing paragraph {p} of {n}",

  resultRegionLabel: "Tailored cover letter draft",
  humanVoiceLabel: "Human-Voice",
  wordsInside: "{w} words · inside 250–400",
  wordsOver: "{w} words · over the 250–400 range",
  coveredLabel: "Covered",
  partialLabel: "Partly covered",
  missingLabel: "Missing",
  copyDraft: "Copy draft",
  copied: "Copied",
  copyFailed: "Copy failed — select the text and copy it manually.",
  downloadTxt: "Download .txt",
  editHint: "Editable — the score, word count and cliché flags update as you type.",
  editToggle: "Edit draft",
  readToggle: "Read view",
  editingRegionLabel: "Edit your draft",
  clicheMetaOne: "1 flagged cliché: {list}. Editing it is easier than it looks — it is struck on the sheet.",
  clicheMetaMany: "{n} flagged clichés: {list}. Editing them is easier than it looks — they are struck on the sheet.",
  clicheNone: "No AI clichés flagged.",
  limitTitle: "Free on-device drafts",
  limitFreeLabel: "Free",
  limitPaidLabel: "Paid credit packs",
  limitClosedText: "The paid packs are not on sale yet; their prices are final on the pricing page.",
  kitClosedText: "Cloud-written kits and clean DOCX/PDF export are sold in one-time packs from $4.99. Buying opens here shortly — the pack prices are final.",
  packPricesLink: "See pack prices",
  planBuyLabel: "Buy this pack",
  planSoonChip: "Credit packs are not on sale yet. Free drafts are available now.",
  draftsUnit: "drafts",
  kitBullets: [
    "Three tailored tone versions of your letter",
    "Every line annotated against the posting's requirements",
    "Clean .docx / .pdf exports plus follow-up emails",
  ],
  sampleFlag: "Sample — loaded from the tool's real example inputs",
  noteFallback: "—",

  chipShorter: "Shorter",
  chipMoreProfessional: "More professional",
  chipAchievements: "Achievements",
  chipSkillsMatch: "Skills match",
  chipUndo: "Undo",
  chipResetEdits: "Reset edits",

  errorMissingJob: "Paste more of the job description (at least 30 words).",
  errorMissingResume: "Paste your resume — plain text is fine.",

  kitHeading: "Want the cloud-written kit?",
  kitBody:
    "The same resume and posting, written by the stronger cloud model: three tone variants with deeper tailoring, clean DOCX and PDF export, and the hiring-manager outreach emails. One credit per run, from a one-time pack that never expires.",
  offerButton: "See pack prices — from $4.99",
  offerTerms: "One-time packs · from $4.99 · credits never expire",

  contactEmailLabel: "Your email",
  contactMessageLabel: "Your message",
  contactSubmit: "Send message",
  contactSending: "Sending…",
  contactSent: "Message sent — we reply within two working days.",
  contactError: "Sending failed — try again, or email hello@coverlettergeneratoronline.com.",
  statusStripFacts: [
    "Free — runs on your device",
    "No sign-up",
    "Your resume never leaves your device",
    "No daily draft limit",
  ],
  onThisPage: "On this page",
  contactFormHeading: "Send a message",
  faqHeading: "Frequently asked questions",
  checkedLabel: "Checked:",
};

// The site ships in English; when the platform mounts a second locale the map
// for it is added beside EN and selected here by language code.
export function uiStringsFor(language: string): UiStrings {
  return EN;
}
