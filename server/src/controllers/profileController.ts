import { Request, Response } from 'express';
import { query } from '../config/db';

type ProfileRow = {
  user_id: number;
  role: 'investor' | 'company';
  data: Record<string, unknown>;
  updated_at: string;
};

export const getMyProfile = async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Не авторизован' });
  }

  try {
    const result = await query<ProfileRow>(
      'SELECT user_id, role, data, updated_at FROM user_profiles WHERE user_id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(200).json({ profile: null });
    }

    return res.status(200).json({ profile: result.rows[0] });
  } catch {
    return res.status(500).json({ message: 'Не удалось загрузить профиль' });
  }
};

export const saveMyProfile = async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Не авторизован' });
  }

  const profile = req.body.profile;
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return res.status(400).json({ message: 'Некорректный формат профиля' });
  }

  try {
    const result = await query<ProfileRow>(
      `
        INSERT INTO user_profiles (user_id, role, data, updated_at)
        VALUES ($1, $2, $3::jsonb, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET role = EXCLUDED.role, data = EXCLUDED.data, updated_at = NOW()
        RETURNING user_id, role, data, updated_at
      `,
      [req.user.id, req.user.role, JSON.stringify(profile)]
    );

    return res.status(200).json({ profile: result.rows[0] });
  } catch {
    return res.status(500).json({ message: 'Не удалось сохранить профиль' });
  }
};
