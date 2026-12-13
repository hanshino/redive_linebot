import { GemIcon, LogInIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import LoadError from "@/components/LoadError";
import type { ApiData } from "@/hooks/useApiData";
import type { PrestigeStatus, Profile, SigninMonth } from "@/types/api";

// 累積 EXP 到 Lv.100 的大約總量（round(13 * level^2)，level 100）。
const APPROX_MAX_EXP = 130_000;

interface Props {
  loggedIn: boolean;
  login: () => void;
  profile: Profile | null;
  prestige: ApiData<PrestigeStatus>;
  signins: ApiData<SigninMonth>;
}

export default function PlayerStrip({ loggedIn, login, profile, prestige, signins }: Props) {
  if (!loggedIn) {
    return (
      <div className="grid gap-3 rounded-[20px] border-2 border-caramel bg-card p-4 md:flex md:items-center md:justify-between">
        <h1 className="text-2xl font-black whitespace-nowrap">歡迎光臨布丁屋</h1>
        <Button size="lg" onClick={login}>
          <LogInIcon data-icon="inline-start" /> 登入看你的集點卡
        </Button>
      </div>
    );
  }
  if (prestige.loading || signins.loading) {
    return (
      <div className="flex items-center gap-3">
        <Skeleton className="size-15 rounded-full" />
        <div className="grid flex-1 gap-2">
          <Skeleton className="h-6 w-3/5" />
          <Skeleton className="h-2.5" />
        </div>
      </div>
    );
  }
  if (!prestige.data || !signins.data) {
    const retry = () => {
      if (prestige.error) prestige.reload();
      if (signins.error) signins.reload();
    };
    return <LoadError message="玩家資料載入失敗，請稍後再試。" onRetry={retry} />;
  }

  const level = Number(prestige.data.currentLevel) || 0;
  const exp = Number(prestige.data.currentExp) || 0;
  const pct = level >= 100 ? 100 : Math.min((exp / APPROX_MAX_EXP) * 100, 100);
  const balance = Number(signins.data.godStoneBalance) || 0;

  return (
    <section className="flex min-w-0 items-center gap-3 rounded-[20px] border-2 border-caramel bg-card p-3 md:p-4">
      <Avatar className="size-15 shrink-0 border-[3px] border-custard">
        <AvatarImage src={profile?.pictureUrl} alt="" />
        <AvatarFallback className="bg-miyako text-xl text-white">
          {profile?.displayName?.[0] ?? "布"}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-bold">
          {profile?.displayName ?? "冒險者"}{" "}
          <span className="text-sm text-muted-foreground">Lv.{level}</span>
        </h1>
        <div
          role="progressbar"
          aria-label="距離 Lv.100 的經驗值"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
          className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-gradient-to-b from-[#b8661f] to-currency"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {exp.toLocaleString()} / {APPROX_MAX_EXP.toLocaleString()} EXP
        </p>
      </div>
      <p
        aria-label={`女神石 ${balance.toLocaleString()}`}
        className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-caramel px-3 font-heading text-sm font-bold text-custard dark:bg-currency-bg"
      >
        <GemIcon className="size-4" aria-hidden="true" />
        {balance.toLocaleString()}
      </p>
    </section>
  );
}
