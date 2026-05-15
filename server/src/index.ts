import dotenv from 'dotenv';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';
import profileRoutes from './routes/profileRoutes';
import subscriptionRoutes from './routes/subscriptionRoutes';
import analysisRoutes from './routes/analysisRoutes';
import aiRoutes from './routes/aiRoutes';
import marketRoutes from './routes/marketRoutes';
import { initializeDatabase } from './config/db';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const port = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/subscription', subscriptionRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/market', marketRoutes);

initializeDatabase()
  .then(() => {
    app.listen(port, () => {
      console.log(`Server started on port ${port}`);
    });
  })
  .catch((error) => {
    const dbError = error as { code?: string };
    if (dbError.code === '28P01') {
      console.error('DB auth failed. Укажи правильные DB_USER/DB_PASSWORD в server/.env');
    }
    if (dbError.code === '3D000') {
      console.error('DB не найдена. Создай базу и укажи корректный DB_NAME в server/.env');
    }
    console.error('DB init failed:', error);
    process.exit(1);
  });
