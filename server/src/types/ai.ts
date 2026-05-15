export type AiChatRole = 'user' | 'assistant';

export interface AiChatHistoryItem {
  role: AiChatRole;
  text: string;
}

export interface AiChatRequestBody {
  message: string;
  history?: AiChatHistoryItem[];
  analysisContext?: string;
  investorAnalysisContext?: string;
  companyAnalysisContext?: string;
}

export interface AiChatResponseBody {
  reply: string;
  model: string;
}
