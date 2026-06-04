import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signInRequest } from '../lib/authApi';
import { getToken, saveSession } from '../lib/authStorage';

const SignInPage = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      const payload = await signInRequest({ email, password });
      saveSession(payload);
      navigate('/dashboard', { replace: true });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Ошибка входа');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/80 p-6 shadow-glow backdrop-blur">
        <p className="text-xs uppercase tracking-[0.26em] text-cyan-300">Valora</p>
        <h1 className="mt-2 text-3xl font-bold text-white">Вход</h1>
        <p className="mt-2 text-sm text-slate-400">Войди в аккаунт инвестора или компании.</p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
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
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
              placeholder="••••••••"
            />
          </label>

          {error ? <p className="rounded-xl border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p> : null}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-xl bg-cyan-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isLoading ? 'Входим...' : 'Войти'}
          </button>
        </form>

        <p className="mt-5 text-sm text-slate-300">
          Нет аккаунта?{' '}
          <Link to="/sign-up" className="text-cyan-300 hover:text-cyan-200">
            Создать аккаунт
          </Link>
        </p>
        <Link to="/" className="mt-2 inline-block text-sm text-slate-400 hover:text-slate-200">
          ← На главную
        </Link>
      </div>
    </div>
  );
};

export default SignInPage;
