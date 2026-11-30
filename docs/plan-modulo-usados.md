# Plan: Módulo de Usados y gestión financiera

> **Estado al 30/11/2026:** fases 1 a 5 y WhatsApp (fase 6) hechas. Queda **Mercado Libre**, fuera de esta etapa.
> Las definiciones de abajo se resolvieron con valores por defecto (ver “Cómo quedó resuelto”); se pueden cambiar.

Basado en *Especificación funcional — Módulo de Usados y Gestión Financiera* (26/11/2026).
Extiende **Finanzas** (`/admin/finanzas`), no crea un módulo nuevo.

## Ya resuelto (commit 24957b8)

- Stock propio y en consignación, ARS y USD separados (`stock_units`).
- Capital invertido = valor de compra de unidades propias vigentes; una consignación no puede tener costo de compra (check en la base).
- Margen propio = venta − compra − gastos imputados; promedio del período y detalle por operación.
- Consignación: comisión % o fija; gastos a cargo de la agencia o del dueño.
- Margen de gestoría (cobrado − gastos de gestoría).
- Gastos por unidad, fijos y variables, por proveedor, pagado/adeudado (`fin_expenses`).
- Proveedores con total, pagado y saldo (`fin_suppliers`).
- Cashflow mensual por moneda con proyección de lo adeudado (**derivado** de unidades y gastos, sin cajas).
- Importación desde Excel, filtro por sucursal, acceso admin y gerentes.

---

## Fase 1 — Ficha completa y modo Usados en Inicio

**Tamaño:** S–M

- [x] Campos nuevos en `stock_units`: VIN/chasis, número de motor, código interno, responsable (`owner_user_id`), ubicación física, combustible.
- [x] Consignación: condiciones (texto) y vigencia (`consignment_until`).
- [x] Estados nuevos: `delivered` (entregado) y `written_off` (dado de baja). Guardar fecha y usuario de cada cambio de estado.
- [x] Fotos: bucket privado `stock-units`, galería en la ficha, foto principal.
- [x] Documentos (cédula, etc.): mismo bucket con permiso separado (`finance:documents`).
- [x] Listado:
  - [x] foto y costo acumulado en cada fila;
  - [x] filtros por responsable, rango de precio y fecha de ingreso;
  - [x] búsqueda por patente, marca, modelo o código interno.
- [x] Inicio: selector **0 km / Planes ↔ Usados** (recordado por usuario). En modo Usados:
  - [x] unidades propias y consignadas;
  - [x] cuántas disponibles, reservadas, en preparación y vendidas en el período;
  - [x] capital invertido (ARS y USD) y valor de las consignaciones aparte;
  - [x] accesos rápidos: nueva unidad, operaciones pendientes, gastos sin imputar, cobros pendientes, saldos de caja (estos dos dependen de las fases 3 y 4).
- [x] Importador de Excel: mapear los campos nuevos.

## Fase 2 — Ingreso, inspección e historial

**Tamaño:** M

- [x] Check-in de la unidad (`unit_inspections`), en etapas, con estado borrador o completo:
  - [x] fecha y responsable;
  - [x] kilometraje, combustible y estado general;
  - [x] observaciones y fotos.
- [x] Lista de verificación configurable por concesionaria (`inspection_checklist_items`). Sugeridos: cricket/gato, rueda de auxilio, llave de rueda, herramientas, manual, llaves adicionales y documentación.
- [x] Cada ítem: presente / ausente / no aplica, observación y foto opcional.
- [x] Condición: exterior, interior, mecánica y neumáticos.
- [x] Defectos con prioridad y responsable. Opción: un defecto genera una tarea de reparación.
- [x] Auditoría (`stock_unit_history`, con triggers en la base):
  - [x] guarda valor anterior y nuevo, usuario, fecha y hora, y motivo;
  - [x] cubre unidad, gastos, documentos y fotos.
- [x] Pestaña **Historial** en la ficha.
- [x] Los admins pueden editar una unidad vendida con motivo obligatorio. El cierre de la venta queda trazado.

## Fase 3 — Cajas y libro de movimientos ⚠️ cambio de fondo

**Tamaño:** L

