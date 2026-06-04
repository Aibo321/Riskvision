import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardTopNav from '../components/DashboardTopNav';
import PurchaseModal from '../components/PurchaseModal';
import { meRequest } from '../lib/authApi';
import { clearSession, getToken, getUser, saveSession } from '../lib/authStorage';
import { AuthUser } from '../types/auth';

const DashboardPage = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(getUser());
  const [isLoading, setIsLoading] = useState(true);
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      navigate('/sign-in', { replace: true });
      return;
    }

    meRequest(token)
      .then((payload) => {
        setUser(payload.user);
        saveSession({ token, user: payload.user });
      })
      .catch(() => {
        clearSession();
        navigate('/sign-in', { replace: true });
      })
      .finally(() => setIsLoading(false));
  }, [navigate]);

  const handleLogout = () => {
    clearSession();
    navigate('/', { replace: true });
  };

  if (isLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200">Загрузка...</div>;
  }

  if (!user) {
    return null;
  }

  const token = getToken() || '';

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <PurchaseModal
        open={purchaseOpen}
        token={token}
        onClose={() => setPurchaseOpen(false)}
        onSuccess={(nextUser) => {
          setUser(nextUser);
          if (token) {
            saveSession({ token, user: nextUser });
          }
        }}
      />

      <div className="mx-auto max-w-6xl space-y-6">
        <DashboardTopNav user={user} active="home" onLogout={handleLogout} />

        <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">Главный экран</p>
          <h2 className="mt-2 text-3xl font-bold text-white">
            {user.role === 'investor' ? 'Кабинет инвестора' : 'Кабинет компании'}
          </h2>
          <p className="mt-3 text-sm text-slate-300">
            Сверху доступны 2 пути: <b>Профиль</b> и <b>Рабочая зона</b>. Профиль сохраняется в БД, рабочая зона —
            для основной работы по твоей роли.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="inline-flex rounded-xl border border-cyan-400/20 bg-cyan-400/10 px-3 py-2 text-sm text-cyan-100">
              Тариф: {user.tariff} ({user.plan.toUpperCase()})
            </span>
            {user.plan === 'free' ? (
              <button
                type="button"
                onClick={() => setPurchaseOpen(true)}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-400"
              >
                Активировать Pro
              </button>
            ) : (
              <span className="inline-flex rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200">
                Pro активирован
              </span>
            )}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          {user.role === 'investor' ? (
            <>
              <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <h3 className="text-xl font-semibold text-white">Профиль инвестора</h3>
                <p className="mt-2 text-sm text-slate-300">
                  Заполни опыт, цели, отрасли интереса и уровень риска. Эти поля будут сохранены после кнопки
                  «Сохранить».
                </p>
              </article>
              <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <h3 className="text-xl font-semibold text-white">Рабочая зона анализа</h3>
                <p className="mt-2 text-sm text-slate-300">
                  Анализируй активы: тикер, бюджет, горизонт и риск. Получишь сводку и рекомендацию по действию.
                </p>
              </article>
            </>
          ) : (
            <>
              <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <h3 className="text-xl font-semibold text-white">Профиль компании</h3>
                <p className="mt-2 text-sm text-slate-300">
                  Заполни данные компании, стадию, сайт, потребность в инвестициях и описание — все остается в БД.
                </p>
              </article>
              <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <h3 className="text-xl font-semibold text-white">Рабочая зона компании</h3>
                <p className="mt-2 text-sm text-slate-300">
                  Сформируй инвестиционный бриф: цель раунда, сроки, риски и KPI для показа инвесторам.
                </p>
              </article>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default DashboardPage;
