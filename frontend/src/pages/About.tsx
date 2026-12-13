import { useEffect } from "react";
import { Link } from "react-router";
import {
  ChevronRightIcon,
  CodeXmlIcon,
  ExternalLinkIcon,
  HeartHandshakeIcon,
  NewspaperIcon,
  UsersRoundIcon,
  type LucideIcon,
} from "lucide-react";
import PageHeader from "@/components/PageHeader";
import useLiff from "@/context/useLiff";
import { externalLinks } from "@/nav";

// 站務：布丁屋在外面的地方（更新串、粉絲團、原始碼）。擁有者多一列贊助帳本。
// 從帳號選單進來；原本這排連結擠在選單最底下。

const ICONS: Record<string, LucideIcon> = {
  "forum.gamer.com.tw": NewspaperIcon,
  "www.facebook.com": UsersRoundIcon,
  "github.com": CodeXmlIcon,
};

export default function About() {
  const { profile } = useLiff();
  const owner = profile?.canManageSponsorship === true;

  useEffect(() => {
    document.title = "關於布丁屋";
  }, []);

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <PageHeader title="關於布丁屋" art="shopkeeper" />

      <ul className="divide-y divide-dashed divide-caramel-soft overflow-hidden rounded-[20px] border-2 border-caramel bg-card">
        {externalLinks.map(l => {
          const host = new URL(l.url).hostname;
          const Icon = ICONS[host] ?? ExternalLinkIcon;
          return (
            <li key={l.url}>
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-14 items-center gap-3 px-4 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted [&_svg]:shrink-0"
              >
                <Icon aria-hidden="true" className="size-5 text-caramel dark:text-custard" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{l.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{host}</span>
                </span>
                <ExternalLinkIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                <span className="sr-only">（另開新視窗）</span>
              </a>
            </li>
          );
        })}
      </ul>

      {owner && (
        <section aria-labelledby="about-owner" className="grid gap-2">
          <h2 id="about-owner" className="font-heading text-sm font-bold text-muted-foreground">
            站務
          </h2>
          <Link
            to="/owner/sponsorships"
            className="flex min-h-14 items-center gap-3 px-4 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted [&_svg]:shrink-0 rounded-[20px] border-2 border-caramel bg-card"
          >
            <HeartHandshakeIcon aria-hidden="true" className="size-5 text-cherry" />
            <span className="flex-1 font-medium">贊助帳本</span>
            <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          </Link>
        </section>
      )}
    </div>
  );
}
