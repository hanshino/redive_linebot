import type { FlexBubble } from "../../../util/flexNode";
import * as Profile from "./Profile";
import * as Progress from "./Progress";
import * as Subscription from "./Subscription";
import type { SubscriptionPanel } from "./_shared";

export interface MeCards
  extends
    Omit<Profile.ProfileCard, "subscriptionPanel" | "subscriptionBadge">,
    Progress.ProgressCard {
  /** Already sorted by the caller: active first, paused last. */
  subscriptionCards?: readonly SubscriptionPanel[];
}

/**
 * Assemble /me bubbles.
 * 0 or 1 subscription card → 2 bubbles (Profile, Progress), subscription inlined in Profile.
 * 2+ subscription cards → 3 bubbles (Profile with a badge listing the titles, Subscription, Progress).
 */
export function buildBubbles(data: MeCards): FlexBubble[] {
  const cards = data.subscriptionCards ?? [];
  const progress = Progress.build(data);

  if (cards.length <= 1) {
    const [subscriptionPanel = null] = cards;
    return [Profile.build({ ...data, subscriptionPanel, subscriptionBadge: null }), progress];
  }

  const subscriptionBadge = { text: cards.map(c => c.titleText).join(" + ") };
  return [
    Profile.build({ ...data, subscriptionPanel: null, subscriptionBadge }),
    Subscription.build({ panels: cards }),
    progress,
  ];
}
