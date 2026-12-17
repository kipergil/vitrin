import { createApi, describeError, dryRun } from './lib/api';
import { backfillDefaultCategories } from './backfills/default-categories';
import { applyFlows } from './flows/apply';
import { FLOWS } from './flows/definitions';
import { applyPermissions } from './permissions/apply';
import { applySchema, type ApplyReport } from './schema/apply';
import { COLLECTIONS, FOLDER } from './schema/definitions';

const [command, ...flags] = process.argv.slice(2);
const isDryRun = flags.includes('--dry-run');

const url = process.env.DIRECTUS_URL;
const token = process.env.DIRECTUS_ADMIN_TOKEN;
if (!url || !token) {
  console.error('DIRECTUS_URL and DIRECTUS_ADMIN_TOKEN must be set (the admin token is used by this CLI only, never by the app).');
  process.exit(1);
}

const real = createApi(url, token);
const api = isDryRun ? dryRun(real) : real;

async function run(): Promise<ApplyReport> {
  switch (command) {
    case 'schema':
      return applySchema(api, COLLECTIONS, FOLDER);
    case 'permissions':
      return applyPermissions(api, { serviceToken: process.env.DIRECTUS_SERVICE_TOKEN });
    case 'flows':
      return applyFlows(api, FLOWS);
    case 'backfill:default-categories':
      return backfillDefaultCategories(api);
    default:
      throw new Error('Usage: cli.ts <schema|permissions|flows|backfill:default-categories> [--dry-run]');
  }
}

run()
  .then((report) => {
    const verb = isDryRun ? 'would' : 'did';
    for (const w of report.warnings) console.warn(`warning: ${w}`);
    for (const c of report.changes) console.log(`${isDryRun ? '[dry-run] ' : ''}${c}`);
    console.log(report.changes.length ? `${command}: ${verb} apply ${report.changes.length} change(s)` : `${command}: no changes — already up to date`);
  })
  .catch((error) => {
    console.error(`${command ?? 'apply'} failed: ${describeError(error)}`);
    process.exit(1);
  });
