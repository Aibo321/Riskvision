import { Request, Response } from 'express';
import { query } from '../config/db';
import { AuthResponseUser, UserRole } from '../types/auth';

const PRO_TARIFF_BY_ROLE: Record<UserRole, string> = {
  investor: 'Investor Pro',
  company: 'Company Pro'
};

const isDigits = (value: string, length: number) => new RegExp(`^\\d{${length}}$`).test(value);

export const purchaseProPlan = async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Не авторизован' });
  }

  const cardNumber = String(req.body.cardNumber || '').replace(/\s+/g, '');
  const cardHolder = String(req.body.cardHolder || '').trim();
  const expiry = String(req.body.expiry || '').trim();
  const cvv = String(req.body.cvv || '').trim();

  if (!isDigits(cardNumber, 16) || !cardHolder || !/^\d{2}\/\d{2}$/.test(expiry) || !isDigits(cvv, 3)) {
    return res.status(400).json({ message: 'Некорректные платежные данные' });
  }

  try {
    const nextTariff = PRO_TARIFF_BY_ROLE[req.user.role];
    const result = await query<AuthResponseUser>(
      `
        UPDATE users
        SET plan = 'pro', tariff = $2
        WHERE id = $1
        RETURNING id, username, email, role, plan, tariff
      `,
      [req.user.id, nextTariff]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Пользователь не найден' });
    }

    return res.status(200).json({
      message: 'Оплата успешно имитирована, Pro-план активирован',
      user: result.rows[0]
    });
  } catch {
    return res.status(500).json({ message: 'Не удалось активировать Pro-план' });
  }
};
