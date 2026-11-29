// Sample files for the attachments of the full sample data: PNG pictures and a small PDF made in code (no file in
// the repo), uploaded to the private attachments bucket (STORAGE_DRIVER=supabase) or to UPLOAD_DIR (local).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { env } from '../../src/config/env.js';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const PALETTES = [
  [[94, 53, 177], [236, 226, 250]], [[30, 136, 229], [227, 242, 253]], [[67, 160, 71], [232, 245, 233]],
  [[244, 81, 30], [255, 243, 224]], [[0, 137, 123], [224, 242, 241]], [[216, 27, 96], [252, 228, 236]],
];

// A soft gradient with a few circles – stands in for a photo of a class activity.
export function makePng(seed, width = 960, height = 600) {
  const [c1, c2] = PALETTES[seed % PALETTES.length];
  const circles = Array.from({ length: 5 }, (_, i) => ({
    x: ((seed * 131 + i * 197) % width), y: ((seed * 71 + i * 113) % height), r: 40 + ((seed + i * 37) % 90),
  }));
  const raw = Buffer.alloc((width * 3 + 1) * height);
  let o = 0;
  for (let y = 0; y < height; y += 1) {
    raw[o++] = 0;
    for (let x = 0; x < width; x += 1) {
      const t = (x / width) * 0.6 + (y / height) * 0.4;
      let rgb = [0, 1, 2].map((k) => Math.round(c1[k] * (1 - t) + c2[k] * t));
      for (const c of circles) {
        if ((x - c.x) ** 2 + (y - c.y) ** 2 < c.r ** 2) rgb = rgb.map((v) => Math.round(v * 0.75 + 255 * 0.25));
      }
      raw[o++] = rgb[0];
      raw[o++] = rgb[1];
      raw[o++] = rgb[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// One page, ASCII text only (the standard PDF fonts have no Vietnamese letters).
export function makePdf(lines) {
  const text = lines
    .map((l, i) => `BT /F1 ${i === 0 ? 18 : 12} Tf 60 ${770 - i * 26} Td (${l.replace(/[()\\]/g, '')}) Tj ET`)
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const MIME = { '.png': 'image/png', '.pdf': 'application/pdf' };

// Uploads one file; returns the attachments columns (file_url, storage_key, bucket) the way the app stores them.
export async function uploadAttachment(folder, buffer, extension) {
  const key = `${folder}/${crypto.randomUUID()}${extension}`;
  if (env.storage.driver !== 'supabase') {
    const file = path.resolve(process.cwd(), env.uploadDir, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, buffer);
    return { fileUrl: `/uploads/${key}`, storageKey: null, bucket: null };
  }
  const bucket = env.storage.buckets.attachments;
  const encoded = key.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${env.storage.supabaseUrl}/storage/v1/object/${bucket}/${encoded}`, {
    method: 'POST',
    body: buffer,
    headers: {
      Authorization: `Bearer ${env.storage.serviceRoleKey}`,
      apikey: env.storage.serviceRoleKey,
      'Content-Type': MIME[extension],
      'x-upsert': 'false',
    },
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status}) for ${bucket}/${key}`);
  return { fileUrl: `${env.storage.supabaseUrl}/storage/v1/object/${bucket}/${encoded}`, storageKey: key, bucket };
}
