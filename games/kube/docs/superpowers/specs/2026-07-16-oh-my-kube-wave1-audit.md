---
tags: [audit, oh-my-kube, wave1-progression]
---

# oh-my-kube — Auditoría Wave 1 (Progresión y Enganche)

## Contexto

`oh-my-devops` está corriendo una expansión de 4 waves sobre los 10 juegos del ecosistema ("hacer de cada juego un producto robusto"). La Wave 1 cubre progresión/enganche: achievements, save/load, scoring por estrellas, tiers de niveles con dificultad creciente, unlock progresivo y onboarding/tutorial.

`oh-my-kube` es la **implementación de referencia** de esta wave — el resto de los 9 juegos se construyen copiando su patrón. La tarea acá no fue diseñar ni construir desde cero, sino **auditar** que lo que ya existe funciona de verdad, y arreglar solo lo que esté genuinamente roto.

## Qué se auditó

| Ítem del checklist | Archivo(s) | Resultado |
|---|---|---|
| `achievements.ts` (10 achievements + `checkAchievements`) | `src/lib/gamification/achievements.ts` | Existe, tipado correcto (`Achievement.check(progress, stats, totalLevels)`), 10 achievements cubriendo progreso por nivel y stats acumulados. Tests dedicados en `achievements.test.ts` (17 tests). |
| `player.ts` (store + save/load) | `src/lib/stores/player.ts` | Existe. `PlayerSave` con `levels`, `achievements`, `totalScore`, `stats`, `settings`, `hasSeenOnboarding`, `seenConcepts`, `seenTutorials`. `saveToFile()`/`loadFromFile()` con `try { Tauri } catch { localStorage }` (correcto para este repo, que sí tiene Tauri — a diferencia de los otros 9, que van directo a `localStorage`). `mergeWithDefaults()` migra saves viejos sin romper. |
| `scoring.ts` (1-3 estrellas) | `src/lib/game/scoring.ts` | Existe. `calculateScore(level, hintsUsed, commandCount, timeSeconds)` con multiplicadores por hints/comandos/tiempo + bonus por dificultad. 6 tests. |
| Tiers de niveles: basics/workloads/config/debugging/challenges | `src/levels/*/*.json` (30 niveles) | Los 5 tiers existen: basics (5), workloads (7), config (6), debugging (6), challenges (6) = 30 niveles. `LevelCategory` ya incluye las 5 categorías. |
| Onboarding/tutorial | `src/screens/Onboarding.svelte`, `src/components/TutorialOverlay.svelte` | Ambos existen. `Onboarding.svelte` es un carrusel de 3 pantallas (contenedores → Kubernetes → cómo jugar) mostrado una sola vez vía `hasSeenOnboarding`, ya en español. `TutorialOverlay.svelte` es un sistema de pasos guiados por nivel (`waitFor: 'command' | 'objective-N' | 'dismiss'`), también en español, con botón "Saltar tutorial". |
| Unlock progresivo + ícono de candado | `src/lib/game/levelManager.ts` (`getUnlockedLevels`), `src/screens/Menu.svelte` | Existe. Cadena lineal de unlocks verificada manualmente (30 niveles, un solo camino sin ids huérfanos ni referencias rotas). `Menu.svelte` (equivalente a `LevelSelect`) deshabilita las cards bloqueadas y muestra 🔒. |

## Verificación automatizada

Corridas antes de tocar nada:

```
pnpm test   → 8 test files, 159 tests passed
pnpm check  → svelte-check: 0 ERRORS, 0 WARNINGS (253 files)
pnpm build  → vite build OK, adapter-static escribe build/
```

Los tres comandos pasan limpio. La reference implementation está sólida.

## Hallazgo real (arreglado)

**4 de los 10 achievements basados en `PlayerStats` eran inalcanzables jugando de verdad**, aunque los tests unitarios de `achievements.test.ts` pasaban (esos tests inyectan objetos `stats` a mano, nunca ejercitan el camino real de juego).

Grep sobre `totalPodsCreated`, `totalNamespacesUsed`, `maxReplicasScaled`, `totalSandboxResources` mostró que **nada en `src/` los incrementaba nunca** — solo se declaraban en `defaultSave` (en 0) y se leían en `achievements.ts`. Comparado con `totalApplyUsed`, que sí tiene `incrementApplyUsed()` cableado en `game.ts` (`executeCommand`) cuando el verbo es `apply`.

Esto significa que en juego real, sin importar cuántos pods creara, namespaces usara, réplicas escalara o recursos armara en el sandbox, los achievements `first-pod`, `namespace-navigator`, `scale-master` y `sandbox-explorer` **nunca se desbloqueaban**. Solo `yaml-warrior` (vía `apply`) y los 5 achievements que solo leen `progress` (no `stats`) funcionaban de verdad.

Esto cae directo dentro del checklist ("confirm achievements.ts ... exist and work") — no es un problema de diseño, es una desconexión entre el sistema de logros y el bucle de juego real.

