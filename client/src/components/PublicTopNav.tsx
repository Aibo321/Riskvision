import { Link } from 'react-router-dom';
import { getToken } from '../lib/authStorage';

type Props = {
  active: 'home' | 'news' | 'market';
};

const PublicTopNav = ({ active }: Props) => {
  const isAuthorized = Boolean(getToken());

  return (
    <header className="sticky top-4 z-10 rounded-2xl border border-white/10 bg-slate-900/70 px-4 py-3 backdrop-blur">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-cyan-300">RiskVision</p>
          <p className="text-sm text-slate-300">Система предсказания инвестиционных рисков</p>
        </div>

        <div className="hidden items-center gap-5 text-sm text-slate-300 md:flex">
          <a href="/#plans" className="transition hover:text-white">
            Тарифы
          </a>
          <Link to="/news" className={`transition hover:text-white ${active === 'news' ? 'text-cyan-200' : ''}`}>
            Новости
          </Link>
          <Link to="/market" className={`transition hover:text-white ${active === 'market' ? 'text-cyan-200' : ''}`}>
            Рынок
          </Link>
          {isAuthorized ? (
            <>
              <span className="h-4 w-px bg-white/20" />
              <Link to="/dashboard/profile" className="transition hover:text-white">
                Профиль
              </Link>
              <Link to="/dashboard/workspace" className="transition hover:text-white">
                Рабочая зона
              </Link>
            </>
          ) : null}
        </div>

        <div className="flex gap-2">
          {isAuthorized ? (
            <Link
              to="/dashboard"
              className="rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              Мой кабинет
            </Link>
          ) : (
            <>
              <Link
                to="/sign-in"
                className="rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-100 transition hover:border-white/40"
              >
                Sign In
              </Link>
              <Link
                to="/sign-up"
                className="rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
              >
                Sign Up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
};

export default PublicTopNav;
