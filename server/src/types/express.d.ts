import type { AuthContext } from "../http/auth-context.js";

declare global {
  namespace Express {
    interface Request {

      auth?: AuthContext;
    }
  }
}

export {};
