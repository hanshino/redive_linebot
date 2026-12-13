import { useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { CheckIcon } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import LoadError from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import useApiData from "@/hooks/useApiData";
import api from "@/lib/api";
import { apiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { Face } from "@/pages/Rankings/Podium";
import type { GroupConfigState, GroupFeature } from "@/types/api";
import { field, frame, get, isPicture } from "./shared";

// 設定（管理員）：功能開關、Bot 的名字頭像、歡迎詞、Discord 轉發。
// 每一塊各自存檔；開關按下就存，失敗退回。

const opts = { skipForbiddenRedirect: true };
const DISCORD = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export default function Settings({ groupId }: { groupId: string }) {
  const data = useApiData(
    () =>
      Promise.all([
        get<GroupFeature[]>("/api/group-config"),
        get<GroupConfigState>(`/api/groups/${groupId}/config`),
      ]),
    true,
    [groupId]
  );

  if (data.loading) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-96 rounded-[1.25rem]" />
        <Skeleton className="h-96 rounded-[1.25rem]" />
      </div>
    );
  }
  if (!data.data) return <LoadError message="群組設定載入失敗。" onRetry={data.reload} />;

  const [features, cfg] = data.data;
  const base = `/api/groups/${groupId}`;
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Features base={base} features={features} initial={cfg.GroupConfig ?? {}} />
      <div className="grid gap-4">
        <Sender base={base} initial={cfg.Sender ?? {}} />
        <Welcome base={base} initial={cfg.WelcomeMessage ?? ""} />
        <Discord base={base} linked={!!cfg.DiscordWebhook} />
      </div>
    </div>
  );
}

