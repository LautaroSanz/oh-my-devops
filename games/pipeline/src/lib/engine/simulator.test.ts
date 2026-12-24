import { describe, it, expect } from 'vitest'
import { createPipelineState, applyCommand } from './simulator'
import { parseCommand } from './parser'
import type { PipelineState, Stage } from './resources'

function stage(overrides: Partial<Stage>): Stage {
  return {
    name: 'build',
    status: 'pending',
    logs: [],
    requiresApproval: false,
    willFailOnce: false,
    ...overrides,
  }
}

function threeStagePipeline(): PipelineState {
  return {
    stages: [
      stage({ name: 'build', logs: ['building...', 'build ok'] }),
      stage({ name: 'test', logs: ['testing...', 'tests ok'] }),
      stage({ name: 'deploy', logs: ['deploying...', 'deploy ok'] }),
    ],
  }
}

describe('applyCommand', () => {
  describe('trigger', () => {
    it('resolves all stages to success when nothing fails or needs approval', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline trigger')!)
      expect(result.error).toBeUndefined()
      expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
    })

    it('stops at the first stage with willFailOnce', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build' }),
          stage({ name: 'test', willFailOnce: true }),
          stage({ name: 'deploy' }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      const [build, test, deploy] = result.state.stages
      expect(build.status).toBe('success')
      expect(test.status).toBe('failed')
      expect(deploy.status).toBe('pending')
    })

    it('stops at the first stage requiring approval', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build' }),
          stage({ name: 'deploy', requiresApproval: true }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      const [build, deploy] = result.state.stages
      expect(build.status).toBe('success')
      expect(deploy.status).toBe('waiting-approval')
    })

    it('errors when a stage is already failed', () => {
      const state: PipelineState = { stages: [stage({ status: 'failed' })] }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      expect(result.error).toBe(true)
    })

    it('blocked message names the guard it actually checks (waiting-approval), not "pending"', () => {
      const state: PipelineState = { stages: [stage({ status: 'failed' })] }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      expect(result.output).toContain('waiting-approval')
      expect(result.output).not.toContain('pending')
    })

    it('blocked message is prefixed like every other error output', () => {
      const state: PipelineState = { stages: [stage({ status: 'failed' })] }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      expect(result.output).toMatch(/^Error: /)
    })

    it('already-finished message is prefixed like every other error output', () => {
      const state: PipelineState = { stages: [stage({ status: 'success' })] }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      expect(result.output).toMatch(/^Error: /)
    })

    it('errors when the pipeline already fully succeeded', () => {
      const state: PipelineState = { stages: [stage({ status: 'success' })] }
      const result = applyCommand(state, parseCommand('pipeline trigger')!)
      expect(result.error).toBe(true)
    })
  })

  describe('status', () => {
    it('lists every stage with its current status, without changing state', () => {
      const initial = threeStagePipeline()
      const result = applyCommand(initial, parseCommand('pipeline status')!)
      expect(result.output).toContain('build')
      expect(result.output).toContain('pending')
      expect(result.state).toEqual(initial)
    })
  })

  describe('logs', () => {
    it('returns the stage logs joined by newline', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline logs build')!)
      expect(result.output).toBe('building...\nbuild ok')
    })

    it('errors when the stage does not exist', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline logs nope')!)
      expect(result.error).toBe(true)
    })

    it('errors with a prefixed message when no stage name is given', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline logs')!)
      expect(result.error).toBe(true)
      expect(result.output).toMatch(/^Error: /)
    })
  })

  describe('retry', () => {
    it('resets a failed stage, consumes willFailOnce, and resumes execution', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build', status: 'success' }),
          stage({ name: 'test', status: 'failed', willFailOnce: true }),
          stage({ name: 'deploy' }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline retry test')!)
      expect(result.error).toBeUndefined()
      expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
    })

    it('errors when the stage is not currently failed', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline retry build')!)
      expect(result.error).toBe(true)
    })

    it('errors when the stage does not exist', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline retry nope')!)
      expect(result.error).toBe(true)
    })

    it('errors with a prefixed message when no stage name is given', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline retry')!)
      expect(result.error).toBe(true)
      expect(result.output).toMatch(/^Error: /)
    })
  })

  describe('approve', () => {
    it('clears the waiting-approval stage, consumes requiresApproval, and resumes execution', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build', status: 'success' }),
          stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline approve')!)
      expect(result.error).toBeUndefined()
      expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
    })

    it('errors when no stage is waiting for approval', () => {
      const result = applyCommand(threeStagePipeline(), parseCommand('pipeline approve')!)
      expect(result.error).toBe(true)
    })
  })

  describe('cancel', () => {
    it('marks pending and waiting-approval stages as cancelled', () => {
      const state: PipelineState = {
        stages: [
          stage({ name: 'build', status: 'success' }),
          stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true }),
        ],
      }
      const result = applyCommand(state, parseCommand('pipeline cancel')!)
      const [build, deploy] = result.state.stages
      expect(build.status).toBe('success')
      expect(deploy.status).toBe('cancelled')
    })

    it('errors when there is nothing active to cancel', () => {
      const state: PipelineState = { stages: [stage({ status: 'success' })] }
      const result = applyCommand(state, parseCommand('pipeline cancel')!)
      expect(result.error).toBe(true)
    })
  })

  it('never mutates the input state', () => {
    const state = threeStagePipeline()
    const before = JSON.parse(JSON.stringify(state))
    applyCommand(state, parseCommand('pipeline trigger')!)
    expect(state).toEqual(before)
  })
})

