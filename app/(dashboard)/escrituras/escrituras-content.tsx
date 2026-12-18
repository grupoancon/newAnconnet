"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  Clock,
  FileSignature,
  FileSpreadsheet,
  GripVertical,
  Plus,
  PackageCheck,
  ScrollText,
  Settings2,
  TriangleAlert,
} from "lucide-react"

import { useCan } from "@/components/shared/can"
import { DashboardTopbar } from "@/components/shared/dashboard-topbar"
import { EmptyState } from "@/components/shared/empty-state"
import { FilterBar, FilterSearchInput } from "@/components/shared/filter-bar"
import { KpiCard } from "@/components/shared/kpi-card"
import { PageHeader } from "@/components/shared/page-header"
import { PillTabs } from "@/components/shared/pill-tabs"
import { Spinner } from "@/components/shared/spinner"
import { useToast } from "@/components/shared/toast-provider"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import {
  EscriturasApiError,
  listarEscrituras,
  reordenarEscrituras,
  type EscrituraDetalle,
  type EscrituraListado,
  type Tramita,
} from "@/lib/api/escrituras-api"
import { descargarEscriturasExcel } from "@/lib/escrituras-reporte"
import { cn } from "@/lib/utils"

import { EscrituraDetallePanel } from "./escritura-detalle"
import { EtapaBadge, PuntosPasos, dinero } from "./escrituras-comun"
import { JuegoOculto } from "./juego-oculto"
import { NuevaEscrituraSheet } from "./nueva-escritura-sheet"

type Filtro = "todas" | "tramite" | "firmadas" | "entregada" | "atrasadas"

// División principal de la pantalla: quién hace la escritura. Son dos formas de
// trabajo distintas (las del cliente no llevan liquidación ni días estimados).
type Vista = Tramita | "todas"

const VISTAS: { id: Vista; label: string; ayuda: string }[] = [
  {
    id: "empresa",
    label: "Las hacemos nosotros",
    ayuda: "Con liquidación de gastos y días estimados por paso",
  },
  {
    id: "cliente",
    label: "Las hace el cliente",
    ayuda: "Solo seguimiento de pasos: sin liquidación ni días estimados",
  },
  { id: "todas", label: "Todas", ayuda: "Las dos juntas" },
]

const CLAVE_VISTA = "escrituras:vista"

function vistaGuardada(): Vista {
  try {
    const v = window.localStorage.getItem(CLAVE_VISTA)
    return v === "cliente" || v === "todas" ? v : "empresa"
  } catch {
    return "empresa"
  }
}

const FILTROS: { id: Filtro; label: string; cumple: (e: EscrituraListado) => boolean }[] =
  [
    { id: "todas", label: "Todas", cumple: () => true },
    { id: "tramite", label: "En trámite", cumple: (e) => e.etapa === "tramite" },
    {
      id: "firmadas",
      label: "Firmadas / inscritas",
      cumple: (e) => e.etapa === "firmada" || e.etapa === "inscrita",
    },
    { id: "entregada", label: "Entregadas", cumple: (e) => e.etapa === "entregada" },
    { id: "atrasadas", label: "Atrasadas", cumple: (e) => e.atraso !== null },
  ]

const COLUMNAS = "md:grid-cols-[104px_minmax(0,1.3fr)_minmax(0,1.2fr)_120px_110px_104px]"

const esEntregada = (e: EscrituraListado) => e.etapa === "entregada"

// Orden de la lista: arriba las que siguen en curso, en el orden manual (las que no
// tienen orden manual, p. ej. recién creadas, van primero, las más nuevas arriba);
// al final las entregadas, la entregada más reciente primero (ultimaFecha es la
// fecha de entrega cuando todos los pasos están completos).
function ordenarLista(lista: EscrituraListado[]): EscrituraListado[] {
  return [...lista].sort((a, b) => {
    if (esEntregada(a) !== esEntregada(b)) return esEntregada(a) ? 1 : -1
    if (esEntregada(a)) {
      const fa = a.ultimaFecha ?? ""
      const fb = b.ultimaFecha ?? ""
      return fa === fb ? b.id - a.id : fb.localeCompare(fa)
    }
    const oa = a.ordenManual ?? null
    const ob = b.ordenManual ?? null
    if (oa === null && ob === null) return 0
    if (oa === null) return -1
    if (ob === null) return 1
    return oa - ob || b.id - a.id
  })
}

