import { describe, it, expect, beforeEach } from 'vitest'
import { get } from 'svelte/store'
import { executeCommand, setScreen } from './game'
import { playerSave } from './player'
import { resetCluster } from './cluster'

function resetStats(): void {
  playerSave.update((p) => ({
    ...p,
    stats: {
      totalPodsCreated: 0,
      totalNamespacesUsed: 0,
      maxReplicasScaled: 0,
      totalApplyUsed: 0,
      totalSandboxResources: 0,
    },
  }))
}

describe('executeCommand — gamification stat tracking', () => {
  beforeEach(() => {
    resetCluster()
    resetStats()
    setScreen('menu')
  })

  it('increments totalPodsCreated when a pod is run directly', () => {
    executeCommand('kubectl run mypod --image=nginx')
    expect(get(playerSave).stats.totalPodsCreated).toBe(1)
  })

  it('increments totalPodsCreated by the replica count when a deployment is created', () => {
    executeCommand('kubectl create deployment web --image=nginx --replicas=3')
    expect(get(playerSave).stats.totalPodsCreated).toBe(3)
  })

  it('does not increment totalPodsCreated for a failed command', () => {
    executeCommand('kubectl run mypod --image=nginx')
    executeCommand('kubectl run mypod --image=nginx') // already exists -> error
    expect(get(playerSave).stats.totalPodsCreated).toBe(1)
  })

  it('increments totalNamespacesUsed when a new namespace is created', () => {
    executeCommand('kubectl create namespace dev')
    expect(get(playerSave).stats.totalNamespacesUsed).toBe(1)
    executeCommand('kubectl create namespace staging')
    expect(get(playerSave).stats.totalNamespacesUsed).toBe(2)
  })

  it('does not increment totalNamespacesUsed when creating a namespace that already exists', () => {
    executeCommand('kubectl create namespace dev')
    executeCommand('kubectl create namespace dev')
    expect(get(playerSave).stats.totalNamespacesUsed).toBe(1)
  })

  it('records the highest replica count reached via scale', () => {
    executeCommand('kubectl create deployment web --image=nginx --replicas=2')
    executeCommand('kubectl scale deployment web --replicas=10')
    expect(get(playerSave).stats.maxReplicasScaled).toBe(10)
  })

  it('keeps the max after scaling back down', () => {
    executeCommand('kubectl create deployment web --image=nginx --replicas=2')
    executeCommand('kubectl scale deployment web --replicas=10')
    executeCommand('kubectl scale deployment web --replicas=1')
    expect(get(playerSave).stats.maxReplicasScaled).toBe(10)
  })

  it('increments totalSandboxResources only while on the sandbox screen', () => {
    setScreen('sandbox')
    executeCommand('kubectl run mypod --image=nginx')
    expect(get(playerSave).stats.totalSandboxResources).toBe(1)
  })

  it('does not increment totalSandboxResources outside the sandbox screen', () => {
    setScreen('game')
    executeCommand('kubectl run mypod --image=nginx')
    expect(get(playerSave).stats.totalSandboxResources).toBe(0)
  })
})