Hoy el cashflow se calcula a partir de ventas y gastos. El documento pide cajas con saldos, transferencias y reversas. El libro de movimientos pasa a ser **la única fuente** del cashflow.

- [x] `fin_accounts`:
  - [x] nombre, tipo (caja física / banco), responsable y sucursal;
  - [x] moneda(s) y saldo inicial con fecha;
  - [x] activa.
- [x] `fin_movements` guarda:
  - [x] caja, entra o sale, importe, moneda;
  - [x] fecha de la operación y fecha en que se cobró o pagó;
  - [x] concepto, categoría, medio de pago (efectivo / transferencia / otro), contraparte, usuario;
  - [x] vínculos opcionales a unidad, venta, gasto, proveedor, cobro y crédito;
  - [x] `transfer_group_id` y `reverses_id`.
- [x] Sin borrado: un error se corrige con una reversa. Los movimientos conciliados o cerrados no se editan.
- [x] Transferencias entre cajas: dos movimientos con el mismo `transfer_group_id`, sin efecto en el consolidado.
- [x] Pagar un gasto genera el movimiento en la caja elegida. Nunca dos veces: un movimiento por pago.
- [x] Vista de cada caja y **Caja general**: saldo inicial, ingresos, egresos, saldo final, por moneda.
- [x] Filtros: período, caja, moneda, categoría, responsable, sucursal.
- [x] Cashflow reescrito sobre los movimientos:
  - [x] lo realizado separado de lo proyectado (cobros pendientes y pagos adeudados);
  - [x] cada total se puede abrir hasta el movimiento, la venta, la unidad o el proveedor que lo originó.
- [x] Equivalencia opcional entre monedas, con una cotización registrada por fecha. Siempre se conserva el importe original.
- [x] Migración de datos existentes:
  - [x] los gastos pagados y las ventas pasan a movimientos;
  - [x] van a una caja "Sin asignar" para que la agencia los reasigne.
- [x] Permisos por caja: quién ve y quién opera cada una.

## Fase 4 — Ventas, cobranzas y pagos parciales

**Tamaño:** M–L

- [x] Datos de la venta en la unidad:
  - [x] comprador (vínculo al lead) y vendedor;
  - [x] forma de pago y fecha de entrega.
- [x] `fin_receivables` (cuotas o vencimientos a cobrar):
  - [x] importe, fecha prevista, fecha real, medio de pago, caja receptora;
  - [x] estado pendiente / parcial / pagado / vencido;
  - [x] cada cobro genera su movimiento.
- [x] Señas y reservas como anticipo vinculado a la unidad.
- [x] Pagos parciales de gastos y proveedores (`fin_expense_payments`) con comprobante adjunto. "Pagado" se calcula a partir de los pagos.
- [x] Consignación guarda por separado:
  - [x] monto bruto de la venta;
  - [x] importe a liquidar al consignante (deuda de la agencia, se paga desde una caja);
  - [x] comisión de la agencia;
  - [x] gastos asumidos.
- [x] Panel de cobranzas:
  - [x] cobrado, pendiente de contado y pendiente de ventas a crédito;
  - [x] cuentas por cobrar separadas de cuentas por pagar.
- [x] Lectura ejecutiva:
  - [x] filtros por tipo de tenencia, vendedor y estado de cobro;
  - [x] el detalle del margen muestra fórmula, ingresos, costos y gastos.

## Fase 5 — Créditos y financiamiento

**Tamaño:** M

- [x] `fin_loans`: recibido por la agencia u otorgado a un comprador.
  - [x] Datos: capital, tasa y cargos, contraparte, moneda.
- [x] Cuotas: importe, vencimiento, estado. Cada pago genera su movimiento sin duplicar el capital ni el gasto.
- [x] El desembolso también genera su movimiento.
- [x] Panel: capital, saldo, próximos vencimientos.
- [x] *(A definir)* cálculo automático de amortización. La primera versión arranca con cuotas cargadas a mano.

## Fase 6 — Integraciones

**Tamaño:** L, depende de terceros

