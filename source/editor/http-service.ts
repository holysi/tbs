import type {
  ContentChange,
  ContentCheck,
  ContentPack,
  ContentSaveResult,
  EditorService,
  SimulationResult,
} from '../contracts/editor.ts';

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null) {
    const record = payload as Record<string, unknown>;
    if (typeof record['message'] === 'string' && record['message'].trim().length > 0) {
      return record['message'];
    }
    if (typeof record['reason'] === 'string' && record['reason'].trim().length > 0) {
      return record['reason'];
    }
    if (typeof record['error'] === 'string' && record['error'].trim().length > 0) {
      return record['error'];
    }
  }
  return fallback;
}

async function parseResponse<Value>(
  response: Response,
  fallbackMessage: string,
): Promise<Value> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`${fallbackMessage}（狀態碼 ${response.status}）`);
    }
    throw new Error(`${fallbackMessage}：回應格式無法解析。`);
  }
  if (!response.ok) {
    throw new Error(extractErrorMessage(payload, `${fallbackMessage}（狀態碼 ${response.status}）`));
  }
  return payload as Value;
}

export function createHttpEditorService(fetchFunction: typeof fetch = fetch): EditorService {
  async function postJson<Value>(
    endpoint: string,
    changes: ContentChange[],
    fallbackMessage: string,
  ): Promise<Value> {
    let response: Response;
    try {
      response = await fetchFunction(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ changes }),
      });
    } catch {
      throw new Error(`${fallbackMessage}：無法連線至編輯器本機服務。`);
    }
    return parseResponse<Value>(response, fallbackMessage);
  }

  return {
    async readPack(): Promise<ContentPack> {
      let response: Response;
      try {
        response = await fetchFunction('/api/pack', { method: 'GET' });
      } catch {
        throw new Error('讀取內容包失敗：無法連線至編輯器本機服務。');
      }
      return parseResponse<ContentPack>(response, '讀取內容包失敗');
    },
    checkChanges(changes: ContentChange[]): Promise<ContentCheck> {
      return postJson<ContentCheck>('/api/check', changes, '檢查內容失敗');
    },
    saveChanges(changes: ContentChange[]): Promise<ContentSaveResult> {
      return postJson<ContentSaveResult>('/api/save', changes, '存檔失敗');
    },
    simulateBattles(changes: ContentChange[]): Promise<SimulationResult> {
      return postJson<SimulationResult>('/api/simulate', changes, '合戰模擬失敗');
    },
  };
}