function aFila(detalle: EscrituraDetalle): EscrituraListado {
  return {
    id: detalle.id,
    processId: detalle.processId,
    tramita: detalle.tramita,
    lote: detalle.lote,
    cliente: detalle.cliente,
    identificacion: detalle.identificacion,
    proyectoId: detalle.proyectoId,
    proyecto: detalle.proyecto,
    valor: detalle.valor,
    numeroPagos: detalle.numeroPagos,
    numeroNotaria: detalle.numeroNotaria,
    fechaArchivoMuerto: detalle.fechaArchivoMuerto,
    etapa: detalle.etapa,
    pasosTotal: detalle.pasosTotal,
    pasosCompletos: detalle.pasosCompletos,
    gastos: detalle.gastos,
    dias: detalle.dias,
    atraso: detalle.atraso,
    ultimaFecha: detalle.ultimaFecha,
    creadoEn: detalle.creadoEn,
    ordenManual: detalle.ordenManual,
    pasos: detalle.pasos,
  }
}

export function EscriturasContent() {
  const puedeEditar = useCan("escrituras:editar")
  const puedeConfigurar = useCan("escrituras:configurar")
  const toast = useToast()
  const [items, setItems] = useState<EscrituraListado[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<Filtro>("todas")
  const [busqueda, setBusqueda] = useState("")
  // Ids de las escrituras en curso a la vista, en el orden provisional del arrastre.
  const [ordenArrastre, setOrdenArrastre] = useState<number[] | null>(null)
  const [arrastrando, setArrastrando] = useState<number | null>(null)
  // Pestaña principal: quién hace la escritura (se recuerda en este navegador).
  const [vista, setVistaEstado] = useState<Vista>("empresa")
  useEffect(() => setVistaEstado(vistaGuardada()), [])
  function setVista(v: Vista) {
    setVistaEstado(v)
    // "Atrasadas" no existe para las que hace el cliente.
    if (v === "cliente" && filtro === "atrasadas") setFiltro("todas")
    try {
      window.localStorage.setItem(CLAVE_VISTA, v)
    } catch {
      // sin almacenamiento: solo no se recuerda
    }
  }
  const [seleccionada, setSeleccionada] = useState<number | null>(null)
  const [nuevaAbierta, setNuevaAbierta] = useState(false)
  useEffect(() => {
    listarEscrituras()
      .then(setItems)
      .catch((err) => {
        setItems([])
        setError(
          err instanceof EscriturasApiError
            ? err.message
            : "No se pudo conectar con el servidor"
        )
      })
  }, [])

  // El detalle devuelve la escritura actualizada: se refleja en la fila sin recargar.
  function actualizarFila(detalle: EscrituraDetalle) {
    const fila = aFila(detalle)
    setItems((lista) =>
      !lista
        ? lista
        : lista.some((e) => e.id === fila.id)
          ? lista.map((e) => (e.id === fila.id ? fila : e))
          : [fila, ...lista]
    )
  }

  // Escrituras de la pestaña elegida: base de los indicadores y los filtros.
  const enVista = useMemo(
    () => (items ?? []).filter((e) => vista === "todas" || e.tramita === vista),
    [items, vista]
  )
  const filtros = useMemo(
    () => FILTROS.filter((f) => vista !== "cliente" || f.id !== "atrasadas"),
    [vista]
  )

  const buscadas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return enVista.filter(
      (e) =>
        !q ||
        e.lote.toLowerCase().includes(q) ||
        e.cliente.toLowerCase().includes(q) ||
        (e.identificacion ?? "").includes(q) ||
        (e.proyecto ?? "").toLowerCase().includes(q)
    )
  }, [enVista, busqueda])

  const porVista = useMemo(() => {
    const lista = items ?? []
    return {
      todas: lista.length,
      empresa: lista.filter((e) => e.tramita === "empresa").length,
      cliente: lista.filter((e) => e.tramita === "cliente").length,
    }
  }, [items])

  const conteos = useMemo(() => {
    const c = {} as Record<Filtro, number>
    for (const f of filtros) c[f.id] = buscadas.filter(f.cumple).length
    return c
  }, [buscadas, filtros])

  // Lista a la vista con el orden guardado (sin el arrastre en curso).
  const ordenadas = useMemo(() => {
    const cumple = FILTROS.find((f) => f.id === filtro)!.cumple
    const lista = buscadas.filter(cumple)
    // Atrasadas: las que más se pasaron del plazo primero.
    const exceso = (e: EscrituraListado) =>
      e.atraso ? e.atraso.dias - e.atraso.estimados : 0
    if (filtro === "atrasadas")
      return [...lista].sort((a, b) => exceso(b) - exceso(a))
    return ordenarLista(lista)
  }, [buscadas, filtro])

  // Mientras se arrastra, las en curso se muestran en el orden provisional.
  const visibles = useMemo(() => {
    const ordenada = ordenadas
    if (!ordenArrastre) return ordenada
    const porId = new Map(ordenada.map((e) => [e.id, e]))
    return [
      ...ordenArrastre.map((id) => porId.get(id)!).filter(Boolean),
      ...ordenada.filter((e) => !ordenArrastre.includes(e.id)),
    ]
  }, [ordenadas, ordenArrastre])

  // Orden manual: solo con el filtro sin búsqueda y en pestañas que no reordenan
  // por su cuenta (Atrasadas va por atraso; Entregadas, por fecha de entrega).
  const puedeOrdenar =
    puedeEditar &&
    !busqueda.trim() &&
    (filtro === "todas" || filtro === "tramite" || filtro === "firmadas")
  // Base del arrastre y de la comparación al soltar: el orden guardado, no el provisional.
  const idsEnCurso = ordenadas.filter((e) => !esEntregada(e)).map((e) => e.id)

  function moverProvisional(origen: number, destino: number) {
    if (origen === destino) return
    setOrdenArrastre((actual) => {
      const lista = [...(actual ?? idsEnCurso)]
      const desde = lista.indexOf(origen)
      const hasta = lista.indexOf(destino)
      if (desde < 0 || hasta < 0) return actual
      lista.splice(desde, 1)
      lista.splice(hasta, 0, origen)
      return lista
    })
  }

  // Guarda el orden elegido para las escrituras en curso a la vista. Las que no se
  // ven (otra pestaña o filtro) conservan su lugar relativo en la lista completa.
  function guardarOrden(nuevoVisible: number[]) {
    setOrdenArrastre(null)
    if (!items || nuevoVisible.every((id, i) => id === idsEnCurso[i])) return
    const aVista = new Set(nuevoVisible)
    let k = 0
    const completo = ordenarLista(items)
      .filter((e) => !esEntregada(e))
      .map((e) => (aVista.has(e.id) ? nuevoVisible[k++]! : e.id))
    const posicion = new Map(completo.map((id, i) => [id, i + 1]))
    const anterior = items
    setItems(
      items.map((e) =>
        posicion.has(e.id) ? { ...e, ordenManual: posicion.get(e.id)! } : e
      )
    )
    reordenarEscrituras(completo).catch((err) => {
      setItems(anterior)
      toast({
        variant: "error",
        title: "No se pudo guardar el orden",
        description:
          err instanceof EscriturasApiError ? err.message : "Intenta de nuevo.",
      })
    })
  }

  // Teclado: flechas arriba/abajo sobre la manija mueven una posición.
  function moverUno(id: number, paso: -1 | 1) {
    const i = idsEnCurso.indexOf(id)
    const j = i + paso
    if (i < 0 || j < 0 || j >= idsEnCurso.length) return
    const lista = [...idsEnCurso]
    lista.splice(i, 1)
    lista.splice(j, 0, id)
    guardarOrden(lista)
  }

  const totales = useMemo(() => {
    const contar = (id: Filtro) =>
      enVista.filter(FILTROS.find((f) => f.id === id)!.cumple).length
    return {
      tramite: contar("tramite"),
      firmadas: contar("firmadas"),
      entregadas: contar("entregada"),
      atrasadas: contar("atrasadas"),
    }
  }, [enVista])

  function exportar() {
    const aplicados: string[] = [VISTAS.find((v) => v.id === vista)!.label]
    if (filtro !== "todas")
      aplicados.push(`Etapa: ${FILTROS.find((f) => f.id === filtro)!.label}`)
    if (busqueda.trim()) aplicados.push(`Búsqueda: "${busqueda.trim()}"`)
    descargarEscriturasExcel(visibles, aplicados)
  }

  const cargando = items === null

  return (
    <div className="flex h-full flex-col">
      <DashboardTopbar />
      <JuegoOculto />

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 lg:p-6.5">
        <nav
          aria-label="Quién hace la escritura"
          className="border-border mb-4 flex gap-1 overflow-x-auto border-b sm:mb-5"
          role="tablist"
        >
          {VISTAS.map((v) => {
            const activa = vista === v.id
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={activa}
                title={v.ayuda}
                onClick={() => setVista(v.id)}
                className={cn(
                  "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 pt-1 pb-2.5 text-[14px] font-semibold whitespace-nowrap transition-colors",
                  activa
                    ? "border-primary text-foreground"
                    : "text-muted-foreground hover:text-foreground border-transparent"
                )}
              >
                {v.label}
                <span
                  className={cn(
                    "rounded-full px-2 py-px text-[11px] font-bold",
                    activa
                      ? "bg-primary/10 text-primary"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {cargando ? "—" : porVista[v.id]}
                </span>
              </button>
            )
          })}
        </nav>
        <p className="text-muted-foreground -mt-2.5 mb-4 text-[12px] sm:-mt-3 sm:mb-5">
          {VISTAS.find((v) => v.id === vista)!.ayuda}
        </p>

        <div className="grid grid-cols-1 gap-3 pb-4 sm:grid-cols-3 sm:gap-3.5 sm:pb-5">
          <KpiFiltro
            activo={filtro === "tramite"}
            onClick={() => setFiltro(filtro === "tramite" ? "todas" : "tramite")}
          >
            <KpiCard
              label="En trámite"
              value={cargando ? "—" : totales.tramite}
              trendLabel="Sin firmar todavía"
              icon={
                <ScrollText
                  className="text-status-reservado-fg size-[17px]"
                  strokeWidth={1.8}
                />
              }
            />
          </KpiFiltro>
          <KpiFiltro
            activo={filtro === "firmadas"}
            onClick={() => setFiltro(filtro === "firmadas" ? "todas" : "firmadas")}
          >
            <KpiCard
              label="Firmadas / inscritas"
              value={cargando ? "—" : totales.firmadas}
              trendLabel="Pendientes de entrega"
              icon={
                <FileSignature
                  className="size-[17px] text-violet-600 dark:text-violet-300"
                  strokeWidth={1.8}
                />
              }
            />
          </KpiFiltro>
          {vista === "cliente" ? (
            <KpiFiltro
              activo={filtro === "entregada"}
              onClick={() => setFiltro(filtro === "entregada" ? "todas" : "entregada")}
            >
              <KpiCard
                label="Entregadas"
                value={cargando ? "—" : totales.entregadas}
                trendLabel="Trámite completo"
                icon={
                  <PackageCheck
                    className="text-status-disponible-fg size-[17px]"
                    strokeWidth={1.8}
                  />
                }
              />
            </KpiFiltro>
          ) : (
            <KpiFiltro
              activo={filtro === "atrasadas"}
              onClick={() => setFiltro(filtro === "atrasadas" ? "todas" : "atrasadas")}
            >
              <KpiCard
                label="Atrasadas"
                value={cargando ? "—" : totales.atrasadas}
                trendLabel="Pasaron los días estimados del paso"
                icon={
                  <TriangleAlert
                    className="text-status-reservado-fg size-[17px]"
                    strokeWidth={1.8}
                  />
                }
              />
            </KpiFiltro>
          )}
        </div>

        <div className="bg-card border-border overflow-hidden rounded-lg border shadow-sm">
          <PageHeader
            eyebrow="Administrativo · Escrituras"
            title="Control de escrituras"
            actions={
              <>
                {puedeConfigurar ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link href="/escrituras/configuracion">
                      <Settings2 className="size-3.5" strokeWidth={1.8} />
                      Configuración
                    </Link>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={exportar}
                  disabled={visibles.length === 0}
                >
                  <FileSpreadsheet className="size-3.5" strokeWidth={1.8} />
                  Exportar
                </Button>
                {puedeEditar ? (
                  <Button type="button" size="sm" onClick={() => setNuevaAbierta(true)}>
                    <Plus className="size-3.5" strokeWidth={2} />
                    Nueva escritura
                  </Button>
                ) : null}
              </>
            }
          />

          <FilterBar className="flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <PillTabs
              value={filtro}
              onChange={(id) => setFiltro(id as Filtro)}
              tabs={filtros.map((f) => ({
                id: f.id,
                label: `${f.label} (${conteos[f.id] ?? 0})`,
              }))}
            />
            <FilterSearchInput
              value={busqueda}
              onChange={setBusqueda}
              placeholder="Lote, cliente, cédula o proyecto…"
              className="w-full flex-none sm:ml-auto sm:w-64"
            />
          </FilterBar>

          {cargando ? (
            <div className="flex items-center justify-center py-16">
              <Spinner />
            </div>
          ) : error ? (
            <div className="p-4">
              <EmptyState title="No se pudo cargar" description={error} dashed />
            </div>
          ) : visibles.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={
                  items.length === 0
                    ? "Aún no hay escrituras"
                    : enVista.length === 0
                      ? vista === "cliente"
                        ? "Ninguna escritura la hace el cliente"
                        : "Ninguna escritura la hacemos nosotros"
                      : filtro === "atrasadas" && !busqueda
                        ? "Ninguna escritura atrasada"
                        : "Sin resultados"
                }
                description={
                  items.length === 0 || enVista.length === 0
                    ? puedeEditar
                      ? "Crea una con «Nueva escritura»."
                      : "Cuando se registre una escritura aparecerá aquí."
                    : filtro === "atrasadas" && !busqueda
                      ? "Todos los pasos en curso están dentro de los días estimados."
                      : "Ajusta el filtro o la búsqueda."
                }
                dashed
              />
            </div>
          ) : (
            <>
              <div
                className={cn(
                  "text-muted-foreground border-border hidden gap-3 border-b px-5 py-2.5 text-[10.5px] font-bold tracking-wider md:grid",
                  COLUMNAS
                )}
              >
                <span>LOTE</span>
                <span>CLIENTE</span>
                <span>PASO ACTUAL</span>
                <span>ETAPA</span>
                <span>DÍAS</span>
                <span className="text-right">GASTOS</span>
              </div>
              <ul>
                {visibles.map((e) => {
                  const movible = puedeOrdenar && !esEntregada(e)
                  return (
                    <FilaEscritura
                      key={e.id}
                      e={e}
                      mostrarQuien={vista === "todas"}
                      activa={e.id === seleccionada}
                      onAbrir={() => setSeleccionada(e.id)}
                      orden={
                        movible
                          ? {
                              arrastrando: arrastrando === e.id,
                              onDragStart: () => {
                                setArrastrando(e.id)
                                setOrdenArrastre(idsEnCurso)
                              },
                              onDragOver: () => {
                                if (arrastrando !== null) moverProvisional(arrastrando, e.id)
                              },
                              onDragEnd: () => {
                                setArrastrando(null)
                                if (ordenArrastre) guardarOrden(ordenArrastre)
                              },
                              onMoverUno: (paso) => moverUno(e.id, paso),
                            }
                          : null
                      }
                    />
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </div>

      <Sheet
        open={seleccionada !== null}
        onOpenChange={(abierto) => {
          if (!abierto) setSeleccionada(null)
        }}
      >
        <SheetContent className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          <SheetTitle className="sr-only">Detalle de la escritura</SheetTitle>
          {seleccionada !== null ? (
            <EscrituraDetallePanel
              key={seleccionada}
              id={seleccionada}
              puedeEditar={puedeEditar}
              onCambio={actualizarFila}
            />
          ) : null}
        </SheetContent>
      </Sheet>

      {puedeEditar ? (
        <NuevaEscrituraSheet
          abierto={nuevaAbierta}
          tramitaInicial={vista === "cliente" ? "cliente" : "empresa"}
          onClose={() => setNuevaAbierta(false)}
          onCreada={(detalle) => {
            setNuevaAbierta(false)
            actualizarFila(detalle)
            setFiltro("todas")
            setBusqueda("")
            // Que la nueva quede a la vista aunque sea del otro tipo.
            if (vista !== "todas" && vista !== detalle.tramita) setVista(detalle.tramita)
            setSeleccionada(detalle.id)
          }}
          onAbrirExistente={(id) => {
            setNuevaAbierta(false)
            setSeleccionada(id)
          }}
        />
      ) : null}
    </div>
  )
}

function FilaEscritura({
  e,
  mostrarQuien,
  activa,
  onAbrir,
  orden,
}: {
  e: EscrituraListado
  // En la pestaña "Todas" se marca cuáles hace el cliente.
  mostrarQuien: boolean
  activa: boolean
  onAbrir: () => void
  // Orden manual (null = la fila no se puede mover: entregada, búsqueda, sin permiso…).
  orden: {
    arrastrando: boolean
    onDragStart: () => void
    onDragOver: () => void
    onDragEnd: () => void
    onMoverUno: (paso: -1 | 1) => void
  } | null
}) {
  const actual = e.pasos.find((p) => !p.completado)

  const pasoActual = (
    <span className="flex min-w-0 flex-col gap-1">
      <PuntosPasos pasos={e.pasos} />
      <span className="text-muted-foreground truncate text-[11.5px]">
        {actual ? actual.nombre : "Trámite completo"}
      </span>
    </span>
  )

  // Días en trámite (desde la fecha del paso 1) y, si el paso actual se pasó del plazo,
  // cuántos lleva contra los estimados.
  const dias = (
    <span className="flex flex-col items-start gap-1">
      <span className="text-muted-foreground font-mono text-[12px]">
        {e.dias === null ? "—" : `${e.dias} d`}
      </span>
      {e.atraso ? (
        <span
          className="bg-status-bloqueado-bg text-status-bloqueado-fg inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap"
          title={`«${e.atraso.paso}» lleva ${e.atraso.dias} días; se estimaban ${e.atraso.estimados}`}
        >
          <Clock className="size-3" strokeWidth={2.2} />
          {e.atraso.dias}/{e.atraso.estimados} d
        </span>
      ) : null}
    </span>
  )

  return (
    <li
      className={cn("group/fila relative", orden?.arrastrando && "opacity-50")}
      onDragOver={
        orden
          ? (ev) => {
              ev.preventDefault()
              ev.dataTransfer.dropEffect = "move"
              orden.onDragOver()
            }
          : undefined
      }
      onDrop={orden ? (ev) => ev.preventDefault() : undefined}
    >
      {orden ? (
        // Manija para arrastrar (escritorio). Con el teclado: flechas arriba/abajo.
        <span
          role="button"
          tabIndex={0}
          draggable
          aria-label={`Mover la escritura del lote ${e.lote} (flechas arriba y abajo)`}
          title="Arrastra para cambiar el orden"
          onDragStart={(ev) => {
            ev.dataTransfer.effectAllowed = "move"
            ev.dataTransfer.setData("text/plain", String(e.id))
            const fila = ev.currentTarget.parentElement
            if (fila) ev.dataTransfer.setDragImage(fila, 12, 16)
            orden.onDragStart()
          }}
          onDragEnd={orden.onDragEnd}
          onKeyDown={(ev) => {
            if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
              ev.preventDefault()
              orden.onMoverUno(ev.key === "ArrowUp" ? -1 : 1)
            }
          }}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-primary/40 absolute top-1/2 left-0.5 z-10 hidden h-8 w-4 -translate-y-1/2 cursor-grab items-center justify-center rounded opacity-0 transition-opacity group-hover/fila:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing md:flex"
        >
          <GripVertical className="size-3.5" strokeWidth={1.8} aria-hidden />
        </span>
      ) : null}
      <button
        type="button"
        onClick={onAbrir}
        aria-current={activa ? "true" : undefined}
        className={cn(
          "border-border focus-visible:ring-primary/40 grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b px-5 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
          COLUMNAS,
          activa ? "bg-primary/6" : "hover:bg-muted/60"
        )}
      >
        {/* Escritorio: una fila por columna. Mobile: tarjeta de 2 columnas. */}
        <span className="font-mono text-[12.5px] font-bold">{e.lote}</span>
        <span className="justify-self-end md:hidden">
          <EtapaBadge etapa={e.etapa} />
        </span>
        <span className="col-span-2 min-w-0 md:col-span-1">
          <span className="block truncate text-[13px] font-semibold uppercase">
            {e.cliente}
          </span>
          <span className="text-muted-foreground block truncate text-[11.5px]">
            {mostrarQuien && e.tramita === "cliente" ? (
              <span className="bg-muted text-foreground mr-1.5 rounded px-1.5 py-px text-[10px] font-bold uppercase">
                La hace el cliente
              </span>
            ) : null}
            {e.proyecto ?? "Sin proyecto"}
          </span>
        </span>
        <span className="col-span-2 min-w-0 md:col-span-1">{pasoActual}</span>
        <span className="hidden md:block">
          <EtapaBadge etapa={e.etapa} />
        </span>
        <span>{dias}</span>
        <span className="text-right font-mono text-[12.5px] font-semibold">
          {dinero(e.gastos)}
        </span>
      </button>
    </li>
  )
}

// Indicador que también filtra la lista; un segundo clic quita el filtro.
function KpiFiltro({
  activo,
  onClick,
  children,
}: {
  activo: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={cn(
        "focus-visible:ring-primary/40 rounded-lg text-left transition-shadow focus-visible:ring-2 focus-visible:outline-none",
        activo ? "ring-primary ring-2" : "hover:ring-border hover:ring-1"
      )}
    >
      {children}
    </button>
  )
}
