// API-client. Sessie zit in een HttpOnly-cookie; elke aanvraag stuurt de CSRF-header mee.
export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data || {};
  }
}

const HDR = { 'X-Requested-With': 'proefwerkenarchief' };

export async function api(path, { method = 'GET', body, signal } = {}) {
  const opts = { method, headers: { ...HDR }, credentials: 'same-origin', signal };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(path, opts);
  const data = r.headers.get('content-type')?.includes('application/json') ? await r.json() : null;
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('/api/auth') && !path.startsWith('/api/me')) {
      const next = encodeURIComponent(location.pathname + location.search);
      location.href = `/login?next=${next}`;
    }
    throw new ApiError(r.status, data?.error || `Fout ${r.status}`, data);
  }
  return data;
}

/** Upload met voortgang (XMLHttpRequest ondersteunt upload-progress, fetch niet). */
export function upload(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'proefwerkenarchief');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(xhr.status, data?.error || `Upload mislukt (${xhr.status})`, data));
    };
    xhr.onerror = () => reject(new ApiError(0, 'Netwerkfout tijdens upload.'));
    xhr.send(formData);
  });
}

export const qs = (obj) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
};
