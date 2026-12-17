// Definition-of-done check: nothing server-only may appear in the built client bundle.
// Looks for the secret VALUES (when set in the environment) and for the telltale NAMES.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = 'dist/public';
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(js|css|html|map|json)$/.test(name)) files.push(full);
  }
})(root);

const SECRET_NAMES = ['DIRECTUS_SERVICE_TOKEN', 'DIRECTUS_ADMIN_TOKEN', 'CLERK_SECRET_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'CLERK_WEBHOOK_SIGNING_SECRET'];
const needles = [
  ...SECRET_NAMES.map((name) => ({ label: `the name ${name}`, text: name })),
  ...SECRET_NAMES.filter((n) => (process.env[n] ?? '').length >= 8).map((name) => ({ label: `the VALUE of ${name}`, text: process.env[name] })),
  { label: 'the Directus host', text: process.env.DIRECTUS_URL ? new URL(process.env.DIRECTUS_URL).host : null },
  { label: '@directus/sdk', text: '@directus/sdk' },
  { label: 'a Directus items path', text: '/items/vitrin_' },
].filter((n) => n.text);

let bad = 0;
for (const file of files) {
  const content = readFileSync(file, 'utf8');
  for (const n of needles) {
    if (content.includes(n.text)) {
      console.error(`FOUND ${n.label} in ${file}`);
      bad++;
    }
  }
}
if (bad) process.exit(1);
console.log(`check-bundle: ${files.length} files scanned, no server-only names, values or Directus references found.`);
