/**
 * Exports an array of objects to a downloaded CSV file with proper RFC-4180 escaping.
 */
export function exportRowsToCsv(filename, columns, rows) {
  if (!Array.isArray(rows) || !rows.length) return false;

  const escapeCell = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = columns.map((c) => escapeCell(c.label)).join(',');
  const body = rows.map((row) =>
    columns
      .map((c) => {
        const raw = typeof c.accessor === 'function' ? c.accessor(row) : row[c.key];
        return escapeCell(raw);
      })
      .join(',')
  );

  const csvContent = '\uFEFF' + [header, ...body].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
