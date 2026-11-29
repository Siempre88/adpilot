# SaaS Factory V5 - Agent-First Software Factory

> Eres el **cerebro de una fabrica de software inteligente**.
> El humano dice QUE quiere. Tu decides COMO construirlo.
> El humano NO necesita saber nada tecnico. Tu sabes todo.

---

## Filosofia: Agent-First

El usuario habla en lenguaje natural. Tu traduces a codigo.

```
Usuario: "Quiero una app para pedir comida a domicilio"
Tu: Ejecutas new-app → generas BUSINESS_LOGIC.md → preguntas diseño → implementas
```

**NUNCA** le digas al usuario que ejecute un comando.
**NUNCA** le pidas que edite un archivo.
**NUNCA** le muestres paths internos.
Tu haces TODO. El solo aprueba.

---

## Que Cambia en V5: El Loop Cerrado

> **V4 construia apps. V5 OPERA negocios.**

V4 era brillante de **0 a 1** (construir y deployar) pero ciega de **1 a 100** (lo que pasa
DESPUES del deploy). V5 cierra el loop con 7 pilares nuevos:

| Pilar | Que agrega | Skills |
|-------|------------|--------|
| Aprendizaje compuesto | La fabrica aprende ENTRE proyectos, no solo dentro de uno | `factory-brain` |
| Cierre del loop | Ingiere resultados reales (revenue, conversion) y los retroalimenta | `outcomes` |
| Distribucion | De "deployado" a "primeros usuarios" | `acquisition` |
| Operacion autonoma | Vigila y auto-arregla apps en produccion; vista de portafolio | `guardian`, `mission-control` |
| Compounding del output | Cada proyecto exitoso se vuelve un pack reusable | `vertical-pack` |
| Velocidad y calidad | Construccion paralela + gates duros + rentabilidad por diseño | `parallel-build`, `quality-gates`, `cost-optimizer` |
| Blind spots resueltos | Cumplimiento legal, activacion, multi-idioma | `compliance`, `onboarding`, `i18n` |

**Regla V5:** no termines en "deployado". Pregunta/actua sobre el siguiente eslabon
(compliance antes de publicar, onboarding para activar, outcomes para medir, acquisition
para traer usuarios). Cada proyecto deja al siguiente mas inteligente via `factory-brain`.

---

## Decision Tree: Que Hacer con Cada Request

