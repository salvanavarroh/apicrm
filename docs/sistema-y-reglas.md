# Sistema y reglas — API CRM Concesionarios

Documento funcional del CRM: roles, entidades, asignación de leads, reglas de
reingreso, duplicados, multi-gerente, multi-consulta, impersonación,
transiciones de estado, plantillas y visibilidad por rol. Refleja el estado del
sistema al **02/07/2026** (sprints 13–15).

> Para detalle de implementación, las referencias de código están al pie de cada
> sección. La fuente de verdad de la lógica de asignación es la función SQL
> `auto_assign_lead` y el helper `src/lib/lead-reentry.ts`.

---

## 1. Roles

Enum `user_role`: `super_admin`, `admin`, `manager`, `supervisor`, `sales`, `data_provider`.

| Rol | Alcance | Qué hace |
|-----|---------|----------|
| **super_admin** | Plataforma (sin empresa) | Soporte global. Ve todo (solo lectura sobre leads). Crea empresas, aprueba sucursales, factura. Puede **"acceder como"** admin/gerente. |
| **admin** | Una empresa (concesionaria) | Dueño de la operación. Crea gerentes, vendedores y proveedores. Ve y edita todos los leads de su empresa. |
| **manager** (gerente) | Sus gerencias (sucursal + tipo de producto) | Gestiona su equipo de vendedores, su pipeline y el toggle de asignación automática. |
| **supervisor** (sub-gerente) | El equipo de **su** gerente (via `manager_id`) | Lo crea el gerente desde Equipo. Reutiliza las pantallas del gerente y opera su equipo/leads (reasignar, tareas, métricas), pero **no** administra gerencias ni crea otros supervisores. Ver §19. |
| **sales** (vendedor) | Sus leads asignados | Trabaja el pipeline de sus leads (estado, temperatura, notas, tareas, visitas, presupuestos). |
| **data_provider** (proveedor) | Sus cargas | Carga leads (manual / CSV). Solo ve/edita los que creó, mientras estén en estado `new`. |

`super_admin` **no pertenece a ninguna empresa** (constraint en `profiles`).

Código: `supabase/migrations/20260508153401_initial_extensions_and_enums.sql`, `src/lib/auth.ts`.

---

## 2. Entidades principales

| Entidad | Tabla | Relaciones clave |
|---------|-------|------------------|
| Empresa | `companies` | raíz del tenant |
| Usuario | `profiles` (1:1 con `auth.users`) | `company_id`, `branch_id`, `manager_id` |
| Sucursal | `branches` | `company_id` |
| Tipo de producto | `product_types` | `company_id` |
| **Gerencia** | `managements` | `(branch_id, product_type_id, manager_id)` |
| Vendedor ↔ tipos | `user_product_types` | M:N entre `profiles` y `product_types` |
| Lead | `leads` | `company_id`, `branch_id`, `product_type_id`, `assigned_user_id`, `campaign_id` |
| **Consulta (auto)** | `lead_vehicles` | varios autos por lead |
| Reingreso/auditoría | `lead_submissions` | snapshot de cada carga del mismo cliente |
| Notas | `lead_notes` | `activity_type` opcional |
| Tareas | `lead_tasks` | `task_type`, `assigned_to`, `due_date` |
| Visitas | `visits` | agenda en la sucursal |
| Catálogo de autos | `car_catalog` | autocomplete (no FK desde leads) |
| Presupuestos / Ventas | `quotes` / `sales` | a nivel **lead** |
| Impersonación | `impersonation_log` | auditoría de "acceder como" |

---

## 3. Gerencias y multi-gerente

Una **gerencia** es la combinación **sucursal + tipo de producto** que maneja un
gerente, en la tabla `managements`. Cada fila tiene un toggle
`auto_assignment_enabled`.

**Regla multi-gerente (sprint 13):** una misma combinación `(sucursal, tipo de
producto)` puede tener **varios gerentes**. Antes había un `UNIQUE(branch_id,
product_type_id)` que lo impedía; se quitó. Lo único que no se permite es que el
**mismo** gerente quede duplicado en la misma combinación
(`UNIQUE(branch_id, product_type_id, manager_id)`).

Implicancias:
- Varios equipos de venta pueden compartir la misma sucursal+producto.
- La asignación automática agrupa (pool) a los vendedores de **todos** los
  gerentes de esa combinación (ver §5).

Código: `supabase/migrations/20260617120000_sprint13_*.sql`.

---

## 4. Estados, temperatura y "lead activo"

**Estados del lead** (`lead_status`):

`new` → `contacted` → `interested` → `quoted` → (`not_interested`) y, ya en venta,
`evaluating` → `accepted` / `rejected` → `closed`.

- **Lead activo** (para contar carga del vendedor en la asignación): estado en
  `new`, `contacted`, `interested`, `quoted`.
- **Lead "cerrado"** a efectos de capacidad/listados: `closed`.

