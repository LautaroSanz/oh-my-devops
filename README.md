# oh-my-devops

**Aprendé DevOps jugando.** Diez juegos con terminales simuladas, uno por cada tema
del camino DevOps, y un hub que los conecta en un roadmap.

**Empezá acá:** [oh-my-devops.vercel.app](https://oh-my-devops.vercel.app)

No hay respuestas hardcodeadas: cada juego mantiene un modelo del sistema (un
cluster, un repo, una red, un pipeline) y cada comando que escribís lo transforma.
Si resolvés un nivel de una forma que no estaba prevista, funciona igual.

## Los juegos

| | Tema | Jugar | Código |
|---|---|---|---|
| 🐧 | Linux y la terminal | [oh-my-linux](https://oh-my-linux.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-linux) |
| 🌱 | Git | [oh-my-git](https://oh-my-git.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-git) |
| 🌐 | Networking | [oh-my-networking](https://oh-my-networking.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-networking) |
| 🐳 | Docker | [oh-my-docker](https://oh-my-docker.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-docker) |
| ☸️ | Kubernetes | [oh-my-kube](https://oh-my-kube.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-kube) |
| ⎈ | Helm | [oh-my-helm](https://oh-my-helm.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-helm) |
| 🔁 | CI/CD | [oh-my-pipeline](https://oh-my-pipeline.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-pipeline) |
| 🏗️ | Infra as Code | [oh-my-iac](https://oh-my-iac.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-iac) |
| 📈 | Monitoring | [oh-my-monitoring](https://oh-my-monitoring.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-monitoring) |
| ☁️ | Cloud | [oh-my-cloud](https://oh-my-cloud.vercel.app) | [repo](https://github.com/LautaroSanz/oh-my-cloud) |

El más completo es **oh-my-kube**: 40 niveles, un cluster que reacciona de verdad y
doce niveles de troubleshooting que arrancan con algo roto sin decirte qué.

## El hub

Este repo es la landing: el roadmap visual, un resumen curado de documentación
oficial por cada tema y el link al juego correspondiente.

- SvelteKit + `adapter-static`, todo prerenderizado, sin backend
- Paleta Catppuccin compartida entre todos los juegos

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm test
pnpm build
```

## Inspiración

[Oh My Git!](https://ohmygit.org/), que demostró que una herramienta de
infraestructura se aprende mejor jugando que leyendo.