### Arreglo aplicado

Cableado mínimo, sin tocar el motor (`simulator.ts`) ni rediseñar nada:

1. **`src/lib/gamification/stats.ts`** (nuevo, funciones puras): `countPods`, `countNamespaces`, `countSandboxResources`, `maxDeploymentReplicas` — todas operan sobre `ClusterState` sin mutarlo.
2. **`src/lib/stores/player.ts`** (+4 funciones, mismo patrón que `incrementApplyUsed`): `incrementPodsCreated`, `recordNamespaceUsed`, `recordMaxReplicas`, `incrementSandboxResources`.
3. **`src/lib/stores/game.ts`** (`executeCommand`): después de aplicar cada comando, compara el estado del cluster antes/después:
   - pods creados = diff de `countPods` (cubre `run`, `create deployment --replicas=N` y `scale` hacia arriba, sin necesidad de listar verbos).
   - namespace nuevo = diff de `countNamespaces` (el simulador ya rechaza crear un namespace que ya existe, así que un diff positivo es siempre un namespace realmente nuevo).
   - replicas máximas = solo se recalcula tras un `scale` exitoso (el simulador ya garantiza que `scale` solo aplica a `deployments`, así que no hace falta resolver alias de recurso).
   - recursos de sandbox = mismo diff que pods pero sumando también deployments/services/configmaps/secrets, y solo cuando `gameState.screen === 'sandbox'`.

Todo con TDD (test en rojo → implementación → verde) en 3 archivos de test: `stats.test.ts` (11 tests nuevos), `player.test.ts` (+6 tests), `game.test.ts` (nuevo, 9 tests — no existía ningún test de `game.ts` antes de este arreglo).

### Verificación posterior al arreglo

```
pnpm test   → 10 test files, 185 tests passed (159 + 26 nuevos)
pnpm check  → 0 ERRORS, 0 WARNINGS (256 files)
pnpm build  → OK
```

## Observaciones menores (no arregladas — fuera de alcance de esta wave)

1. **Inconsistencia de idioma.** El contenido de los 30 niveles (`title`/`description`/`objectives`/`hints`) y los títulos/descripciones de `achievements.ts` están en inglés, mientras que `Onboarding.svelte` y `TutorialOverlay.svelte` (agregados en trabajo posterior) ya están en español — y los juegos hermanos (verificado en `oh-my-docker`) tienen su contenido de niveles en español. Además, `PlayerSettings.locale` existe en el tipo pero no se lee en ningún lado del código (dead field). Traducir esto de forma correcta implica revisar ~30 archivos de contenido de dominio, no es un "gap roto" de esta wave (los checks de objetivos no dependen del idioma del texto) y excede "arreglar solo lo que esté roto". Queda anotado como candidato a un pase de localización dedicado, no como parte de esta wave.
2. **No hay un "level-validation guard" automatizado.** No existe un test que verifique estructuralmente que los 30 niveles tienen ids únicos, que cada `unlocks` apunta a un id que realmente existe, etc. Se verificó manualmente (script ad-hoc) que la cadena completa de 30 niveles es correcta hoy (lineal, sin huérfanos, sin referencias rotas), así que no hay ningún bug activo. No estaba en el checklist explícito para este repo (esa entrada existe en la plantilla de plan para los otros 9 juegos, que sí van a construir esto desde cero). Se anota como mejora de bajo riesgo para una red de seguridad futura, no se implementó para no exceder el alcance de "auditar, no reconstruir".
3. **Persistencia de stats fuera de `completeLevel`.** `saveToFile()` solo se llama al completar un nivel o al cambiar settings/onboarding/tutoriales vistos — nunca tras jugar en el Sandbox. Esto ya era así para `totalApplyUsed` antes de este arreglo (no es una regresión introducida acá): un jugador que solo usa el Sandbox y cierra la pestaña sin completar ningún nivel pierde esos stats acumulados en memoria. El logro se ve desbloqueado en la sesión viva (la pantalla de Achievements lee el store reactivo), pero no sobrevive un reload sin ese guardado explícito. Comparte exactamente el mismo patrón preexistente de `totalApplyUsed`, así que no se trata como una regresión de esta wave; queda anotado por si se decide abordar la arquitectura de guardado en una wave posterior.

## Conclusión

`oh-my-kube` cumple con el checklist de la Wave 1 (progresión y enganche): achievements, save/load, scoring, 5 tiers de niveles con unlock progresivo, y onboarding/tutorial ya existían y funcionan. Se encontró y arregló un gap real y acotado (4 de 10 achievements inalcanzables por falta de cableado de stats) con TDD completo. No se justifica un plan de implementación nuevo — el trabajo de esta wave para este repo es este audit + el fix ya aplicado y verificado.

## Siguiente paso

Ninguno pendiente para `oh-my-kube` en esta wave. El resto de los 9 juegos toman esta implementación como referencia para su propio spec + plan de Wave 1.