describe('Wave 2a: dependsOn (fan-out/fan-in)', () => {
  it('two independent branches both advance from a shared dependency in one trigger', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build' }),
        stage({ name: 'testA', dependsOn: ['build'] }),
        stage({ name: 'testB', dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
  })

  it('a fan-in stage waits for every named dependency', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'testA' }),
        stage({ name: 'testB', willFailOnce: true }),
        stage({ name: 'deploy', dependsOn: ['testA', 'testB'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    const [testA, testB, deploy] = result.state.stages
    expect(testA.status).toBe('success')
    expect(testB.status).toBe('failed')
    expect(deploy.status).toBe('pending')
  })

  it('an independent branch is unaffected by a sibling branch failing', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build' }),
        stage({ name: 'testA', dependsOn: ['build'], willFailOnce: true }),
        stage({ name: 'testB', dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    const [build, testA, testB] = result.state.stages
    expect(build.status).toBe('success')
    expect(testA.status).toBe('failed')
    expect(testB.status).toBe('success')
  })

  it('resolves an explicit dependency declared before its target appears later in the array', () => {
    // The multi-pass fixed-point loop's real guarantee: EXPLICIT dependsOn
    // edges resolve regardless of array order. This is distinct from the
    // implicit "depends on the previous array item" fallback used for
    // stages with no dependsOn at all, which assumes natural sequential
    // order (matching every pre-Wave-2a level) — 'build' here explicitly
    // declares "no dependency" so it isn't relying on that fallback.
    const state: PipelineState = {
      stages: [
        stage({ name: 'deploy', dependsOn: ['build'] }),
        stage({ name: 'build', dependsOn: [] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
  })
})

describe('Wave 2a: artifacts', () => {
  it('a stage that produces an artifact adds it to state.artifacts on success', () => {
    const state: PipelineState = { stages: [stage({ name: 'build', producesArtifact: 'bundle' })] }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })

  it('a stage requiring a missing artifact fails with a diagnostic log', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', requiresArtifacts: ['bundle'] })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('failed')
    expect(result.state.stages[0].logs.some((l) => l.includes('bundle'))).toBe(true)
  })

  it('a stage succeeds when its required artifact was produced upstream', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', producesArtifact: 'bundle' }),
        stage({ name: 'deploy', dependsOn: ['build'], requiresArtifacts: ['bundle'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages.every((s) => s.status === 'success')).toBe(true)
  })

  it('cancel preserves accumulated artifacts', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', status: 'success', producesArtifact: 'bundle' }),
        stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true }),
      ],
      artifacts: { bundle: true },
    }
    const result = applyCommand(state, parseCommand('pipeline cancel')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })

  it('retry preserves accumulated artifacts', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', status: 'success' }),
        stage({ name: 'test', status: 'failed', willFailOnce: true }),
      ],
      artifacts: { bundle: true },
    }
    const result = applyCommand(state, parseCommand('pipeline retry test')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })
})

