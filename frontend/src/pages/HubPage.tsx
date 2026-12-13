import { Link } from "react-router";
import { ChevronRightIcon } from "lucide-react";
import useLiff from "@/context/useLiff";
import { canSee, hubs, type HubKey } from "@/nav";
import ArtSlot from "@/components/ArtSlot";
import type { ArtName } from "@/art";

type SectionHub = Exclude<HubKey, "home">;
const HUB_ART: Record<SectionHub, ArtName> = {
  games: "hubGames",
  me: "hubMe",
  trading: "hubTrading",
  community: "hubCommunity",
};

// 入口頁：手機點底部分頁進來，看到這一類的所有功能。
export default function HubPage({ hubKey }: { hubKey: SectionHub }) {
  const { loggedIn, login } = useLiff();
  const hub = hubs.find(h => h.key === hubKey)!;
  const visible = hub.items.filter(i => canSee(i, { loggedIn }));
  const hidden = hub.items.length - visible.length;

  return (
    <section aria-labelledby="hub-heading" className="mx-auto max-w-2xl">
      <div className="relative mb-4 overflow-hidden rounded-[20px] border-2 border-caramel">
        <ArtSlot name={HUB_ART[hubKey]} className="w-full border-0" />
        <h1
          id="hub-heading"
          className="absolute bottom-3 left-3 rounded-full bg-custard px-4 py-1 text-2xl font-black text-on-custard"
        >
          {hub.label}
        </h1>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {visible.map(item => (
          <li key={item.path}>
            <Link
              to={item.path}
              className="flex min-h-16 items-center gap-3 rounded-[18px] border-2 border-caramel bg-card px-4 transition-colors hover:bg-slot active:scale-[0.99]"
            >
              <item.icon className="size-6 text-currency" aria-hidden="true" />
              <span className="flex-1 font-heading text-base font-bold">{item.label}</span>
              <ChevronRightIcon className="size-5 opacity-50" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {!loggedIn && hidden > 0 && (
        <button
          onClick={login}
          className="mt-4 w-full rounded-[18px] border-2 border-dashed border-caramel bg-slot px-4 py-3 text-left font-heading font-bold"
        >
          登入後還有 {hidden} 項功能
        </button>
      )}
    </section>
  );
}
