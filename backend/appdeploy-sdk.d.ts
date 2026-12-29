declare module '@appdeploy/sdk' {
  export interface AppDeployUser {
    userId: string;
    email?: string;
    name?: string | null;
  }

  export interface RouterContext {
    query: Record<string, string | undefined>;
    params: Record<string, string>;
    body: unknown;
    user: AppDeployUser;
    role: unknown;
  }

  export type RouteMiddleware = (context: RouterContext) => void | Response | Promise<void | Response>;
  export type RouteHandler = (context: RouterContext) => Response | Promise<Response>;

  export function json<T>(data: T, status?: number): Response;
  export function router(routes: Record<string, Array<RouteMiddleware | RouteHandler>>): (request: Request) => Promise<Response>;
  export function requireAuth(): RouteMiddleware;
  export function requireRole(role: string, options?: {
    scope?: string | ((context: RouterContext) => string | undefined);
  }): RouteMiddleware;

  export function isRoleError(value: unknown): value is { code: string };

  export const roles: {
    scopeFilter(role: unknown, field: string): (record: Record<string, unknown>) => boolean;
    invite(input: { email: string; role: string; scopes: string[]; joinPath?: string }): Promise<{
      emailed: boolean;
      expiresAt: string;
      joinUrl: string;
    }>;
    acceptInvite(input: { code: string }): Promise<unknown>;
    list(): Promise<unknown>;
  };

  export const db: {
    list<T extends Record<string, unknown>>(table: string, options?: {
      limit?: number;
      appdeploy_system_id?: boolean;
    }): Promise<{
      items: Array<T & { id: string; __appdeploy_ddb_id: string }>;
      nextToken?: string;
    }>;
    add(table: string, records: Array<Record<string, unknown>>): Promise<Array<string | null>>;
    get<T extends Record<string, unknown>>(table: string, ids: string[], options?: {
      consistent?: boolean;
    }): Promise<Array<T | null>>;
    delete(table: string, ids: string[]): Promise<boolean[]>;
    tx: {
      update(table: string, operations: Array<{
        id: string;
        record: Record<string, unknown>;
        if?: Record<string, unknown>;
      }>, options?: { patch?: boolean }): Promise<boolean[]>;
    };
  };
}
