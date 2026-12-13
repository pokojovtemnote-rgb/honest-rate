import { m, type HTMLMotionProps } from "motion/react";
import { SPRING_SNAPPY } from "./motion";

export function LiquidButton({
  className = "",
  children,
  ...props
}: HTMLMotionProps<"button">) {
  return (
    <m.button
      type="button"
      className={"liquid " + className}
      whileTap={{ scale: 0.965 }}
      transition={SPRING_SNAPPY}
      onPointerMove={(event) => {
        if (event.pointerType === "touch" || event.currentTarget.disabled)
          return;
        const { style } = event.currentTarget;
        // The glint and all button contents are transparent to hit testing.
        style.setProperty("--mx", event.nativeEvent.offsetX + "px");
        style.setProperty("--my", event.nativeEvent.offsetY + "px");
      }}
      {...props}
    >
      {children}
    </m.button>
  );
}
