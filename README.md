# oh-my-kube

Aprendé Kubernetes jugando. Una terminal `kubectl` simulada, un cluster que
reacciona de verdad a lo que escribís, y 40 niveles que van desde "creá tu
primer namespace" hasta "diagnosticá por qué este Service no tiene endpoints".

**Jugar:** [oh-my-kube.vercel.app](https://oh-my-kube.vercel.app)

Quinto nodo del ecosistema [oh-my-devops](https://github.com/LautaroSanz/oh-my-devops)
y el más avanzado de los diez — es la implementación de referencia que los otros
juegos siguen.

---

## Qué lo hace distinto de un tutorial

**El cluster es un modelo, no un script.** No hay respuestas correctas
hardcodeadas: el motor mantiene un estado real del cluster y cada comando lo
transforma. Si escribís `kubectl scale deployment web --replicas=5`, aparecen
cinco pods porque el modelo los crea, no porque el nivel esperaba ese comando.
Eso significa que podés resolver un nivel de una forma que no estaba prevista, y
funciona.

**Las relaciones salen del mecanismo real.** Kubernetes conecta un Deployment con
sus Pods por *label selector*, no por nombre. La vista de topología dibuja la
arista sólo cuando el selector matchea de verdad — así que un typo en el selector
hace desaparecer la flecha y deja el Service sin endpoints, exactamente como
pasaría en un cluster real. Ese fallo silencioso es la lección más difícil de
enseñar con docs y la más fácil de ver en un grafo.

**El troubleshooting es la mitad del juego.** Doce de los cuarenta niveles
(`debugging` y `challenges`) arrancan con un cluster ya roto y sin decirte qué
está mal. `CrashLoopBackOff`, `ImagePullBackOff`, `OOMKilled`, réplicas que no
llegan, selectores desalineados.

## Los 40 niveles

| Tier | Niveles | Qué cubre |
|---|:---:|---|
| `basics` | 5 | Namespaces, contexto, primer pod, listar e inspeccionar |
| `workloads` | 7 | Deployments, escalar arriba y abajo, exponer, NodePort, multi-app |
| `config` | 6 | ConfigMaps, Secrets, manifiestos YAML con `apply`, Ingress |
| `debugging` | 6 | Crashes, imágenes inexistentes, OOM, réplicas faltantes, fallos silenciosos |
| `challenges` | 6 | Escenarios compuestos sin pistas: día de lanzamiento, drift, outage |
| `advanced` | 10 | Jobs, CronJobs, DaemonSets, StatefulSets, limits, probes, HPA, RBAC, NetworkPolicy |

Desbloqueo progresivo, estrellas por eficiencia, logros y un sandbox libre.

## Las tres vistas del cluster

El panel del cluster tiene tres representaciones del mismo estado. Se cambia con
el botón del panel o desde Ajustes.

| Vista | Para qué sirve |
|---|---|
| 🕸️ **Topología** (por defecto) | Grafo de relaciones: quién escala a quién, qué controller dueña qué pods, qué Service tiene endpoints y cuál no. Es la que enseña el modelo mental. |
| ✏️ **Sketch** | Diagrama dibujado a mano, más cálido y menos denso. |
| 📋 **Formal** | Lista técnica al estilo `kubectl get`. La más compacta cuando ya sabés qué buscar. |

## Comandos soportados

Verbos: `get`, `create`, `apply`, `delete`, `describe`, `scale`, `expose`,
`autoscale`, `set`, `logs`, `run`.

Recursos: pods, deployments, replicasets, services, configmaps, secrets,
ingresses, jobs, cronjobs, daemonsets, statefulsets, hpa, roles, rolebindings,
networkpolicies.

`kubectl apply -f` acepta YAML real (multi-documento incluido). La salida está
calcada a la de `kubectl` de verdad, incluidas las edades relativas (`2m`, `1h`)
calculadas sobre un reloj simulado.

## Desarrollo

```bash
pnpm install
pnpm dev       # servidor de desarrollo
pnpm test      # 382 tests en 14 archivos
pnpm check     # svelte-check (typecheck)
pnpm build     # build de producción estático
```

Corre como app web (SvelteKit + `adapter-static` en modo SPA) y también como app
de escritorio vía Tauri (`pnpm tauri dev`). El guardado de progreso usa el
filesystem bajo Tauri y cae a `localStorage` en el navegador, sin ramas en el
código de la app.

### Arquitectura

```
src/
├── lib/engine/      Motor puro: parser, simulador, formateo de salida.
│                    Sin Svelte, sin efectos. Todo función pura sobre estado.
├── lib/game/        Niveles, objetivos, scoring, desbloqueo.
├── lib/view/        Derivación del grafo de topología (puro y testeado).
├── lib/stores/      Estado reactivo de Svelte. La única capa con mutación.
├── lib/gamification/ Logros y estadísticas.
├── levels/          40 niveles como JSON declarativo.
├── components/      Terminal, las tres vistas del cluster, modales.
└── screens/         Menú, juego, sandbox, onboarding, ajustes.
```

La regla que sostiene todo: **`lib/engine` y `lib/view` no importan nada de
Svelte.** Son funciones puras de estado a estado, lo que las hace testeables sin
montar componentes — de ahí salen la mayoría de los 382 tests.

Ver [`docs/arquitectura.md`](docs/arquitectura.md) para el detalle del motor, y
`docs/superpowers/specs/` para el historial de decisiones de diseño.

## Contenedor y Kubernetes

Un juego que enseña Kubernetes debería poder correr en Kubernetes.

```bash
docker build -t oh-my-kube:local .
docker run --rm -p 8080:8080 oh-my-kube:local   # http://localhost:8080

# En un cluster local
kind create cluster --name oh-my-devops
kind load docker-image oh-my-kube:local --name oh-my-devops
kubectl apply -f deploy/k8s/oh-my-kube.yaml
kubectl -n oh-my-devops port-forward svc/oh-my-kube 8080:80
```

La imagen es multi-stage: Node sólo para buildear, nginx para servir. ~21MB, sin
root, con root filesystem read-only. Los manifiestos en `deploy/k8s/` practican
lo mismo que enseñan los niveles `advanced-05` y `advanced-06`: resource limits y
probes.

## CI

`.github/workflows/ci.yml` corre en cada push y PR: typecheck, tests, build,
verificación de que el build no salga vacío, y build de la imagen con un smoke
test HTTP contra el contenedor.
