// Baseline run for import extraction: sends each labelled fixture to the configured provider and
// prints the scores. This makes real, billed model calls.
//
//   OPENAI_API_KEY=... npm run evals:import            (or ARCHWAY_IMPORT_PROVIDER=anthropic)
//
// Fixtures are pairs in test/fixtures/import: <name>.<png|jpg|webp|gif|pdf> and <name>.gold.json.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractProposal } from '../../lib/import/extract.mjs';
import { getProvider } from '../../lib/import/providers.mjs';
import { readPdf } from '../../lib/import/pdf.mjs';
import { scoreProposal, TARGETS } from './score.mjs';
import { TYPES, PROTOCOLS, MODES, AUTH, ENCRYPTION } from '../../lib/schema.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'test', 'fixtures', 'import');
const TYPE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' };
const provider = getProvider();
if (!provider.configured()) { console.error(`No API key for the ${provider.name} provider. Nothing was run.`); process.exit(1); }
const vocabulary = { types: TYPES, protocols: PROTOCOLS, modes: MODES, auth: AUTH, encryption: ENCRYPTION };
const files = readdirSync(DIR);
const rows = [];
for (const gold of files.filter((f) => f.endsWith('.gold.json'))) {
  const spec = JSON.parse(readFileSync(path.join(DIR, gold), 'utf8'));
  for (const file of spec.files) {
    const ext = path.extname(file);
    const data = readFileSync(path.join(DIR, file)).toString('base64');
    const upload = ext === '.pdf' ? { kind: 'pdf', filename: file, mediaType: TYPE[ext], data, pages: [spec.page ?? 1] } : { kind: 'image', filename: file, mediaType: TYPE[ext], data };
    try {
      const { proposal } = await extractProposal(upload, { provider, vocabulary, readPdf });
      rows.push({ file, ...scoreProposal(proposal, spec.gold) });
    } catch (err) { rows.push({ file, error: `${err.code || 'error'}: ${err.message}` }); }
  }
}
const pct = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);
console.log(`Provider: ${provider.name} (${provider.defaultModel()})\n`);
for (const r of rows) {
  console.log(r.error ? `${r.file}: FAILED ${r.error}`
    : `${r.file}: component precision ${pct(r.componentPrecision)}, recall ${pct(r.componentRecall)}, relationship F1 ${pct(r.relationshipF1)}, fabricated security ${r.fabricatedSecurity}, invalid relationships ${r.invalidRelationships}`);
}
console.log(`\nTargets: precision >= ${pct(TARGETS.componentPrecision)}, recall >= ${pct(TARGETS.componentRecall)}, relationship F1 >= ${pct(TARGETS.relationshipF1)}, fabricated 0, invalid 0.`);
