// FOGCHART hand-in: copy game/ + screenshots/ to the output directory and
// write dossier.json with the kit's buildDossier, byte for byte as the
// gate rebuilds it.
import { cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(out, { recursive: true });
cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });
cpSync(join(root, 'screenshots'), join(out, 'screenshots'), { recursive: true });

const dossier = buildDossier(root, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
});
const DOSSIER_CAP = 1572864; // this competition's 1.5 MiB dossier cap
if (dossier.length > DOSSIER_CAP) {
  throw new Error(`dossier ${dossier.length} bytes exceeds cap ${DOSSIER_CAP}`);
}
writeFileSync(join(out, 'dossier.json'), dossier);
const shots = readdirSync(join(root, 'screenshots')).filter((f) => /\.(jpe?g|png)$/i.test(f));
console.log(`FOGCHART dossier written: ${dossier.length} bytes, ${shots.length} screenshots (${shots.join(', ')})`);
