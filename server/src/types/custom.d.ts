export {};

declare global {
  namespace Express {
    interface AuthUser {
      id: number;
      username: string;
      email: string;
      role: 'investor' | 'company';
      plan: 'free' | 'pro';
      tariff: string;
    }

    interface Request {
      user?: AuthUser;
    }
  }
}
