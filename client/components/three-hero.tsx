"use client"

/**
 * خلفية ثلاثية الأبعاد لقسم البطل (Hero) في صفحة الهبوط.
 *
 * الفكرة البصرية: شبكة هيكلية (wireframe) تدور ببطء في مركز المشهد، تحيط بها
 * سحابة من الجسيمات الملوّنة، مع تفاعل خفيف مع حركة المؤشر. الهدف هو إعطاء
 * انطباع "ذكاء اصطناعي داخل الطرفية" دون تشتيت القارئ عن النص أو الأزرار.
 *
 * لماذا Three.js مباشرة بدل React Three Fiber؟
 * لأن المشهد بسيط ولا يحتاج شجرة مكوّنات ثلاثية الأبعاد أو تفاعلات معقّدة،
 * فاستخدام Three.js خام يقلّل الاعتماديات ويجعل دورة الحياة والتنظيف واضحة.
 *
 * الأهمية الهندسية:
 * - تحميل Three.js يتم ديناميكياً داخل useEffect حتى لا تدخل المكتبة في حزمة
 *   الخادم أو الحزمة الأولية للصفحة.
 * - الرسم يتوقف عند خروج القسم من الشاشة أو إخفاء التبويب لتوفير البطارية.
 * - نحترم prefers-reduced-motion: نرسم إطاراً ثابتاً بدل الحركة المستمرة.
 * - كل الموارد (هندسة، مواد، renderer) تُنظَّف عند إزالة المكوّن لمنع التسريب.
 */

// hooks React: مرجع الحاوية وتشغيل التأثير بعد التركيب.
import { useEffect, useRef } from "react"

// دمج أصناف Tailwind الاختيارية القادمة من الصفحة.
import { cn } from "cn"

// أنواع Three.js فقط (type-only)؛ لا تُضمَّن أي شيفرة في حزمة المتصفح.
import type * as Three from "three"

/**
 * مكوّن الخلفية. يُرسم كطبقة مطلقة فوق خلفية القسم، ولا يلتقط أي نقرات
 * (pointer-events-none) حتى تبقى الأزرار والنصوص قابلة للتفاعل.
 */
