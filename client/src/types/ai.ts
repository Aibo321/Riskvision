export type AiChatRole = 'user' | 'assistant';

export interface AiChatHistoryItem {
  role: AiChatRole;
  text: string;
}

export interface AiChatRequestPayload {
  message: string;
  history?: AiChatHistoryItem[];
  analysisContext?: string;
  investorAnalysisContext?: string;
  companyAnalysisContext?: string;
}

export interface AiChatResponsePayload {
  reply: string;
  model: string;
}
