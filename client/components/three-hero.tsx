"use client"

import { useEffect, useRef } from "react"

import { cn } from "cn"

import type * as Three from "three"

export function ThreeHero({ className }: { className?: string }) {

  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const root: HTMLDivElement = container

    let disposed = false
    let cleanup: (() => void) | undefined

    async function init() {
      const THREE = await import("three")
      if (disposed) return

      let renderer: Three.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        })
      } catch {

        return
      }

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))

      renderer.setClearColor(0x000000, 0)
      renderer.outputColorSpace = THREE.SRGBColorSpace

      renderer.domElement.className = "three-canvas"
      renderer.domElement.style.position = "absolute"
      renderer.domElement.style.inset = "0"
      renderer.domElement.style.width = "100%"
      renderer.domElement.style.height = "100%"
      renderer.domElement.style.display = "block"
      root.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
      camera.position.set(0, 0, 7)

      const world = new THREE.Group()
      world.scale.setScalar(0.82)
      world.position.y = -0.45
      scene.add(world)

      const isDark = () => document.documentElement.classList.contains("dark")

      const palette = {
        indigo: 0x818cf8,
        cyan: 0x22d3ee,
        pink: 0xf472b6,
      }

      const shellMaterial = new THREE.MeshBasicMaterial({
        color: palette.indigo,
        wireframe: true,
        transparent: true,
        opacity: isDark() ? 0.3 : 0.16,
        depthWrite: false,
      })
      const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.65, 1), shellMaterial)
      world.add(shell)

      const coreMaterial = new THREE.MeshBasicMaterial({
        color: palette.cyan,
        wireframe: true,
        transparent: true,
        opacity: isDark() ? 0.52 : 0.28,
        depthWrite: false,
      })
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), coreMaterial)
      world.add(core)

      const ringMaterial = new THREE.MeshBasicMaterial({
        color: palette.pink,
        transparent: true,
        opacity: isDark() ? 0.24 : 0.12,
        depthWrite: false,
      })
      const ringGeometry = new THREE.TorusGeometry(2.35, 0.006, 8, 180)
      const ring = new THREE.Mesh(ringGeometry, ringMaterial)
      ring.rotation.set(Math.PI / 2.4, 0.35, 0)
      world.add(ring)

      const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.004, 8, 180), ringMaterial)
      outerRing.rotation.set(Math.PI / 1.8, -0.5, 0.3)
      world.add(outerRing)

      const PARTICLE_COUNT = 1400
      const positions = new Float32Array(PARTICLE_COUNT * 3)
      const colors = new Float32Array(PARTICLE_COUNT * 3)
      const colorChoices = [
        new THREE.Color(palette.indigo),
        new THREE.Color(palette.cyan),
        new THREE.Color(palette.pink),
      ]

      for (let i = 0; i < PARTICLE_COUNT; i += 1) {

        const radius = 2.1 + Math.random() * 3.2
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)

        positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
        positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta)
        positions[i * 3 + 2] = radius * Math.cos(phi)

        const color = colorChoices[Math.floor(Math.random() * colorChoices.length)]
        colors[i * 3] = color.r
        colors[i * 3 + 1] = color.g
        colors[i * 3 + 2] = color.b
      }

      const particleGeometry = new THREE.BufferGeometry()
      particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3))
      particleGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3))

      const particleMaterial = new THREE.PointsMaterial({
        size: 0.035,
        vertexColors: true,
        transparent: true,
        opacity: isDark() ? 0.78 : 0.48,
        depthWrite: false,

        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      })
      const particles = new THREE.Points(particleGeometry, particleMaterial)
      world.add(particles)

      const pointer = { x: 0, y: 0 }
      const target = { x: 0, y: 0 }

      function handlePointerMove(event: PointerEvent) {
        const rect = root.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return

        target.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        target.y = ((event.clientY - rect.top) / rect.height) * 2 - 1
      }

      window.addEventListener("pointermove", handlePointerMove, { passive: true })

      function resize() {
        const width = Math.max(root.clientWidth, 1)
        const height = Math.max(root.clientHeight, 1)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        renderer.setSize(width, height, false)

        if (reducedMotion) renderOnce()
      }

      const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
      let reducedMotion = motionQuery.matches
      let running = false
      let frame = 0
      let isVisible = true

      const clock = new THREE.Clock()

      function renderOnce() {
        if (disposed) return
        renderer.render(scene, camera)
      }

      function renderFrame() {
        if (!running || disposed) return

        const delta = Math.min(clock.getDelta(), 0.05)
        const elapsed = clock.elapsedTime

        pointer.x += (target.x - pointer.x) * 0.045
        pointer.y += (target.y - pointer.y) * 0.045

        camera.position.x = pointer.x * 0.7
        camera.position.y = -pointer.y * 0.45
        camera.lookAt(0, 0, 0)

        world.rotation.y += delta * 0.12
        world.rotation.x = Math.sin(elapsed * 0.18) * 0.08

        particles.rotation.y -= delta * 0.03
        core.rotation.x -= delta * 0.35
        core.rotation.z += delta * 0.2
        ring.rotation.z += delta * 0.08
        outerRing.rotation.z -= delta * 0.06

        const pulse = 1 + Math.sin(elapsed * 1.6) * 0.035
        core.scale.setScalar(pulse)

        renderer.render(scene, camera)
        frame = window.requestAnimationFrame(renderFrame)
      }

      function start() {
        if (running || reducedMotion || disposed) return
        running = true
        clock.start()
        frame = window.requestAnimationFrame(renderFrame)
      }

      function stop() {
        running = false
        window.cancelAnimationFrame(frame)
      }

      const intersectionObserver =
        typeof IntersectionObserver !== "undefined"
          ? new IntersectionObserver(
              (entries) => {
                for (const entry of entries) {
                  isVisible = entry.isIntersecting
                  if (isVisible && !document.hidden) start()
                  else stop()
                }
              },

              { rootMargin: "120px" }
            )
          : null

      intersectionObserver?.observe(root)

      function handleVisibilityChange() {
        if (document.hidden) stop()
        else if (isVisible) start()
      }
      document.addEventListener("visibilitychange", handleVisibilityChange)

      const themeObserver = new MutationObserver(() => {
        const dark = isDark()
        shellMaterial.opacity = dark ? 0.3 : 0.16
        coreMaterial.opacity = dark ? 0.52 : 0.28
        ringMaterial.opacity = dark ? 0.24 : 0.12
        particleMaterial.opacity = dark ? 0.78 : 0.48
        if (reducedMotion) renderOnce()
      })
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      })

      function handleMotionChange() {
        reducedMotion = motionQuery.matches
        if (reducedMotion) {
          stop()
          renderOnce()
        } else if (isVisible && !document.hidden) {
          start()
        }
      }
      motionQuery.addEventListener("change", handleMotionChange)

      const resizeObserver =
        typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null
      resizeObserver?.observe(root)
      resize()

      if (reducedMotion) renderOnce()
      else start()

      cleanup = () => {
        disposed = true
        stop()
        intersectionObserver?.disconnect()
        resizeObserver?.disconnect()
        themeObserver.disconnect()
        motionQuery.removeEventListener("change", handleMotionChange)
        document.removeEventListener("visibilitychange", handleVisibilityChange)
        window.removeEventListener("pointermove", handlePointerMove)

        scene.traverse((object) => {
          if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
            object.geometry.dispose()
            const material = object.material
            if (Array.isArray(material)) {
              for (const item of material) item.dispose()
            } else {
              material.dispose()
            }
          }
        })

        renderer.dispose()

        renderer.forceContextLoss()
        renderer.domElement.remove()
      }
    }

    void init().catch(() => {

    })

    return () => {
      disposed = true
      cleanup?.()
    }
  }, [])

  return (

    <div
      ref={containerRef}
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >

      <div className="hero-aurora absolute inset-0" />
    </div>
  )
}
