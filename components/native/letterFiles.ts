export async function resumeText(file: File) {
  if (file.size > 8 * 1024 * 1024) throw Error('File too large');
  if (/\.txt$/i.test(file.name)) return file.text();
  const data = new Uint8Array(await file.arrayBuffer());
  if (/\.docx$/i.test(file.name)) {
    const { unzipSync, strFromU8 } = await import('fflate');
    const xml = unzipSync(data, { filter: f => f.name === 'word/document.xml' && f.originalSize < 8000000 })['word/document.xml'];
    if (!xml) throw Error('Missing document');
    const doc = new DOMParser().parseFromString(strFromU8(xml), 'application/xml');
    return Array.from(doc.getElementsByTagNameNS('*', 'p'), p => p.textContent).join('\n');
  }
  if (!/\.pdf$/i.test(file.name)) throw Error('Unsupported format');
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const task = pdf.getDocument({data, standardFontDataUrl:'/pdfjs/standard_fonts/', cMapUrl:'/pdfjs/cmaps/', cMapPacked:true, wasmUrl:'/pdfjs/wasm/'});
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let i=1; i<=doc.numPages; i++) {
      const page = await doc.getPage(i);
      const text = await page.getTextContent();
      pages.push(text.items.map(v => 'str' in v ? v.str + (v.hasEOL ? '\n' : ' ') : '').join(''));
    }
    return pages.join('\n');
  } finally { await task.destroy(); }
}

export async function downloadLetter(text: string, format: 'PDF'|'DOCX') {
  if (format === 'PDF') {
    const {jsPDF} = await import('jspdf');
    const pdf = new jsPDF();
    pdf.setFontSize(11);
    let y = 24;
    for (const line of pdf.splitTextToSize(text, 162)) {
      if (y > 273) { pdf.addPage(); y = 24; }
      pdf.text(line, 24, y);
      y += 5.5;
    }
    pdf.save('cover-letter.pdf');
  } else {
    const {Document, Paragraph, Packer} = await import('docx');
    const doc = new Document({sections:[{children:text.split('\n').map(line => new Paragraph(line))}]});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await Packer.toBlob(doc));
    link.download = 'cover-letter.docx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}
