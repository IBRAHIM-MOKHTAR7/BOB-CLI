import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@prisma/client";

import { env } from "./env.js";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const adapter = new PrismaPg({
  connectionString: env.databaseUrl || undefined,
});

const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (!env.isProduction) globalForPrisma.prisma = prisma;

export default prisma;