export function ThreeHero({ className }: { className?: string }) {
  // الحاوية التي سيُضاف إليها canvas الخاص بـ Three.js.
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // alias غير قابل للـ null: يبسّط استخدام الحاوية داخل الدوال المتداخلة
    // التي لا يحتفظ فيها TypeScript بتضييق النوع تلقائياً.
    const root: HTMLDivElement = container

    // حالة دورة الحياة: disposed يمنع أي عمل بعد إزالة المكوّن،
    // و cleanup يحمل دالة التنظيف التي يبنيها init بعد تحميل Three.js.
    let disposed = false
    let cleanup: (() => void) | undefined

    /**
     * تهيئة المشهد بشكل غير متزامن. ننتظر تحميل حزمة three ثم نبني كل شيء.
     * أي فشل في إنشاء سياق WebGL يُلتقط بهدوء، فتبقى خلفية CSS البديلة ظاهرة.
     */
    async function init() {
      const THREE = await import("three")
      if (disposed) return

      // ── إنشاء العارض (Renderer) ────────────────────────────────────────
      let renderer: Three.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
        })
      } catch {
        // المتصفح لا يدعم WebGL أو رفض إنشاء السياق؛ نكتفي بالخلفية البديلة.
        return
      }

      // سقف لنسبة البكسل: الشاشات عالية الكثافة (Retina) قد ترفع التكلفة
      // إلى أربعة أضعاف دون فائدة بصرية تُذكر في خلفية ضبابية.
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      // خلفية شفافة لنرى تدرّجات CSS خلف المشهد.
      renderer.setClearColor(0x000000, 0)
      renderer.outputColorSpace = THREE.SRGBColorSpace

      // نضع canvas كطبقة مطلقة داخل الحاوية، ونطبّق عليه قناع تلاشي الحواف.
      renderer.domElement.className = "three-canvas"
      renderer.domElement.style.position = "absolute"
      renderer.domElement.style.inset = "0"
      renderer.domElement.style.width = "100%"
      renderer.domElement.style.height = "100%"
      renderer.domElement.style.display = "block"
      root.appendChild(renderer.domElement)

      // ── المشهد والكاميرا ──────────────────────────────────────────────
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
      camera.position.set(0, 0, 7)

      // مجموعة واحدة نحرّكها كلها؛ هذا يبسّط الدوران والتفاعل.
      // نصغّرها قليلاً وننزلها للأسفل حتى تبقى خلفية للنص لا منافسة له.
      const world = new THREE.Group()
      world.scale.setScalar(0.82)
      world.position.y = -0.45
      scene.add(world)

      // هل الوضع الداكن مفعّل؟ نستخدمه لضبط الشفافية المناسبة لكل سمة.
      const isDark = () => document.documentElement.classList.contains("dark")

      // ألوان العلامة: بنفسجي/سماوي/وردي. نستخدمها في المواد والجسيمات.
      const palette = {
        indigo: 0x818cf8,
        cyan: 0x22d3ee,
        pink: 0xf472b6,
      }

      // ── المواد والأشكال الأساسية ──────────────────────────────────────
      // المادة الخارجية: مجسّم عشروني الوجوه بشبكة سلكية، يمنح إحساس "نواة".
      const shellMaterial = new THREE.MeshBasicMaterial({
        color: palette.indigo,
        wireframe: true,
        transparent: true,
        opacity: isDark() ? 0.3 : 0.16,
        depthWrite: false,
      })
      const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.65, 1), shellMaterial)
      world.add(shell)

      // النواة الداخلية: مجسّم أصغر بلون سماوي، يدور بعكس الاتجاه لإبراز العمق.
      const coreMaterial = new THREE.MeshBasicMaterial({
        color: palette.cyan,
        wireframe: true,
        transparent: true,
        opacity: isDark() ? 0.52 : 0.28,
        depthWrite: false,
      })
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), coreMaterial)
      world.add(core)

      // حلقتان رقيقتان تحيطان بالنواة، مثل مدارين حول نواة ذكاء اصطناعي.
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

      // ── سحابة الجسيمات ────────────────────────────────────────────────
      // نوزّع النقاط على قشرة كروية بسمك متغيّر، لا على كرة واحدة،
      // فيبدو المشهد ثلاثي الأبعاد حقاً عند الدوران.
      const PARTICLE_COUNT = 1400
      const positions = new Float32Array(PARTICLE_COUNT * 3)
      const colors = new Float32Array(PARTICLE_COUNT * 3)
      const colorChoices = [
        new THREE.Color(palette.indigo),
        new THREE.Color(palette.cyan),
        new THREE.Color(palette.pink),
      ]

      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        // نصف قطر عشوائي بين 2.1 و5.3، وزاويتان كرويتان تغطيان كل الاتجاهات.
        const radius = 2.1 + Math.random() * 3.2
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)

        positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
        positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta)
        positions[i * 3 + 2] = radius * Math.cos(phi)

        // لون عشوائي من لوحة العلامة لكل نقطة.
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
        // الإضافة الضوئية تجعل تراكم النقاط متوهّجاً بدل أن يبدو باهتاً.
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      })
      const particles = new THREE.Points(particleGeometry, particleMaterial)
      world.add(particles)

      // ── تفاعل المؤشر (Parallax) ──────────────────────────────────────
      // نستهدف إزاحة صغيرة للكاميرا، ثم نقترب منها تدريجياً داخل حلقة الرسم
      // حتى تكون الحركة ناعمة ولا ترتجف مع كل حدث pointermove.
      const pointer = { x: 0, y: 0 }
      const target = { x: 0, y: 0 }

      function handlePointerMove(event: PointerEvent) {
        const rect = root.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) return
        // نطبّع الإحداثيات إلى النطاق [-1, 1] نسبةً إلى أبعاد القسم.
        target.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        target.y = ((event.clientY - rect.top) / rect.height) * 2 - 1
      }

      // نستمع على مستوى النافذة كي يعمل التفاعل حتى فوق النصوص والأزرار.
      window.addEventListener("pointermove", handlePointerMove, { passive: true })

      // ── الاستجابة للحجم ──────────────────────────────────────────────
      function resize() {
        const width = Math.max(root.clientWidth, 1)
        const height = Math.max(root.clientHeight, 1)
        camera.aspect = width / height
        camera.updateProjectionMatrix()
        renderer.setSize(width, height, false)
        // في وضع تقليل الحركة لا توجد حلقة رسم، لذا نرسم إطاراً بعد كل تغيير حجم.
        if (reducedMotion) renderOnce()
      }

      // ── حالة الحركة والرؤية ──────────────────────────────────────────
      const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
      let reducedMotion = motionQuery.matches
      let running = false
      let frame = 0
      let isVisible = true

      const clock = new THREE.Clock()

      // رسم إطار واحد فقط (يُستخدم في وضع تقليل الحركة وعند تغيير السمة).
      function renderOnce() {
        if (disposed) return
        renderer.render(scene, camera)
      }

      // حلقة الرسم: تحديث الدوران والتفاعل ثم الرسم ثم جدولة الإطار التالي.
      function renderFrame() {
        if (!running || disposed) return

        // سقف للفارق الزمني يمنع القفزات الكبيرة بعد عودة التبويب من الخلفية.
        const delta = Math.min(clock.getDelta(), 0.05)
        const elapsed = clock.elapsedTime

        // اقتراب تدريجي من هدف المؤشر (lerp) لإحساس سلس.
        pointer.x += (target.x - pointer.x) * 0.045
        pointer.y += (target.y - pointer.y) * 0.045

        camera.position.x = pointer.x * 0.7
        camera.position.y = -pointer.y * 0.45
        camera.lookAt(0, 0, 0)

        // دوران بطيء للمجموعة كاملة، مع ميل خفيف يتغيّر بمرور الوقت.
        world.rotation.y += delta * 0.12
        world.rotation.x = Math.sin(elapsed * 0.18) * 0.08

        // الجسيمات تدور بعكس اتجاه المجموعة لتعزيز الإحساس بالعمق.
        particles.rotation.y -= delta * 0.03
        core.rotation.x -= delta * 0.35
        core.rotation.z += delta * 0.2
        ring.rotation.z += delta * 0.08
        outerRing.rotation.z -= delta * 0.06

        // نبضة خفيفة للنواة تجعل المشهد حياً دون أن يصبح مشتتاً.
        const pulse = 1 + Math.sin(elapsed * 1.6) * 0.035
        core.scale.setScalar(pulse)

        renderer.render(scene, camera)
        frame = window.requestAnimationFrame(renderFrame)
      }

      // بدء/إيقاف الحلقة. نتحقق من reducedMotion في البداية فقط،
      // ثم يعالج مستمع تغيير التفضيل الحالات اللاحقة.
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

      // ── مراقبة الظهور والتبويب ───────────────────────────────────────
      // لا نرسم عندما يكون القسم خارج الشاشة أو التبويب مخفياً.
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
              // هامش إضافي حتى يبدأ الرسم قبل دخول القسم تماماً.
              { rootMargin: "120px" }
            )
          : null

      intersectionObserver?.observe(root)

      function handleVisibilityChange() {
        if (document.hidden) stop()
        else if (isVisible) start()
      }
      document.addEventListener("visibilitychange", handleVisibilityChange)

      // ── مراقبة تغيير السمة ──────────────────────────────────────────
      // عند تبديل الوضع الفاتح/الداكن نعدّل الشفافية بدل إعادة بناء المشهد.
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

      // ── مراقبة تغيير تفضيل تقليل الحركة ─────────────────────────────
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

      // ── الاستجابة لتغيّر أبعاد الحاوية ───────────────────────────────
      const resizeObserver =
        typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null
      resizeObserver?.observe(root)
      resize()

      // الرسم الأول: حلقة متحركة أو إطار ثابت حسب تفضيل المستخدم.
      if (reducedMotion) renderOnce()
      else start()

      // ── التنظيف الكامل ───────────────────────────────────────────────
      // نوقف كل المراقبات ونحرّر موارد GPU قبل إزالة canvas من DOM.
      cleanup = () => {
        disposed = true
        stop()
        intersectionObserver?.disconnect()
        resizeObserver?.disconnect()
        themeObserver.disconnect()
        motionQuery.removeEventListener("change", handleMotionChange)
        document.removeEventListener("visibilitychange", handleVisibilityChange)
        window.removeEventListener("pointermove", handlePointerMove)

        // تحرير الهندسات والمواد لكل كائن في المشهد.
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

        // traverse أعلاه حرّر هندسة ومادة كل جسم، بما فيها الحلقتان المشتركتان
        // في المادة نفسها؛ لا حاجة لتحرير إضافي هنا.
        renderer.dispose()
        // إجبار فقدان سياق WebGL يحرّر ذاكرة GPU فوراً بدل انتظار جامع
        // القمامة، وهو مهم عند التنقل بين الصفحات في تطبيق Next.js.
        renderer.forceContextLoss()
        renderer.domElement.remove()
      }
    }

    // بدء التهيئة دون انتظارها: المكوّن يبقى قابلاً للعرض فوراً.
    // نلتقط أي فشل غير متوقع (مثل فشل تحميل الحزمة) حتى لا يظهر كخطأ غير معالَج.
    void init().catch(() => {
      // لا نعرض شيئاً: خلفية CSS البديلة تبقى كافية.
    })

    // تنظيف عند إزالة المكوّن؛ إذا لم تكتمل init بعد، disposed يمنع البناء.
    return () => {
      disposed = true
      cleanup?.()
    }
  }, [])

  return (
    // الحاوية زخرفية بالكامل: aria-hidden يخفيها عن قارئات الشاشة،
    // و pointer-events-none يضمن أن الأزرار فوقها تبقى قابلة للنقر.
    <div
      ref={containerRef}
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      {/* خلفية CSS بديلة/مساندة: تظهر حتى قبل تحميل Three.js أو إذا فشل WebGL */}
      <div className="hero-aurora absolute inset-0" />
    </div>
  )
}