describe('Wave 2a: pipeline artifacts verb', () => {
  it('lists produced artifacts', () => {
    const state: PipelineState = { stages: [], artifacts: { bundle: true, report: true } }
    const result = applyCommand(state, parseCommand('pipeline artifacts')!)
    expect(result.output).toContain('bundle')
    expect(result.output).toContain('report')
  })

  it('reports none produced yet', () => {
    const result = applyCommand({ stages: [] }, parseCommand('pipeline artifacts')!)
    expect(result.output).toBe('No artifacts produced yet.')
  })
})

describe('Wave 2a: N-of-M approvals', () => {
  it('a single approve still fully clears a gate with no requiredApprovals set', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true })],
    }
    const result = applyCommand(state, parseCommand('pipeline approve')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('requires exactly N approvals before releasing the gate', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', status: 'waiting-approval', requiresApproval: true, requiredApprovals: 2 })],
    }
    const once = applyCommand(state, parseCommand('pipeline approve')!)
    expect(once.state.stages[0].status).toBe('waiting-approval')
    expect(once.state.stages[0].approvalsGranted).toBe(1)

    const twice = applyCommand(once.state, parseCommand('pipeline approve')!)
    expect(twice.state.stages[0].status).toBe('success')
  })
})

describe('Wave 2b: approval gate precedes failure/artifact checks', () => {
  it('a stage with both requiresApproval and willFailOnce reaches waiting-approval first, not failed', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', requiresApproval: true, willFailOnce: true })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('waiting-approval')
  })

  it('after full approval, that same stage still fails on the approved run', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', requiresApproval: true, willFailOnce: true })],
    }
    const triggered = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(triggered.state.stages[0].status).toBe('waiting-approval')

    const approved = applyCommand(triggered.state, parseCommand('pipeline approve')!)
    expect(approved.state.stages[0].status).toBe('failed')
  })

  it('a stage with both requiresApproval and an unmet requiresArtifacts reaches waiting-approval first', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', requiresApproval: true, requiresArtifacts: ['bundle'] })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('waiting-approval')
  })

  it('cached still bypasses requiresApproval entirely (cached short-circuits before both)', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'build', cached: true, requiresApproval: true, willFailOnce: true })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('success')
  })
})

describe('Wave 2b: simulated clock + per-stage timing', () => {
  it('a mutating verb (trigger) advances state.time by 30 from 0', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })] }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.time).toBe(30)
  })

  it('read-only verbs (status, logs, artifacts) never advance state.time', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })], time: 30 }
    expect(applyCommand(state, parseCommand('pipeline status')!).state.time).toBe(30)
    expect(applyCommand(state, parseCommand('pipeline logs build')!).state.time).toBe(30)
    expect(applyCommand(state, parseCommand('pipeline artifacts')!).state.time).toBe(30)
  })

  it('a stage that resolves to success within a single trigger call gets duration 0', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })] }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('success')
    expect(result.state.stages[0].startedAt).toBe(30)
    expect(result.state.stages[0].duration).toBe(0)
  })

  it('a cached stage also gets duration 0 (same single-tick-point mechanism, no cache-specific branch)', () => {
    const state: PipelineState = { stages: [stage({ name: 'build', cached: true })] }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('success')
    expect(result.state.stages[0].duration).toBe(0)
  })

  it('an approval-gated stage that fails on the approved run shows duration reflecting the ticks since it first waited, and retry gives it a genuinely fresh startedAt', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', requiresApproval: true, willFailOnce: true })],
    }
    const triggered = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(triggered.state.stages[0].status).toBe('waiting-approval')
    expect(triggered.state.stages[0].startedAt).toBe(30)

    const approved = applyCommand(triggered.state, parseCommand('pipeline approve')!)
    expect(approved.state.stages[0].status).toBe('failed')
    expect(approved.state.stages[0].startedAt).toBe(30)
    expect(approved.state.stages[0].duration).toBe(30)

    const retried = applyCommand(approved.state, parseCommand('pipeline retry deploy')!)
    expect(retried.state.stages[0].status).toBe('success')
    expect(retried.state.stages[0].startedAt).not.toBe(30)
    expect(retried.state.stages[0].startedAt).toBe(90)
    expect(retried.state.stages[0].duration).toBe(0)
  })

  it('a stage requiring 2 approvals across 2 separate approve calls shows duration measured from when it first entered waiting-approval, not reset at the approval moment', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', requiresApproval: true, requiredApprovals: 2 })],
    }
    const triggered = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(triggered.state.stages[0].status).toBe('waiting-approval')
    expect(triggered.state.stages[0].startedAt).toBe(30)

    const firstApproval = applyCommand(triggered.state, parseCommand('pipeline approve')!)
    expect(firstApproval.state.stages[0].status).toBe('waiting-approval')
    expect(firstApproval.state.stages[0].startedAt).toBe(30)

    const secondApproval = applyCommand(firstApproval.state, parseCommand('pipeline approve')!)
    expect(secondApproval.state.stages[0].status).toBe('success')
    expect(secondApproval.state.stages[0].startedAt).toBe(30)
    expect(secondApproval.state.stages[0].duration).toBe(60)
  })

  it('skip leaves startedAt and duration both undefined', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.state.stages[0].status).toBe('success')
    expect(result.state.stages[0].startedAt).toBeUndefined()
    expect(result.state.stages[0].duration).toBeUndefined()
  })

  it('cancel freezes duration for a stage that had already started, and leaves an unstarted stage untimed', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'approve-gate', requiresApproval: true }),
        stage({ name: 'downstream', dependsOn: ['approve-gate'] }),
      ],
    }
    const triggered = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(triggered.state.stages[0].status).toBe('waiting-approval')
    expect(triggered.state.stages[1].status).toBe('pending')

    const cancelled = applyCommand(triggered.state, parseCommand('pipeline cancel')!)
    const [gate, downstream] = cancelled.state.stages
    expect(gate.status).toBe('cancelled')
    expect(gate.duration).toBe(30)
    expect(downstream.status).toBe('cancelled')
    expect(downstream.startedAt).toBeUndefined()
    expect(downstream.duration).toBeUndefined()
  })
})

