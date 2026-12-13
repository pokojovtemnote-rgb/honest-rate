import {
  LazyMotion,
  MotionConfig,
  domMax,
  AnimatePresence,
  m,
  useReducedMotion,
} from "motion/react";
import type { ReactNode } from "react";
import { SPRING_SMOOTH } from "./motion";
import { Icon } from "./Icon";

export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">
        <div className="hr tabular-nums">{children}</div>
      </MotionConfig>
    </LazyMotion>
  );
}

export function Chevron({ expanded }: { expanded: boolean }) {
  return (
    <m.span
      initial={false}
      animate={{ rotate: expanded ? 180 : 0 }}
      transition={SPRING_SMOOTH}
    >
      <Icon name="down" />
    </m.span>
  );
}

export function Reveal({
  expanded,
  children,
}: {
  expanded: boolean;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {expanded && (
        <m.div
          className="reveal"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={reduced ? { duration: 0 } : SPRING_SMOOTH}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}
