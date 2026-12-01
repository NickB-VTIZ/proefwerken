// Beveiligde uploadverwerking: extensie-allowlist, controle van de "magic bytes" (inhoud moet
// overeenkomen met de extensie), maximale grootte, SHA-256 voor dubbeldetectie.
// Bestanden worden buiten de webroot opgeslagen onder DATA_DIR/JJJJ/MM/<uuid>.<ext> en enkel via
// een geautoriseerde API-route gedownload.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import Busboy from 'busboy';
import { config } from './config.js';
import { HttpError } from './lib/http.js';

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const ZIP_EMPTY = [0x50, 0x4b, 0x05, 0x06];

export const FILE_TYPES = {
  pdf: { mime: 'application/pdf', magic: [[0x25, 0x50, 0x44, 0x46]] },
  doc: { mime: 'application/msword', magic: [OLE] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [ZIP] },
  ppt: { mime: 'application/vnd.ms-powerpoint', magic: [OLE] },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', magic: [ZIP] },
  xls: { mime: 'application/vnd.ms-excel', magic: [OLE] },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: [ZIP] },
  odt: { mime: 'application/vnd.oasis.opendocument.text', magic: [ZIP] },
  ods: { mime: 'application/vnd.oasis.opendocument.spreadsheet', magic: [ZIP] },
  odp: { mime: 'application/vnd.oasis.opendocument.presentation', magic: [ZIP] },
  zip: { mime: 'application/zip', magic: [ZIP, ZIP_EMPTY] },
  png: { mime: 'image/png', magic: [[0x89, 0x50, 0x4e, 0x47]] },
  jpg: { mime: 'image/jpeg', magic: [[0xff, 0xd8, 0xff]] },
  jpeg: { mime: 'image/jpeg', magic: [[0xff, 0xd8, 0xff]] },
  txt: { mime: 'text/plain; charset=utf-8', magic: null },
};

export const ALLOWED_EXTENSIONS = Object.keys(FILE_TYPES);

export function extOf(name) {
  const m = /\.([a-z0-9]{1,8})$/i.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
}

export function sanitizeFilename(name) {
  let n = path.basename(String(name || 'bestand')).replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_').trim();
  if (!n || n === '.' || n === '..') n = 'bestand';
  if (n.length > 200) {
    const ext = extOf(n);
    n = n.slice(0, 190) + (ext ? `.${ext}` : '');
  }
  return n;
}

/** Controleert of de eerste bytes overeenkomen met de extensie. */
export function magicMatches(ext, head) {
  const t = FILE_TYPES[ext];
  if (!t) return false;
  if (!t.magic) {
    // tekstbestanden: geen NUL-bytes
    return !head.subarray(0, 4096).includes(0);
  }
  return t.magic.some((sig) => head.length >= sig.length && sig.every((b, i) => head[i] === b));
}

export function validateFileMeta(name, size) {
  const ext = extOf(name);
  if (!FILE_TYPES[ext]) {
    return `Bestandstype .${ext || '?'} is niet toegelaten. Toegelaten: ${ALLOWED_EXTENSIONS.join(', ')}.`;
  }
  if (size > config.maxUploadMb * 1024 * 1024) return `Bestand is groter dan ${config.maxUploadMb} MB.`;
  if (size === 0) return 'Bestand is leeg.';
  return null;
}

async function ensureDir(d) {
  await fsp.mkdir(d, { recursive: true });
}

/**
 * Leest een multipart/form-data-aanvraag. Bestanden worden eerst naar DATA_DIR/tmp geschreven.
 * Geeft { fields, files: [{ originalName, ext, mime, size, sha256, tmpPath }] } terug.
 * Bij een fout worden alle tijdelijke bestanden opgeruimd.
 */
