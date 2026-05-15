import { Request, Response } from 'express';

export const getUserProfile = async (req: Request, res: Response) => {
  if (req.user) {
    const { id, username, email, role, plan, tariff } = req.user;
    return res.json({ id, username, email, role, plan, tariff });
  }

  return res.status(404).json({ message: 'Пользователь не найден' });
};
