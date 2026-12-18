"use client"

import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"

import {
  guardarPuntajeJuego,
  obtenerRankingJuego,
  type RankingJuego,
} from "@/lib/api/escrituras-api"
import { cn } from "@/lib/utils"

// Juego oculto de Control de escrituras: «La carpeta a la notaría».
// Se abre escribiendo la palabra secreta en la página (fuera de un campo de texto).
// Una carpeta corre hacia la notaría y salta pilas de papeles y sellos; desde los
// 300 puntos aparecen avioncitos de papel, que se esquivan agachándose.

const PALABRA_SECRETA = "amojonamiento"
const CLAVE_RECORD = "escrituras:vista-v"

export function JuegoOculto() {
  const [abierto, setAbierto] = useState(false)

  useEffect(() => {
    let escrito = ""
    function alTeclear(ev: KeyboardEvent) {
      const destino = ev.target as HTMLElement | null
      if (
        destino &&
        (destino.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(destino.tagName))
      )
        return
      if (ev.key.length !== 1 || ev.ctrlKey || ev.metaKey || ev.altKey) return
      escrito = (escrito + ev.key.toLowerCase()).slice(-PALABRA_SECRETA.length)
      if (escrito === PALABRA_SECRETA) {
        escrito = ""
        setAbierto(true)
      }
    }
    window.addEventListener("keydown", alTeclear)
    return () => window.removeEventListener("keydown", alTeclear)
  }, [])

  if (!abierto) return null
  return <VentanaJuego onCerrar={() => setAbierto(false)} />
}

// ---------------------------------------------------------------------------
// Juego
// ---------------------------------------------------------------------------

const ANCHO = 480
const ALTO = 150
const SUELO = 126
const GRAVEDAD = 0.85
const SALTO = -11.6
const VEL_INICIAL = 6
const VEL_MAXIMA = 13.5

type Obstaculo = {
  tipo: "pila" | "sello" | "avion"
  x: number
  y: number
  w: number
  h: number
}

type Hoja = { x: number; y: number; giro: number; vel: number }

type Estado = {
  fase: "listo" | "jugando" | "fin"
  y: number
  vy: number
  agachado: boolean
  vel: number
  distancia: number
  siguiente: number
  obstaculos: Obstaculo[]
  hojas: Hoja[]
  paso: number
  destello: number
  record: number
}

function estadoInicial(record: number): Estado {
  return {
    fase: "listo",
    y: SUELO,
    vy: 0,
    agachado: false,
    vel: VEL_INICIAL,
    distancia: 0,
    siguiente: 120,
    obstaculos: [],
    hojas: Array.from({ length: 4 }, (_, i) => ({
      x: 80 + i * 120,
      y: 18 + ((i * 37) % 44),
      giro: i,
      vel: 0.4 + (i % 3) * 0.2,
    })),
    paso: 0,
    destello: 0,
    record,
  }
}

const puntos = (s: Estado) => Math.floor(s.distancia / 10)

function caja(s: Estado) {
  // Agachada, la carpeta queda acostada: más ancha y más baja.
  return s.agachado && s.y >= SUELO
    ? { x: 46, y: s.y - 20, w: 40, h: 20 }
    : { x: 50, y: s.y - 36, w: 30, h: 36 }
}

function nuevoObstaculo(s: Estado): Obstaculo {
  const x = ANCHO + 20
  const p = puntos(s)
  const azar = Math.random()
  if (p > 300 && azar < 0.25) {
    // Avión bajo (hay que agacharse) o alto (se pasa por debajo o se salta).
    const alto = Math.random() < 0.5
    return { tipo: "avion", x, y: alto ? SUELO - 74 : SUELO - 44, w: 34, h: 14 }
  }
  if (azar < 0.55) {
    const h = 26 + Math.floor(Math.random() * 3) * 9
    const w = 18 + Math.floor(Math.random() * 2) * 16
    return { tipo: "pila", x, y: SUELO - h, w, h }
  }
  return { tipo: "sello", x, y: SUELO - 34, w: 24, h: 34 }
}