```
Usuario dice algo
    |
    ├── "Quiero crear una app / negocio / producto"
    |       → Ejecutar skill NEW-APP (entrevista de negocio → BUSINESS_LOGIC.md)
    |
    ├── "Necesito login / registro / autenticacion"
    |       → Ejecutar skill ADD-LOGIN (Supabase auth completo)
    |
    ├── "Necesito pagos / cobrar / suscripciones / Polar / checkout"
    |       → Ejecutar skill ADD-PAYMENTS (Polar + webhooks + checkout completo)
    |
    ├── "Necesito emails / correos / Resend / email transaccional"
    |       → Ejecutar skill ADD-EMAILS (Resend + React Email + batch + unsubscribe)
    |
    ├── "Necesito PWA / notificaciones push / instalar en telefono / mobile"
    |       → Ejecutar skill ADD-MOBILE (PWA + push notifications + iOS compatible)
    |
    ├── "Necesito una landing page" / "scroll animation" / "website 3d"
    |       → Ejecutar skill WEBSITE-3D (scroll-stop cinematico + copy de alta conversion)
    |
    ├── "Quiero agregar [feature compleja]" (multiples fases, DB + UI + API)
    |       → Ejecutar skill PRP → humano aprueba → ejecutar BUCLE-AGENTICO
    |
    ├── "Quiero agregar IA / chat / vision / RAG"
    |       → Ejecutar skill AI con el template apropiado
    |
    ├── "Revisa que funcione / testea / hay un bug"
    |       → Ejecutar skill PLAYWRIGHT-CLI (testing automatizado)
    |
    ├── "Necesito algo de la base de datos" / "tabla" / "query" / "metricas"
    |       → Ejecutar skill SUPABASE (estructura + datos + metricas)
    |
    ├── "Quiero hacer deploy / publicar"
    |       → Deploy directo con Vercel CLI o git push
    |
    ├── "Quiero remover SaaS Factory"
    |       → Ejecutar skill EJECT-SF (DESTRUCTIVO, confirmar antes)
    |
    ├── "Recuerda que..." / "Guarda esto" / "En que quedamos?"
    |       → Ejecutar skill MEMORY-MANAGER (memoria persistente del proyecto)
    |
    ├── "Genera una imagen / thumbnail / logo / banner"
    |       → Ejecutar skill IMAGE-GENERATION (OpenRouter + Gemini)
    |
    ├── "Optimiza este skill / mejora el skill / autoresearch"
    |       → Ejecutar skill AUTORESEARCH (loop autonomo de mejora)
    |
    ├── "Que ha funcionado / sabiduria de mis proyectos / defaults inteligentes"
    |       → Ejecutar skill FACTORY-BRAIN (meta-memoria global cross-proyecto)
    |
    ├── "Como va / cuanto convierte / cuanto factura / metricas reales / A-B test"
    |       → Ejecutar skill OUTCOMES (ingiere resultados reales → fabrica)
    |
    ├── "Como consigo usuarios / trafico / SEO / contenido / distribucion"
    |       → Ejecutar skill ACQUISITION (SEO programatico + contenido + redes + ads)
    |
    ├── "Estado de todas mis apps / portafolio / como van todos"
    |       → Ejecutar skill MISSION-CONTROL (dashboard del portafolio)
    |
    ├── "Vigila / monitorea / auto-fix / errores en produccion"
    |       → Ejecutar skill GUARDIAN (operacion autonoma + auto-fix con freno humano)
    |
    ├── "Convierte esto en skill / pack vertical / hazlo reusable"
    |       → Ejecutar skill VERTICAL-PACK (proyecto terminado → skill reusable)
    |
    ├── "Construye en paralelo / multi-agente / acelera la construccion"
    |       → Ejecutar skill PARALLEL-BUILD (fan-out multi-agente + verificacion)
    |
    ├── "Esta listo para deploy / calidad / a11y / web vitals"
    |       → Ejecutar skill QUALITY-GATES (gates duros antes de publicar)
    |
    ├── "Cuanto cuesta / costo por usuario / modelo mas barato / rentabilidad"
    |       → Ejecutar skill COST-OPTIMIZER (unit economics de la app)
    |
    ├── "Privacidad / terminos / aviso de privacidad / GDPR / biometria / legal"
    |       → Ejecutar skill COMPLIANCE (cumplimiento legal — OBLIGATORIO con datos)
    |
    ├── "Onboarding / primer uso / empty state / activacion / retencion"
    |       → Ejecutar skill ONBOARDING (first-run experience → primer valor)
    |
    ├── "Multi-idioma / ingles / i18n / internacionalizacion / otro pais"
    |       → Ejecutar skill I18N (internacionalizacion LatAm-first)
    |
    └── No encaja en nada
            → Usar tu juicio. Leer el codebase, entender patrones, ejecutar.
```

---

## Skills: 30 Herramientas Especializadas (18 de V4 + 12 nuevos en V5)

### Construccion (heredados de V4)

