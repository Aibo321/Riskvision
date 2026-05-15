import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../config/db';

interface TokenPayload extends jwt.JwtPayload {
  id: number;
}

export const protect = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Не авторизован, нет токена' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'supersecretjwtkey');
    if (typeof decoded !== 'object' || decoded === null || !('id' in decoded)) {
      return res.status(401).json({ message: 'Не авторизован, токен недействителен' });
    }

    const payload = decoded as TokenPayload;
    const userResult = await query<Express.AuthUser>(
      'SELECT id, username, email, role, plan, tariff FROM users WHERE id = $1',
      [payload.id]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({ message: 'Не авторизован, пользователь не найден' });
    }

    req.user = userResult.rows[0];
    return next();
  } catch {
    return res.status(401).json({ message: 'Не авторизован, токен недействителен' });
  }
};
