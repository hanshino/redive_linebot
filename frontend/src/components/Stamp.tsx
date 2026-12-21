import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/utils";

import { tilt, type StampStatus } from "@/lib/stamps";

type Props = {
  day: number;
  status: StampStatus;
  /** 剛蓋上的章播一次蓋章動畫 */
  fresh?: boolean;
} & (
  | ({ as?: "li" } & ComponentProps<"li">)
  | ({ as: "span" } & ComponentProps<"span">)
  | ({ as: "button" } & ComponentProps<"button">)
);

export default function Stamp({
  day,
  status,
  fresh = false,
  as = "li",
  className,
  ...rest
}: Props) {
  const stamped = status === "signed" || status === "makeup";
  const Comp = as as "li";
  return (
    <Comp
      style={
        stamped
          ? ({
              "--stamp-rot": `${tilt(day)}deg`,
              transform: `rotate(${tilt(day)}deg)`,
            } as CSSProperties)
          : undefined
      }
      className={cn(
        "grid aspect-square place-items-center rounded-full border-2 font-heading",
        stamped && "text-[clamp(0.8rem,3.6vw,1.05rem)] font-black",
        status === "signed" && "border-cherry text-cherry",
        status === "makeup" && "border-currency text-currency",
        status === "today" && "border-dashed border-caramel bg-slot text-xs font-bold",
        status === "missed" && "border-stamp-faded text-xs text-muted-foreground",
        status === "future" && "border-caramel-soft text-xs text-muted-foreground",
        fresh && "motion-safe:animate-stamp motion-reduce:animate-stamp-fade",
        className
      )}
      {...(rest as ComponentProps<"li">)}
    >
      {stamped ? (status === "makeup" ? "補" : "布") : day}
    </Comp>
  );
}
