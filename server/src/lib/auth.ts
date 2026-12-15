import { betterAuth } from "better-auth";

import { prismaAdapter } from "better-auth/adapters/prisma";

import prisma from "./db.js";

import { deviceAuthorization, bearer } from "better-auth/plugins";

import { betterAuthSecret, env, allOrigins } from "./env.js";

export const auth = betterAuth({

  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),

  baseURL: env.betterAuthUrl,

  basePath: "/api/auth",

  secret: betterAuthSecret(),

  trustedOrigins: allOrigins(),
  advanced: {
    useSecureCookies: env.isProduction,
    defaultCookieAttributes: {
      sameSite: "lax",
      secure: env.isProduction,
      httpOnly: true,
    },
  },
  plugins: [
    deviceAuthorization({
      expiresIn: "30m",
      interval: "5s",
    }),

    bearer(),
  ],
  socialProviders: {

    github: {
      clientId: env.githubClientId,
      clientSecret: env.githubClientSecret,
    },
  },

  logger: {
    level: (process.env.LOG_LEVEL || "warn").toLowerCase() === "debug" ? "debug" : "warn",
  },
});
