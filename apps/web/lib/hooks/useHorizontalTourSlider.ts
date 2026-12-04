"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { noteTourSliderMotion } from "@/lib/ui/tourSliderMotion";

export function useHorizontalTourSlider(itemCount: number, enabled = true) {
  const sliderRef = useRef<HTMLDivElement>(null);
  const scrollTarget = useRef<number | null>(null);
  const [navigation, setNavigation] = useState({ left: false, right: false });

  useEffect(() => {
    const element = sliderRef.current;
    if (!element || !enabled) {
      setNavigation(previous => previous.left || previous.right ? { left: false, right: false } : previous);
      return;
    }

    let frame = 0;
    let settleTimer = 0;
    let maxScroll = 0;
    let previousLeft: boolean | undefined;
    let previousRight: boolean | undefined;

    const updateNavigation = () => {
      frame = 0;
      const left = element.scrollLeft > 4;
      const right = element.scrollLeft < maxScroll - 4;
      // Keep React and card rendering out of the normal scroll path.
      if (left === previousLeft && right === previousRight) return;
      previousLeft = left;
      previousRight = right;
      setNavigation(previous => previous.left === left && previous.right === right ? previous : { left, right });
    };
    const scheduleUpdate = () => {
      if (!frame) frame = window.requestAnimationFrame(updateNavigation);
    };
    const handleScroll = () => {
      noteTourSliderMotion();
      if (scrollTarget.current !== null && Math.abs(element.scrollLeft - scrollTarget.current) < 1) {
        scrollTarget.current = null;
      }
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => { scrollTarget.current = null; }, 200);
      scheduleUpdate();
    };
    const cancelTarget = () => { scrollTarget.current = null; };
    const measure = () => {
      // Geometry only changes with content or size, not on every scroll event.
      maxScroll = Math.max(0, element.scrollWidth - element.clientWidth);
      scheduleUpdate();
    };

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", handleScroll, { passive: true });
    element.addEventListener("wheel", cancelTarget, { passive: true });
    element.addEventListener("pointerdown", cancelTarget, { passive: true });
    element.addEventListener("keydown", cancelTarget);
    window.addEventListener("resize", measure);
    measure();

    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", handleScroll);
      element.removeEventListener("wheel", cancelTarget);
      element.removeEventListener("pointerdown", cancelTarget);
      element.removeEventListener("keydown", cancelTarget);
      window.removeEventListener("resize", measure);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      scrollTarget.current = null;
    };
  }, [itemCount, enabled]);

  const scroll = useCallback((direction: "left" | "right") => {
    const element = sliderRef.current;
    const card = element?.querySelector<HTMLElement>("article");
    if (!element || !card) return;

    const gap = Number.parseFloat(window.getComputedStyle(element).columnGap) || 0;
    const amount = card.getBoundingClientRect().width + gap;
    const maximum = Math.max(0, element.scrollWidth - element.clientWidth);
    const target = Math.max(0, Math.min(maximum, (scrollTarget.current ?? element.scrollLeft) + (direction === "left" ? -amount : amount)));
    scrollTarget.current = target;
    noteTourSliderMotion();
    element.scrollTo({
      left: target,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, []);

  return { sliderRef, canScrollLeft: navigation.left, canScrollRight: navigation.right, scroll };
}