export function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    let bb;
    try {
      bb = Busboy({
        headers: req.headers,
        limits: {
          fileSize: config.maxUploadMb * 1024 * 1024,
          files: config.maxFilesPerUpload,
          fields: 50,
          fieldSize: 256 * 1024,
        },
      });
    } catch {
      return reject(new HttpError(400, 'Verwacht multipart/form-data.'));
    }
    const tmpDir = path.join(config.dataDir, 'tmp');
    const fields = {};
    const files = [];
    const pending = [];
    let failed = null;

    const fail = (err) => {
      if (!failed) failed = err;
    };

    bb.on('field', (name, val) => {
      fields[name] = val;
    });

    bb.on('file', (_name, stream, info) => {
      const originalName = sanitizeFilename(Buffer.from(info.filename || '', 'latin1').toString('utf8'));
      const ext = extOf(originalName);
      if (!FILE_TYPES[ext]) {
        fail(new HttpError(415, `"${originalName}": bestandstype niet toegelaten. Toegelaten: ${ALLOWED_EXTENSIONS.join(', ')}.`));
        stream.resume();
        return;
      }
      const p = (async () => {
        await ensureDir(tmpDir);
        const tmpPath = path.join(tmpDir, `${crypto.randomUUID()}.part`);
        const hash = crypto.createHash('sha256');
        let size = 0;
        let head = Buffer.alloc(0);
        const out = fs.createWriteStream(tmpPath, { mode: 0o640 });
        await new Promise((res, rej) => {
          stream.on('data', (chunk) => {
            size += chunk.length;
            hash.update(chunk);
            if (head.length < 4096) head = Buffer.concat([head, chunk.subarray(0, 4096 - head.length)]);
          });
          stream.on('limit', () => fail(new HttpError(413, `"${originalName}" is groter dan ${config.maxUploadMb} MB.`)));
          stream.on('error', rej);
          out.on('error', rej);
          out.on('finish', res);
          stream.pipe(out);
        });
        const file = { originalName, ext, mime: FILE_TYPES[ext].mime, size, sha256: hash.digest('hex'), tmpPath };
        files.push(file);
        if (size === 0) fail(new HttpError(400, `"${originalName}" is leeg.`));
        else if (!magicMatches(ext, head)) {
          fail(new HttpError(415, `"${originalName}": de inhoud komt niet overeen met een .${ext}-bestand.`));
        }
      })().catch(fail);
      pending.push(p);
    });

    bb.on('filesLimit', () => fail(new HttpError(413, `Maximaal ${config.maxFilesPerUpload} bestanden per keer.`)));
    bb.on('error', (e) => fail(new HttpError(400, `Upload mislukt: ${e.message}`)));
    bb.on('close', async () => {
      await Promise.allSettled(pending);
      if (failed) {
        await discardTemp(files);
        reject(failed);
      } else resolve({ fields, files });
    });
    req.pipe(bb);
  });
}

export async function discardTemp(files) {
  await Promise.all(files.map((f) => fsp.rm(f.tmpPath, { force: true }).catch(() => {})));
}

/** Verplaatst een tijdelijk bestand naar de definitieve plek; geeft het relatieve pad terug. */
export async function storeFile(file, now = new Date()) {
  const rel = path.posix.join(
    String(now.getUTCFullYear()),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    `${crypto.randomUUID()}.${file.ext}`
  );
  const abs = resolveStored(rel);
  await ensureDir(path.dirname(abs));
  await fsp.rename(file.tmpPath, abs);
  return rel;
}

/** Zet een relatief opslagpad om naar een absoluut pad, met bescherming tegen path traversal. */
export function resolveStored(rel) {
  const abs = path.resolve(config.dataDir, rel);
  if (!abs.startsWith(config.dataDir + path.sep)) throw new HttpError(400, 'Ongeldig bestandspad.');
  return abs;
}

export async function removeStored(rel) {
  await fsp.rm(resolveStored(rel), { force: true });
}

/** Content-Disposition met veilige ASCII-fallback + UTF-8-naam (RFC 6266/5987). */
export function contentDisposition(name, inline = false) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
