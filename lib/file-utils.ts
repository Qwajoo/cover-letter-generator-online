// 100% browser-local file parsing and export helpers. Resume bytes never leave
// the visitor's device: TXT is read with FileReader, DOCX is unzipped in memory
// with fflate, PDF text is extracted with pdf.js, and clean DOCX / PDF exports
// are built into Blobs on the client.

import { unzipSync, zipSync, strToU8 } from "fflate";

export const MAX_RESUME_FILE_BYTES = 8 * 1024 * 1024;

const xmlEscape = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const decodeXml = (value: string) =>
  value
    .replace(/<w:tab\s*\/>/g, "\t")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));

export function textFromDocxXml(xml: string): string {
  const paragraphs = xml.split(/<\/w:p>/i);
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const chunks: string[] = [];
    const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/gi;
    let match: RegExpExecArray | null;
    while ((match = tokenRe.exec(paragraph)) !== null) {
      if (match[1] !== undefined) chunks.push(decodeXml(match[1]));
      else if (/<w:tab/i.test(match[0])) chunks.push("\t");
      else chunks.push("\n");
    }
    const line = chunks.join("").replace(/\s+\n/g, "\n").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n");
}

export async function extractTextFromFile(file: File): Promise<string> {
  if (file.size > MAX_RESUME_FILE_BYTES) {
    throw new Error("Choose a resume file smaller than 8 MB.");
  }
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt") || file.type.startsWith("text/")) {
    return (await file.text()).replace(/\r\n/g, "\n");
  }
  if (name.endsWith(".docx") || file.type.includes("wordprocessingml")) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const entries = unzipSync(bytes);
    const docEntry = Object.keys(entries).find((key) => key === "word/document.xml");
    if (!docEntry) throw new Error("This DOCX file has no readable document body.");
    const xml = new TextDecoder().decode(entries[docEntry]);
    const text = textFromDocxXml(xml);
    if (!text.trim()) throw new Error("No text could be read from this DOCX file.");
    return text;
  }
  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const data = new Uint8Array(await file.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data });
    const doc = await loadingTask.promise;
    try {
      const pages: string[] = [];
      const pageCount = Math.min(doc.numPages, 30);
      for (let pageNo = 1; pageNo <= pageCount; pageNo += 1) {
        const page = await doc.getPage(pageNo);
        const content = await page.getTextContent();
        let lastY: number | null = null;
        let line = "";
        const lines: string[] = [];
        for (const item of content.items as Array<{ str?: string; transform?: number[] }>) {
          const str = item.str ?? "";
          if (!str) continue;
          const y = item.transform?.[5] ?? null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
            lines.push(line.trim());
            line = str;
          } else {
            line += (line && !line.endsWith(" ") ? " " : "") + str;
          }
          lastY = y;
        }
        if (line.trim()) lines.push(line.trim());
        pages.push(lines.join("\n"));
      }
      const text = pages.join("\n\n").trim();
      if (!text) throw new Error("This PDF looks like a scan without selectable text. Paste your resume text instead.");
      return text;
    } finally {
      await loadingTask.destroy().catch(() => undefined);
    }
  }
  throw new Error("Upload a .txt, .docx or .pdf resume file, or paste your resume text.");
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadPlainText(text: string, filename = "cover-letter.txt") {
  downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), filename);
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:style>
</w:styles>`;

export function buildDocxBlob(letterText: string, title = "Cover Letter"): Blob {
  const body = letterText
    .split(/\n\n+/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const runs = block
        .split(/\n/)
        .map((line, index) => `${index > 0 ? "<w:br/>" : ""}<w:t xml:space="preserve">${xmlEscape(line)}</w:t>`)
        .join("");
      return `<w:p><w:r>${runs}</w:r></w:p>`;
    })
    .join("\n");
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(CONTENT_TYPES),
    "_rels/.rels": strToU8(RELS),
    "word/_rels/document.xml.rels": strToU8(DOC_RELS),
    "word/styles.xml": strToU8(STYLES),
    "word/document.xml": strToU8(documentXml),
  };
  void title;
  const zipped = zipSync(files, { level: 6 });
  return new Blob([zipped.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

export function downloadDocx(letterText: string, filename = "cover-letter.docx") {
  downloadBlob(buildDocxBlob(letterText, filename), filename);
}

const latinPdfSafe = (value: string) =>
  value
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/•/g, "-")
    .replace(/[^\x20-\x7E\n]/g, "");

const wrapLine = (line: string, maxChars: number): string[] => {
  if (line.length <= maxChars) return [line];
  const words = line.split(/\s+/);
  const out: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) current = word;
    else if (`${current} ${word}`.length <= maxChars) current = `${current} ${word}`;
    else {
      out.push(current);
      current = word;
    }
  }
  if (current) out.push(current);
  return out;
};

export function buildPdfBlob(letterText: string): Blob {
  const rawLines: string[] = [];
  for (const block of latinPdfSafe(letterText).split(/\n+/)) {
    const trimmed = block.trim();
    if (!trimmed) {
      rawLines.push("");
      continue;
    }
    for (const line of wrapLine(trimmed, 92)) rawLines.push(line);
  }
  const linesPerPage = 50;
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(1, rawLines.length); i += linesPerPage) {
    pages.push(rawLines.slice(i, i + linesPerPage));
  }
  // Object layout: 1 catalog, 2 pages, 3 font, then per page: page obj + content stream.
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const pageObjIds = pages.map((_, idx) => 4 + idx * 2);
  objects[2] = `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>";
  pages.forEach((pageLines, idx) => {
    const pageId = 4 + idx * 2;
    const contentId = pageId + 1;
    const commands: string[] = ["BT", "/F1 11 Tf", "56 756 Td", "16 TL"];
    pageLines.forEach((line, lineIndex) => {
      if (lineIndex > 0) commands.push("T*");
      const escaped = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
      commands.push(`(${escaped}) Tj`);
    });
    commands.push("ET");
    const stream = commands.join("\n");
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return new Blob([pdf], { type: "application/pdf" });
}

export function downloadPdf(letterText: string, filename = "cover-letter.pdf") {
  downloadBlob(buildPdfBlob(letterText), filename);
}