function avanzar(s: Estado, dt: number) {
  if (s.fase !== "jugando") return
  s.vel = Math.min(VEL_MAXIMA, s.vel + 0.0016 * dt)
  const dx = s.vel * dt
  s.distancia += dx
  s.paso += dx

  // Salto: con la flecha abajo en el aire cae más rápido.
  s.vy += GRAVEDAD * dt * (s.agachado && s.y < SUELO ? 2.2 : 1)
  s.y = Math.min(SUELO, s.y + s.vy * dt)
  if (s.y >= SUELO) s.vy = 0

  for (const o of s.obstaculos) o.x -= dx * (o.tipo === "avion" ? 1.15 : 1)
  s.obstaculos = s.obstaculos.filter((o) => o.x + o.w > -10)

  s.siguiente -= dx
  if (s.siguiente <= 0) {
    s.obstaculos.push(nuevoObstaculo(s))
    const hueco = 260 + Math.random() * 320
    s.siguiente = hueco * (0.75 + s.vel / VEL_MAXIMA / 2)
  }

  for (const h of s.hojas) {
    h.x -= h.vel * dt
    h.giro += 0.01 * dt
    if (h.x < -20) {
      h.x = ANCHO + 20 + Math.random() * 100
      h.y = 14 + Math.random() * 48
    }
  }

  const antes = Math.floor((s.distancia - dx) / 1000)
  if (Math.floor(s.distancia / 1000) > antes) s.destello = 40
  if (s.destello > 0) s.destello -= dt

  const c = caja(s)
  const choque = s.obstaculos.some(
    (o) =>
      c.x + 4 < o.x + o.w - 3 &&
      c.x + c.w - 4 > o.x + 3 &&
      c.y + 4 < o.y + o.h - 2 &&
      c.y + c.h > o.y + 3
  )
  if (choque) {
    s.fase = "fin"
    if (puntos(s) > s.record) {
      s.record = puntos(s)
      try {
        window.localStorage.setItem(CLAVE_RECORD, String(s.record))
      } catch {
        // sin almacenamiento: el récord solo dura esta partida
      }
    }
  }
}

type Colores = { tinta: string; suave: string; borde: string; acento: string; fondo: string }

function dibujar(ctx: CanvasRenderingContext2D, s: Estado, col: Colores) {
  ctx.clearRect(0, 0, ANCHO, ALTO)

  // Hojas sueltas al fondo.
  ctx.strokeStyle = col.borde
  ctx.lineWidth = 1.5
  for (const h of s.hojas) {
    ctx.save()
    ctx.translate(h.x, h.y)
    ctx.rotate(Math.sin(h.giro) * 0.4)
    ctx.strokeRect(-7, -9, 14, 18)
    ctx.restore()
  }

  // Suelo con marcas que corren.
  ctx.strokeStyle = col.suave
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, SUELO + 0.5)
  ctx.lineTo(ANCHO, SUELO + 0.5)
  ctx.stroke()
  ctx.fillStyle = col.borde
  for (let i = 0; i < 24; i++) {
    const x = (((i * 61 - s.distancia) % ANCHO) + ANCHO) % ANCHO
    ctx.fillRect(x, SUELO + 6 + (i % 3) * 5, 3 + (i % 4) * 3, 1.5)
  }

  for (const o of s.obstaculos) dibujarObstaculo(ctx, o, s, col)
  dibujarCarpeta(ctx, s, col)

  // Marcador.
  ctx.font = "bold 12px ui-monospace, SFMono-Regular, Menlo, monospace"
  ctx.textAlign = "right"
  const p = String(puntos(s)).padStart(5, "0")
  const mostrar = s.destello <= 0 || Math.floor(s.destello / 8) % 2 === 0
  ctx.fillStyle = col.suave
  ctx.fillText(`REC ${String(s.record).padStart(5, "0")}`, ANCHO - 70, 18)
  if (mostrar) {
    ctx.fillStyle = col.tinta
    ctx.fillText(p, ANCHO - 10, 18)
  }

  ctx.textAlign = "center"
  if (s.fase === "listo") {
    ctx.fillStyle = col.tinta
    ctx.font = "bold 16px system-ui, sans-serif"
    ctx.fillText("Lleva la carpeta a la notaría", ANCHO / 2, 52)
    ctx.fillStyle = col.suave
    ctx.font = "14px system-ui, sans-serif"
    ctx.fillText("Espacio para saltar · ↓ para agacharte", ANCHO / 2, 72)
  } else if (s.fase === "fin") {
    ctx.fillStyle = col.tinta
    ctx.font = "bold 18px system-ui, sans-serif"
    ctx.fillText("¡Trámite devuelto!", ANCHO / 2, 52)
    ctx.fillStyle = col.suave
    ctx.font = "14px system-ui, sans-serif"
    ctx.fillText("Espacio para volver a intentarlo", ANCHO / 2, 72)
  }
}

