import { Router, Request, Response } from 'express';
import zlib from 'zlib';
import { db } from '../db';
import { asyncHandler } from '../middleware/errorHandler';
import { redactPii, redactPiiObject } from '../utils/dataRetention';
import { redactCredentialData } from '../utils/credentialRedaction';
import { PROVIDER_SECRET_FIELDS } from '../utils/providerSettings';

const router = Router();

/**
 * Computes standard CRC-32 for ZIP file entries.
 */
function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a valid PKZIP archive in memory using Node built-in zlib (zero external dependencies).
 */
function buildZipArchive(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = zlib.deflateRawSync(entry.content);
    const crc = crc32(entry.content);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // compression: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0, 8); // flags
    centralHeader.writeUInt16LE(8, 10); // compression: deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.content.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // end of central dir signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

function escapeCsvCell(val: string): string {
  const safe = val.replace(/"/g, '""');
  return `"${safe}"`;
}

/**
 * GET /api/export
 * GDPR / DPDP data portability export (docs/DATA-SECURITY.md Section 7.1).
 * Strictly excludes system_settings (third-party API keys) and browser cookies.
 */
router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const [contacts, settings] = await Promise.all([db.getContacts(), db.getSettings()]);
    const storedKeys = PROVIDER_SECRET_FIELDS.map((field) => settings[field]);

    const allMessages: Array<{ contactId: string; timestamp: string; sender: string; text: string }> = [];
    const allReports: unknown[] = [];

    for (const c of contacts) {
      const msgs = await db.getMessages(c.id);
      for (const m of msgs) {
        allMessages.push({
          contactId: m.contactId,
          timestamp: m.timestamp,
          sender: m.sender,
          text: m.text,
        });
      }
      const reps = await db.getReports(c.id);
      allReports.push(...reps);
    }

    const csvLines = ['contact_id,timestamp,sender,text'];
    for (const m of redactCredentialData(allMessages, storedKeys)) {
      csvLines.push(
        [
          escapeCsvCell(m.contactId),
          escapeCsvCell(m.timestamp),
          escapeCsvCell(m.sender),
          escapeCsvCell(m.text),
        ].join(',')
      );
    }

    const rawAuditLogs = redactCredentialData(await db.getAuditLogs(500), storedKeys);
    const sanitizedAudit = rawAuditLogs.map((log) => ({
      ...log,
      details: redactPii(log.details),
      metadata: log.metadata ? redactPiiObject(log.metadata) : undefined,
    }));

    const zipBuffer = buildZipArchive([
      { name: 'contacts.json', content: Buffer.from(JSON.stringify(redactCredentialData(contacts, storedKeys), null, 2), 'utf8') },
      { name: 'messages.csv', content: Buffer.from(csvLines.join('\n'), 'utf8') },
      { name: 'reports.json', content: Buffer.from(JSON.stringify(redactCredentialData(allReports, storedKeys), null, 2), 'utf8') },
      { name: 'audit_summary.json', content: Buffer.from(JSON.stringify(sanitizedAudit, null, 2), 'utf8') },
    ]);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="vibe-export-${timestamp}.zip"`);
    res.send(zipBuffer);
  })
);

export default router;
