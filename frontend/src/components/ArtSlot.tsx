import { ImageIcon } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { art, type ArtName } from "@/art";
import { cn } from "@/lib/utils";

const isVideo = (src: string) => /\.(webm|mp4)$/i.test(src);

// 插圖位：素材還沒到時保留固定長寬比的空位，換圖時版面不跳。
// fluid：長寬比交給 className（例如 aspect-video md:aspect-[3/1]）。
// 開發模式在空位上標用途與建議尺寸，正式環境只留底紋。
interface Props {
  name: ArtName;
  className?: string;
  /** 開發模式在空位上標用途與尺寸 */
  label?: boolean;
  /** 放在深色舞台上 */
  dark?: boolean;
  fluid?: boolean;
}

export default function ArtSlot({
  name,
  className,
  label = true,
  dark = false,
  fluid = false,
}: Props) {
  const a = art[name];
  const reduce = useReducedMotion();
  const style = fluid ? undefined : { aspectRatio: a.ratio };

  if (a.src) {
    return isVideo(a.src) ? (
      <video
        src={a.src}
        autoPlay={!reduce}
        muted
        loop
        playsInline
        aria-hidden="true"
        className={cn("object-cover", className)}
        style={style}
      />
    ) : (
      <img
        src={a.src}
        alt=""
        loading="lazy"
        decoding="async"
        className={cn("object-cover", className)}
        style={style}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      style={style}
      className={cn(
        "relative grid place-items-center overflow-hidden border-2 border-dashed",
        "bg-[repeating-linear-gradient(135deg,transparent_0_10px,color-mix(in_oklab,var(--caramel)_14%,transparent)_10px_20px)] bg-size-[28px_28px] motion-safe:animate-[art-drift_6s_linear_infinite]",
        dark ? "border-custard/60 text-custard/80" : "border-caramel/50 bg-slot text-currency/70",
        className
      )}
    >
      {label && import.meta.env.DEV ? (
        <span className="grid justify-items-center gap-1 p-2 text-center text-[11px] leading-tight">
          <ImageIcon className="size-5" />
          <span className="font-heading font-bold">{name}</span>
          <span>{a.size}</span>
        </span>
      ) : (
        <ImageIcon className="size-5 opacity-60" />
      )}
    </div>
  );
}
