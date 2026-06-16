import type { TranslationKey } from "./i18n";

export type RouteId =
  | "home"
  | "contracts"
  | "contractDetail"
  | "profile"
  | "messages"
  | "post"
  | "agreementNew"
  | "agreement"
  | "me"
  | "mePosts"
  | "meWork"
  | "meFunding"
  | "meApprovals"
  | "mePayouts"
  | "disputes"
  | "disputeEvidence"
  | "disputeResolutions"
  | "wallet";

export type AppRoute = {
  id: RouteId;
  path: string;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  navKey?: TranslationKey;
  navGroup?: "contracts" | "post" | "messages" | "me" | "wallet";
};

export const routes: AppRoute[] = [
  { id: "home", path: "/", titleKey: "home.title", bodyKey: "home.body" },
  {
    id: "contracts",
    path: "/contracts",
    titleKey: "contracts.title",
    bodyKey: "contracts.body",
    navKey: "nav.contracts",
    navGroup: "contracts"
  },
  {
    id: "contractDetail",
    path: "/contracts/:postId",
    titleKey: "contractDetail.title",
    bodyKey: "contractDetail.body",
    navGroup: "contracts"
  },
  {
    id: "profile",
    path: "/profiles/:walletOrSlug",
    titleKey: "profile.title",
    bodyKey: "profile.body"
  },
  {
    id: "messages",
    path: "/messages/:threadId?",
    titleKey: "messages.title",
    bodyKey: "messages.body",
    navKey: "nav.messages",
    navGroup: "messages"
  },
  {
    id: "post",
    path: "/post-contract",
    titleKey: "post.title",
    bodyKey: "post.body",
    navKey: "nav.post",
    navGroup: "post"
  },
  {
    id: "agreementNew",
    path: "/agreements/new",
    titleKey: "agreementNew.title",
    bodyKey: "agreementNew.body"
  },
  {
    id: "agreement",
    path: "/agreements/:agreementId",
    titleKey: "agreement.title",
    bodyKey: "agreement.body"
  },
  {
    id: "me",
    path: "/me",
    titleKey: "me.title",
    bodyKey: "me.body",
    navKey: "nav.me",
    navGroup: "me"
  },
  {
    id: "mePosts",
    path: "/me/posts",
    titleKey: "me.posts.title",
    bodyKey: "me.posts.body",
    navGroup: "me"
  },
  {
    id: "meWork",
    path: "/me/work",
    titleKey: "me.work.title",
    bodyKey: "me.work.body",
    navGroup: "me"
  },
  {
    id: "meFunding",
    path: "/me/funding",
    titleKey: "me.funding.title",
    bodyKey: "me.funding.body",
    navGroup: "me"
  },
  {
    id: "meApprovals",
    path: "/me/approvals",
    titleKey: "me.approvals.title",
    bodyKey: "me.approvals.body",
    navGroup: "me"
  },
  {
    id: "mePayouts",
    path: "/me/payouts",
    titleKey: "me.payouts.title",
    bodyKey: "me.payouts.body",
    navGroup: "me"
  },
  {
    id: "disputes",
    path: "/me/disputes",
    titleKey: "disputes.title",
    bodyKey: "disputes.body",
    navGroup: "me"
  },
  {
    id: "disputeEvidence",
    path: "/me/disputes/evidence",
    titleKey: "disputes.evidence.title",
    bodyKey: "disputes.evidence.body",
    navGroup: "me"
  },
  {
    id: "disputeResolutions",
    path: "/me/disputes/resolutions",
    titleKey: "disputes.resolutions.title",
    bodyKey: "disputes.resolutions.body",
    navGroup: "me"
  },
  {
    id: "wallet",
    path: "/wallet",
    titleKey: "wallet.title",
    bodyKey: "wallet.body",
    navKey: "nav.wallet",
    navGroup: "wallet"
  }
];

const navIds: RouteId[] = ["contracts", "post", "messages", "me", "wallet"];

export const navRoutes = navIds.map((id) => routes.find((route) => route.id === id)).filter(Boolean) as AppRoute[];

export function resolveRoute(pathname: string) {
  const normalized = normalizePath(pathname);
  if (normalized === "/") return routes[0];
  return routes.find((route) => matchRoute(route.path, normalized)) || routes[0];
}

export function routeParams(route: AppRoute, pathname: string) {
  const patternParts = normalizePath(route.path).split("/").filter(Boolean);
  const pathParts = normalizePath(pathname).split("/").filter(Boolean);
  const params: Record<string, string> = {};
  patternParts.forEach((part, index) => {
    if (part.startsWith(":")) {
      params[part.replace(":", "").replace("?", "")] = pathParts[index] || "";
    }
  });
  return params;
}

export function routeUrl(route: AppRoute) {
  if (route.id === "contractDetail") return "/contracts";
  if (route.id === "profile") return "/me";
  if (route.id === "messages") return "/messages";
  if (route.id === "agreement") return "/me";
  return route.path.replace("/:threadId?", "");
}

function normalizePath(pathname: string) {
  const path = pathname.replace(/\/+$/, "");
  return path || "/";
}

function matchRoute(pattern: string, pathname: string) {
  const patternParts = normalizePath(pattern).split("/").filter(Boolean);
  const pathParts = pathname.split("/").filter(Boolean);
  if (patternParts.length !== pathParts.length) {
    const optional = patternParts.at(-1)?.endsWith("?");
    if (!optional || patternParts.length - 1 !== pathParts.length) return false;
  }
  return patternParts.every((part, index) => part.startsWith(":") || part.replace("?", "") === pathParts[index]);
}
