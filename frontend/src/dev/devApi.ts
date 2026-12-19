import { apiRequest } from '../api/client';
import type { HouseholdRole } from '../api/types';

export interface DevPersona {
  userId: string;
  email: string;
  displayName: string;
  defaultRole?: HouseholdRole | null;
  role?: HouseholdRole | null;
  superAdmin?: boolean;
  householdId?: string | null;
}

export interface SwitchPersonaRequest {
  userId: string;
  householdId?: string | null;
  role?: HouseholdRole | null;
  superAdmin?: boolean;
}

export const devApi = {
  listPersonas: async (): Promise<DevPersona[]> => {
    const res = await apiRequest<
      | DevPersona[]
      | {
          personas?: DevPersona[];
          users?: Array<{
            userId: string;
            email: string;
            displayName: string;
            isSuperAdmin?: boolean;
            memberships?: Record<string, HouseholdRole>;
          }>;
        }
    >('/api/dev/personas');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.personas)) return res.personas;
    if (res && Array.isArray(res.users)) {
      return res.users.map((u) => {
        const firstEntry = Object.entries(u.memberships ?? {})[0];
        return {
          userId: u.userId,
          email: u.email,
          displayName: u.displayName,
          superAdmin: Boolean(u.isSuperAdmin),
          householdId: firstEntry?.[0] ?? null,
          role: firstEntry?.[1] ?? null,
          defaultRole: firstEntry?.[1] ?? null,
        };
      });
    }
    return [];
  },
  seed: () =>
    apiRequest<Record<string, unknown>>('/api/dev/seed', {
      method: 'POST',
    }),
  reset: () =>
    apiRequest<Record<string, unknown>>('/api/dev/reset', {
      method: 'POST',
    }),
  switchPersona: (payload: SwitchPersonaRequest) =>
    apiRequest<Record<string, unknown>>('/api/dev/switch-persona', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