describe('Wave 2a: cached stages', () => {
  it('a cached stage succeeds immediately, bypassing willFailOnce', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'build', cached: true, willFailOnce: true })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('a cached stage still produces its declared artifact', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'build', cached: true, producesArtifact: 'bundle' })],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.artifacts?.bundle).toBe(true)
  })

  it('a cached stage still waits for its own unmet dependencies', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', willFailOnce: true }),
        stage({ name: 'test', cached: true, dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(result.state.stages[1].status).toBe('pending')
  })
})

describe('Wave 2a: pipeline skip verb', () => {
  it('skips a pending optional stage straight to success', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('skips a failed optional stage', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', status: 'failed', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.state.stages[0].status).toBe('success')
  })

  it('does not produce an artifact when skipping', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'lint', optional: true, producesArtifact: 'lint-report' })],
    }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.state.artifacts?.['lint-report']).toBeUndefined()
  })

  it('errors when the stage is not optional', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })] }
    const result = applyCommand(state, parseCommand('pipeline skip build')!)
    expect(result.error).toBe(true)
  })

  it('errors when the stage does not exist', () => {
    const result = applyCommand({ stages: [] }, parseCommand('pipeline skip nope')!)
    expect(result.error).toBe(true)
  })

  it('errors when the stage is already success', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', status: 'success', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.error).toBe(true)
  })

  it('errors when the stage still has unmet dependencies', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build', willFailOnce: true }),
        stage({ name: 'lint', optional: true, dependsOn: ['build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline skip lint')!)
    expect(result.error).toBe(true)
  })

  it('requires a stage name', () => {
    const result = applyCommand({ stages: [] }, parseCommand('pipeline skip')!)
    expect(result.error).toBe(true)
  })

  it('errors with a prefixed message when no stage name is given', () => {
    const result = applyCommand({ stages: [] }, parseCommand('pipeline skip')!)
    expect(result.output).toMatch(/^Error: /)
  })
})