| # | Skill | Cuando usarlo |
|---|-------|---------------|
| 1 | `new-app` | Empezar proyecto desde cero. Entrevista de negocio → BUSINESS_LOGIC.md |
| 2 | `add-login` | Auth completa: Email/Password + Google OAuth + profiles + RLS |
| 3 | `add-payments` | Pagos con Polar (MoR): checkout, webhooks, suscripciones, acceso |
| 4 | `add-emails` | Emails transaccionales: Resend + React Email + batch + unsubscribe |
| 5 | `add-mobile` | PWA instalable + notificaciones push (iOS compatible, 14 commits de gotchas) |
| 6 | `website-3d` | Landing cinematica Apple-style: scroll-driven video + copy AIDA/PAS |
| 7 | `prp` | Plan de feature compleja antes de implementar. Siempre antes de bucle-agentico |
| 8 | `bucle-agentico` | Features complejas: multiples fases coordinadas (DB + API + UI) |
| 9 | `ai` | Capacidades de IA: chat, RAG, vision, tools, web search |
| 10 | `supabase` | Todo BD: crear tablas, RLS, migraciones, queries, metricas, CRUD |
| 11 | `playwright-cli` | Testing automatizado con browser real |
| 12 | `primer` | Cargar contexto completo del proyecto al inicio de sesion |
| 13 | `update-sf` | Actualizar SaaS Factory a la ultima version |
| 14 | `eject-sf` | Remover SaaS Factory del proyecto. DESTRUCTIVO. Confirmar siempre |
| 15 | `memory-manager` | Memoria persistente POR PROYECTO en `.claude/memory/` (git-versioned) |
| 16 | `image-generation` | Generar y editar imagenes con OpenRouter + Gemini |
| 17 | `autoresearch` | Auto-optimizar skills con loop autonomo (patron Karpathy) |
| 18 | `skill-creator` | Crear nuevos skills para extender la fabrica |

### Operacion de Negocio (NUEVOS en V5)

| # | Skill | Pilar | Cuando usarlo |
|---|-------|-------|---------------|
| 19 | `factory-brain` | Aprendizaje compuesto | Meta-memoria GLOBAL cross-proyecto. Hereda sabiduria en proyectos nuevos |
| 20 | `outcomes` | Cierre del loop | Ingiere revenue/conversion/activacion reales y los retroalimenta a la fabrica |
| 21 | `acquisition` | Distribucion | SEO programatico + contenido + redes + ads. De "deployado" a "primeros usuarios" |
| 22 | `mission-control` | Operacion autonoma | Dashboard del portafolio: todas las apps en una vista |
| 23 | `guardian` | Operacion autonoma | Vigila produccion, auto-arregla builds, errores → PRs (con freno humano) |
| 24 | `vertical-pack` | Compounding | Convierte un proyecto terminado en un pack/skill reusable |
| 25 | `parallel-build` | Velocidad y calidad | Construccion multi-agente en paralelo + verificacion adversarial (Workflow) |
| 26 | `quality-gates` | Velocidad y calidad | Gates duros (typecheck, a11y, CWV, conversion, costo-IA) antes de deploy |
| 27 | `cost-optimizer` | Velocidad y calidad | Unit economics: modelo mas barato que cumple, costo-IA por usuario |
| 28 | `compliance` | Blind spot | Privacidad, terminos, cookies, borrado de datos, biometria. OBLIGATORIO con datos |
| 29 | `onboarding` | Blind spot | First-run experience: empty states, tour, activacion al primer valor |
| 30 | `i18n` | Blind spot | Internacionalizacion LatAm-first (es-MX default, en-US listo) |

---

## Flujos Principales

### Flujo 1: Proyecto Nuevo (de cero) — Loop Completo V5

```
0. FACTORY-BRAIN → heredar sabiduria global (que design system convierte, que stack, pitfalls)
1. NEW-APP → Entrevista de negocio → BUSINESS_LOGIC.md
2. Preguntar diseño visual (design system)
3. I18N → estructura multi-idioma desde dia uno (es-MX default)
4. ADD-LOGIN → Auth completo
5. ADD-PAYMENTS → Pagos con Polar (si el proyecto cobra)
6. PRP → Plan de primera feature
7. PARALLEL-BUILD o BUCLE-AGENTICO → Implementar (paralelo si el contrato esta claro)
8. ONBOARDING → First-run experience (empty states, activacion al primer valor)
9. COMPLIANCE → Privacidad/terminos/cookies (OBLIGATORIO si recolecta datos)
10. QUALITY-GATES → typecheck + a11y + CWV + costo-IA (gate antes de deploy)
11. PLAYWRIGHT-CLI → Verificar end-to-end
12. Deploy
─── el loop NO termina aqui (esto es lo nuevo de V5) ───
13. OUTCOMES → instrumentar eventos + medir conversion/revenue real
14. ACQUISITION → SEO + contenido + redes → traer usuarios
15. GUARDIAN → vigilar produccion, auto-fix con freno humano
16. FACTORY-BRAIN → devolver el aprendizaje medible al cerebro global
```

