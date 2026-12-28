# Portal de Solicitudes de Material · LEBAREF — Paquete al 29 oct 2026

Incluye las Fases 1 y 2 (commit 13b0657).

## Contenido

| Archivo | Qué es |
| --- | --- |
| `Contrato_v1_Portal_Solicitudes.pdf` | Especificación: alcance, roles, modelo de datos, estatus, CSV v1, proceso de aprobación y fases. Es lo que revisan el gerente de Compras y Dirección. |
| `lebaref-solicitudes-codigo.zip` | Código completo del portal (Next.js) y de las Cloud Functions, sin contraseñas ni dependencias instaladas. |
| `lebaref-solicitudes-historial.bundle` | El mismo código con su historial de git. Se recupera con `git clone lebaref-solicitudes-historial.bundle lebaref-solicitudes`. |
| `Muestra_solicitudes.csv` / `.pdf` | Ejemplo de lo que exporta Compras: el CSV del contrato v1 (UTF-8 con BOM, 25 columnas) y el PDF imprimible. Datos ficticios. |

## Qué hace el portal

**Fase 1: solicitud y Compras**
- Acceso por invitación con roles.
- Formulario con buscador de catálogo. Cada familia de material pide sus datos (calibre, diámetro, etc.).
- Folio `WEB-AAAA-NNNNN` asignado por el servidor.
- Bandeja de Compras: normaliza las partidas con el código PRD y exporta en lote un CSV y un PDF.

**Fase 2: aprobaciones y avisos**
- El jefe de área aprueba la necesidad.
- Compras registra la cotización ganadora y una matriz de montos decide quién autoriza: Compras, Director Operativo o Dirección General.
- Sin autorización no se puede registrar la orden de compra.
- Cuentas por Pagar recibe un aviso cuando se autoriza una compra.
- Correo en cada paso a quien le toca actuar.
- Recordatorios en horario de Mérida y aviso al superior si nadie responde.
- Alerta cuando la fecha requerida está cerca.
- Resumen diario de pendientes y reporte semanal a Dirección.
- La pantalla de aprobaciones está pensada para usarse en el celular.

## Probarlo en una computadora (datos ficticios)

Requiere Node 22 o superior y Java 21 o superior.

```bash
unzip lebaref-solicitudes-codigo.zip && cd lebaref-solicitudes
cp .env.example .env.local
npm install && npm --prefix functions install
npm run emu        # terminal 1: emuladores de Firebase
npm run seed       # terminal 2: usuarios de prueba, catálogo y matriz
npm run dev        # terminal 3: http://localhost:3450
```

Los usuarios de prueba de cada rol y su contraseña están en `scripts/semilla.mjs`.

## Pendiente para producción

1. Crear un proyecto Firebase de la empresa en plan Blaze. Las Cloud Functions lo exigen; con este volumen el costo esperado es $0.
2. Configurar una cuenta de correo dedicada, por ejemplo notificaciones@dominio, en Google Workspace o Microsoft 365.
3. Que Dirección defina los montos de la matriz de autorización.
4. Cargar las familias y los artículos reales del catálogo del gerente.
5. Que el gerente adapte su importador al CSV v1.
6. Fase siguiente: importar el CSV de retorno de estatus del sistema local.

Los pasos detallados están en el `README.md` del código.