describe('Wave 2b: pipeline status table redesign', () => {
  it('renders a header row with all seven columns in order', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })] }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    const [header] = result.output.split('\n')
    expect(header).toMatch(/^STAGE\s+STATUS\s+DEPENDS ON\s+ARTIFACT\s+CACHE\s+APPROVALS\s+DURATION\s*$/)
  })

  it('STAGE column appends (optional) when the stage is optional', () => {
    const state: PipelineState = { stages: [stage({ name: 'lint', optional: true })] }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    expect(result.output).toContain('lint (optional)')
  })

  it('DEPENDS ON column shows comma-joined effective dependency names, or "-" for none', () => {
    const state: PipelineState = {
      stages: [
        stage({ name: 'build' }),
        stage({ name: 'testA', dependsOn: ['build'] }),
        stage({ name: 'deploy', dependsOn: ['testA', 'build'] }),
      ],
    }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    const lines = result.output.split('\n')
    expect(lines[1]).toMatch(/^build\s+pending\s+-\s/)
    expect(lines[2]).toMatch(/^testA\s+pending\s+build\s/)
    expect(lines[3]).toMatch(/^deploy\s+pending\s+testA,build\s/)
  })

  it('ARTIFACT column shows producesArtifact, or "-" when unset', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'build', producesArtifact: 'bundle' }), stage({ name: 'test', dependsOn: ['build'] })],
    }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    const lines = result.output.split('\n')
    expect(lines[1]).toMatch(/^build\s+pending\s+-\s+bundle\s/)
    expect(lines[2]).toMatch(/^test\s+pending\s+build\s+-\s/)
  })

  it('CACHE column shows "hit" for a cached stage, "-" otherwise', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'build', cached: true }), stage({ name: 'test', dependsOn: ['build'] })],
    }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    const lines = result.output.split('\n')
    expect(lines[1]).toContain('hit')
    expect(lines[2]).not.toContain('hit')
  })

  it('APPROVALS column shows N/M when requiredApprovals is set (replaces the old inline suffix)', () => {
    const state: PipelineState = {
      stages: [stage({ name: 'deploy', status: 'waiting-approval', requiredApprovals: 3, approvalsGranted: 1 })],
    }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    expect(result.output).toContain('1/3')
  })

  it('APPROVALS column shows "-" for a plain waiting-approval stage with no requiredApprovals', () => {
    const state: PipelineState = { stages: [stage({ name: 'deploy', status: 'waiting-approval' })] }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    const lines = result.output.split('\n')
    expect(lines[1]).toMatch(/^deploy\s+waiting-approval\s+-\s+-\s+-\s+-\s+-\s*$/)
  })

  it('DURATION column shows "-" for a stage that never started', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })] }
    const result = applyCommand(state, parseCommand('pipeline status')!)
    const lines = result.output.split('\n')
    expect(lines[1]).toMatch(/-\s*$/)
  })

  it('DURATION column shows 0s for a stage resolved within a single trigger call', () => {
    const state: PipelineState = { stages: [stage({ name: 'build' })] }
    const triggered = applyCommand(state, parseCommand('pipeline trigger')!)
    const result = applyCommand(triggered.state, parseCommand('pipeline status')!)
    const lines = result.output.split('\n')
    expect(lines[1]).toMatch(/0s\s*$/)
  })

  it('DURATION column shows the frozen duration for a stage that spanned multiple commands', () => {
    const state: PipelineState = { stages: [stage({ name: 'deploy', requiresApproval: true })] }
    const triggered = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(triggered.state.stages[0].status).toBe('waiting-approval')

    const approved = applyCommand(triggered.state, parseCommand('pipeline approve')!)
    expect(approved.state.stages[0].status).toBe('success')

    const result = applyCommand(approved.state, parseCommand('pipeline status')!)
    const lines = result.output.split('\n')
    expect(lines[1]).toMatch(/30s\s*$/)
  })

  it('DURATION column shows a live, growing value for a stage still waiting-approval', () => {
    const state: PipelineState = { stages: [stage({ name: 'deploy', requiresApproval: true })] }
    const triggered = applyCommand(state, parseCommand('pipeline trigger')!)
    expect(triggered.state.stages[0].status).toBe('waiting-approval')

    const firstStatus = applyCommand(triggered.state, parseCommand('pipeline status')!)
    expect(firstStatus.output.split('\n')[1]).toMatch(/0s\s*$/)

    // a blocked trigger still ticks the clock even though it errors
    const blockedTrigger = applyCommand(triggered.state, parseCommand('pipeline trigger')!)
    expect(blockedTrigger.error).toBe(true)

    const secondStatus = applyCommand(blockedTrigger.state, parseCommand('pipeline status')!)
    expect(secondStatus.output.split('\n')[1]).toMatch(/30s\s*$/)
  })
})
