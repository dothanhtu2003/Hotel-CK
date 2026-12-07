// Reuse existing deterministic database fixtures, but start the shipped Nest app.
// No provider simulation, response fulfillment or real payment credentials.
import { readFileSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';
const original = new URL('../scripts/test-backend.mjs', import.meta.url);
let source = readFileSync(original, 'utf8');
source = source.replace("import { providerClient } from './e2e-provider.mjs';", '');
source = source.replace("const { createAuthTestApp } = await import('../../dist-tests/tests/backend/auth-test-app.js');", `
const { NestFactory } = await import('@nestjs/core');
const { configureApp } = await import('../../dist-tests/src/configure-app.js');
async function createAuthTestApp(_limit, _controllers, options) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.JWT_SECRET = randomUUID() + randomUUID();
  process.env.AUTH_RATE_LIMIT = '1000';
  process.env.AUTH_RATE_TTL_MS = '60000';
  for (const key of ['PAYOS_CLIENT_ID','PAYOS_API_KEY','PAYOS_CHECKSUM_KEY']) process.env[key] = '';
  process.env.PAYOS_RETURN_ORIGIN = 'http://localhost:5174';
  const { AppModule } = await import('../../dist-tests/src/app.module.js');
  const app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app); await app.init();
  const { PrismaService } = await import('../../dist-tests/src/database/prisma.service.js');
  const prisma = app.get(PrismaService);
  const rows = await prisma.client.$queryRawUnsafe('SELECT current_database() AS name');
  if(rows[0].name !== options.disposableDatabase) { await app.close(); throw new Error('Unexpected database'); }
  return { app, prisma };
}`);
const start = source.indexOf("const { PayosService }");
const end = source.indexOf('const password =', start);
if (start < 0 || end < start) throw new Error('Existing fixture harness changed; review QA bootstrap');
source = source.slice(0, start) + source.slice(end);
const generated = new URL('../scripts/.qa-backend.generated.mjs', import.meta.url);
source = source.replace("mkdirSync('.local', { recursive: true });", `
const qaRooms = [];
const qaType = await context.prisma.client.roomType.create({data:{name:'QA Audit '+suffix,nightlyPrice:'650000.25',maxGuests:4}});
for(let i=0;i<24;i++) qaRooms.push(await context.prisma.client.room.create({data:{roomNumber:'QA'+i+suffix,floor:5,roomTypeId:qaType.id}}));
mkdirSync('.local', { recursive: true });`);
source = source.replace('databaseName:database.name, users', 'databaseName:database.name, qaRooms, users');
writeFileSync(generated, source);
await import(generated.href);
