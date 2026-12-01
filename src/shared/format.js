const dtf = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' });
const dtfTime = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const fmtDate = (d) => (d ? dtf.format(new Date(d)) : '—');
export const fmtDateTime = (d) => (d ? dtfTime.format(new Date(d)) : '—');

export function fmtBytes(n) {
  if (!n && n !== 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} kB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(n / 1024 ** 3).toFixed(2).replace('.', ',')} GB`;
}

export function fmtRelative(d) {
  if (!d) return '—';
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  if (days < 1) return 'vandaag';
  if (days === 1) return 'gisteren';
  if (days < 30) return `${days} dagen geleden`;
  const months = Math.floor(days / 30.4);
  if (months < 12) return `${months} maand${months === 1 ? '' : 'en'} geleden`;
  const years = Math.floor(months / 12);
  return `${years} jaar geleden`;
}

export const ROLE_LABELS = { leerkracht: 'Leerkracht', vakgroepbeheerder: 'Vakgroepbeheerder', beheerder: 'Beheerder' };
export const STATUS_LABELS = { concept: 'Concept', gepubliceerd: 'Gepubliceerd', gearchiveerd: 'Gearchiveerd' };
export const LANG_LABELS = { nl: 'Nederlands', fr: 'Frans', en: 'Engels', de: 'Duits' };

export function fileKind(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return 'PDF';
  if (['doc', 'docx', 'odt'].includes(ext)) return 'Word';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return 'PowerPoint';
  if (['xls', 'xlsx', 'ods'].includes(ext)) return 'Excel';
  if (ext === 'zip') return 'ZIP';
  if (['png', 'jpg', 'jpeg'].includes(ext)) return 'Afbeelding';
  return ext.toUpperCase();
}