function dibujarCarpeta(ctx: CanvasRenderingContext2D, s: Estado, col: Colores) {
  const c = caja(s)
  const enSuelo = s.y >= SUELO
  const pierna = Math.floor(s.paso / 9) % 2
  ctx.fillStyle = col.tinta

  // Piernas (alternan al correr; juntas en el aire o al terminar).
  if (!(s.agachado && enSuelo)) {
    const corre = enSuelo && s.fase === "jugando"
    ctx.fillRect(c.x + 8, c.y + c.h, 3, corre && pierna ? 3 : 6)
    ctx.fillRect(c.x + c.w - 11, c.y + c.h, 3, corre && !pierna ? 3 : 6)
  } else {
    const corre = s.fase === "jugando"
    ctx.fillRect(c.x + 8, c.y + c.h, 4, corre && pierna ? 2 : 4)
    ctx.fillRect(c.x + c.w - 12, c.y + c.h, 4, corre && !pierna ? 2 : 4)
  }

  // Cuerpo: carpeta naranja con pestaña y esquina doblada.
  ctx.fillStyle = col.acento
  ctx.fillRect(c.x + 3, c.y - 4, 12, 5)
  ctx.beginPath()
  ctx.moveTo(c.x, c.y)
  ctx.lineTo(c.x + c.w - 8, c.y)
  ctx.lineTo(c.x + c.w, c.y + 8)
  ctx.lineTo(c.x + c.w, c.y + c.h)
  ctx.lineTo(c.x, c.y + c.h)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = col.fondo
  ctx.globalAlpha = 0.45
  ctx.beginPath()
  ctx.moveTo(c.x + c.w - 8, c.y)
  ctx.lineTo(c.x + c.w - 8, c.y + 8)
  ctx.lineTo(c.x + c.w, c.y + 8)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 1

  // Cara: ojo (cerrado en X al chocar) y renglones del documento.
  ctx.fillStyle = col.tinta
  const ox = c.x + c.w - 10
  const oy = c.y + 12
  if (s.fase === "fin") {
    ctx.fillRect(ox - 2, oy - 2, 5, 1.5)
    ctx.fillRect(ox - 2, oy + 1.5, 5, 1.5)
  } else {
    ctx.fillRect(ox - 1, oy - 1, 3, 3)
  }
  ctx.globalAlpha = 0.35
  for (let i = 0; i < (s.agachado && enSuelo ? 1 : 3); i++)
    ctx.fillRect(c.x + 5, c.y + 18 + i * 5, c.w - 18, 1.5)
  ctx.globalAlpha = 1
}

