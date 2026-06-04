import { FormEvent, useState } from 'react';
import { purchaseProRequest } from '../lib/authApi';
import { AuthUser } from '../types/auth';

type Props = {
  open: boolean;
  token: string;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
};

const PurchaseModal = ({ open, token, onClose, onSuccess }: Props) => {
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('');

  if (!open) {
    return null;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage('');
    setIsLoading(true);

    try {
      const result = await purchaseProRequest(token, {
        cardNumber,
        cardHolder,
        expiry,
        cvv
      });
      setMessage(result.message);
      onSuccess(result.user);
      setCardNumber('');
      setCardHolder('');
      setExpiry('');
      setCvv('');
      onClose();
    } catch (submitError) {
      setMessage(submitError instanceof Error ? submitError.message : 'Не удалось активировать Pro-доступ');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-900 p-6">
        <h3 className="text-2xl font-bold text-white">Активация Pro</h3>
        <p className="mt-2 text-sm text-slate-300">Заполни платежную форму, чтобы активировать Pro-доступ.</p>

        <form className="mt-5 space-y-3" onSubmit={handleSubmit}>
          <input
            value={cardNumber}
            onChange={(event) => setCardNumber(event.target.value)}
            placeholder="Номер карты (16 цифр)"
            className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 focus:ring-2"
          />
          <input
            value={cardHolder}
            onChange={(event) => setCardHolder(event.target.value)}
            placeholder="Имя держателя"
            className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 focus:ring-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={expiry}
              onChange={(event) => setExpiry(event.target.value)}
              placeholder="MM/YY"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 focus:ring-2"
            />
            <input
              value={cvv}
              onChange={(event) => setCvv(event.target.value)}
              placeholder="CVV"
              className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 focus:ring-2"
            />
          </div>

          {message ? <p className="text-sm text-slate-300">{message}</p> : null}

          <div className="mt-2 flex gap-2">
            <button
              type="submit"
              disabled={isLoading}
              className="rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isLoading ? 'Активируем...' : 'Активировать Pro'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/20 px-4 py-2 text-sm text-white transition hover:border-white/40"
            >
              Закрыть
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PurchaseModal;
