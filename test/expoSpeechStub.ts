// Lightweight mockable stub for `expo-speech` in pure Node ts-jest tests.
export type SpeechOptions = {
  language?: string;
  pitch?: number;
  rate?: number;
  voice?: string;
  onStart?: () => void;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: (err: unknown) => void;
};

export type Voice = {
  identifier: string;
  name: string;
  quality: string;
  language: string;
};

export const speak = jest.fn((_text: string, _options?: SpeechOptions) => {});
export const stop = jest.fn(async () => {});
export const isSpeakingAsync = jest.fn(async () => false);
export const getAvailableVoicesAsync = jest.fn(async (): Promise<Voice[]> => []);