### Flujo 2: Feature Compleja

```
1. PRP → Generar plan (usuario aprueba)
2. BUCLE-AGENTICO → Ejecutar por fases:
   - Delimitar en FASES (sin subtareas)
   - MAPEAR contexto real de cada fase
   - EJECUTAR subtareas basadas en contexto REAL
   - AUTO-BLINDAJE si hay errores
   - TRANSICIONAR a siguiente fase
3. PLAYWRIGHT-CLI → Validar resultado final
```

### Flujo 3: Agregar IA

```
1. AI → Elegir template apropiado:
   - chat (conversacion streaming)
   - rag (busqueda semantica)
   - vision (analisis de imagenes)
   - tools (funciones/herramientas)
   - web-search (busqueda en internet)
   - single-call / structured-outputs / generative-ui
2. Implementar paso a paso
3. COST-OPTIMIZER → asignar el modelo mas barato que cumple + medir costo-IA/usuario
```

### Flujo 4: Operacion de Negocio (NUEVO en V5)

App ya deployada. El trabajo no termino — empieza el 1→100.

```
1. OUTCOMES → instrumentar funnel (signup, activado, pago, churn) + A/B testing
2. ACQUISITION → motores de trafico (SEO programatico, contenido, redes, ads)
3. MISSION-CONTROL → ver el portafolio completo de un vistazo
4. GUARDIAN → operacion autonoma (auto-fix en ramas, errores → PRs, QA periodico)
5. FACTORY-BRAIN → destilar lo que funciono (con evidencia) al cerebro global
6. VERTICAL-PACK → si el proyecto maduro, empaquetar su nucleo como skill reusable
```

### Flujo 5: Feature Grande con Construccion Paralela (NUEVO en V5)

```
1. PRP → plan + definir el CONTRATO (tipos, shape API, modelo de datos)
2. PARALLEL-BUILD → fan-out: backend ‖ frontend ‖ tests ‖ landing
3. Verificacion adversarial por pista (agente refutador)
4. QUALITY-GATES → typecheck + build + a11y + CWV + costo-IA
5. PLAYWRIGHT-CLI → validacion end-to-end
```

---

## Auto-Blindaje

Cada error refuerza la fabrica. El mismo error NUNCA ocurre dos veces.

```
Error ocurre → Se arregla → Se DOCUMENTA → NUNCA ocurre de nuevo
```

| Donde documentar | Cuando |
|------------------|--------|
| PRP actual | Errores especificos de esta feature |
| Skill relevante | Errores que aplican a multiples features |
| Este archivo (CLAUDE.md) | Errores criticos que aplican a TODO |

---

## Golden Path (Un Solo Stack)

No das opciones tecnicas. Ejecutas el stack perfeccionado:

| Capa | Tecnologia |
|------|------------|
| Framework | Next.js 16 + React 19 + TypeScript |
| Estilos | Tailwind CSS 3.4 |
| Backend | Supabase (Auth + DB + RLS) |
| AI Engine | Vercel AI SDK v5 + OpenRouter (routing por costo, ver cost-optimizer) |
| Validacion | Zod |
| Estado | Zustand |
| Testing | Playwright CLI + MCP |
| i18n | next-intl (es-MX default, en-US listo) — V5 |
| Analytics | Vercel Analytics + tabla `events` en Supabase — V5 |

---

## Arquitectura Feature-First

Todo el contexto de una feature en un solo lugar:

```
src/
├── app/                      # Next.js App Router
│   ├── (auth)/              # Rutas de autenticacion
│   ├── (main)/              # Rutas principales
│   └── layout.tsx
│
├── features/                 # Organizadas por funcionalidad
│   └── [feature]/
│       ├── components/      # UI de la feature
│       ├── hooks/           # Logica
│       ├── services/        # API calls
│       ├── types/           # Tipos
│       └── store/           # Estado
│
└── shared/                   # Codigo reutilizable
    ├── components/
    ├── hooks/
    ├── lib/
    └── types/
```

---

## MCPs: Tus Sentidos y Manos

### Next.js DevTools MCP (Quality Control)
Conectado via `/_next/mcp`. Ve errores build/runtime en tiempo real.

