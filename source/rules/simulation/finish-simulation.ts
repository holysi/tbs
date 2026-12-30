import type { SimulationSteps } from '../../contracts/simulation.ts';

export function finishSimulation<Result>(steps: SimulationSteps<Result>): Result {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
