// Runs tests/*.test.ts against src/domain with Node's built-in TypeScript
// stripping (no Jest needed). The domain code uses extensionless imports, so we
// copy it to a temp dir and add ".ts" to relative imports first.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = mkdtempSync(join(tmpdir(), 'cr-tests-'));
const fix = (s) => s.replace(/from '(\.{1,2}\/[^']+)'/g, (_, p) => `from '${p.endsWith('.ts') ? p : p + '.ts'}'`);

mkdirSync(join(out, 'src/domain'), { recursive: true });
mkdirSync(join(out, 'src/design'), { recursive: true });
for (const f of readdirSync(join(root, 'src/domain'))) {
  writeFileSync(join(out, 'src/domain', f), fix(readFileSync(join(root, 'src/domain', f), 'utf8')));
}
// tokens.ts imports react-native-reanimated; tests only need the pure helpers.
writeFileSync(join(out, 'src/design/tokens.ts'), `export type Band = 'frost' | 'mint' | 'butter' | 'peach' | 'bubble' | 'rain';
export function bandFor(f: number, r: number): Band { if (r >= 50) return 'rain'; if (f <= 5) return 'frost'; if (f <= 14) return 'mint'; if (f <= 23) return 'butter'; if (f <= 30) return 'peach'; return 'bubble'; }
`);
mkdirSync(join(out, 'tests'));
const tests = readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.ts'));
for (const f of tests) writeFileSync(join(out, 'tests', f), fix(readFileSync(join(root, 'tests', f), 'utf8')));

const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--test', ...tests.map((f) => join(out, 'tests', f))], { stdio: 'inherit' });
rmSync(out, { recursive: true, force: true });
process.exit(r.status ?? 1);
