import type { Transition } from "motion/react";

export const SPRING_SNAPPY = {
  type: "spring",
  stiffness: 480,
  damping: 34,
  mass: 0.75,
} as const satisfies Transition;
export const SPRING_SMOOTH = {
  type: "spring",
  stiffness: 320,
  damping: 30,
  mass: 0.9,
} as const satisfies Transition;
export const SPRING_LIQUID = {
  type: "spring",
  stiffness: 260,
  damping: 24,
  mass: 0.85,
} as const satisfies Transition;
