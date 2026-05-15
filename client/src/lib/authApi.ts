import { AuthResponse } from '../types/auth';
import {
  CompanyAnalysisRequestPayload,
  CompanyAnalysisResult,
  InvestorAnalysisRequestPayload,
  InvestorAnalysisResult
} from '../types/analysis';
import { AiChatRequestPayload, AiChatResponsePayload } from '../types/ai';
import { MarketNewsResponse, MarketOverviewResponse } from '../types/market';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT';
  token?: string;
  body?: unknown;
  timeoutMs?: number;
};

const request = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
  const controller = new AbortController();
  const timeoutId =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? window.setTimeout(() => controller.abort(), options.timeoutMs)
      : null;

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.message || 'Ошибка запроса');
    }

    return payload as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Сервер отвечает слишком долго. Попробуй еще раз.');
    }
    throw error;
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
};

export const signUpRequest = (params: {
  username: string;
  email: string;
  password: string;
  role: 'investor' | 'company';
}) =>
  request<AuthResponse>('/auth/signup', {
    method: 'POST',
    body: params
  });

export const signInRequest = (params: { email: string; password: string }) =>
  request<AuthResponse>('/auth/signin', {
    method: 'POST',
    body: params
  });

export const meRequest = (token: string) =>
  request<{ user: AuthResponse['user'] }>('/auth/me', {
    method: 'GET',
    token
  });

export const getProfileRequest = (token: string) =>
  request<{
    profile: {
      user_id: number;
      role: 'investor' | 'company';
      data: Record<string, unknown>;
      updated_at: string;
    } | null;
  }>('/profile', {
    method: 'GET',
    token
  });

export const saveProfileRequest = (token: string, profile: Record<string, unknown>) =>
  request<{
    profile: {
      user_id: number;
      role: 'investor' | 'company';
      data: Record<string, unknown>;
      updated_at: string;
    };
  }>('/profile', {
    method: 'PUT',
    token,
    body: { profile }
  });

export const purchaseProRequest = (
  token: string,
  payment: { cardNumber: string; cardHolder: string; expiry: string; cvv: string }
) =>
  request<{ message: string; user: AuthResponse['user'] }>('/subscription/purchase', {
    method: 'POST',
    token,
    body: payment
  });

export const investorAnalysisRequest = (
  token: string,
  payload: InvestorAnalysisRequestPayload
) =>
  request<{ analysis: InvestorAnalysisResult }>('/analysis/investor', {
    method: 'POST',
    token,
    body: payload
  });

export const companyAnalysisRequest = (
  token: string,
  payload: CompanyAnalysisRequestPayload
) =>
  request<{ analysis: CompanyAnalysisResult }>('/analysis/company', {
    method: 'POST',
    token,
    body: payload
  });

export const aiChatRequest = (token: string, payload: AiChatRequestPayload) =>
  request<AiChatResponsePayload>('/ai/chat', {
    method: 'POST',
    token,
    body: payload,
    timeoutMs: 40_000
  });

export const marketOverviewRequest = () =>
  request<MarketOverviewResponse>('/market/overview', {
    method: 'GET',
    timeoutMs: 20_000
  });

export const marketNewsRequest = (limit = 20) =>
  request<MarketNewsResponse>(`/market/news?limit=${encodeURIComponent(String(limit))}`, {
    method: 'GET',
    timeoutMs: 20_000
  });
