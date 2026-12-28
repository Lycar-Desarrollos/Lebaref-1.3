"use client";

import { driver, type DriveStep, type Driver } from "driver.js";
import "driver.js/dist/driver.css";

const TOUR_STORAGE_PREFIX = "lebaref_tour_solicitudes_compra_v1";

export function obtenerClaveTour(uid?: string): string {
  return uid ? `${TOUR_STORAGE_PREFIX}_${uid}` : TOUR_STORAGE_PREFIX;
}

export function haVistoTourSolicitudes(uid?: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(obtenerClaveTour(uid)) === "true";
  } catch {
    return false;
  }
}

export function marcarTourSolicitudesVisto(uid?: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(obtenerClaveTour(uid), "true");
    localStorage.setItem(TOUR_STORAGE_PREFIX, "true");
  } catch {}
}

export function reiniciarEstadoTourSolicitudes(uid?: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(obtenerClaveTour(uid));
    localStorage.removeItem(TOUR_STORAGE_PREFIX);
    // Limpiar cualquier llave de tour guardada para otros usuarios en este navegador
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(TOUR_STORAGE_PREFIX)) {
        localStorage.removeItem(k);
      }
    });
  } catch {}
}

export interface OpcionesTourSolicitudes {
  uid?: string;
  esEncargado: boolean;
  tieneAprobaciones: boolean;
  bloqueadoFinDeSemana?: boolean;
  cambiarVista: (vista: "bandejas" | "nueva") => void;
  cambiarTab: (tab: string) => void;
}

