import dotenv from 'dotenv';
import path from 'node:path';
import { Pool, QueryResult, QueryResultRow } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const toNumber = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const getPoolConfig = () => {
  const hasManualConfig =
    process.env.DB_HOST !== undefined ||
    process.env.DB_PORT !== undefined ||
    process.env.DB_NAME !== undefined ||
    process.env.DB_USER !== undefined ||
    process.env.DB_PASSWORD !== undefined;

  if (hasManualConfig) {
    return {
      host: process.env.DB_HOST || 'localhost',
      port: toNumber(process.env.DB_PORT, 5432),
      database: process.env.DB_NAME || 'riskvision',
      user: process.env.DB_USER || 'postgres',
      password: String(process.env.DB_PASSWORD ?? '')
    };
  }

  if (process.env.DATABASE_URL) {
    return {
      connectionString: process.env.DATABASE_URL
    };
  }

  return {
    host: 'localhost',
    port: 5432,
    database: 'riskvision',
    user: 'postgres',
    password: ''
  };
};

const pool = new Pool(getPoolConfig());

export const query = <T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> =>
  pool.query<T>(text, params);

export const initializeDatabase = async () => {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(120) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) NOT NULL CHECK (role IN ('investor', 'company')),
      plan VARCHAR(20) NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
      tariff VARCHAR(80) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await query(`
    ALTER TABLE users
    ADD COLUMN IF NOT EXISTS plan VARCHAR(20) NOT NULL DEFAULT 'free'
  `);

  await query(`
    UPDATE users
    SET plan = 'pro'
    WHERE plan = 'free' AND LOWER(tariff) LIKE '%pro%'
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      role VARCHAR(20) NOT NULL CHECK (role IN ('investor', 'company')),
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
};

export default pool;