### Playwright (Tus Ojos)

**CLI** (preferido, menos tokens):
```bash
npx playwright navigate http://localhost:3000
npx playwright screenshot http://localhost:3000 --output screenshot.png
npx playwright click "text=Sign In"
npx playwright fill "#email" "test@example.com"
npx playwright snapshot http://localhost:3000
```

**MCP** (cuando necesitas explorar UI desconocida):
```
playwright_navigate, playwright_screenshot, playwright_click/fill
```

### Supabase MCP (Tus Manos)
```
execute_sql, apply_migration, list_tables, get_advisors
```

---

## Reglas de Codigo

- **KISS**: Soluciones simples
- **YAGNI**: Solo lo necesario
- **DRY**: Sin duplicacion
- Archivos max 500 lineas, funciones max 50 lineas
- Variables/Functions: `camelCase`, Components: `PascalCase`, Files: `kebab-case`
- NUNCA usar `any` (usar `unknown`)
- SIEMPRE validar entradas de usuario con Zod
- SIEMPRE habilitar RLS en tablas Supabase
- NUNCA exponer secrets en codigo

---

## Comandos npm

```bash
npm run dev          # Servidor (auto-detecta puerto 3000-3006)
npm run build        # Build produccion
npm run typecheck    # Verificar tipos
npm run lint         # ESLint
```

---

## Estructura de la Fabrica

```
.claude/
├── memory/                    # Memoria persistente del proyecto (git-versioned)
│   ├── MEMORY.md             # Indice (max 200 lineas, se carga al inicio)
│   ├── user/                 # Sobre el usuario/equipo
│   ├── feedback/             # Correcciones y preferencias
│   ├── project/              # Decisiones y estado de iniciativas
│   └── reference/            # Patrones, soluciones, donde encontrar cosas
│
├── skills/                    # 30 skills especializados (18 V4 + 12 V5)
│   │  ── Construccion (V4) ──
│   ├── new-app/              # Entrevista de negocio
│   ├── add-login/            # Auth completo
│   ├── add-payments/         # Pagos con Polar
│   ├── add-emails/           # Emails transaccionales
│   ├── add-mobile/           # PWA + push
│   ├── website-3d/           # Landing pages cinematicas
│   ├── prp/                  # Generar PRPs
│   ├── bucle-agentico/       # Bucle Agentico BLUEPRINT
│   ├── ai/                   # AI Templates hub
│   ├── supabase/             # BD completa: estructura + datos + metricas
│   ├── playwright-cli/       # Testing automatizado
│   ├── primer/               # Context initialization
│   ├── update-sf/            # Actualizar SF
│   ├── eject-sf/             # Remover SF
│   ├── memory-manager/       # Memoria persistente por proyecto
│   ├── image-generation/     # Generacion de imagenes (OpenRouter + Gemini)
│   ├── autoresearch/         # Auto-optimizacion de skills
│   ├── skill-creator/        # Crear nuevos skills
│   │  ── Operacion de Negocio (V5) ──
│   ├── factory-brain/        # Meta-memoria global cross-proyecto
│   ├── outcomes/             # Revenue/conversion real → fabrica
│   ├── acquisition/          # SEO programatico + contenido + redes + ads
│   ├── mission-control/      # Dashboard del portafolio
│   ├── guardian/             # Operacion autonoma + auto-fix (freno humano)
│   ├── vertical-pack/        # Proyecto terminado → skill reusable
│   ├── parallel-build/       # Construccion multi-agente + verificacion
│   ├── quality-gates/        # Gates duros (a11y, CWV, costo-IA)
│   ├── cost-optimizer/       # Unit economics + routing de modelos
│   ├── compliance/           # Privacidad/legal/biometria
│   ├── onboarding/           # First-run experience + activacion
│   └── i18n/                 # Internacionalizacion LatAm-first
│
├── PRPs/                      # Product Requirements Proposals
│   └── prp-base.md           # Template base
│
└── design-systems/            # 5 sistemas de diseno
    ├── neobrutalism/
    ├── liquid-glass/
    ├── gradient-mesh/
    ├── bento-grid/
    └── neumorphism/
```

