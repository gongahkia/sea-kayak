"use client"

import { useCallback, useState, useEffect, useRef } from "react"
import { motion, useReducedMotion } from "framer-motion"
import "./globals.css"
import WaveBackground from "./components/WaveBackground"
import BeachScene from "./components/BeachScene"
import ArticleBubble from "./components/ArticleBubble"
import { useSgtAndWeather } from "./lib/weather"
import { useNews } from "./lib/useNews"

export default function Home() {
  const { stories, today, current, seen, preview, paddle, close, recordOpen,
    newsError, newsWarning, storageError, retry } = useNews()
  const [arrived, setArrived] = useState<string | null>(null)
  const infoSectionRef = useRef<HTMLDivElement>(null)
  const shorelineRef = useRef<HTMLCanvasElement>(null)
  const aboutTextRef = useRef<HTMLDivElement>(null)
  const controlsRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const paddleRef = useRef<HTMLButtonElement>(null)
  const { sgtHour, weatherCategory, isNight } = useSgtAndWeather()
  const reducedMotion = useReducedMotion()
  const behavior = reducedMotion ? "instant" : "smooth"

  const dismiss = useCallback(() => {
    close()
    setArrived(null)
    requestAnimationFrame(() => paddleRef.current?.focus({ preventScroll: true }))
  }, [close])

  useEffect(() => {
    // A kayak can be selected while the ocean is partly scrolled out of view.
    if (current) window.scrollTo({ top: 0, behavior: "instant" })
    const handleWheel = (event: WheelEvent) => {
      if (current || event.ctrlKey) return
      if (event.deltaY > 0) infoSectionRef.current?.scrollIntoView({ behavior })
      if (event.deltaY < 0) window.scrollTo({ top: 0, behavior })
    }
    const handleKey = (event: KeyboardEvent) => {
      if (current && event.key === "Escape") dismiss()
    }
    window.addEventListener("keydown", handleKey)
    window.addEventListener("wheel", handleWheel)
    return () => {
      window.removeEventListener("keydown", handleKey)
      window.removeEventListener("wheel", handleWheel)
    }
  }, [current, behavior, dismiss])

  const seenCount = Object.keys(seen).length

  const scrollToInfo = () => {
    infoSectionRef.current?.scrollIntoView({ behavior })
  }

  const textShadow = "none" // v1: no glow
  const textClass = isNight ? "text-white" : "text-sky-900"
  const linkClass = isNight
    ? "text-sky-300 hover:underline font-medium"
    : "text-indigo-600 md:text-indigo-500 hover:underline font-medium"
  const subtleLinkClass = isNight
    ? "text-sky-300 hover:underline"
    : "text-indigo-500 hover:underline"
  const btnBorder = isNight ? "border-slate-600" : "border-black"
  const btnText = isNight ? "text-sky-100" : "text-black"
  const btnBg = isNight ? "bg-slate-800/90" : "bg-white/90"
  const shadowClass = isNight ? "neobrutalist-button-shadow-night" : "neobrutalist-button-shadow"

  return (
    <div className="min-h-screen overflow-y-auto overflow-x-hidden snap-y snap-mandatory">
      <section className="min-h-[100svh] flex items-center justify-center snap-start px-4 relative z-10 pointer-events-none">
        {current ? (
          <ArticleBubble
            key={current.url}
            article={current}
            bubbleRef={previewRef}
            arrived={arrived === current.url}
            today={current === today}
            opened={!!seen[current.url]}
            isNight={isNight}
            onRead={recordOpen}
            onClose={dismiss}
          />
        ) : (
          <div ref={controlsRef} className="home-controls flex flex-col items-center gap-4 md:gap-8 relative w-full max-w-md md:max-w-[500px]">
            <div className="relative w-full md:w-[500px]">
              <div className="neobrutalist-button-container">
                <motion.button
                  ref={paddleRef}
                  id="paddle"
                  type="button"
                  disabled={!today}
                  aria-haspopup="dialog"
                  className={`neobrutalist-button w-full h-14 md:h-16 ${btnBg} ${btnText} border-4 ${btnBorder} rounded-lg font-bold text-base md:text-lg tracking-wide md:tracking-wider disabled:cursor-wait`}
                  initial={{ x: -6, y: -6 }}
                  whileHover={{ x: -3, y: -3 }}
                  whileTap={{ x: 0, y: 0 }}
                  animate={{ x: -6, y: -6 }}
                  onClick={paddle}
                >
                  {today ? "PADDLE THE OCEAN" : newsError ? "NEWS UNAVAILABLE" : "LOADING NEWS…"}
                </motion.button>
                <div className={shadowClass} />
              </div>
            </div>
            {(newsError || newsWarning) && <div role={newsError ? "alert" : "status"} className={`text-center text-sm ${textClass}`}>
              <p>{newsError ? "News links are unavailable. Please try again." : "Showing saved news links. The latest update is unavailable."}</p>
              <button type="button" onClick={retry} className="min-h-11 min-w-24 px-4 underline font-semibold">TRY AGAIN</button>
            </div>}
            {storageError && <p role="status" className={`text-sm text-center ${textClass}`}>Your daily pick and reading history may not be saved on this device.</p>}
            <div className="flex w-full md:w-[500px] gap-4">
              <div className="neobrutalist-button-container w-1/2">
                <motion.button
                  id="island"
                  className={`neobrutalist-button w-full h-14 md:h-16 ${btnBg} ${btnText} border-4 ${btnBorder} rounded-lg font-bold text-base md:text-lg tracking-wide md:tracking-wider relative overflow-hidden cursor-pointer`}
                  initial={{ x: -6, y: -6 }}
                  whileHover={{ x: -3, y: -3 }}
                  whileTap={{ x: 0, y: 0 }}
                  animate={{ x: -6, y: -6 }}
                  onClick={() =>
                    window.open("https://github.com/gongahkia/sea-kayak#coverage", "_blank")
                  }
                >
                  <div className="absolute inset-0 flex items-center justify-center z-10">
                    ADD AN ISLAND
                  </div>
                </motion.button>
                <div className={shadowClass}></div>
              </div>
              <div className="neobrutalist-button-container w-1/2">
                <motion.button
                  id="info"
                  className={`neobrutalist-button w-full h-14 md:h-16 ${btnBg} ${btnText} border-4 ${btnBorder} rounded-lg font-bold text-base md:text-lg tracking-wide md:tracking-wider relative overflow-hidden cursor-pointer`}
                  initial={{ x: -6, y: -6 }}
                  whileHover={{ x: -3, y: -3 }}
                  whileTap={{ x: 0, y: 0 }}
                  animate={{ x: -6, y: -6 }}
                  onClick={scrollToInfo}
                >
                  <div className="absolute inset-0 flex items-center justify-center z-10">INFO</div>
                </motion.button>
                <div className={shadowClass}></div>
              </div>
            </div>
            {seenCount > 0 && (
              <p className={`text-xs italic opacity-75 tabular-nums -mt-2 md:-mt-5 ${textClass}`}>
                Paddled {seenCount} {seenCount === 1 ? "article" : "articles"} in the last 7 days
              </p>
            )}
          </div>
        )}
      </section>

      <WaveBackground
        sgtHour={sgtHour}
        weatherCategory={weatherCategory}
        stories={stories}
        current={current}
        onPreview={preview}
        onArrival={setArrived}
        onDismiss={dismiss}
        shorelineRef={shorelineRef}
        aboutTextRef={aboutTextRef}
        controlsRef={controlsRef}
        previewRef={previewRef}
      />

      <section
        ref={infoSectionRef}
        className={`min-h-screen flex flex-col items-center justify-center ${textClass} relative snap-start px-4 py-16 z-10`}
        style={{ textShadow }}
      >
        <div ref={aboutTextRef} className="max-w-2xl text-center space-y-4 md:space-y-6 w-full px-4">
          <p className="text-base md:text-lg leading-relaxed">
            The internet was supposed to make our lives easier.
            <br />
            <br />
            These days, there is just too much noise out there.
            <br />
            <br />
            Navigating the modern web for <i>timely legal news</i> has become an unnecessarily
            daunting task.
            <br />
            <br />
            <code className={isNight ? "text-sky-200" : ""}>Sea Kayak</code> is my attempt to
            restore some sanity to the web.
            <br />
            <br />
            Have a good time out there, Sea Kayaker.
            <br />
            <br />
            ~{" "}
            <a href="https://gabrielongzm.com" className={linkClass}>
              Gabriel Ong
            </a>
          </p>
        </div>

        <BeachScene isNight={isNight} weatherCategory={weatherCategory} canvasRef={shorelineRef} />

        <div className={`absolute bottom-4 md:bottom-8 text-sm text-center w-full px-4 z-10 ${isNight ? "text-white" : "text-sky-900"}`}>
          <p className="text-xs md:text-sm">
            Source code{" "}
            <a
              href="https://github.com/gongahkia/sea-kayak"
              target="_blank"
              rel="noopener noreferrer"
              className={subtleLinkClass}
            >
              here
            </a>
.
          </p>
          <p className="mt-2 md:mt-4 text-[0.7rem] md:text-xs">
            &copy; 2025 Sea Kayak. All rights reserved.
          </p>
        </div>
      </section>
    </div>
  )
}