function dibujarObstaculo(
  ctx: CanvasRenderingContext2D,
  o: Obstaculo,
  s: Estado,
  col: Colores
) {
  ctx.fillStyle = col.tinta
  ctx.strokeStyle = col.tinta
  if (o.tipo === "pila") {
    // Pila de papeles: hojas apiladas, un poco desalineadas.
    const hojas = Math.round(o.h / 4.5)
    for (let i = 0; i < hojas; i++) {
      const corrido = ((i * 7) % 5) - 2
      ctx.fillRect(o.x + corrido, o.y + o.h - (i + 1) * 4.5, o.w, 3)
    }
  } else if (o.tipo === "sello") {
    // Sello: mango, cuello y base.
    ctx.beginPath()
    ctx.arc(o.x + o.w / 2, o.y + 6, 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(o.x + o.w / 2 - 3, o.y + 10, 6, 12)
    ctx.fillRect(o.x, o.y + 22, o.w, 8)
    ctx.fillStyle = col.acento
    ctx.fillRect(o.x + 1, o.y + 30, o.w - 2, 4)
  } else {
    // Avioncito de papel que bate un poco.
    const aleteo = Math.floor(s.distancia / 40) % 2 ? 3 : -3
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(o.x, o.y + o.h / 2)
    ctx.lineTo(o.x + o.w, o.y)
    ctx.lineTo(o.x + o.w * 0.55, o.y + o.h)
    ctx.closePath()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(o.x + o.w * 0.55, o.y + o.h)
    ctx.lineTo(o.x + o.w * 0.6, o.y + o.h / 2 + aleteo)
    ctx.lineTo(o.x + o.w, o.y)
    ctx.stroke()
  }
}

function leerColores(el: HTMLElement): Colores {
  const css = getComputedStyle(el)
  const v = (n: string, d: string) => css.getPropertyValue(n).trim() || d
  return {
    tinta: v("--foreground", "#14161b"),
    suave: v("--muted-foreground", "#5a6270"),
    borde: v("--border", "#e9ebef"),
    acento: v("--primary", "#f5891f"),
    fondo: v("--background", "#ffffff"),
  }
}

function VentanaJuego({ onCerrar }: { onCerrar: () => void }) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const [fase, setFase] = useState<Estado["fase"]>("listo")
  const [ranking, setRanking] = useState<RankingJuego | null>(null)
  // Récord personal guardado en el servidor; el bucle del juego lo lee de aquí.
  const recordServidor = useRef(0)

  useEffect(() => {
    let vigente = true
    obtenerRankingJuego()
      .then((r) => {
        if (!vigente) return
        setRanking(r)
        recordServidor.current = r.miRecord
      })
      .catch(() => {
        // sin ranking (p. ej. falta la tabla): se juega igual, con récord local
      })
    return () => {
      vigente = false
    }
  }, [])

  useEffect(() => {
    const canvas = lienzo.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = ANCHO * dpr
    canvas.height = ALTO * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    let record = 0
    try {
      record = Number(window.localStorage.getItem(CLAVE_RECORD)) || 0
    } catch {
      record = 0
    }
    let s = estadoInicial(record)
    const colores = leerColores(canvas)

    // Al terminar una partida se envía el puntaje y se refresca el ranking.
    let faseVista = s.fase
    function revisarFase() {
      s.record = Math.max(s.record, recordServidor.current)
      if (s.fase === faseVista) return
      faseVista = s.fase
      setFase(s.fase)
      if (s.fase === "fin" && puntos(s) > 0) {
        guardarPuntajeJuego(puntos(s))
          .then((r) => {
            setRanking(r)
            recordServidor.current = r.miRecord
          })
          .catch(() => {
            // no se pudo guardar: el récord local sigue valiendo
          })
      }
    }

    function saltar() {
      if (s.fase === "fin") {
        s = estadoInicial(s.record)
        s.fase = "jugando"
        return
      }
      if (s.fase === "listo") s.fase = "jugando"
      if (s.y >= SUELO) s.vy = SALTO
    }

    function alBajar(ev: KeyboardEvent) {
      const destino = ev.target as HTMLElement | null
      if (
        destino &&
        (destino.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(destino.tagName))
      )
        return
      if (ev.key === "Escape") {
        ev.preventDefault()
        onCerrar()
      } else if (ev.key === " " || ev.key === "ArrowUp") {
        ev.preventDefault()
        if (!ev.repeat) saltar()
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault()
        s.agachado = true
      }
    }
    function alSubir(ev: KeyboardEvent) {
      if (ev.key === "ArrowDown") s.agachado = false
    }
    function alTocar(ev: PointerEvent) {
      ev.preventDefault()
      saltar()
    }

    window.addEventListener("keydown", alBajar)
    window.addEventListener("keyup", alSubir)
    canvas.addEventListener("pointerdown", alTocar)

    let anterior = performance.now()
    let cuadro = requestAnimationFrame(function bucle(ahora) {
      // dt en "cuadros de 60 fps"; tope para que no salte tras cambiar de pestaña.
      const dt = Math.min(3, (ahora - anterior) / (1000 / 60))
      anterior = ahora
      avanzar(s, dt)
      revisarFase()
      dibujar(ctx, s, colores)
      cuadro = requestAnimationFrame(bucle)
    })

    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener("keydown", alBajar)
      window.removeEventListener("keyup", alSubir)
      canvas.removeEventListener("pointerdown", alTocar)
    }
  }, [onCerrar])

  // Sin ventana ni fondo oscuro: un recuadro chico pegado a la esquina inferior
  // derecha, casi transparente hasta que se le pasa el mouse.
  return (
    <div
      role="region"
      aria-label="Juego oculto: la carpeta a la notaría (Esc para cerrar)"
      className="group/juego fixed right-3 bottom-3 z-40 w-[min(320px,calc(100vw-1.5rem))] opacity-80 transition-opacity hover:opacity-100"
    >
      <button
        type="button"
        onClick={onCerrar}
        aria-label="Cerrar el juego"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-primary/40 absolute top-1 left-1 rounded p-0.5 opacity-0 transition-opacity group-hover/juego:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none"
      >
        <X className="size-3" />
      </button>
      {fase !== "jugando" && ranking && ranking.ranking.length > 0 ? (
        <TablaRanking ranking={ranking} />
      ) : null}
      <canvas
        ref={lienzo}
        className="bg-background/90 border-border block aspect-[480/150] w-full touch-none rounded-md border select-none"
      />
    </div>
  )
}