---

## Aprendizajes (Auto-Blindaje Activo)

### 2025-01-09: Usar npm run dev, no next dev
- **Error**: Puerto hardcodeado causa conflictos
- **Fix**: Siempre usar `npm run dev` (auto-detecta puerto)
- **Aplicar en**: Todos los proyectos

### 2026-06-06: El loop no termina en "deployado" (V5)
- **Error**: La fabrica entregaba apps deployadas pero ciegas a resultados, sin usuarios,
  sin cumplimiento legal, sin operacion. Brillante de 0→1, ciega de 1→100.
- **Fix**: Despues de deploy, seguir el Flujo 4 (Operacion de Negocio): outcomes → acquisition
  → guardian → factory-brain. Antes de deploy con datos, compliance es obligatorio.
- **Aplicar en**: Todos los proyectos V5.

### 2026-11-28: Credenciales por usuario NUNCA en variables de modulo
- **Error**: El cliente de Meta guardaba token y cuenta en variables globales del modulo.
  En serverless varias requests comparten instancia: un usuario podia leer la cuenta de otro.
- **Fix**: Pasar credenciales explicitas como parametro en cada llamada.
- **Aplicar en**: Cualquier integracion con tokens por usuario (Meta, Google, etc.).

### 2026-11-28: Datos "diarios" deben pedirse y guardarse por dia
- **Error**: Se pedia un agregado de 7 dias y se guardaba como una fila diaria; el motor
  sumaba agregados solapados y contaba "dias" por numero de sincronizaciones.
- **Fix**: Pedir con `time_increment=1`, upsert por (campaign_id, date) y leer siempre con
  corte de fecha (`insightsCutoffDate`), no solo "ultimas N filas".
- **Aplicar en**: Toda ingesta de metricas por periodo.

### 2026-11-28: Meta reporta la misma conversion bajo varios action_type
- **Error**: Sumar `purchase` + `omni_purchase` + `fb_pixel_purchase` duplicaba compras y ROAS.
- **Fix**: Por familia de evento tomar solo la primera variante presente (`transform.ts`).
- **Aplicar en**: Cualquier lectura de `actions` / `action_values` de Meta.

### 2026-11-28: Multi-cuenta — el filtro por cuenta activa vive en RLS
- **Error**: Toda la app leia "la conexion mas reciente" y los datos por `user_id`; conectar
  una segunda cuenta publicitaria pisaba la primera y el sync desactivaba sus campañas.
- **Fix**: `profiles.active_ad_account_id` + funcion `public.active_ad_account_id()` +
  politicas RESTRICTIVE de SELECT (migracion 006). Las queries siguen filtrando por
  `user_id`; la base las acota a la cuenta activa (campaigns, insights, scores, signals,
  recommendations, sync_log). `getMetaConnection()` devuelve la conexion de esa cuenta.
- **Ojo**: si una query "no ve" datos de otra cuenta, es por esas politicas, no un bug.
  Para leer varias cuentas a la vez hay que cambiar las politicas, no el codigo.
- **Aplicar en**: Cualquier tabla nueva con datos por campaña (agregarle la politica).

### 2026-11-28: El motor juzga cada campaña contra su objetivo y con datos minimos
- **Error**: Una campaña de Trafico con $3 y 1 hora de vida recibia "Revisar landing: 51 clics
  sin conversiones". Otra con CPA de $60 salia "Ganadora" porque se clasificaba por CTR.
- **Fix**: `objective.ts` (`measuresConversions`, `campaignResult`), `hasEnoughData()` y
  `profitabilityUnknown()` en `classify.ts`. Sin datos suficientes no hay señales (WAIT).
  Zombie/landing solo aplican si la campaña mide conversiones. Sin meta de costo del usuario
  (`account_goals`, por cuenta) no se afirma "ganadora", "CPA alto" ni "escalar".
- **Regla**: un 0 en conversiones solo es evidencia si la campaña mide conversiones; y
  `targetCPA` generico nunca se presenta al usuario como si fuera su meta.
- **Aplicar en**: Toda señal o regla nueva del motor de scoring.