export function iniciarTourSolicitudesCompra(opts: OpcionesTourSolicitudes): Driver {
  const { uid, esEncargado, tieneAprobaciones, bloqueadoFinDeSemana = false, cambiarVista, cambiarTab } = opts;

  // Asegurar que iniciamos en la vista principal de bandejas -> Mis Solicitudes
  cambiarVista("bandejas");
  cambiarTab("mias");

  let driverObj: Driver | null = null;

  const avanzarConTransicion = (accionPrevia: () => void) => {
    accionPrevia();
    setTimeout(() => {
      driverObj?.moveNext();
    }, 180);
  };

  const retrocederConTransicion = (accionPrevia: () => void) => {
    accionPrevia();
    setTimeout(() => {
      driverObj?.movePrevious();
    }, 180);
  };

  const pasos: DriveStep[] = [
    {
      element: "#tour-solicitudes-header",
      popover: {
        title: "1. Bienvenido al Portal de Solicitudes de Compra",
        description:
          "Aquí nace y se gestiona todo el flujo de solicitud de materiales e insumos de LEBAREF. Cada usuario ve únicamente las secciones que le corresponden según su rol en Control de Usuarios.",
        side: "bottom",
        align: "start",
      },
    },
  ];

  if (typeof document !== "undefined" && document.querySelector("#tour-sidebar-compras")) {
    pasos.push({
      element: "#tour-sidebar-compras",
      popover: {
        title: "2. Menú Lateral de Compras por Permisos",
        description:
          "• Solicitante (Ingeniero / Gerente de Obra): Solo ve «Solicitar Compra».\n• Jefe de Área / Directivos: Ven «Por Aprobar / Autorizar».\n• Gerente de Compras / Admin: Ven «Bandeja de Compras» (el embudo completo). Los «Catálogos y Matriz» viven unificados dentro de Almacenes -> Inventario / Refacciones.",
        side: "right",
        align: "start",
      },
    });
  }

  if (!bloqueadoFinDeSemana) {
    pasos.push(
      {
        element: "#tour-btn-nueva-solicitud",
        popover: {
          title: "3. ¿De dónde parte? Crear Nueva Solicitud",
          description:
            "Con este botón cualquier ingeniero o Gerente de Obra levanta una solicitud de Compra o Cotización (disponible de lunes a viernes). Vamos a abrir el formulario automáticamente para mostrarte cómo funciona.",
          side: "bottom",
          align: "end",
          onNextClick: () => {
            avanzarConTransicion(() => {
              cambiarVista("nueva");
            });
          },
        },
      },
      {
        element: "#tour-form-datos-generales",
        popover: {
          title: "4. Datos de Obra, Proyecto y Entrega",
          description:
            "El solicitante elige si es Compra o Solo Cotización, el Área, el Proyecto u Obra (incluyendo sus Cotizaciones Aceptadas o captura manual), quién recibe el material, la fecha requerida y el lugar de entrega (Almacén, Obra o Foráneo). La prioridad urgente la filtra Compras.",
          side: "bottom",
          align: "start",
          onPrevClick: () => {
            retrocederConTransicion(() => {
              cambiarVista("bandejas");
              cambiarTab("mias");
            });
          },
        },
      },
      {
        element: "#tour-form-partidas-catalogo",
        popover: {
          title: "5. Buscador de Catálogo y 17 Familias de Ingeniería",
          description:
            "El ingeniero puede buscar el material en el catálogo inteligente (ej. Tubo de cobre, R-410A, Cable THW) o elegir una Familia para que el formulario pida automáticamente sus datos técnicos (calibre, diámetro, gas, talla) y asignarle un folio único WEB-AAAA-NNNNN.",
          side: "top",
          align: "start",
          onNextClick: () => {
            avanzarConTransicion(() => {
              cambiarVista("bandejas");
              cambiarTab("mias");
            });
          },
        },
      }
    );
  }

  pasos.push({
    element: "#tour-tabla-mis-solicitudes",
    popover: {
      title: bloqueadoFinDeSemana
        ? "3. Mis Solicitudes (Privacidad por Ingeniero)"
        : "6. Mis Solicitudes (Privacidad por Ingeniero)",
      description:
        "Cada solicitante ve aquí únicamente las solicitudes que él mismo ha creado, su estatus en tiempo real (Por aprobar -> Aprobada -> En cotización -> Compra autorizada -> OC generada -> Listo en Almacén -> Entregada) y puede descargar su PDF oficial con código QR.",
      side: "top",
      align: "start",
      ...(!bloqueadoFinDeSemana
        ? {
            onPrevClick: () => {
              retrocederConTransicion(() => {
                cambiarVista("nueva");
              });
            },
          }
        : {}),
      ...(tieneAprobaciones
        ? {
            onNextClick: () => {
              avanzarConTransicion(() => {
                cambiarVista("bandejas");
                cambiarTab("aprobaciones");
              });
            },
          }
        : {}),
    },
  });

  if (tieneAprobaciones) {
    pasos.push({
      element: "#tour-seccion-aprobaciones",
      popover: {
        title: "7. Bandeja «Por Aprobar / Autorizar»",
        description:
          "• Etapa 1 (Necesidad técnica): El Jefe de Área o Gerente de Compras valida que el material sí se requiera y la aprueba o devuelve.\n• Etapa 2 (Gasto): Cuando una cotización rebasa el umbral de Compras, aparece aquí para que el Director Operativo o Dirección General autorice el gasto.",
        side: "top",
        align: "start",
        onPrevClick: () => {
          retrocederConTransicion(() => {
            cambiarVista("bandejas");
            cambiarTab("mias");
          });
        },
        ...(esEncargado
          ? {
              onNextClick: () => {
                avanzarConTransicion(() => {
                  cambiarVista("bandejas");
                  cambiarTab("todas");
                });
              },
            }
          : {}),
      },
    });
  }

  if (esEncargado) {
    pasos.push(
      {
        element: "#tour-embudo-tarjetas",
        popover: {
          title: "8. Embudo Central del Gerente de Compras (6 Etapas)",
          description:
            "Aquí caen TODAS las solicitudes de la empresa clasificadas en 6 etapas:\n1. Recibidas / Por Aprobar\n2. Aprobadas / Exportar\n3. En Cotización\n4. Por Autorizar Gasto\n5. Autorizadas / En OC\n6. Entregadas / Cerradas.\nHaz clic en cualquier tarjeta para filtrar el embudo al instante.",
          side: "bottom",
          align: "start",
          onPrevClick: () => {
            retrocederConTransicion(() => {
              cambiarVista("bandejas");
              cambiarTab(tieneAprobaciones ? "aprobaciones" : "mias");
            });
          },
        },
      },
      {
        element: "#tour-acciones-csv-lote",
        popover: {
          title: "9. Conexión con Sistema Local (Exportar e Importar CSV / PDF)",
          description:
            "El Gerente de Compras selecciona las solicitudes aprobadas y descarga en un solo clic el archivo CSV de 25 columnas + el PDF multipágina con QR para su sistema local. También puede subir el archivo de «Importar Retorno CSV» para actualizar estatus masivamente.",
          side: "bottom",
          align: "end",
        },
      },
      {
        element: "#tour-tabla-bandeja-compras",
        popover: {
          title: "10. Revisión, Evaluación de Almacén, Cotización y OC",
          description:
            "Al pulsar «Revisar» en cualquier solicitud del embudo, el Gerente de Compras puede: evaluar el stock en almacén, asignar el código local PRD, autorizar directamente (Monto Libre) o registrar Proveedor y Monto ganador, y actualizar el avance hasta «Listo en Almacén» (con aviso por WhatsApp) y «Entregada».",
          side: "top",
          align: "start",
        },
      }
    );
  }

  pasos.push({
    element: "#tour-acciones-guia",
    popover: {
      title: "Resumen Ejecutivo en PDF y Reinicio del Recorrido",
      description:
        "En cualquier momento puedes pulsar «Resumen y Flujo (PDF)» para ver o descargar el diagrama ejecutivo y de ingeniería, o pulsar «Recorrido Guiado» para volver a iniciar o reiniciar este tutorial paso a paso.",
      side: "bottom",
      align: "end",
    },
  });

  driverObj = driver({
    showProgress: true,
    animate: true,
    allowClose: true,
    overlayOpacity: 0.55,
    stagePadding: 8,
    stageRadius: 10,
    popoverClass: "lebaref-driver-popover",
    progressText: "Paso {{current}} de {{total}}",
    nextBtnText: "Siguiente →",
    prevBtnText: "← Anterior",
    doneBtnText: "¡Entendido!",
    onDestroyed: () => {
      marcarTourSolicitudesVisto(uid);
    },
    steps: pasos,
  });

  driverObj.drive();
  return driverObj;
}