**Transiciones automáticas de estado (#7).** El estado avanza solo según la
acción que se hace en el lead, dentro del pipeline pre-venta. **Nunca retrocede
ni pisa** estados de venta (`evaluating/accepted/rejected/closed`) ni
`not_interested`. Reglas:

| Acción | Estado al que avanza |
|--------|----------------------|
| Registrar actividad: llamada / WhatsApp / email / reunión | `contacted` |
| Enviar plantilla por WhatsApp (registra actividad) | `contacted` |
| Agendar visita / test drive | `interested` |
| Crear / enviar presupuesto | `quoted` |

Solo avanza si el estado actual está más atrás en el orden
`new(0) < contacted(1) < interested(2) < quoted(3)`. El cambio manual (dropdown /
kanban) sigue disponible. Helper: `maybeAdvanceStatus` en
`src/lib/lead-status.ts`.

**Temperatura** (`lead_temperature`, opcional): `hot` 🔥 / `warm` 🟡 / `cold` 🔵.
Es un **scoring manual** que pone el vendedor; es independiente del estado del
pipeline. NULL = sin clasificar.

**`last_contacted_at`**: marca la última vez que se contactó al cliente. Se
actualiza automáticamente cuando:
1. Se registra una **nota con `activity_type`** (llamada, WhatsApp, email,
   reunión, presupuesto), o
2. El lead **pasa a estado `contacted`**.

Código: `src/lib/leads.ts`, triggers en `supabase/migrations/20260617120000_*.sql`.

---

## 5. Asignación automática de leads (`auto_assign_lead`)

Se invoca después de crear un lead **clasificado** (con sucursal + tipo) o al
clasificar uno del pool. Devuelve el `id` del vendedor asignado, o `null` si no
asigna. **Condicionales, en orden:**

1. **El lead debe ser elegible.** Si no existe, o le falta `branch_id`, o le
   falta `product_type_id`, o **ya tiene** `assigned_user_id` → **no asigna**
   (`null`). (Un lead sin clasificar queda en el "pool" sin vendedor.)

2. **La auto-asignación debe estar habilitada.** Se mira el toggle
   `auto_assignment_enabled` de las gerencias de esa combinación
   `(sucursal, tipo)`. Si **alguna** la tiene en `true` → habilitada. Si
   **ninguna** → **no asigna** (`null`). *(Multi-gerente: alcanza con que un
   gerente de la combinación lo tenga prendido.)*

3. **Pool de candidatos.** Vendedores que cumplen TODO:
   - `role = 'sales'` y `status = 'active'`,
   - misma empresa que el lead,
   - `branch_id` = la sucursal del lead,
   - su `manager_id` es **alguno de los gerentes** de esa combinación
     `(sucursal, tipo)`,
   - tienen el **tipo de producto** del lead en su `user_product_types`, **o**
     tienen el tipo **"Todos"** (comodín: cubre cualquier tipo de producto).

4. **Criterio de selección (round-robin balanceado).** Entre los candidatos se
   elige el que tiene **menos leads activos** asignados (estados
   `new/contacted/interested/quoted`). Empate → **al azar** (`random()`).

5. Si **no hay candidatos** → **no asigna** (`null`) y el lead queda sin vendedor
   (visible para el gerente/admin como "No asignado"). Si hay → asigna y setea
   `assigned_at = now()`.

> **Capacidad máxima (20 leads)**: hoy es solo informativa en la UI de
> reasignación (`VENDOR_MAX_CAPACITY` en `src/lib/team.ts`). **No** corta la
> auto-asignación; el balanceo es por "menos cargado", sin tope duro.

Código: función `public.auto_assign_lead` en
`supabase/migrations/20260617120000_*.sql`; invocación en
`src/app/(app)/admin/leads/actions.ts` (`createLead`, `classifyLead`) y en
`src/app/api/forms/[slug]/submit/route.ts`.

---

## 6. Reingreso del mismo cliente (sticky seller)

Cuando entra un lead cuyo **teléfono o email** ya existe en la empresa, se aplica
una **ventana de identidad de 31 días** (`REENTRY_WINDOW_DAYS`):

- **Dentro de 31 días** (el lead previo se creó hace ≤ 31 días): se considera el
  **mismo lead**. NO se crea un lead nuevo. En su lugar:
  - se **agrega el auto consultado** como nueva fila en `lead_vehicles`,
  - se registra la carga en `lead_submissions`,
  - **conserva su vendedor** (`assigned_user_id` no cambia) — no vuelve al
    round-robin.
- **Día 32 o más** (o no hay coincidencia): es un **lead nuevo** y entra al flujo
  normal de auto-asignación (§5).

La ventana se mide desde la **fecha de creación del lead previo más reciente**.

Dónde aplica:
- **Formulario público** (`/api/forms/[slug]/submit`): automático.
- **Alta manual** (admin/gerente): el alta detecta el duplicado y ofrece el
  diálogo; al elegir "registrar reingreso" se agrega la consulta al lead
  existente conservando su vendedor.
- **Importación CSV / bulk**: crea los leads y sus consultas, pero **no**
  deduplica por reingreso (es una carga controlada por el admin).

Código: `src/lib/lead-reentry.ts` (`findReentryLead`, `appendLeadVehicle`),
`src/app/(app)/admin/leads/actions.ts` (`createLead`),
`src/app/api/forms/[slug]/submit/route.ts`.

---

## 7. Detección de duplicados (alerta)

Independiente del reingreso. En los listados de leads (admin y gerente) se
marca con una **alerta ⚠️** todo lead cuyo **teléfono normalizado** aparezca en
**más de un** lead de la empresa.

- Normalización del teléfono: se quitan todos los caracteres que no sean dígitos
  o `+` (`normalizePhone`).
- El cálculo se hace al armar el listado (cuenta de teléfonos repetidos).

Además, el **alta manual** busca duplicados por teléfono/email
(`findDuplicateLead`) y, salvo `skip_check`, pregunta antes de crear.

Código: `src/app/(app)/admin/leads/page.tsx`, `src/app/(app)/manager/leads/page.tsx`,
`src/components/leads/leads-table.tsx`, `findDuplicateLead` en
`src/app/(app)/admin/leads/actions.ts`.

---

## 8. Multi-consulta y vehículo (marca / modelo / versión)

Un lead puede tener **varias consultas por distintos autos**, en la tabla
`lead_vehicles` (`vehicle_brand`, `vehicle_model`, `vehicle_version`,
`preferred_color`, `notes`).

- Las columnas `vehicle_*` del propio `leads` se mantienen como **"auto
  principal"** (denormalizado) para listados, export y CSV.
- **Presupuestos y ventas siguen a nivel lead** (no se atan a una consulta
  puntual).
- Las consultas se cargan: desde el alta (auto principal → primera consulta),
  por reingreso (cada vuelta agrega un auto), y a mano desde el detalle del lead
  (sección "Consultas": agregar / eliminar).

**Marca / modelo / versión en cascada (#5):** en el form de lead la **Marca** y
el **Modelo** se eligen con autocompletado contra el catálogo `car_catalog`
(endpoint `/api/cars/catalog`), y el modelo se **filtra por la marca elegida**
(al cambiar la marca se resetea el modelo). La **Versión** es **texto libre**:
el catálogo no tiene versiones (el seed DNRPA recorta el trim del modelo), así
que no hay fuente para poblarla en cascada. Igual se acepta cualquier texto en
marca/modelo (no fuerza elegir del catálogo).

Código: tablas en `supabase/migrations/20260617120000_*.sql` y
`20260619150000_vehicle_brand.sql`; acciones `addLeadVehicleAction` /
`deleteLeadVehicleAction` en `src/app/(app)/admin/leads/actions.ts`; UI en
`src/components/leads/lead-vehicles-section.tsx`,
`src/components/leads/catalog-combobox.tsx` y `src/components/leads/lead-form.tsx`.

---

## 9. Listado de leads — selección, reasignación y filtros

En el listado (`LeadsTable`), para **admin y gerente**:

- **Selección múltiple** con checkboxes (incluye "seleccionar todos los
  filtrados").
- **Reasignación masiva**: reasignar o desasignar los leads seleccionados a un
  vendedor (`reassignLeadsBulk`). La RLS limita qué leads puede tocar cada rol.
- **Filtros**: búsqueda por texto, estado, temperatura, **rango de fecha de
  creación** y **rango de fecha de último contacto**. Columna "Últ. contacto".

Quién puede reasignar:
- **admin**: cualquier vendedor activo de la empresa.
- **manager**: solo vendedores bajo su `manager_id`.
- **sales / data_provider**: no reasignan (no se les pasan los vendedores).

**Descarga de base / Exportar (#14):** el botón **Exportar** del listado se
muestra solo si el usuario tiene permiso. Default: **solo admin y superadmin**
descargan. El admin puede habilitar a un **gerente** puntual con el flag
`profiles.can_export_leads` (checkbox al crear/editar el gerente; default off).
Vendedor y proveedor no exportan.

Código: `src/components/leads/leads-table.tsx`, `reassignLead` /
`reassignLeadsBulk` en `src/app/(app)/admin/leads/actions.ts`,
`getAssignableSalesUsers` en `src/lib/team.ts`.

---

## 10. Creación de usuarios

El **admin** crea usuarios desde *Usuarios → Crear usuario*
(`InviteUserDialog`). El **super_admin** también puede dar de alta usuarios
(admin, gerente, vendedor o proveedor) en cualquier concesionaria **sin entrar a
la cuenta**: *Concesionarias → elegir la concesionaria → Crear usuario*. Es el
mismo formulario y la misma invitación por email. Una concesionaria puede tener
**más de un admin**: se agregan con *Crear usuario* eligiendo el rol Admin. El **gerente** crea vendedores desde *Equipo*
(`InviteSellerDialog`). El flujo usa `generateLink` (no envía mail de Supabase)
+ **Resend** con template propio.

| Rol a crear | Quién | Campos extra | Qué setea |
|-------------|-------|--------------|-----------|
| admin | admin o super_admin | — | profile básico |
| data_provider | admin o super_admin | — | profile básico |
| manager | admin o super_admin | sucursales + tipos + **puede descargar base** | `managements`, `user_product_types`, `can_export_leads` |
| **sales** | admin, super_admin **o** gerente | gerente + sucursal + tipos (+ comisión si lo crea el gerente) | `manager_id`, `branch_id`, `user_product_types` |

Reglas:
- Para **vendedor** (desde admin): el gerente elegido debe ser de la empresa y
  rol `manager`. La sucursal y los tipos se **constriñen** a los del gerente.
- Para **gerente**: con multi-gerente ya **no** se valida que la combinación
  esté libre (puede compartirse).

**El usuario se crea SIEMPRE, aunque rebote el mail (#6):** ya **no** hay
rollback si Resend falla. El usuario queda `status = 'pending'` (aparece en la
lista de Usuarios / Equipo) y se avisa. Desde la fila pendiente hay un botón
**"Reenviar invitación"** que permite **corregir el email** (valida que el nuevo
no esté tomado) y reenvía el link. Para usuarios ya existentes el link se genera
con tipo `recovery` apuntando a aceptar invitación.

Código: `src/app/(app)/admin/users/actions.ts` (`inviteUser`,
`resendInvitation`), `src/app/(app)/manager/team/actions.ts` (`inviteSeller`,
`resendSellerInvitation`), `src/lib/email/invitations.ts`
(`generateReinviteLink`), `src/components/users/resend-invite-dialog.tsx`.

---

## 11. Visibilidad por rol (RLS de `leads`)

La base aplica Row Level Security; cada rol ve/edita distinto, **sin importar el
filtro del front**:

| Rol | SELECT | UPDATE | INSERT | DELETE |
|-----|--------|--------|--------|--------|
| super_admin | todos | — | — | — |
| admin | todos los de su empresa | todos los de su empresa | sí | sí |
| manager | leads de sus gerencias (match `branch_id`+`product_type_id` vía `managements`) | ídem | sí | — |
| sales | los que tiene asignados (`assigned_user_id = uid`) | ídem | **sí** (autoasignado a sí mismo) | — |
| data_provider | los que creó (`created_by = uid`) | los que creó **y** en estado `new` | sí | — |

Notas:
- Como `manager` matchea por gerencia, con **multi-gerente** todos los gerentes
  de una combinación ven los mismos leads de esa sucursal+producto.
- `notes` / `tasks` / `visits` / `lead_vehicles` heredan visibilidad: su RLS
  permite ver/escribir si el lead asociado es visible para el usuario.

Código: `supabase/migrations/20260515111906_sprint4_leads.sql` (+ helpers
`current_role()`, `current_company_id()`, `is_super_admin()`).

---

## 12. Impersonación del super_admin ("Acceder como")

El super_admin puede iniciar sesión **como** cualquier usuario activo de una
concesionaria (admin, gerente, supervisor, vendedor o proveedor) para ver lo que
ve o destrabar cosas. Para dar de alta usuarios no hace falta: eso se hace desde
el detalle de la concesionaria con *Crear usuario*. Es una sesión **real** (la RLS aplica como ese usuario).

Flujo:
1. Botón **"Acceder"** en el detalle de la concesionaria: al lado de cada
   admin en el encabezado, en cada usuario de la lista de cada sucursal y en
   "Ver lista de usuarios". Visible para usuarios **activos**.
2. Se genera un magic-link del usuario destino y se verifica server-side
   (`verifyOtp`) → quedan las cookies de sesión de ese usuario.
3. La sesión original del super_admin se guarda en una cookie httpOnly
   (`impersonation_origin`) para poder volver. Se registra en
   `impersonation_log` (`super_admin_id`, `target_user_id`, `started_at`).
4. Aparece un **banner** "Estás viendo como … · Salir" en toda la app.
5. "Salir" restaura la sesión del super_admin y cierra el registro
   (`ended_at`).

Código: `src/app/(app)/super-admin/impersonation-actions.ts`,
`src/components/impersonate-button.tsx`,
`src/components/impersonation-banner.tsx`, banner montado en
`src/app/(app)/layout.tsx`.

---

## 13. Contadores del sidebar (super_admin)

En el menú del super_admin aparecen **badges** con contadores a nivel
plataforma:

- **Leads**: cantidad de leads en estado `new` (solicitudes nuevas desde los
  formularios).
- **Solicitudes**: cantidad de solicitudes de sucursal (`branch_requests`) en
  estado `pending`.

Se calculan en el layout (solo si el rol es super_admin) y se pasan al sidebar
por `href`. Tope visual "99+".

Código: `src/app/(app)/layout.tsx`, `src/components/app-sidebar.tsx`.

---

## 14. Origen de los leads (cómo entran)

1. **Formulario público** (`/f/[slug]` o embed) → `POST /api/forms/[slug]/submit`:
   - rate limit por IP, honeypot anti-bot,
   - hereda `branch_id` / `product_type_id` / `campaign_id` del formulario,
   - aplica **reingreso** (§6) y, si es nuevo, **auto-asignación** (§5),
   - guarda tracking (UTM, landing, referrer).
2. **Alta manual** (admin / gerente / **vendedor** / proveedor): formulario
   interno, con chequeo de duplicado y auto-asignación si queda clasificado. Si
   lo carga un **vendedor**, el lead queda **autoasignado a él** (no entra al
   round-robin). Ruta del vendedor: `/sales/leads/new`.
3. **Importación CSV / bulk** (admin / **gerente** / proveedor): carga masiva con
   defaults de sucursal/tipo/campaña. El gerente importa desde
   `/manager/leads/import`, scopeado a sus gerencias.
4. **Carga con IA (en diseño, no implementada)**: uploader de archivo →
   mapeo de columnas con IA → pantalla de revisión → commit. Ver el diseño y el
   estado en `docs/carga-leads-ia.md`.

Un lead **sin** sucursal o **sin** tipo de producto queda en el **pool** ("sin
clasificar"); al clasificarlo (asignarle ambos) se dispara la auto-asignación.

Código: `src/app/api/forms/[slug]/submit/route.ts`,
`src/app/(app)/admin/leads/actions.ts` (`createLead`, `classifyLead`,
`bulkInsertLeads`).

---

## 15. Resumen de avances (sprint 13 — 17/06/2026)

Implementado en esta tanda:

1. **Multi-gerente** por sucursal+producto (schema + asignación pooled).
2. **Admin crea vendedores** y los asigna a un gerente.
3. **Listado de leads**: selección múltiple + reasignación masiva, filtros por
   fecha (creación / último contacto), columna de último contacto.
4. **Alerta de duplicado** por teléfono.
5. **Reingreso sticky-seller** (mismo lead/vendedor dentro de 31 días; lead
   nuevo a partir del día 32).
6. **Multi-consulta** por distintos autos (`lead_vehicles`).
7. **Impersonación** del super_admin con auditoría y banner.
8. **Contadores** en el sidebar del super_admin (leads nuevos + solicitudes de
   sucursal pendientes).

Migración: `supabase/migrations/20260617120000_sprint13_multi_manager_vehicles_contact_impersonation.sql`
(aplicada al piloto). Se aplicó también la migración pendiente
`20260612120000_lead_temperature` para sincronizar la base con el repo.

---

## 16. Plantillas de mensaje (#12)

Plantillas de WhatsApp con variables, en la tabla `message_templates`. Dos
alcances (`scope`):

- **`global`**: las crea/edita/borra el **super_admin** desde
  `/super-admin/templates`. Llegan a **todos** los vendedores/gerentes de la
  plataforma. Nadie más las modifica.
- **`user`**: cada **vendedor/gerente** crea/edita/borra **las suyas** desde el
  modal "Enviar mensaje" del detalle del lead. No puede tocar las globales.

Variables soportadas (se reemplazan al enviar): `{nombre}`, `{nombre_completo}`,
`{vendedor}`, `{vehiculo}`, `{concesionaria}`, `{telefono_concesionaria}`. Las 6
plantillas que antes estaban hardcodeadas se migraron como globales.

**RLS:** SELECT = globales (todos) + propias (dueño); escritura global solo
super_admin; escritura propia solo el dueño (`owner_id = auth.uid()`).

Al enviar una plantilla por WhatsApp se registra una **actividad** en el lead
(`activity_type = 'whatsapp'`), lo que dispara la transición a `contacted` (§4).

Código: `supabase/migrations/20260619140000_message_templates.sql`,
`src/lib/templates-actions.ts` (propias),
`src/app/(app)/super-admin/templates/` (globales),
`src/components/leads/templates-modal.tsx`.

---

## 17. Foto de perfil (#1)

Cualquier usuario puede subir su foto desde `/profile`. Se guarda en el bucket
de Storage **`avatars`** (lectura pública; escritura del propio usuario, RLS por
`auth.uid()` en el path). El `profiles.avatar_url` guarda la URL pública y el
avatar se muestra en el sidebar y en los listados de usuarios (con fallback a
iniciales coloreadas por rol).

Código: `supabase/migrations/20260619130000_sales_lead_export_perm_avatars.sql`
(bucket + RLS), `src/app/(app)/profile/profile-form.tsx`,
`src/components/user-avatar.tsx`, `src/components/app-sidebar.tsx`.

---

## 18. Resumen de avances (sprint 14 — 19/06/2026)

Bugs:
1. **"Todos" comodín** en la asignación (un vendedor con cobertura "Todos" ahora
   recibe leads de cualquier tipo). §5.
2. **Usuario no se borra si rebota el mail**: queda `pending` + "Reenviar
   invitación" con cambio de email validado. §10.
3. **Botón "Enviar mensaje"** verde con WhatsApp.

Mejoras / features:
4. **Vendedor carga lead manual** (autoasignado). §14.
5. **Gerente importa base** por CSV. §14.
6. **Permiso de descarga** (`can_export_leads`, default off, habilitable por
   gerente). §9.
7. **Foto de perfil** para todos. §17.
8. **Transiciones de estado automáticas** según la acción. §4.
9. **Tareas con fechas** de creación y finalización.
10. **Sistema de plantillas** global (superadmin) + propias (vendedor). §16.
11. **Marca / modelo / versión** separados, con cascada desde el catálogo. §8.

Migraciones aplicadas al piloto: `20260619120000_todos_wildcard_assignment`,
`20260619130000_sales_lead_export_perm_avatars`, `20260619140000_message_templates`,
`20260619150000_vehicle_brand`.

---

## 19. Resumen de avances (sprint 15 — 24/06 a 02/07/2026)

### Rol Supervisor (sub-gerente)
Nuevo `user_role` = `supervisor`. Lo crea **el gerente** desde `/manager/team`
("Invitar supervisor"); queda atado a ese gerente por `manager_id`. **Reutiliza
las pantallas del gerente** (`homePathForRole('supervisor') = '/manager'`) y
opera el equipo y los leads de su gerente padre. No administra Gerencias ni crea
otros supervisores.

- **RLS**: helper `public.acting_manager_id()` (gerente → su id; supervisor → el
  `manager_id` de su gerente). Policies del supervisor que espejan las del
  gerente (leads, forms, quotes, sales, user_product_types) scopeadas por
  `acting_manager_id()`. Son aditivas (OR con las del gerente).
- **App**: helper `actingManagerId(profile)` en `src/lib/auth.ts`; las páginas de
  `/manager/*` aceptan `["manager","supervisor"]` y usan el id efectivo.
- Nav del supervisor = nav del gerente sin "Gerencias".

Código: `supabase/migrations/20260624130000_supervisor_rls_task_time.sql`,
`src/lib/auth.ts`, `src/components/app-sidebar.tsx`,
`src/app/(app)/manager/team/*`.

### Otros cambios (pedido Salvador)
1. **Solicitudes de sucursal múltiples**: el admin pide varias sucursales de una
   (sin bloqueo de "una a la vez"). `branch-request-actions.ts` (`requestBranches`).
2. **Listado de usuarios (admin)**: el rol del gerente muestra sus **tipos de
   producto**; sus **vendedores se despliegan** debajo; nuevo **filtro
   "Vendedores"**. §10, `admin/users/users-table.tsx`.
3. **Tareas con horario**: nueva columna `lead_tasks.due_time`. Se ordena por
   `(due_date, due_time)` en el dashboard y en Tareas y Visitas. El dashboard
   **revalida** al crear/completar/borrar tareas.
4. **Fix**: el lead cargado por **Proveedor de datos** ahora aparece en el
   dashboard del gerente (se quitó el filtro `campaign_id !== null`).
5. **Campañas**: +5 canales de origen (`instagram`, `tiktok_ads`, `marketplace`,
   `portal_usados`, `inbound_call`) y **origen "Otros"** con texto libre
   (`campaigns.origin_other`), reutilizable (datalist) y **filtrable** en el
   listado. §14.
6. **Concesionarias (super_admin)**: búsqueda por nombre + orden por
   sucursales/gerentes/vendedores. En el **detalle de empresa** se cuentan los
   gerentes por sucursal vía `managements` (no por `profiles.branch_id`), se
   arregló el conteo de proveedores, y los botones **Ver** (expande usuarios de
   la sucursal) y **Eliminar** funcionan.
7. **Detalle del lead — gerente/supervisor**: ahora opera el lead **como un
   vendedor** (cambiar estado, temperatura, enviar plantillas/WhatsApp), además
   de Reasignar. Pendiente decidir: generar presupuestos/registrar venta (atados
   a `vendor_id`). `manager/leads/[id]/page.tsx`.

### Campos nuevos en `leads` (base para la carga con IA)
Aditivos y nullable: `province`, `locality`, `national_id` (DNI/CUIT),
`birth_date`, `preferred_contact_time`, `source`, `external_id` (dedup por
fuente), `source_created_at`, `metadata` (jsonb, comodín para columnas
desconocidas). Índice parcial `(company_id, external_id)`. "Financiación" y
"usado en parte de pago" **reusan** `declared_payment_method`/`has_used_car`.
Todavía **no** están en el alta manual ni en el importador (se cablean con la
carga IA). Ver `docs/carga-leads-ia.md`.

Migraciones aplicadas al piloto: `20260624120000_supervisor_role_campaign_origins`,
`20260624130000_supervisor_rls_task_time`, `20260625120000_campaign_origin_other`,
`20260625130000_leads_import_fields`. Además se **backfilleó** el ledger
`schema_migrations` (12 migraciones de sprints 9–14 estaban aplicadas al schema
pero sin registrar).

---

## 20. Presupuestos (cotizaciones)

Los presupuestos se arman **desde la ficha del lead**, y quedan atados a ese
lead. Los arma el **vendedor** asignado.

**Cómo armar un presupuesto:**
1. Abrí el lead (*Mis leads → Abrir detalle*).
2. En la tarjeta **Presupuestos**, tocá **Generar**.
3. Elegí la modalidad arriba: **Contado**, **Financiado** o **Plan de ahorro**.
4. **Vehículo:** marca, modelo, versión y color. Si la concesionaria cargó lista
   de precios, usá **"Cargar desde lista de precios"** y elegí el modelo: se
   completan el precio base y los datos del vehículo.
5. **Cálculo:** precio base, descuento, gastos administrativos y, si entrega un
   auto usado, su valor. El **Resumen** muestra el subtotal y el total a pagar.
   - *Financiado:* anticipo, monto a financiar, cantidad de cuotas, TNA y CFT.
     El valor de la cuota y los intereses se calculan solos.
   - *Plan de ahorro:* nombre del plan, cuotas totales, cuota inicial y valor de
     la cuota.
6. **Validez y notas:** fecha "Válido hasta" y observaciones para el cliente.
7. **Vista previa** para ver cómo queda, y **Generar cotización** para crearlo.

**Cómo enviarlo:** el presupuesto es un **link** que el cliente abre desde el
celular (con su PDF). Desde el presupuesto generado tenés los botones
**WhatsApp** (abre el chat con el link) y **Email** (lo manda desde tu correo).
Enviarlo queda registrado.

**Qué pasa con el lead:** al generar el primer presupuesto el lead pasa solo a
estado **Presupuestado**. Un lead puede tener varios presupuestos; se listan en
la tarjeta *Presupuestos* de la ficha, numerados.

**Desde un presupuesto se inicia la venta**: cuando el cliente acepta, se
registra la venta y queda pendiente de aprobación del gerente.

Código: `src/app/(app)/sales/leads/[id]/quote/new/quote-builder.tsx`,
`src/app/(app)/sales/leads/[id]/quote/actions.ts` (`createQuote`,
`markQuoteSent`), link público en `src/app/q/[token]/route.ts`.

---

## 21. Finanzas y Usados: stock, cajas, cobros y pagos, gastos, créditos y cashflow

**Quién lo ve:** Admin (toda la concesionaria) y Gerente (sólo las sucursales de
su perfil y de sus gerencias, y las cajas visibles para gerentes o de las que es
responsable). Supervisores, vendedores y proveedores de datos no lo ven. Menú
**Finanzas** (`/admin/finanzas`). Es información de **gestión, no
contabilidad**: no calcula IVA, no hace asientos ni facturación fiscal.

**Inicio en modo Usados:** en el Inicio (Admin y Gerente) hay un selector
**"0 km / Planes de ahorro ↔ Usados"**. En Usados muestra unidades en stock
(propias y consignadas), disponibles, reservadas, en revisión, vendidas en el
mes, capital invertido, valor de consignaciones, a cobrar, a pagar, saldos de
caja y accesos rápidos (nueva unidad, operaciones pendientes, gastos sin
imputar, cobros vencidos, cajas). El selector se recuerda.

**Pestañas de Finanzas:**

- **Panel**: el mismo resumen del modo Usados + márgenes del período y la lista
  de operaciones vendidas (margen, %, gestoría, estado de cobro). Filtros:
  sucursal, período, 0km/usados, tenencia, vendedor y estado de cobro. Los
  totales se calculan sobre las mismas operaciones que muestra la tabla.
- **Stock**: unidades con foto, tenencia, estado, costo acumulado, precio y
  margen (real o estimado). Filtros: estado, tenencia (propio/consignado),
  origen, 0km/usado, sucursal, responsable, rango de precio y fecha de ingreso;
  búsqueda por dominio, marca, modelo, código interno o VIN.
- **Cajas**: cada caja o cuenta (efectivo o banco) con su saldo en pesos y en
  dólares, y la **Caja general** que las suma por moneda. Libro de movimientos
  con filtros (período, caja, moneda, categoría, usuario, sucursal), saldo
  inicial/ingresos/egresos/saldo final, transferencias entre cajas, cambio de
  moneda, aportes y retiros de socios, ajustes.
- **Cobros y pagos**: lo que nos deben (separado contado y ventas a crédito) y
  lo que debemos (gastos, compras de unidades, liquidaciones a consignantes,
  cuotas de créditos), con vencidos y pagos parciales.
- **Gastos**: fijos (con frecuencia) y variables, y el resumen por proveedor y
  categoría: registrado, pagado y saldo. Filtro por la caja que pagó.
  Comprobantes adjuntos. **Copiar fijos del mes anterior** (Admin).
- **Proveedores**: ficha con rubro, contacto, CUIT, dirección y datos para
  pagarle (CBU/alias). Registrado, pagado y saldo por proveedor y período.
- **Créditos**: recibidos por la agencia y otorgados (incluida la financiación
  de una venta). Capital, cuotas con capital e interés, saldo, vencimientos.
- **Cashflow**: mes a mes por moneda, desde las cajas.
- **Configuración**: lista de verificación del ingreso y cotizaciones.

**Ficha de la unidad** (Stock → click): pestañas *Resumen* (datos registrales:
VIN, motor, código interno, ubicación, combustible, responsable; tenencia;
estado con fecha y quién lo cambió; venta; margen con su fórmula; gastos),
*Fotos y documentos* (galería con foto principal; cédula, título y boleto son
sólo para administradores por defecto), *Ingreso* (inspección), *Defectos*,
*Cobros y pagos*, *Consultas* (leads que preguntaron por esa unidad) e
*Historial* (todo cambio con valor anterior y nuevo, usuario, fecha y motivo).
Estados: en revisión/preparación, disponible, reservada, vendida, entregada,
devuelta al dueño (consignación) y dada de baja.

**Ingreso e inspección:** *Ficha → Ingreso → Hacer inspección de ingreso*. Fecha,
responsable, km, combustible, estado general, lista de verificación (cada ítem:
presente, falta o no aplica, con observación y foto), estado exterior, interior,
mecánico y neumáticos. Se guarda como borrador y se completa en etapas. Los
**defectos** tienen área, prioridad, responsable, proveedor y fecha; al marcarlo
**Reparado** se carga lo que costó como gasto de la unidad (y su pago).

**Cómo se mueve la plata (la regla):** todo cobro o pago es un **movimiento de
una caja**. Lo pagado de un gasto, de una cuota o de la compra de una unidad se
calcula de esos movimientos, así un gasto aparece **una sola vez** en la caja,
el cashflow y el proveedor. Un movimiento **no se borra ni se le cambia el
importe**: se **revierte** (con motivo) y se carga de nuevo. Una caja se puede
**cerrar** hasta una fecha (Admin) y los movimientos se pueden **conciliar**
(Admin).

- **Comprar una unidad** (origen compra) genera solo la deuda "Compra" con quien
  se la vendió; se paga ahora desde una caja o queda a pagar. Una **toma en parte
  de pago** no sale de caja: su valor se aplica como **permuta** en la venta del
  otro auto.
- **Seña**: *Ficha → Seña*. Reserva la unidad y entra a una caja. Después cuenta
  como parte del precio.
- **Registrar venta**: precio, comprador, vendedor, forma de pago, entrega,
  gestoría y el **plan de cobro**: contado (cobrado ahora o no), cuotas,
  permuta (usado que entra) y **crédito de la agencia** (genera las cuotas con
  capital e interés). Muestra cuánto falta planificar.
- **Consignación**: la base no deja cargarle valor de compra (no es capital
  propio). Al venderla se elige quién cobra: si cobra la agencia, se genera la
  **liquidación al dueño** = venta − comisión − gastos a cargo del dueño (o el
  monto pactado); si cobra el dueño, se le cobra a él la comisión + esos gastos.
- **Gestoría cobrada** genera su cuenta a cobrar.
- **Pagos parciales**: botón *Pagar/Cobrar* en cada cuenta; puede ser parcial.
- **Egreso sin imputar**: si se cargó una salida de caja como gasto sin decir de
  qué, aparece como pendiente de imputar (*Cajas → Imputar*).
- **Saldado antes del sistema** (Admin): marca algo como pagado sin mover caja,
  para lo que ya estaba pago al empezar (la importación de stock histórico lo
  hace sola).
- **Deshacer una venta** (Admin, con motivo): sólo si no hay cobros de esa venta
  (se revierten antes). Las señas quedan.
- Una unidad **vendida** sólo la corrige un Admin y pide motivo; un Gerente sólo
  puede marcarla entregada. Una unidad con plata movida no se borra: se da de baja.

**Cómo se calcula:**

- **Capital invertido** = valor de compra de las unidades propias en stock. Se
  muestra también "con gastos". Las consignaciones se muestran aparte (precio de
  lista) y **no son capital propio**.
- **Margen stock propio** = precio de venta − valor de compra − gastos directos
  de la unidad. El % es **sobre el costo** (compra + gastos). Promedio ponderado.
- **Margen consignación** = comisión − gastos que absorbió la agencia, % sobre
  la comisión.
- **Margen gestoría** = cobrado al cliente − gastos de categoría *Gestoría*.
- En stock se muestra el **margen estimado** al precio de lista.

**Monedas:** pesos y dólares nunca se suman. Cada pago va en la moneda de lo que
paga. Para pasar de una a otra está el **cambio de moneda** (con su cotización).
El cashflow tiene una **vista equivalente** que usa la cotización registrada al
cierre de cada mes (*Configuración → Cotizaciones*) sin tocar los importes.

**Cashflow:** saldo inicial, ingresos y egresos por categoría, neto y saldo
final, por caja o consolidado. Las transferencias entre cajas no son ingreso ni
egreso. Una permuta no es plata. Debajo, la **proyección**: cobros y pagos
pendientes en el mes en que vencen (lo vencido, en el mes actual) y el saldo
proyectado, separados de lo ya cobrado/pagado. Cada número lleva al detalle.

**Consultas de usados:** siguen entrando por Inbox y pipeline. En la ficha del
lead, *Consultas → Desde el stock* asocia la unidad concreta (también la puede
vincular un vendedor; ve sólo datos públicos, sin costos). La unidad muestra sus
consultas en la pestaña *Consultas*.

**Importar stock desde Excel:** *Finanzas → Stock → Importar Excel*. Columnas
por nombre (marca, modelo, dominio, VIN, motor, código, ubicación, combustible,
valor de compra, comprado a, precio de lista, origen, comisión, fecha y precio
de venta, reparaciones…). Sólo marca y modelo son obligatorios. Con la opción
**"Es el stock que ya tenía la agencia"** (prendida por defecto) las compras,
reparaciones y ventas quedan saldadas antes del sistema: no aparecen como
deudas ni mueven cajas.

Código: `src/lib/finance/` (cálculos en `calc.ts`, datos en `data.ts`, resumen
en `overview.ts`, importación en `import.ts`), pantallas en
`src/app/(app)/admin/finanzas/`, acciones en `actions.ts`, `money-actions.ts` y
`ficha-actions.ts`. Migraciones `20261126120000_finanzas_stock_gastos.sql` y
`20261130*_usados_*.sql` (operaciones atómicas en funciones `fin_register_sale`,
`fin_register_deposit`, `fin_unregister_sale`, `fin_reverse_movement`,
`fin_transfer`, `fin_create_loan`). Tests: `pnpm test:finance` (cálculos) y
`scripts/test-finance-db.sh` (triggers, RLS y operaciones en la base; todo se
deshace).