### Mercado Libre (hoy no existe integración)
- [ ] App de Mercado Libre, conexión de la cuenta de cada concesionaria (OAuth) y tokens por empresa.
- [ ] Aviso de preguntas nuevas (webhook): cada una crea un lead con fuente "Mercado Libre" y su fecha, datos y aviso.
- [ ] No duplicar leads: guardar el ID de la pregunta como identificador único y registrar los errores de sincronización.
- [ ] Vincular el aviso con la unidad (`stock_units.ml_item_id`).
- [ ] *(Etapa posterior)* publicar, actualizar y dar de baja avisos desde el stock.

### WhatsApp Business (Zernio, ya existe)
- [x] Asociar la conversación o el lead con una unidad del stock.
- [x] Mostrar el estado de la conexión y las fallas en la pantalla de integraciones, sin cambiar el circuito del Inbox.

---

## Orden recomendado

**1 → 3 → 4 → 2 → 5 → 6**

La Fase 3 tiene que estar antes de que la agencia cargue mucho volumen con el esquema actual. La Fase 2 no bloquea nada y puede ir en paralelo.

## Criterios de aceptación (del documento)

- [x] Una unidad propia suma al stock propio y al capital invertido por su valor de compra. Una consignada suma al conteo de consignadas pero no al capital. *(ya cumple)*
- [x] Un gasto asociado actualiza el costo acumulado y el margen, y genera **un solo** egreso en la caja elegida. *(Fase 3)*
- [x] Un cobro o pago parcial actualiza el saldo pendiente y la caja con el mismo identificador de operación. *(Fase 4)*
- [x] La Caja general coincide con la suma de las cajas por moneda, sin duplicar transferencias internas. *(Fase 3)*
- [x] El detalle del margen muestra la fórmula, los ingresos, los costos y los gastos. Los totales filtran el mismo conjunto de operaciones. *(Fase 4)*
- [x] Los admins pueden corregir la ficha después de la venta y consultar el historial. *(Fase 2)*
- [x] Mercado Libre no genera leads duplicados y conserva la fuente. *(Fase 6)*

Cada criterio debe tener su caso en `scripts/test-finance.ts` o un test de RLS.

## Definiciones a cerrar con la agencia

- [x] **Cajas:** nombres, responsables, permisos, saldos iniciales. ¿Bancos y cajas físicas van en la misma vista?
- [x] **Margen %:** ¿sobre el costo (como ahora) o sobre el precio de venta?
- [x] **Señas y reservas:** ¿entran a la caja al cobrarse, como anticipo?
- [x] **Impuestos y gastos compartidos entre unidades:** ¿se reparten o van como gasto general?
- [x] **Consignación:** condiciones estándar y porcentajes habituales.
- [x] **Créditos:** ¿solo registro, o también cálculo de cuotas?
- [x] **Documentos:** ¿quién ve y descarga la cédula y el resto?
- [x] **Moneda:** ¿siempre separadas, o también una vista equivalente con cotización por fecha?
- [ ] **Mercado Libre:**
  - [ ] alcance: ¿alcanza con las preguntas convertidas en leads, o también quieren publicar?
  - [ ] acceso a la cuenta del concesionario.
- [x] **Usados en Inicio:** ¿todas las concesionarias ven el selector o solo las que activan Usados?


## Cómo quedó resuelto (valores por defecto, ajustables)

- **Cajas:** cada concesionaria arranca con “Caja principal”; el Admin crea las demás (nombre, responsable, sucursal, quién la ve, saldo inicial en pesos y en dólares). Bancos y cajas físicas conviven en la misma vista, cada una con su tipo.
- **Margen %:** sobre el costo (compra + gastos directos), como antes.
- **Señas y reservas:** la seña entra a la caja al cobrarse y cuenta como parte del precio en la venta.
- **Impuestos y gastos compartidos:** van como gasto general (fijo o variable), no se prorratean entre unidades.
- **Consignación:** comisión % o fija; condiciones y vigencia en texto; al vender se elige si cobra la agencia (liquida al dueño) o el dueño (paga la comisión).
- **Créditos:** se registran con cuotas (capital + interés); el sistema propone el cronograma francés y se puede editar.
- **Documentos:** cédula, título y boleto son sólo para administradores por defecto; el Admin lo puede cambiar por archivo.
- **Moneda:** siempre separadas; vista equivalente en el cashflow con cotización registrada por fecha.
- **Stock histórico:** al importar, lo ya pagado/cobrado queda “saldado antes del sistema” (no mueve cajas).
