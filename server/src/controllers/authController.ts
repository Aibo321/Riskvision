import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db';
import { AuthResponseUser, UserRole } from '../types/auth';

interface UserWithPassword extends AuthResponseUser {
  password_hash: string;
}

const DEFAULT_FREE_TARIFF_BY_ROLE: Record<UserRole, string> = {
  investor: 'Инвестор Free',
  company: 'Компания Free'
};

const isValidRole = (value: string): value is UserRole => value === 'investor' || value === 'company';

const createToken = (id: number) =>
  jwt.sign({ id }, process.env.JWT_SECRET || 'supersecretjwtkey', {
    expiresIn: '7d'
  });

export const signUp = async (req: Request, res: Response) => {
  try {
    const username = String(req.body.username || '').trim();
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body.password || '');
    const role = String(req.body.role || '').trim();

    if (!username || !email || !password || !role) {
      return res.status(400).json({ message: 'Заполни все поля' });
    }

    if (!isValidRole(role)) {
      return res.status(400).json({ message: 'Некорректная роль пользователя' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Пароль должен быть минимум 6 символов' });
    }

    const existingUser = await query<{ id: number }>('SELECT id FROM users WHERE email = $1', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(409).json({ message: 'Пользователь с таким email уже существует' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const plan = 'free';
    const tariff = DEFAULT_FREE_TARIFF_BY_ROLE[role];

    const createdUser = await query<AuthResponseUser>(
      `
        INSERT INTO users (username, email, password_hash, role, plan, tariff)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, username, email, role, plan, tariff
      `,
      [username, email, passwordHash, role, plan, tariff]
    );

    const user = createdUser.rows[0];
    const token = createToken(user.id);

    return res.status(201).json({ token, user });
  } catch {
    return res.status(500).json({ message: 'Не удалось зарегистрировать пользователя' });
  }
};

export const signIn = async (req: Request, res: Response) => {
  try {
    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ message: 'Email и пароль обязательны' });
    }

    const userResult = await query<UserWithPassword>(
      'SELECT id, username, email, role, plan, tariff, password_hash FROM users WHERE email = $1',
      [email]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({ message: 'Неверный email или пароль' });
    }

    const user = userResult.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Неверный email или пароль' });
    }

    const token = createToken(user.id);
    const { password_hash, ...safeUser } = user;

    return res.status(200).json({ token, user: safeUser });
  } catch {
    return res.status(500).json({ message: 'Не удалось выполнить вход' });
  }
};

export const getMe = async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Не авторизован' });
  }

  return res.status(200).json({ user: req.user });
};
