import { useEffect, useState } from "react";
import type { ContractPost, Language, UserProfile } from "../shared/types";
import { getProfile, getProfilePosts } from "./api";
import { formatAmount, formatDate, shortenAddress } from "./format";

type PageProps = {
  walletOrSlug: string;
  language: Language;
  navigate: (to: string) => void;
};

export function ProfilePage({ walletOrSlug, language, navigate }: PageProps) {
  const copy = copyFor(language);
  const [profile, setProfile] = useState<UserProfile>();
  const [posts, setPosts] = useState<ContractPost[]>([]);
  const [status, setStatus] = useState(copy.loading);

  useEffect(() => {
    let active = true;
    setStatus(copy.loading);
    Promise.all([getProfile(walletOrSlug), getProfilePosts(walletOrSlug)])
      .then(([profileResult, postResult]) => {
        if (!active) return;
        setProfile(profileResult.profile);
        setPosts(postResult.posts);
        setStatus("");
      })
      .catch((cause: unknown) => {
        if (active) setStatus(cause instanceof Error ? cause.message : copy.error);
      });
    return () => {
      active = false;
    };
  }, [copy.error, copy.loading, walletOrSlug]);

  return (
    <div className="detail-grid">
      <section className="panel">
        {status ? <p className="notice">{status}</p> : null}
        {profile ? (
          <div className="profile-head">
            <div className="avatar">WB</div>
            <div>
              <h2>{profile.displayName || shortenAddress(profile.walletAddress)}</h2>
              <p className="mono">{profile.walletAddress}</p>
              {profile.bio ? <p data-user-content="true">{profile.bio}</p> : <p>{copy.defaultProfile}</p>}
            </div>
            <span className="status-pill">{profile.posterType ? copy[profile.posterType] : copy.walletProfile}</span>
          </div>
        ) : null}
        {profile?.websiteUrl ? (
          <p className="notice">
            <a href={profile.websiteUrl} target="_blank" rel="noreferrer" data-user-content="true">
              {profile.websiteUrl}
            </a>
          </p>
        ) : null}
      </section>

      <aside className="panel side-panel">
        <h2>{copy.profileScope}</h2>
        <ul className="plain-list">
          <li>{copy.walletRule}</li>
          <li>{copy.permissionRule}</li>
          <li>{copy.noKycRule}</li>
        </ul>
      </aside>

      <section className="panel full">
        <div className="section-row">
          <div>
            <h2>{copy.posts}</h2>
            <p>{copy.postsBody}</p>
          </div>
          <span className="status-pill">{posts.length}</span>
        </div>
        <div className="post-list">
          {posts.length === 0 ? <p>{copy.noPosts}</p> : null}
          {posts.map((post) => (
            <article className="post-card" key={post.id}>
              <div className="post-title-row">
                <div>
                  <span className="status-pill pill-open">{post.status}</span>
                  <h2 data-user-content="true">{post.title}</h2>
                </div>
                <strong className="amount-block">{formatAmount(post.budgetAmount)} {post.budgetToken}</strong>
              </div>
              <dl className="post-meta">
                <div><dt>{copy.category}</dt><dd>{post.category}</dd></div>
                <div><dt>{copy.deadline}</dt><dd>{formatDate(post.deadline, language)}</dd></div>
                <div><dt>{copy.created}</dt><dd>{formatDate(post.createdAt, language)}</dd></div>
              </dl>
              <button className="button" type="button" onClick={() => navigate(`/contracts/${post.id}`)}>
                {copy.openPost}
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function copyFor(language: Language) {
  return language === "ko"
    ? {
        loading: "프로필을 불러오는 중입니다.",
        error: "프로필을 불러오지 못했습니다.",
        defaultProfile: "아직 공개 프로필을 작성하지 않은 지갑입니다.",
        company: "회사",
        individual: "개인",
        walletProfile: "지갑 프로필",
        profileScope: "프로필 기준",
        walletRule: "프로필은 지갑 주소에 연결된 공개 정보입니다.",
        permissionRule: "권한 판단은 프로필명이 아니라 지갑 주소로 합니다.",
        noKycRule: "별점, KYC, 자동 평판은 MVP 범위 밖입니다.",
        posts: "공개 계약 게시글",
        postsBody: "이 지갑이 게시한 공개 계약만 표시합니다.",
        noPosts: "표시할 공개 계약이 없습니다.",
        category: "카테고리",
        deadline: "마감일",
        created: "게시일",
        openPost: "계약 보기"
      }
    : {
        loading: "Loading profile.",
        error: "Could not load profile.",
        defaultProfile: "This wallet has not created a public profile yet.",
        company: "Company",
        individual: "Individual",
        walletProfile: "Wallet profile",
        profileScope: "Profile scope",
        walletRule: "A profile is public metadata attached to a wallet address.",
        permissionRule: "Permissions are decided by wallet address, not profile name.",
        noKycRule: "Ratings, KYC, and automatic reputation are outside the MVP.",
        posts: "Public contract posts",
        postsBody: "Only public contract posts from this wallet are shown.",
        noPosts: "No public contract posts to show.",
        category: "Category",
        deadline: "Deadline",
        created: "Created",
        openPost: "Open contract"
      };
}
