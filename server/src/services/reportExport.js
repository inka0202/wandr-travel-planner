import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { csvCell } from '../utils/report.js';
import {
  REPORT_TEXT as T,
  bucketLabel,
  formatDay,
  formatMonth,
  formatPeriod,
} from '../utils/reportText.js';
import { dayKey, WARSAW } from '../utils/days.js';

// place: { name, region, country } as the Partner picked it; never stored.
export const toCsv = (report, place) => {
  const line = (section, period, searches) =>
    [place.name, place.country ?? '', section, period, searches].map(csvCell).join(',');
  const rows = [
    'city,country,section,period,searches',
    ...report.days.map((d) => line('searches_by_day', d.day, d.count)),
    ...report.travelMonths.map((m) => line('travel_month', m.month ?? 'none', m.count)),
  ];
  // The BOM makes Excel read UTF-8 (Polish letters).
  return `\uFEFF${rows.join('\r\n')}\r\n`;
};

const font = (file) => fileURLToPath(new URL(`../../assets/fonts/${file}`, import.meta.url));
const REGULAR = font('Inter-Regular.ttf');
const BOLD = font('Inter-Bold.ttf');

const NAVY = '#1e2a47';
const ORANGE = '#e8692c';
const GREY = '#5b6478';
const LINE = '#d9dce3';

const placeLine = ({ name, region, country }) => [name, region, country].filter(Boolean).join(', ');

const ensureRoom = (doc, height) => {
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
};

const bars = (doc, items) => {
  const height = 120;
  ensureRoom(doc, height + 24);
  const { left } = doc.page.margins;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.y + 12;
  const max = Math.max(...items.map((i) => i.count), 1);
  const slot = width / items.length;
  const barWidth = Math.min(Math.max(slot * 0.7, 1), 36);

  items.forEach((item, i) => {
    const h = (item.count / max) * height;
    const x = left + i * slot + (slot - barWidth) / 2;
    if (h > 0) doc.rect(x, top + height - h, barWidth, h).fill(ORANGE);
  });
  doc
    .moveTo(left, top + height)
    .lineTo(left + width, top + height)
    .lineWidth(0.5)
    .stroke(LINE);
  doc
    .font(REGULAR)
    .fontSize(8)
    .fillColor(GREY)
    .text(String(max), left, top - 10);
  doc.x = left;
  doc.y = top + height + 10;
};

const table = (doc, headers, rows) => {
  const { left } = doc.page.margins;
  const width = doc.page.width - left - doc.page.margins.right;
  const first = width - 90 * (headers.length - 1);
  const xs = headers.map((_, i) => (i === 0 ? left : left + first + 90 * (i - 1)));
  const widths = headers.map((_, i) => (i === 0 ? first : 90));
  const row = (cells, bold) => {
    ensureRoom(doc, 16);
    const y = doc.y;
    doc
      .font(bold ? BOLD : REGULAR)
      .fontSize(9)
      .fillColor(NAVY);
    cells.forEach((cell, i) =>
      doc.text(String(cell), xs[i], y, { width: widths[i], align: i === 0 ? 'left' : 'right' }),
    );
    doc.x = left;
    doc.y = y + 15;
  };
  row(headers, true);
  rows.forEach((cells) => row(cells, false));
  doc.moveDown(0.8);
};

const heading = (doc, text, sub) => {
  // With the chart below it, so a heading never ends a page.
  ensureRoom(doc, 200);
  doc.font(BOLD).fontSize(13).fillColor(NAVY).text(text);
  if (sub) doc.font(REGULAR).fontSize(9).fillColor(GREY).text(sub);
};

export const toPdf = (report, place, organisation, now = new Date()) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: T.TITLE } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { summary } = report;
    const { left } = doc.page.margins;
    doc.font(BOLD).fontSize(11).fillColor(ORANGE).text(T.BRAND);
    doc.font(BOLD).fontSize(18).fillColor(NAVY).text(T.TITLE);
    doc.font(REGULAR).fontSize(10).fillColor(GREY).text(T.PREPARED(organisation));
    doc.text(T.GENERATED(formatDay(dayKey(WARSAW, now))));
    doc.moveDown();

    doc.font(BOLD).fontSize(14).fillColor(NAVY).text(placeLine(place));
    doc.font(REGULAR).fontSize(10).fillColor(GREY).text(formatPeriod(report.from, report.to));
    if (report.firstDay) doc.text(T.DATA_FROM(formatDay(report.firstDay)));
    doc.moveDown();

    const busiest = summary.busiestDay
      ? `${formatDay(summary.busiestDay.day)} (${summary.busiestDay.count})`
      : '—';
    const column = (doc.page.width - left - doc.page.margins.right) / 3;
    const top = doc.y;
    [
      [T.TOTAL, String(summary.total)],
      [T.AVERAGE, summary.dailyAverage.toFixed(1)],
      [T.BUSIEST, busiest],
    ].forEach(([label, value], i) => {
      const x = left + i * column;
      doc
        .font(REGULAR)
        .fontSize(9)
        .fillColor(GREY)
        .text(label, x, top, { width: column - 10 });
      doc
        .font(BOLD)
        .fontSize(13)
        .fillColor(NAVY)
        .text(value, x, top + 13, { width: column - 10 });
    });
    doc.x = left;
    doc.y = top + 36;
    doc.moveDown();

    if (summary.total === 0) {
      doc.font(REGULAR).fontSize(11).fillColor(NAVY).text(T.M97(place.name));
      doc.moveDown();
    } else {
      heading(doc, T.OVER_TIME, T.GROUPING[report.grouping]);
      bars(doc, report.overTime);
      table(
        doc,
        [T.BUCKET_HEADER[report.grouping], T.SEARCHES],
        report.overTime.map((b) => [bucketLabel(b, report.grouping), b.count]),
      );

      heading(doc, T.PLAN_TO_GO);
      bars(doc, report.travelMonths);
      table(
        doc,
        [T.TRAVEL_MONTH, T.SEARCHES, T.SHARE],
        report.travelMonths.map((m) => [
          m.month ? formatMonth(m.month) : T.NO_DATES,
          m.count,
          `${m.share}%`,
        ]),
      );
    }

    ensureRoom(doc, 40);
    doc.font(REGULAR).fontSize(9).fillColor(GREY).text(T.NOTE);
    doc.end();
  });
