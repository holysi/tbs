import { Worker } from 'node:worker_threads';
import type { GameContent } from '../../source/contracts/content.ts';
import type { SimulationResult } from '../../source/contracts/editor.ts';

export function runSimulation(before: GameContent, after: GameContent, timeout = 30000): Promise<SimulationResult> {
  return new Promise(resolve => {
    const worker = new Worker(new URL('./simulation-worker.ts', import.meta.url), { workerData: { before, after } });
    const timer = setTimeout(() => {
      resolve({ isFinished: false, reason: '模擬超過 30 秒，已中止', problems: [] });
      void worker.terminate();
    }, timeout);
    worker.once('message', resolve);
    worker.once('error', () => resolve({ isFinished: false, reason: '合戰模擬失敗，請檢查編隊與合戰設定', problems: [] }));
    worker.once('exit', () => {
      clearTimeout(timer);
      resolve({ isFinished: false, reason: '合戰模擬已中斷', problems: [] });
    });
  });
}
