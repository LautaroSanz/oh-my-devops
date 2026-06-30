import { registerLevel } from '../lib/game/levelManager'
import type { Level } from '../lib/game/objectives'

import basics01 from './basics/basics-01.json'
import basics02 from './basics/basics-02.json'
import basics03 from './basics/basics-03.json'
import basics04 from './basics/basics-04.json'
import basics05 from './basics/basics-05.json'

import workloads01 from './workloads/workloads-01.json'
import workloads02 from './workloads/workloads-02.json'
import workloads03 from './workloads/workloads-03.json'
import workloads04 from './workloads/workloads-04.json'
import workloads05 from './workloads/workloads-05.json'
import workloads06 from './workloads/workloads-06.json'
import workloads07 from './workloads/workloads-07.json'

const ALL_LEVELS: Level[] = [
  basics01 as unknown as Level,
  basics02 as unknown as Level,
  basics03 as unknown as Level,
  basics04 as unknown as Level,
  basics05 as unknown as Level,
  workloads01 as unknown as Level,
  workloads02 as unknown as Level,
  workloads03 as unknown as Level,
  workloads04 as unknown as Level,
  workloads05 as unknown as Level,
  workloads06 as unknown as Level,
  workloads07 as unknown as Level,
]

export function registerAllLevels(): void {
  for (const level of ALL_LEVELS) {
    registerLevel(level)
  }
}