// Ranking (top 5) sobre el juego, solo antes de empezar y al terminar una partida.
function TablaRanking({ ranking }: { ranking: RankingJuego }) {
  const top = ranking.ranking.slice(0, 5)
  const estoy = top.some((f) => f.esYo)
  return (
    <div className="bg-background/90 border-border mb-1.5 rounded-md border px-2.5 py-2 text-[11px]">
      <p className="text-muted-foreground mb-1 font-bold tracking-wider">RANKING</p>
      <ol className="space-y-0.5">
        {top.map((f, i) => (
          <li
            key={`${i}-${f.nombre}`}
            className={cn(
              "flex items-center gap-2",
              f.esYo ? "text-primary font-bold" : "text-foreground"
            )}
          >
            <span className="text-muted-foreground w-4 text-right font-mono">
              {i === 0 ? "👑" : i + 1}
            </span>
            <span className="min-w-0 flex-1 truncate">
              {f.nombre}
              {f.esYo ? " (tú)" : ""}
            </span>
            <span className="font-mono">{String(f.puntaje).padStart(5, "0")}</span>
          </li>
        ))}
      </ol>
      {!estoy && ranking.miRecord > 0 ? (
        <p className="text-muted-foreground border-border mt-1 border-t pt-1">
          Tu récord: <span className="font-mono">{ranking.miRecord}</span>
        </p>
      ) : null}
    </div>
  )
}
