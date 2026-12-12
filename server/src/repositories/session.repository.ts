import prisma from "../lib/db.js";

export interface SessionSummary {
  id: string;

  ipAddress: string | null;

  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
}

const SAFE_SESSION_FIELDS = {
  id: true,
  ipAddress: true,
  userAgent: true,
  createdAt: true,
  expiresAt: true,
} as const;

export class SessionRepository {

  async listForUser(userId: string): Promise<SessionSummary[]> {
    return prisma.session.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },

      select: SAFE_SESSION_FIELDS,
    });
  }

  async findOwned(sessionId: string, userId: string): Promise<SessionSummary | null> {
    return prisma.session.findFirst({
      where: { id: sessionId, userId },
      select: SAFE_SESSION_FIELDS,
    });
  }

  async revoke(sessionId: string): Promise<void> {
    await prisma.session.delete({ where: { id: sessionId } });
  }
}

export const sessionRepository = new SessionRepository();
