import { asyncHandler } from '../utils/asyncHandler.js';
import { reportFileName } from '../utils/report.js';
import * as reportService from '../services/reportService.js';
import { toCsv, toPdf } from '../services/reportExport.js';

export const range = asyncHandler(async (req, res) => {
  res.json(await reportService.range());
});

const download = (res, type, fileName, body) => {
  res.set({
    'Content-Type': type,
    'Content-Disposition': `attachment; filename="${fileName}"`,
    'Cache-Control': 'no-store',
  });
  res.send(body);
};

export const report = asyncHandler(async (req, res) => {
  const { place, name, region, country, from, to, format = 'json' } = req.query;
  const { days, ...shown } = await reportService.report({ place, from, to });

  if (format === 'json') return res.json({ report: shown });

  const full = { ...shown, days };
  const where = { name, region, country };
  const fileName = reportFileName({ name, from: full.from, to: full.to }, format);
  if (format === 'csv')
    return download(res, 'text/csv; charset=utf-8', fileName, toCsv(full, where));
  download(res, 'application/pdf', fileName, await toPdf(full, where, req.user.organisationName));
});
