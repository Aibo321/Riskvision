import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardTopNav from '../components/DashboardTopNav';
import { getProfileRequest, meRequest, saveProfileRequest } from '../lib/authApi';
import { clearSession, getToken, getUser, saveSession } from '../lib/authStorage';
import { AuthUser } from '../types/auth';

type Field = {
  key: string;
  label: string;
  placeholder: string;
  multiline?: boolean;
};

const investorFields: Field[] = [
  { key: 'fullName', label: 'ФИО', placeholder: 'Например: Aidos N.' },
  { key: 'country', label: 'Страна', placeholder: 'Казахстан' },
  { key: 'experience', label: 'Опыт инвестирования', placeholder: '2 года' },
  { key: 'riskLevel', label: 'Риск-профиль', placeholder: 'Умеренный' },
  { key: 'sectors', label: 'Интересующие сектора', placeholder: 'FinTech, AI, Energy' },
  { key: 'goals', label: 'Инвестиционные цели', placeholder: 'Рост капитала + дивиденды', multiline: true }
];

const companyFields: Field[] = [
  { key: 'companyName', label: 'Название компании', placeholder: 'RiskVision Labs' },
  { key: 'industry', label: 'Отрасль', placeholder: 'AI / FinTech' },
  { key: 'stage', label: 'Стадия компании', placeholder: 'Seed / Series A' },
  { key: 'country', label: 'Страна', placeholder: 'Казахстан' },
  { key: 'website', label: 'Сайт', placeholder: 'https://example.com' },
  { key: 'fundingNeed', label: 'Необходимая сумма', placeholder: '$500,000' },
  { key: 'contactPerson', label: 'Контактное лицо', placeholder: 'CEO / CFO' },
  { key: 'description', label: 'Краткое описание', placeholder: 'Чем занимается компания', multiline: true }
];

const defaultInvestorForm: Record<string, string> = {
  fullName: '',
  country: '',
  experience: '',
  riskLevel: '',
  sectors: '',
  goals: ''
};

const defaultCompanyForm: Record<string, string> = {
  companyName: '',
  industry: '',
  stage: '',
  country: '',
  website: '',
  fundingNeed: '',
  contactPerson: '',
  description: ''
};

const buildFormFromProfile = (role: AuthUser['role'], source: Record<string, unknown> | null) => {
  const base = role === 'investor' ? defaultInvestorForm : defaultCompanyForm;
  const result: Record<string, string> = { ...base };

  if (!source) {
    return result;
  }

  Object.keys(base).forEach((key) => {
    const value = source[key];
    result[key] = typeof value === 'string' ? value : '';
  });

  return result;
};

const DashboardProfilePage = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(getUser());
  const [form, setForm] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState('');

  const fields = useMemo(() => {
    if (!user) {
      return [];
    }

    return user.role === 'investor' ? investorFields : companyFields;
  }, [user]);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      navigate('/sign-in', { replace: true });
      return;
    }

    Promise.all([meRequest(token), getProfileRequest(token)])
      .then(([mePayload, profilePayload]) => {
        setUser(mePayload.user);
        saveSession({ token, user: mePayload.user });
        setForm(buildFormFromProfile(mePayload.user.role, profilePayload.profile?.data || null));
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

  const handleFieldChange = (key: string, value: string) => {
    setForm((previous) => ({
      ...previous,
      [key]: value
    }));
  };

  const handleSave = async () => {
    const token = getToken();
    if (!token || !user) {
      return;
    }

    setIsSaving(true);
    setMessage('');

    try {
      await saveProfileRequest(token, form);
      setMessage('Профиль сохранен');
    } catch (saveError) {
      setMessage(saveError instanceof Error ? saveError.message : 'Не удалось сохранить профиль');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200">Загрузка...</div>;
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <DashboardTopNav user={user} active="profile" onLogout={handleLogout} />

        <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">
            {user.role === 'investor' ? 'Профиль инвестора' : 'Профиль компании'}
          </p>
          <h2 className="mt-2 text-3xl font-bold text-white">Заполни информацию и сохрани</h2>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {fields.map((field) => (
              <label key={field.key} className={field.multiline ? 'md:col-span-2' : ''}>
                <span className="mb-1 block text-sm text-slate-300">{field.label}</span>
                {field.multiline ? (
                  <textarea
                    value={form[field.key] || ''}
                    onChange={(event) => handleFieldChange(field.key, event.target.value)}
                    placeholder={field.placeholder}
                    rows={4}
                    className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                  />
                ) : (
                  <input
                    value={form[field.key] || ''}
                    onChange={(event) => handleFieldChange(field.key, event.target.value)}
                    placeholder={field.placeholder}
                    className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                  />
                )}
              </label>
            ))}
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isSaving ? 'Сохраняем...' : 'Сохранить профиль'}
            </button>
            {message ? <p className="text-sm text-slate-300">{message}</p> : null}
          </div>
        </section>
      </div>
    </div>
  );
};

export default DashboardProfilePage;
