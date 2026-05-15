import { Link } from 'react-router-dom';
import { AuthUser } from '../types/auth';

type Props = {
  user: AuthUser;
  active: 'home' | 'profile' | 'workspace';
  onLogout: () => void;
};

const DashboardTopNav = ({ user, active, onLogout }: Props) => {
  const roleLabel = user.role === 'investor' ? 'Инвестор' : 'Компания';

  return (
    <header className="rounded-3xl border border-white/10 bg-slate-900/80 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">{roleLabel}</p>
          <h1 className="mt-1 text-2xl font-bold text-white">{user.username}</h1>
          <p className="text-sm text-slate-300">{user.email}</p>
        </div>

        <div className="flex gap-2">
          <Link
            to="/"
            className="rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-white/35"
          >
            Главная
          </Link>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-xl bg-rose-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-400"
          >
            Выйти
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-2 sm:grid-cols-3">
        <Link
          to="/dashboard"
          className={`rounded-xl border px-4 py-2 text-center text-sm font-semibold transition ${
            active === 'home'
              ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100'
              : 'border-white/20 bg-slate-950/40 text-slate-100 hover:border-white/35'
          }`}
        >
          Кабинет
        </Link>
        <Link
          to="/dashboard/profile"
          className={`rounded-xl border px-4 py-2 text-center text-sm font-semibold transition ${
            active === 'profile'
              ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100'
              : 'border-white/20 bg-slate-950/40 text-slate-100 hover:border-white/35'
          }`}
        >
          Профиль
        </Link>
        <Link
          to="/dashboard/workspace"
          className={`rounded-xl border px-4 py-2 text-center text-sm font-semibold transition ${
            active === 'workspace'
              ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100'
              : 'border-white/20 bg-slate-950/40 text-slate-100 hover:border-white/35'
          }`}
        >
          Рабочая зона
        </Link>
      </div>
    </header>
  );
};

export default DashboardTopNav;
