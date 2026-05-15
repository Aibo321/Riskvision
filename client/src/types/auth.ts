export type UserRole = 'investor' | 'company';
export type UserPlan = 'free' | 'pro';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  plan: UserPlan;
  tariff: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}
