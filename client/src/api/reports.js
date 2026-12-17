import { api } from '@/api/axios';

export const getReportRange = async () => (await api.get('/reports/range')).data;

export const getReport = async (query) =>
  (await api.get('/reports', { params: { ...query, format: 'json' } })).data.report;

const fileNameOf = (header) => /filename="([^"]+)"/.exec(header ?? '')?.[1];

// Through axios, so the token goes with it; the browser saves the blob under the server's name.
export const downloadReport = async (query, format) => {
  const res = await api.get('/reports', {
    params: { ...query, format },
    responseType: 'blob',
    timeout: 60_000,
  });
  const url = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileNameOf(res.headers['content-disposition']) ?? `wandr-report.${format}`;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoked later: some browsers start the download after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
