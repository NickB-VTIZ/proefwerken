// CSV-export, Excel-vriendelijk voor Belgische instellingen: puntkomma als scheidingsteken + UTF-8 BOM.
// Cellen die met = + - @ beginnen krijgen een apostrof (bescherming tegen CSV/formula-injectie).
export function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString().replace('T', ' ').slice(0, 19) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[";\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(columns, rows) {
  const head = columns.map((c) => csvCell(c.label)).join(';');
  const body = rows.map((r) => columns.map((c) => csvCell(typeof c.get === 'function' ? c.get(r) : r[c.key])).join(';'));
  return '\ufeff' + [head, ...body].join('\r\n') + '\r\n';
}

export function sendCsv(res, filename, csv) {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename.replace(/[^\w.-]/g, '_')}"`,
    'Cache-Control': 'no-store',
  });
  res.end(csv);
}
