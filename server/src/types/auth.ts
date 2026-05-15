export type UserRole = 'investor' | 'company';
export type UserPlan = 'free' | 'pro';

export interface AuthResponseUser {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  plan: UserPlan;
  tariff: string;
}