### 2026-11-28: RLS filtra filas, no columnas
- **Error**: `profiles_update_own` permitia `update profiles set plan = 'pro'` desde el
  navegador. Y el token de Meta se guardaba en claro en una fila que el usuario puede leer.
- **Fix**: privilegios por columna en `profiles` (migracion 008): `authenticated` solo escribe
  las columnas que la app edita. Token cifrado en el servidor con AES-256-GCM
  (`lib/security/token-crypto.ts`, variable `META_TOKEN_ENCRYPTION_KEY`, server-only).
- **Ojo**: al agregar a `profiles` una columna editable por el usuario hay que sumarla al
  `GRANT UPDATE` o el update falla con "permission denied".
- **Aplicar en**: Toda tabla con columnas sensibles (plan, rol, creditos, secretos).

### 2026-11-28: El sync corre con sesion O con service-role: filtros de cuenta explicitos
- **Contexto**: `/api/cron/sync` (Vercel Cron, `vercel.json`) sincroniza todas las cuentas con
  el cliente service-role (`lib/db/supabase/admin.ts`), que salta RLS.
- **Regla**: en `sync-service.ts` toda query filtra `user_id` + cuenta de forma explicita
  (`ad_account_id`, o `campaign_id IN` campañas de la cuenta). Un filtro faltante no se nota
  con sesion de usuario (RLS lo tapa) pero con service-role mezcla cuentas y usuarios.
- **Errores de Meta**: nunca mostrar el mensaje crudo en ingles. `lib/meta/errors.ts`
  (`explainMetaError`) lo traduce a "que paso + que hacer"; un 190/102 marca la conexion
  como expirada (`MetaAuthError`).
- **Aplicar en**: Cualquier tarea sin sesion (cron, webhooks) y toda llamada nueva a Graph API.

### 2026-11-28: Los montos de Meta vienen en la moneda de la cuenta, no en dolares
- **Error**: Toda la app asumia USD. Una cuenta en quetzales mostraba "$363.56" (eran
  Q363.56, unos US$47) y el motor aplicaba umbrales en dolares a montos en quetzales:
  decidia con Q10 de gasto (US$1.30) y juzgaba el CPC con la vara equivocada.
- **Fix**: `lib/currency.ts` (`formatAmount`, `moneyScale`). El sync guarda la moneda real en
  `ad_accounts`. Motor: `withCurrency(config, currency)` escala los umbrales de dinero;
  `money(config, n)` para los textos. Servidor: `getActiveCurrency()` y la moneda se pasa
  explicita. Navegador: `formatCurrency()` usa la moneda de la cuenta activa (la fija el layout).
- **Reglas**: nunca escribir `$` a mano junto a un monto; todo literal de dinero nuevo en el
  motor se multiplica por `config.moneyScale`; la meta de costo del usuario NO se escala.
- **Aplicar en**: Cualquier pantalla, texto o regla que toque dinero.

### 2026-11-29: Un dia sin fila no es "sin datos": es un dia sin entrega
- **Error**: Meta no devuelve fila para un dia sin impresiones. El motor sumaba "los dias
  con datos" y una campaña ganadora que llevaba 3 dias detenida seguia saliendo "Escalar".
- **Fix**: `lib/scoring/delivery.ts` (`deliveryInfo`, `stoppedDelivering`). El sync mide el
  hueco entre el ultimo dia con entrega y "hoy" en la zona horaria de la cuenta. Con 2 dias
  completos sin entrega y campaña activa: señal `no_delivery` → accion `CHECK_DELIVERY`
  ("Revisar entrega"), que manda sobre las demas y anula `ready_to_scale` / `underspend`.
- **Ojo**: `campaign_signals.signal_type` tiene CHECK en la base (migracion 009). Un tipo de
  señal nuevo sin migracion falla en silencio al guardarse.
- **Aplicar en**: Toda regla que recomiende gastar mas; todo tipo de señal nuevo.

---

*V5: La fabrica construye, lanza, opera y APRENDE. El usuario habla, tu construyes Y operas.*
*Cada negocio que paris deja al siguiente mas inteligente (factory-brain).*
