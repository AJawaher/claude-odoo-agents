// Builds "<Module> - User Guide.docx" from content/guide.json and the screenshots.
// Run: node build-docx.js
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, ImageRun, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, Header, Footer, PageNumber, TableOfContents, LevelFormat, PageBreak,
  TableLayoutType,
} = require('docx');

const ROOT = __dirname;
const guide = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'guide.json'), 'utf8'));
const FONT = 'Calibri';
const ACCENT = '714B67';
const TEXT_WIDTH_IN = 6.27; // A4 (11906 twips) minus 2 x 1" margins = 9026 twips
const DXA = (inches) => Math.round(inches * 1440);

// --- inline **bold** parsing -------------------------------------------------
function runs(text, base = {}) {
  return text.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => (part.startsWith('**')
    ? new TextRun({ ...base, text: part.slice(2, -2), bold: true })
    : new TextRun({ ...base, text: part })));
}

// --- PNG size -------------------------------------------------------------------
function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 1, 4) !== 'PNG') throw new Error(`${file} is not a PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b };
}

let figure = 0;
let stepsInstance = 0;
let bulletInstance = 0;
const figures = [];

function imageBlock(block) {
  const file = path.join(ROOT, block.file);
  const { w, h, data } = pngSize(file);
  // deviceScaleFactor 2: never display wider than half the pixel width (at 96 dpi), nor than the text width.
  const maxIn = Math.min(block.width || 6.0, TEXT_WIDTH_IN, (w / 2) / 96);
  const widthPx = Math.round(maxIn * 96);
  const heightPx = Math.round(widthPx * h / w);
  figure += 1;
  figures.push(`Figure ${figure} – ${block.caption}`);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
      children: [new ImageRun({ type: 'png', data, transformation: { width: widthPx, height: heightPx },
        altText: { title: `Figure ${figure}`, description: block.caption, name: path.basename(file) } })],
    }),
    new Paragraph({ style: 'Caption', alignment: AlignmentType.CENTER, children: [new TextRun(`Figure ${figure} – ${block.caption}`)] }),
  ];
}

const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' };
const borders = { top: border, bottom: border, left: border, right: border };

function tableBlock(block) {
  const widths = (block.widths || block.columns.map(() => TEXT_WIDTH_IN / block.columns.length)).map(DXA);
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (text, i, header) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA }, borders,
    shading: header ? { type: ShadingType.CLEAR, fill: 'EDE4EB', color: 'auto' } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: runs(text, header ? { bold: true } : {}) })],
  });
  return [new Table({
    width: { size: total, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: block.columns.map((c, i) => cell(c, i, true)) }),
      ...block.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, i, false)) })),
    ],
  }), new Paragraph({ spacing: { before: 0, after: 120 }, children: [] })];
}

const NOTE = {
  tip: { label: 'Tip', fill: 'E8F5E9', line: '43A047' },
  warning: { label: 'Warning', fill: 'FFF3E0', line: 'E65100' },
  prerequisite: { label: 'Prerequisite', fill: 'E3F2FD', line: '1E88E5' },
};
function noteBlock(block) {
  const k = NOTE[block.kind] || NOTE.tip;
  const side = { style: BorderStyle.SINGLE, size: 24, color: k.line };
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  return [new Table({
    width: { size: DXA(TEXT_WIDTH_IN), type: WidthType.DXA }, columnWidths: [DXA(TEXT_WIDTH_IN)],
    rows: [new TableRow({ cantSplit: true, children: [new TableCell({
      width: { size: DXA(TEXT_WIDTH_IN), type: WidthType.DXA },
      borders: { left: side, top: none, bottom: none, right: none },
      shading: { type: ShadingType.CLEAR, fill: k.fill, color: 'auto' },
      margins: { top: 80, bottom: 80, left: 160, right: 160 },
      children: [new Paragraph({ spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: `${k.label}: `, bold: true, color: k.line }), ...runs(block.text)] })],
    })] })],
  }), new Paragraph({ spacing: { before: 0, after: 120 }, children: [] })];
}

function blockToChildren(block) {
  if (block.heading) {
    return [new Paragraph({ heading: block.level === 3 ? HeadingLevel.HEADING_3 : HeadingLevel.HEADING_2, children: [new TextRun(block.heading)] })];
  }
  switch (block.type) {
    case 'para': return [new Paragraph({ children: runs(block.text) })];
    case 'steps':
      if (!block.continue) stepsInstance += 1;
      return block.items.map((t) => new Paragraph({ numbering: { reference: 'steps', level: 0, instance: stepsInstance }, spacing: { after: 80 }, children: runs(t) }));
    case 'bullets':
      bulletInstance += 1;
      return block.items.map((t) => new Paragraph({ numbering: { reference: 'bullets', level: 0, instance: bulletInstance }, spacing: { after: 60 }, children: runs(t) }));
    case 'image': return imageBlock(block);
    case 'table': return tableBlock(block);
    case 'note': return noteBlock(block);
    case 'faq': return [
      new Paragraph({ keepNext: true, spacing: { before: 160, after: 40 }, children: runs(block.q, { bold: true, color: ACCENT }) }),
      new Paragraph({ children: runs(block.a) }),
    ];
    default: throw new Error(`Unknown block type ${block.type}`);
  }
}

// --- cover page -----------------------------------------------------------------
const cover = [
  new Paragraph({ spacing: { before: 2400, after: 0 }, children: [] }),
  new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 120 }, border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: ACCENT, space: 8 } },
    children: [new TextRun({ text: guide.title, font: FONT, size: 60, bold: true, color: ACCENT })] }),
  new Paragraph({ spacing: { after: 600 }, children: [new TextRun({ text: guide.subtitle, size: 32, color: '595959' })] }),
  ...[
    ['Module', guide.module], ['Odoo version', guide.subtitle], ['Company', guide.company],
    ['Audience', guide.audience], ['Document version', guide.version], ['Date', guide.date],
  ].map(([k, v]) => new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: `${k}: `, bold: true }), new TextRun(v)] })),
  new Paragraph({ children: [new PageBreak()] }),
  new Paragraph({ heading: undefined, spacing: { after: 200 }, children: [new TextRun({ text: 'Contents', size: 32, bold: true, color: ACCENT })] }),
  new TableOfContents('Contents', { hyperlink: true, headingStyleRange: '1-3' }),
  new Paragraph({ children: [new PageBreak()] }),
];

// --- body -------------------------------------------------------------------------
const body = [];
guide.sections.forEach((s, i) => {
  body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: s.pageBreak === true,
    children: [new TextRun(`${i + 1}. ${s.heading}`)] }));
  s.blocks.forEach((b) => body.push(...blockToChildren(b)));
});

const doc = new Document({
  creator: guide.company, title: guide.title, description: `${guide.module} user guide`,
  features: { updateFields: true },
  styles: {
    default: { document: { run: { font: FONT, size: 22 }, paragraph: { spacing: { after: 120, line: 276 } } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 34, bold: true, color: ACCENT }, paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, keepLines: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 27, bold: true, color: '404040' }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, keepLines: true, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 24, bold: true, color: '404040' }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, keepLines: true, outlineLevel: 2 } },
      { id: 'Caption', name: 'Caption', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 18, italics: true, color: '595959' }, paragraph: { spacing: { before: 0, after: 240 } } },
    ],
  },
  numbering: { config: [
    { reference: 'steps', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 400, hanging: 400 } } } }] },
    { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 400, hanging: 280 } } } }] },
  ] },
  sections: [{
    properties: {
      titlePage: true,
      page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440, header: 600, footer: 600 } },
    },
    headers: {
      first: new Header({ children: [new Paragraph({ children: [] })] }),
      default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF', space: 4 } },
        children: [new TextRun({ text: `${guide.title} – ${guide.subtitle}`, size: 18, color: '7F7F7F' })] })] }),
    },
    footers: {
      first: new Footer({ children: [new Paragraph({ children: [] })] }),
      default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new TextRun({ text: 'Page ', size: 18, color: '7F7F7F' }), new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '7F7F7F' }),
        new TextRun({ text: ' of ', size: 18, color: '7F7F7F' }), new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, color: '7F7F7F' }),
      ] })] }),
    },
    children: [...cover, ...body],
  }],
});

const out = path.join(ROOT, `${guide.module} - User Guide.docx`);
Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(out, buf);
  console.log('DOCX', out);
  console.log('FIGURES', figures.length);
  figures.forEach((f) => console.log('  ' + f));
});
