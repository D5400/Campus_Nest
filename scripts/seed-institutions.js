require('dotenv').config();
const db = require('../src/db');

const sources = [
  { page: 'List_of_universities_in_Ghana', type: null },
  { page: 'List_of_senior_high_schools_in_Ghana', type: 'shs' }
];

function decodeHtml(value) {
  const named = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"' };
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] || match);
}

function cellText(html) {
  return decodeHtml(html
    .replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\[\s*\d+\s*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseInstitutions(html, type) {
  const tables = html.match(/<table\b(?=[^>]*\bclass=["'][^"']*\bwikitable\b)[^>]*>[\s\S]*?<\/table>/gi) || [];
  const records = [];
  for (const table of tables) {
    const tableRows = table.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const row of tableRows) {
      const cells = row.match(/<td\b[^>]*>[\s\S]*?<\/td>/gi) || [];
      if (cells.length < (type === 'shs' ? 3 : 1)) continue;
      const name = cellText(cells[0]);
      if (!name || name.length > 180 || /^senior high schools in\b/i.test(name)) continue;
      records.push({
        name,
        institution_type: type || (/technical university/i.test(name) ? 'technical_university' : 'university')
      });
    }
  }
  return records;
}

async function fetchPage(page) {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'parse',
    page,
    prop: 'text',
    format: 'json',
    formatversion: '2'
  });
  const response = await fetch(url, {
    headers: { 'User-Agent': 'CampusNestInstitutionSeeder/1.0 (local development import)' },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error(`Wikipedia returned HTTP ${response.status} for ${page}.`);
  const result = await response.json();
  const html = result.parse && result.parse.text;
  if (typeof html !== 'string') throw new Error(`No institution list was returned for ${page}.`);
  return html;
}

function uniqueRecords(records) {
  const seen = new Set();
  return records.filter(record => {
    const key = record.name.toLocaleLowerCase('en');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function insertMissing(records) {
  return db.withTransaction(async connection => {
    const [existing] = await connection.query('SELECT name FROM institutions');
    const existingNames = new Set(existing.map(row => row.name.toLocaleLowerCase('en')));
    const missing = records.filter(record => !existingNames.has(record.name.toLocaleLowerCase('en')));
    const chunkSize = 100;
    for (let offset = 0; offset < missing.length; offset += chunkSize) {
      const batch = missing.slice(offset, offset + chunkSize);
      const placeholders = batch.map(() => '(?, ?)').join(',');
      const values = batch.flatMap(record => [record.name, record.institution_type]);
      await connection.execute(
        `INSERT INTO institutions(name,institution_type) VALUES ${placeholders}`,
        values
      );
    }
    return { added: missing.length, total: records.length };
  });
}

async function main() {
  const records = [];
  for (const source of sources) {
    const html = await fetchPage(source.page);
    const parsed = parseInstitutions(html, source.type);
    if (!parsed.length) throw new Error(`No institutions could be parsed from ${source.page}.`);
    records.push(...parsed);
    console.log(`Read ${parsed.length} entries from ${source.page}.`);
  }
  const result = await insertMissing(uniqueRecords(records));
  console.log(`Institution import complete: added ${result.added} new records from ${result.total} public-source entries.`);
}

main()
  .catch(error => {
    console.error(`Institution import failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.end());
