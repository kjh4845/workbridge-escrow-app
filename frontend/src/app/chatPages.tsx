import { useEffect, useMemo, useState } from "react";
import type { ChatMessage, ChatThread, Language } from "../shared/types";
import { getMessages, getThreads, sendMessage, startThread } from "./api";
import { formatDate, shortenAddress } from "./format";
import type { TranslationKey } from "./i18n";
import { createSessionApiHeaders, type WalletState } from "./wallet";

type PageProps = {
  threadId?: string;
  language: Language;
  navigate: (to: string) => void;
  t: (key: TranslationKey) => string;
  wallet: WalletState;
};

export function MessagesPage({ threadId, language, navigate, t, wallet }: PageProps) {
  const copy = copyFor(language);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const activeThread = useMemo(
    () => threads.find((thread) => thread.id === threadId) || undefined,
    [threadId, threads]
  );

  async function loadThreads(silent = false) {
    setError("");
    if (!silent) setStatus(copy.loadingThreads);
    if (!wallet.address) {
      setStatus(copy.walletRequired);
      return;
    }
    try {
      const authHeaders = await createSessionApiHeaders(wallet.address);
      const result = await getThreads(authHeaders);
      setThreads(result.threads);
      if (!silent) setStatus(result.threads.length ? "" : copy.noThreads);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
      if (!silent) setStatus("");
    }
  }

  async function loadMessages(nextThreadId = threadId, silent = false) {
    setError("");
    if (!nextThreadId) {
      if (!silent) setStatus(copy.chooseThread);
      return;
    }
    if (!wallet.address) {
      setStatus(copy.walletRequired);
      return;
    }
    if (!silent) setStatus(copy.loadingMessages);
    try {
      const authHeaders = await createSessionApiHeaders(wallet.address);
      const result = await getMessages(nextThreadId, authHeaders);
      setMessages(result.messages);
      if (!silent) setStatus("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
      if (!silent) setStatus("");
    }
  }

  async function submitMessage() {
    const body = draft.trim();
    if (!body) {
      setError(copy.emptyMessage);
      return;
    }
    if (!threadId || !wallet.address) {
      setStatus(copy.walletRequired);
      return;
    }
    setError("");
    setStatus(copy.sending);
    try {
      const authHeaders = await createSessionApiHeaders(wallet.address);
      const result = await sendMessage(threadId, body, authHeaders);
      setMessages((current) => [...current, result.message]);
      void loadThreads(true);
      setDraft("");
      setStatus("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
      setStatus("");
    }
  }

  async function createThreadFromPost() {
    const postId = new URLSearchParams(window.location.search).get("postId");
    if (!postId) {
      setStatus(copy.postIdRequired);
      return;
    }
    if (!wallet.address) {
      setStatus(copy.walletRequired);
      return;
    }
    setStatus(copy.creatingThread);
    setError("");
    try {
      const authHeaders = await createSessionApiHeaders(wallet.address);
      const result = await startThread(postId, authHeaders);
      navigate(`/messages/${result.thread.id}`);
      setThreads((current) => [result.thread, ...current.filter((thread) => thread.id !== result.thread.id)]);
      setStatus("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
      setStatus("");
    }
  }

  useEffect(() => {
    if (!wallet.address) {
      setThreads([]);
      setMessages([]);
      setStatus(copy.walletRequired);
      return;
    }
    void loadThreads();
  }, [wallet.address, language]);

  useEffect(() => {
    if (!wallet.address || !threadId) {
      setMessages([]);
      return;
    }
    void loadMessages(threadId);
  }, [wallet.address, threadId, language]);

  useEffect(() => {
    if (!wallet.address || error) return;
    const intervalId = window.setInterval(() => {
      void loadThreads(true);
      if (threadId) void loadMessages(threadId, true);
    }, 5_000);
    return () => window.clearInterval(intervalId);
  }, [error, wallet.address, threadId, language]);

  return (
    <section className="message-layout">
      <aside className="thread-list">
        <header>
          <h2>{copy.threads}</h2>
        </header>
        <div className="thread-tools">
          <p className="field-guide">{copy.accessRule}</p>
          <button className="button primary" type="button" disabled={!wallet.address} onClick={createThreadFromPost}>
            {copy.startFromPost}
          </button>
        </div>
        {threads.map((thread) => (
          <button
            key={thread.id}
            className={`thread-row ${thread.id === threadId ? "active" : ""}`}
            type="button"
            onClick={() => {
              navigate(`/messages/${thread.id}`);
            }}
          >
            <strong>{shortenAddress(thread.posterAddress)} ↔ {shortenAddress(thread.freelancerAddress)}</strong>
            <p>{thread.postId}</p>
            <div className="row-meta">
              <span>{copy.privateThread}</span>
              <span>{formatDate(thread.lastMessageAt, language)}</span>
            </div>
          </button>
        ))}
      </aside>

      <section className="chat-panel">
        <header className="chat-header">
          <div className="poster-row">
            <div className="avatar">WB</div>
            <div>
              <h2>{t("messages.title")}</h2>
              <p className="muted">{activeThread ? `${copy.postId}: ${activeThread.postId}` : copy.chooseThread}</p>
            </div>
          </div>
        </header>
        {!wallet.address ? (
          <LockedChat copy={copy} navigate={navigate} />
        ) : (
          <div className="messages">
            {messages.length === 0 ? <EmptyChat copy={copy} navigate={navigate} hasThread={Boolean(threadId)} /> : null}
            {messages.map((message) => (
              <article className={`bubble ${message.senderAddress.toLowerCase() === wallet.address?.toLowerCase() ? "sent" : ""}`} key={message.id}>
                <div className="bubble-meta">
                  {shortenAddress(message.senderAddress)} · {formatDate(message.createdAt, language)}
                </div>
                <div data-user-content="true">{message.body}</div>
              </article>
            ))}
          </div>
        )}
        <form className="compose" onSubmit={(event) => event.preventDefault()}>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={copy.placeholder}
            disabled={!threadId || !wallet.address}
            rows={3}
          />
          <button className="button primary" type="button" disabled={!threadId || !wallet.address} onClick={submitMessage}>
            {copy.send}
          </button>
        </form>
        {status ? <p className="notice">{status}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}
      </section>

      <aside className="linked-panel">
        <header><h2>{copy.boundaryTitle}</h2></header>
        <div className="linked-body">
          <span className="status-pill pill-open">{copy.privateThread}</span>
          <ul className="kv-list">
            <li className="kv-row"><span>{copy.boundaryOne}</span></li>
            <li className="kv-row"><span>{copy.boundaryTwo}</span></li>
            <li className="kv-row"><span>{copy.boundaryThree}</span></li>
          </ul>
          <div className="notice">
            <span>{copy.providerBoundary}</span>
          </div>
        </div>
      </aside>
    </section>
  );
}

function LockedChat({ copy, navigate }: { copy: ReturnType<typeof copyFor>; navigate: (to: string) => void }) {
  return (
    <div className="locked-chat">
      <span className="status-pill pill-open">{copy.privateThread}</span>
      <h2>{copy.lockedTitle}</h2>
      <p>{copy.lockedBody}</p>
      <div className="action-row">
        <button className="button primary" type="button" onClick={() => navigate("/contracts")}>
          {copy.findContracts}
        </button>
      </div>
    </div>
  );
}

function EmptyChat({
  copy,
  navigate,
  hasThread
}: {
  copy: ReturnType<typeof copyFor>;
  navigate: (to: string) => void;
  hasThread: boolean;
}) {
  return (
    <div className="empty-chat">
      <span className="status-pill pill-open">{copy.privateThread}</span>
      <h2>{hasThread ? copy.noMessagesTitle : copy.emptyTitle}</h2>
      <p>{hasThread ? copy.noMessagesBody : copy.emptyBody}</p>
      <div className="action-row">
        <button className="button primary" type="button" onClick={() => navigate("/contracts")}>
          {copy.findContracts}
        </button>
      </div>
    </div>
  );
}

function copyFor(language: Language) {
  return language === "ko"
    ? {
        threads: "대화 목록",
        refresh: "새로고침",
        accessRule: "대화방은 게시자와 문의한 프리랜서 지갑만 볼 수 있습니다.",
        startFromPost: "게시글에서 대화 시작",
        walletRequired: "지갑을 연결하면 대화 내용을 불러올 수 있습니다.",
        loadingThreads: "대화 목록을 불러오는 중입니다.",
        loadingMessages: "메시지를 불러오는 중입니다.",
        noThreads: "아직 이 지갑의 대화가 없습니다.",
        noMessages: "아직 메시지가 없습니다.",
        emptyTitle: "게시글에서 문의를 시작하세요",
        emptyBody: "계약 상세에서 게시자에게 문의하면 이곳에 1:1 대화가 표시됩니다.",
        noMessagesTitle: "첫 메시지를 작성하세요",
        noMessagesBody: "범위, 일정, 산출물, 지급 조건을 먼저 확인한 뒤 계약을 진행하세요.",
        findContracts: "계약 탐색",
        chooseThread: "대화를 선택하세요.",
        error: "요청을 처리하지 못했습니다.",
        emptyMessage: "메시지를 입력하세요.",
        sending: "메시지를 보내는 중입니다.",
        creatingThread: "대화방을 만드는 중입니다.",
        postIdRequired: "게시글 ID가 필요합니다.",
        postId: "게시글",
        privateThread: "비공개 1:1",
        placeholder: "범위, 일정, 산출물, 지급 조건, 중재자 주소를 문의하세요.",
        send: "보내기",
        lockedTitle: "비공개 사전 대화",
        lockedBody: "메시지는 인증된 지갑이 이 thread의 게시자 또는 프리랜서일 때만 표시됩니다.",
        boundaryTitle: "채팅 범위",
        boundaryOne: "확정 계약 전 조건 확인용 대화입니다.",
        boundaryTwo: "WorkBridge와 중재자는 기본 열람자가 아닙니다.",
        boundaryThree: "분쟁 증거는 당사자가 필요한 내용만 URI로 제출합니다.",
        providerBoundary: "서비스 제공자는 대화 인프라만 제공하고 기본 열람자가 아닙니다."
      }
    : {
        threads: "Threads",
        refresh: "Refresh",
        accessRule: "Only the poster and the interested freelancer wallet can access a thread.",
        startFromPost: "Start from post",
        walletRequired: "Connect your wallet to load chat content.",
        loadingThreads: "Loading threads.",
        loadingMessages: "Loading messages.",
        noThreads: "No threads for this wallet yet.",
        noMessages: "No messages yet.",
        emptyTitle: "Start from a contract post",
        emptyBody: "When you message a poster from a contract detail page, the private 1:1 thread appears here.",
        noMessagesTitle: "Write the first message",
        noMessagesBody: "Confirm scope, schedule, deliverables, and payment terms before moving to an Agreement.",
        findContracts: "Browse contracts",
        chooseThread: "Choose a thread.",
        error: "Request failed.",
        emptyMessage: "Enter a message.",
        sending: "Sending message.",
        creatingThread: "Creating thread.",
        postIdRequired: "A post ID is required.",
        postId: "Post",
        privateThread: "Private 1:1",
        placeholder: "Ask about scope, schedule, deliverables, payment terms, or arbiter address.",
        send: "Send",
        lockedTitle: "Private pre-contract chat",
        lockedBody: "Messages are shown only when the signed wallet is the thread poster or freelancer.",
        boundaryTitle: "Chat boundary",
        boundaryOne: "This chat is for checking terms before an Agreement exists.",
        boundaryTwo: "WorkBridge and arbiters are not default readers.",
        boundaryThree: "Dispute evidence is submitted later as selected URI material.",
        providerBoundary: "The service provider supplies chat infrastructure and is not a default reader."
      };
}
