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