function Block({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className={cn(frame, "grid gap-3 p-4")}>
      <h2 id={id} className="font-heading text-lg font-black">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Features({
  base,
  features,
  initial,
}: {
  base: string;
  features: GroupFeature[];
  initial: Record<string, string>;
}) {
  const [config, setConfig] = useState(initial);
  const toggle = (f: GroupFeature, on: boolean) => {
    const prev = config[f.name];
    setConfig(c => ({ ...c, [f.name]: on ? "Y" : "N" }));
    api.put(`${base}/features/${f.name}/${on ? 1 : 0}`, null, opts).catch(() => {
      setConfig(c => ({ ...c, [f.name]: prev }));
      toast.error(`「${f.title}」沒切換成功，請稍後再試`);
    });
  };
  return (
    <Block title="功能開關" id="set-features">
      <ul>
        {features.map(f => (
          <li
            key={f.name}
            className="flex min-h-16 items-center gap-3 border-t border-dashed border-caramel-soft py-2.5 first:border-0 first:pt-0"
          >
            <div className="min-w-0 flex-1">
              <p className="font-heading font-bold">{f.title}</p>
              <p className="text-xs text-muted-foreground">{f.description}</p>
            </div>
            <Switch
              size="lg"
              checked={config[f.name] === "Y"}
              onCheckedChange={on => toggle(f, on)}
              aria-label={f.title}
            />
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Sender({ base, initial }: { base: string; initial: GroupConfigState["Sender"] }) {
  const [saved, setSaved] = useState({ name: initial.name ?? "", iconUrl: initial.iconUrl ?? "" });
  const [name, setName] = useState(saved.name);
  const [icon, setIcon] = useState(saved.iconUrl);
  const [busy, setBusy] = useState(false);
  const ids = { name: useId(), icon: useId() };
  const nameErr = name.length > 20 ? "最多 20 個字" : null;
  const iconErr = icon.trim() && !isPicture(icon) ? "要是 https 的 .jpg 或 .png" : null;
  const dirty = name !== saved.name || icon.trim() !== saved.iconUrl;

  const save = () => {
    setBusy(true);
    const body = { name: name.trim(), iconUrl: icon.trim() };
    api
      .put(`${base}/sender`, body, opts)
      .then(() => {
        setSaved(body);
        toast.success("Bot 的樣子換好了");
      })
      .catch(() => toast.error("沒存成，請稍後再試"))
      .finally(() => setBusy(false));
  };

  return (
    <Block title="Bot 在這群的樣子" id="set-sender">
      <div className="flex items-center gap-3 rounded-2xl bg-muted/60 p-3">
        <Face
          src={isPicture(icon) ? icon.trim() : null}
          name={name || "布丁"}
          className="size-11 bg-custard text-on-custard"
        />
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{name.trim() || "布丁機器人"}</p>
          <p className="w-fit rounded-2xl rounded-tl-sm bg-card px-3 py-1.5 text-sm">我在這裡！</p>
        </div>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={ids.name} className="font-heading text-sm font-bold">
          名字
        </label>
        <input
          id={ids.name}
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="空白就用原本的名字"
          aria-invalid={!!nameErr}
          className={field}
        />
        {nameErr && <p className="text-sm text-destructive">{nameErr}</p>}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={ids.icon} className="font-heading text-sm font-bold">
          頭像網址
        </label>
        <input
          id={ids.icon}
          type="url"
          inputMode="url"
          value={icon}
          onChange={e => setIcon(e.target.value)}
          placeholder="https://…/face.png"
          aria-invalid={!!iconErr}
          className={field}
        />
        {iconErr && <p className="text-sm text-destructive">{iconErr}</p>}
      </div>
      <Button
        className="justify-self-end"
        variant={dirty ? "default" : "outline"}
        disabled={!dirty || !!nameErr || !!iconErr || busy}
        onClick={save}
      >
        {busy ? "儲存中…" : "儲存"}
      </Button>
    </Block>
  );
}

const VARS = [
  { token: "{UserName}", label: "新成員名字" },
  { token: "{GroupName}", label: "群組名稱" },
];

function Welcome({ base, initial }: { base: string; initial: string }) {
  const [saved, setSaved] = useState(initial);
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  // 插在游標處（有選字就取代），不是一律接在最後
  const insert = (token: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + token + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = () => {
    setBusy(true);
    api
      .post(`${base}/welcome-message`, { message: text }, opts)
      .then(() => {
        setSaved(text);
        toast.success(text.trim() ? "歡迎詞存好了" : "不再發歡迎詞");
      })
      .catch(() => toast.error("沒存成，內容還在，請稍後再試"))
      .finally(() => setBusy(false));
  };

  return (
    <Block title="新成員歡迎詞" id="set-welcome">
      <label htmlFor={id} className="sr-only">
        歡迎詞
      </label>
      <textarea
        id={id}
        ref={ref}
        rows={4}
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder="空白就不發"
        className={cn(field, "py-2")}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="插入" className="flex flex-wrap gap-2">
          {VARS.map(v => (
            <Button key={v.token} size="sm" variant="outline" onClick={() => insert(v.token)}>
              + {v.label}
            </Button>
          ))}
        </div>
        <Button
          variant={text !== saved ? "default" : "outline"}
          disabled={text === saved || busy}
          onClick={save}
        >
          {busy ? "儲存中…" : "儲存"}
        </Button>
      </div>
    </Block>
  );
}

// Discord：存著的網址從不回填（非管理員拿到的是遮過的值），要換就重新貼一次
function Discord({ base, linked: initial }: { base: string; linked: boolean }) {
  const [linked, setLinked] = useState(initial);
  const [editing, setEditing] = useState(!initial);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [unlink, setUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [unlinkErr, setUnlinkErr] = useState<string | null>(null);
  const id = useId();
  const value = url.trim();
  const ok = DISCORD.test(value);

  const test = () => {
    setBusy("test");
    api
      .post("/api/discord/webhook-test", { webhook: value }, opts)
      .then(() => toast.success("送出測試訊息了，到 Discord 頻道看看"))
      .catch(() => toast.error("Discord 沒收到，確認網址再試一次"))
      .finally(() => setBusy(null));
  };

  const save = () => {
    setBusy("save");
    api
      .post(`${base}/discord-webhook`, { webhook: value }, opts)
      .then(() => {
        setLinked(true);
        setEditing(false);
        setUrl("");
        toast.success("接上 Discord 了");
      })
      .catch(err =>
        toast.error(
          apiError(err).code === "invalid_webhook"
            ? "這不是 Discord 的 Webhook 網址"
            : "沒存成，請稍後再試"
        )
      )
      .finally(() => setBusy(null));
  };

  const remove = () => {
    setUnlinking(true);
    setUnlinkErr(null);
    api
      .delete(`${base}/discord-webhook`, opts)
      .then(() => {
        setLinked(false);
        setEditing(true);
        setUnlink(false);
        toast.success("不再轉發到 Discord");
      })
      .catch(() => setUnlinkErr("沒解除成功，請稍後再試"))
      .finally(() => setUnlinking(false));
  };

  return (
    <Block title="轉發到 Discord" id="set-discord">
      {linked && (
        <p className="flex items-center gap-2 font-heading font-bold">
          <CheckIcon aria-hidden="true" className="size-5 text-success" />
          已設定
        </p>
      )}
      {linked && !editing && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="destructive" onClick={() => setUnlink(true)}>
            解除
          </Button>
          <Button variant="outline" onClick={() => setEditing(true)}>
            換一個
          </Button>
        </div>
      )}
      {editing && (
        <>
          <div className="grid gap-1.5">
            <label htmlFor={id} className="font-heading text-sm font-bold">
              {linked ? "新的 Webhook 網址" : "Webhook 網址"}
            </label>
            <input
              id={id}
              type="url"
              inputMode="url"
              autoComplete="off"
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://discord.com/api/webhooks/…"
              aria-invalid={!!value && !ok}
              className={cn(field, "font-mono text-sm")}
            />
            {!!value && !ok && (
              <p className="text-sm text-destructive">這不是 Discord 的 Webhook 網址</p>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {linked && (
              <Button variant="ghost" onClick={() => (setEditing(false), setUrl(""))}>
                取消
              </Button>
            )}
            <Button variant="outline" disabled={!ok || !!busy} onClick={test}>
              {busy === "test" ? "測試中…" : "送測試訊息"}
            </Button>
            <Button disabled={!ok || !!busy} onClick={save}>
              {busy === "save" ? "儲存中…" : "儲存"}
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={unlink}
        onOpenChange={setUnlink}
        title="解除 Discord 轉發？"
        description="這群的訊息不會再送到 Discord。"
        confirmText="解除"
        destructive
        busy={unlinking}
        error={unlinkErr}
        onConfirm={remove}
      />
    </Block>
  );
}
