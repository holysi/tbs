import { parentPort, workerData } from 'node:worker_threads';
import { simulateBattles } from '../../source/rules/battle/battle-simulation.ts';

parentPort?.postMessage({
  isFinished: true,
  before: simulateBattles(workerData.before),
  after: simulateBattles(workerData.after),
});
