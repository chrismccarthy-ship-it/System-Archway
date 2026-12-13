// Writes src/generated/preview-result.json: what the assistant shows when it has no OpenAI key.
//
// Nothing here is made up. The script runs one of Archway's own templates through Archway's own
// pipeline (the page's real rule engine), exactly as `npm run templates` does in ../app, and saves
// the result in the shape POST /api/agent returns. Run it again after changing a rule:
//
//   npm run preview:data
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..', '..', 'app');
const OUT = path.join(HERE, '..', 'src', 'generated', 'preview-result.json');
const TEMPLATE_KEY = 'sf_core_banking';

const load = (rel) => import(pathToFileURL(path.join(APP, rel)).href);
const { ALL, toDraft } = await load('templates/build.mjs');
const { finalize } = await load('lib/pipeline.mjs');

const template = ALL.find((t) => t.key === TEMPLATE_KEY);
if (!template) throw new Error(`Archway has no template called ${TEMPLATE_KEY}.`);

// Same trimming as Archway's publicResult(): the validated draft stays behind.
const result = finalize(toDraft(template));
for (const key of ['draft', 'firstDraft', 'usage']) delete result[key];
if (!result.ok) throw new Error(`Template ${TEMPLATE_KEY} failed validation: ${result.errors.join('; ')}`);

const preview = {
  mode: 'preview', model: 'none', template: template.name, templateKey: TEMPLATE_KEY,
  rounds: [], analysisCalls: 0, notes: [],
  ...result,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(preview, null, 2) + '\n');
const c = result.analysis.counts;
console.log(`${template.name}: score ${result.analysis.score}, high ${c.high}, medium ${c.medium}, low ${c.low}, pass ${c.pass}`);
console.log(`Written to ${path.relative(process.cwd(), OUT)}`);
