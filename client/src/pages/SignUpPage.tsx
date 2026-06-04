import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signUpRequest } from '../lib/authApi';
import { getToken, saveSession } from '../lib/authStorage';
import { UserRole } from '../types/auth';

const roleLabels: Record<UserRole, string> = {
  investor: 'Я инвестор',
  company: 'Я компания'
};

const roleDescriptions: Record<UserRole, string> = {
  investor: 'Получаешь анализ рисков, рыночные сигналы и рекомендации по таймингу входа/выхода.',
  company: 'Получаешь B2B-кабинет, чтобы показать метрики компании инвесторам и собирать заявки.'
};

const SignUpPage = () => {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('investor');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (getToken()) {
      navigate('/dashboard', { replace: true });
    }
  }, [navigate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const payload = await signUpRequest({ username, email, password, role });
      saveSession(payload);
      navigate('/dashboard', { replace: true });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Ошибка регистрации');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-slate-900/80 p-6 shadow-glow backdrop-blur">
        <p className="text-xs uppercase tracking-[0.26em] text-cyan-300">Valora</p>
        <h1 className="mt-2 text-3xl font-bold text-white">Регистрация</h1>
        <p className="mt-2 text-sm text-slate-400">Создай аккаунт и сразу выбери формат: инвестор или компания.</p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-300">Имя / Название</span>
            <input
              type="text"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
              placeholder="Например: Alex Invest"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm text-slate-300">Электронная почта</span>
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
              placeholder="you@example.com"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm text-slate-300">Пароль</span>
            <input
              type="password"
              minLength={6}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
              placeholder="Минимум 6 символов"
            />
          </label>

          <div>
            <p className="mb-2 block text-sm text-slate-300">Тип аккаунта</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(['investor', 'company'] as const).map((item) => (
                <button
                  type="button"
                  key={item}
                  onClick={() => setRole(item)}
                  className={`rounded-xl border px-3 py-3 text-left transition ${
                    role === item
                      ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100'
                      : 'border-white/15 bg-slate-950/60 text-slate-300 hover:border-white/30'
                  }`}
                >
                  <p className="text-sm font-semibold">{roleLabels[item]}</p>
                  <p className="mt-1 text-xs">{roleDescriptions[item]}</p>
                </button>
              ))}
            </div>
          </div>

          {error ? <p className="rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p> : null}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-xl bg-cyan-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isLoading ? 'Создаем аккаунт...' : 'Зарегистрироваться'}
          </button>
        </form>

        <p className="mt-5 text-sm text-slate-300">
          Уже есть аккаунт?{' '}
          <Link to="/sign-in" className="text-cyan-300 hover:text-cyan-200">
            Войти
          </Link>
        </p>
        <Link to="/" className="mt-2 inline-block text-sm text-slate-400 hover:text-slate-200">
          ← На главную
        </Link>
      </div>
    </div>
  );
};

export default SignUpPage;
