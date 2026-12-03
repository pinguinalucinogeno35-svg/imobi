// Publica o site na Cloudflare (Workers + D1). Uso: npm run deploy:cloudflare
// Requer CLOUDFLARE_API_TOKEN e CLOUDFLARE_ACCOUNT_ID no ambiente. Não envia segredos:
// o ARBO_API_TOKEN é cadastrado à parte, como "Secret" do Worker, no painel da Cloudflare.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const config = fileURLToPath(new URL('../dist/server/wrangler.json', import.meta.url));
const name = process.env.CF_WORKER_NAME || 'torre-site';
const database = process.env.CF_D1_NAME || name + '-db';

function run(args, { capture = false } = {}) {
  const result = spawnSync(process.execPath, [wrangler, ...args], { cwd: root, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
  if (result.status !== 0) throw new Error('wrangler ' + args.slice(0, 3).join(' ') + ' falhou.');
  return result.stdout;
}
const findDatabase = () => JSON.parse(run(['d1', 'list', '--json'], { capture: true })).find(db => db.name === database);

const build = spawnSync(process.execPath, [fileURLToPath(new URL('./run-framework.mjs', import.meta.url)), 'build'], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) throw new Error('O build falhou.');

// CF_D1_ID: banco já existente (dispensa a permissão de D1 no token). CF_SKIP_MIGRATIONS=1: migrações já aplicadas.
let db = process.env.CF_D1_ID ? { uuid: process.env.CF_D1_ID } : findDatabase();
if (!db) { run(['d1', 'create', database]); db = findDatabase(); }
if (!db) throw new Error('Não foi possível criar o banco D1.');

const settings = JSON.parse(readFileSync(config, 'utf8'));
settings.name = settings.topLevelName = name;
settings.d1_databases = [{ binding: 'DB', database_name: database, database_id: db.uuid, migrations_dir: root + 'drizzle' }];
// Fotos do painel (R2) não são usadas nesta hospedagem: os imóveis e as fotos vêm da Arbo.
settings.r2_buckets = [];
settings.triggers = { crons: ['*/30 * * * *'] };
settings.workers_dev = true;
// Mantém os segredos cadastrados no painel (ARBO_API_TOKEN) entre uma publicação e outra.
settings.keep_vars = true;
writeFileSync(config, JSON.stringify(settings));

if (process.env.CF_SKIP_MIGRATIONS !== '1') run(['d1', 'migrations', 'apply', database, '--remote', '--config', config]);
run(['deploy', '--config', config]);
