// src/shared/prisma.ts
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

// Force environment initialization during independent terminal operations
dotenv.config({ path: resolve(process.cwd(), '.env') });

const host = process.env.DATABASE_HOST || '127.0.0.1';
const port = Number(process.env.DATABASE_PORT) || 3306;
const user = process.env.DATABASE_USER || 'root';
const password = process.env.DATABASE_PASSWORD || '';
const database = process.env.DATABASE_NAME || 'cpats_db';

// Hot reload can retain a client built against an earlier generated schema.
const cache = globalThis as typeof globalThis & {
  cpatsPrisma?: { client: PrismaClient; schema: string };
};
const development = process.env.NODE_ENV !== 'production';
const schema = development ? JSON.stringify(Prisma.dmmf.datamodel) : '';
const cached = development ? cache.cpatsPrisma : undefined;

export const prisma = cached?.schema === schema
  ? cached.client
  : new PrismaClient({ adapter: new PrismaMariaDb({ host, port, user, password, database }) });

if (development) cache.cpatsPrisma = { client: prisma, schema };
