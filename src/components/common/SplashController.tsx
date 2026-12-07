"use client";

import React, { useState, useEffect } from "react";
import { AnimatePresence } from "framer-motion";
import { SplashScreen, SplashOptionType } from "./SplashScreen";

export default function SplashController({ children }: { children: React.ReactNode }) {
  const [showSplash, setShowSplash] = useState(false);
  const [activeOption, setActiveOption] = useState<SplashOptionType>("option1");

  useEffect(() => {
    // Check if splash was already shown in this session
    const hasShownSplash = sessionStorage.getItem("aspireMint_splash_shown");

    if (!hasShownSplash) {
      setShowSplash(true);

      // Fetch dynamic configuration from API
      fetch("/api/splash-config")
        .then((res) => res.json())
        .then((data) => {
          if (data?.success && data.config?.activeOption) {
            setActiveOption(data.config.activeOption as SplashOptionType);
          }
        })
        .catch(() => {});

      const timer = setTimeout(() => {
        setShowSplash(false);
        sessionStorage.setItem("aspireMint_splash_shown", "true");
      }, 2400);

      return () => {
        clearTimeout(timer);
      };
    }
  }, []);

  return (
    <>
      <AnimatePresence mode="wait">
        {showSplash && (
          <SplashScreen
            key="active-splash"
            activeOption={activeOption}
            soundEnabled={false}
            onComplete={() => {
              setShowSplash(false);
              sessionStorage.setItem("aspireMint_splash_shown", "true");
            }}
          />
        )}
      </AnimatePresence>

      <div className={showSplash ? "hidden" : "block"}>{children}</div>
    </>
  );
}
