# 구현계획서: WorkBridge 프리랜서 계약 마켓플레이스 + 마일스톤 에스크로

## 1. 구현 목표

PRD, SRS, 현재 `contract/web/*.html` mock을 기준으로 전 세계 프리랜서와 클라이언트가 계약 게시글을 올리고, 사전 1대1 문의를 거친 뒤, 다중 마일스톤 에스크로 Agreement로 전환하는 서비스를 구현한다.

최종 산출물:

- Solidity 스마트컨트랙트
- Foundry 테스트
- Sepolia 배포 스크립트와 배포 기록
- Cloudflare Pages 기반 웹 프론트엔드
- Cloudflare Workers 또는 Pages Functions 기반 오프체인 API
- D1 기반 계약 게시글, 사전 채팅, Agreement 메타데이터 저장소
- R2 기반 요구사항 파일, 산출물, 분쟁 증거 파일 저장소
- 한국어/영어 i18n 적용
- Sepolia 수동 검증 기록

## 2. 기술 스택

| 영역 | 기술 |
| --- | --- |
| 스마트컨트랙트 | Solidity, Foundry, OpenZeppelin Contracts |
| 온체인 네트워크 | Ethereum Sepolia |
| 테스트 토큰 | 자체 배포 `MockUSDC` |
| Web3 연동 | viem, wagmi |
| 기본 지갑 | MetaMask, EIP-1193 호환 지갑 |
| 프론트엔드 | React 또는 Next.js Static Export |
| 정적 배포 | Cloudflare Pages |
| API | Cloudflare Pages Functions 또는 Workers |
| DB | Cloudflare D1 |
| 실시간 채팅 | Cloudflare Durable Objects 또는 Workers WebSocket |
| 파일 저장 | Cloudflare R2 |
| 설정/세션 보조 | Cloudflare KV, 필요 시 |
| 언어 | 한국어, 영어 |

원칙:

- `NEXT_PUBLIC_*` 또는 클라이언트 공개 환경 변수에는 컨트랙트 주소, 체인 ID, explorer URL처럼 공개 가능한 값만 둔다.
- D1, R2, Durable Objects, KV 바인딩과 서버용 secret은 Workers/Pages Functions에서만 접근한다.
- Cloudflare에 서버 API를 둘 것이므로 사전 채팅과 게시글 저장을 브라우저 localStorage에 의존하지 않는다.
- 현재 mock HTML은 화면 구조와 상호작용 기준이다. 실제 앱 구현 시 같은 페이지 책임과 권한 분리를 유지한다.

## 3. 추천 디렉터리 구조

```text
/Users/kjh/blockchain/contract
  PRD.md
  SRS.md
  WEB_DESIGN.md
  IMPLEMENTATION_PLAN.md
  contracts/
    foundry.toml
    remappings.txt
    src/
      MockUSDC.sol
      FreelanceEscrow.sol
    test/
      MockUSDC.t.sol
      FreelanceEscrow.t.sol
    script/
      DeploySepolia.s.sol
    deployments/
      sepolia.json
  frontend/
    package.json
    wrangler.toml
    migrations/
      0001_init.sql
    src/
      app/
        page.tsx
        contracts/
          page.tsx
          [postId]/page.tsx
        post-contract/page.tsx
        messages/[threadId]/page.tsx
        agreements/
          new/page.tsx
          [agreementId]/page.tsx
        me/
          page.tsx
          posts/page.tsx
          work/page.tsx
          funding/page.tsx
          approvals/page.tsx
          payouts/page.tsx
          disputes/
            page.tsx
            evidence/page.tsx
            resolutions/page.tsx
        wallet/page.tsx
      components/
      i18n/
      lib/
        escrow.ts
        format.ts
        permissions.ts
        api-client.ts
      types/
    functions/
      api/
        posts/
        chats/
        agreement-meta/
    workers/
      chat-room.ts
```

Cloudflare Pages Functions 대신 별도 Workers 프로젝트로 분리해도 된다. 단, 프론트엔드와 API가 사용하는 타입, 권한 규칙, i18n 키는 한 곳에서 공유한다.

## 4. 도메인 모델

### 4.0 사용자 식별 기준

MVP의 사용자 분리 단위는 개인의 계정명이나 이메일이 아니라 **EVM 지갑 주소**다.

구현 규칙:

- 서버와 DB는 인증된 지갑 주소를 lower-case로 정규화해 저장하고 비교한다.
- 같은 지갑 주소는 같은 사용자로 본다.
- 다른 지갑 주소는 같은 사람이 소유하더라도 다른 사용자로 본다.
- `posterAddress`, `clientAddress`, `freelancerAddress`, `arbiterAddress`, `senderAddress`, `walletAddress`는 권한 판단의 기준 필드다.
- `user_profiles`는 지갑 주소에 붙는 공개 프로필일 뿐이며, 프로필 slug나 displayName으로 권한을 판단하지 않는다.
- 이메일/비밀번호 로그인, 소셜 로그인, 계정 병합, KYC 기반 사용자 식별은 MVP 범위 밖이다.

### 4.1 오프체인 ContractPost

계약 게시글은 회사 또는 발주자가 프리랜서를 구하기 위해 올리는 모집 글이다.

필드:

- `id`
- `posterAddress`
- `title`
- `categoryGroup`
- `category`
- `budgetAmount`
- `budgetToken`
- `deadline`
- `requirementsURI`
- `summary`
- `preferredArbiterAddress`
- `milestones[]`
- `status`: `draft`, `open`, `in_discussion`, `converted`, `closed`
- `language`: 작성자가 글을 올린 언어
- `createdAt`, `updatedAt`

`milestones[]`:

- `title`
- `deliverable`
- `acceptanceCriteria`
- `payoutAmount`
- `dueDate`
- `order`

규칙:

- 사용자가 마일스톤을 직접 추가, 삭제, 수정할 수 있어야 한다.
- 마일스톤 지급액 합계는 게시글 예산과 일치해야 게시 가능하다.
- 게시글 언어는 작성자가 쓴 그대로 보존한다. 시스템 안내문만 사용자의 언어 설정에 맞춰 번역한다.

### 4.2 오프체인 PreContractChat

계약 진행 전 게시자와 관심 있는 프리랜서가 1대1로 조건을 확인하는 채팅이다.

필드:

- `threadId`
- `postId`
- `posterAddress`
- `freelancerAddress`
- `convertedAgreementId`
- `messages[]`

규칙:

- `posterAddress`와 `freelancerAddress`만 해당 thread를 읽고 쓸 수 있다.
- 채팅 원문은 온체인에 저장하지 않는다.
- 분쟁 증거로 쓸 내용은 당사자가 선별해 R2 또는 외부 저장소 URI로 제출한다.
- 서비스 제공자는 기본 중재자가 아니며, 기본 채팅 열람자도 아니다.

### 4.3 온체인 Agreement

사전 대화 이후 게시자가 특정 프리랜서와 확정하는 에스크로 계약이다.

필드:

- `client`
- `freelancer`
- `arbiter`
- `amount`
- `fundedAmount`
- `paidGrossAmount`
- `refundedAmount`
- `feeBps`
- `feeRecipient`
- `deadline`
- `requirementsURI`
- `status`: `Created`, `Funded`, `Completed`, `Cancelled`
- `milestones[]`

`AgreementMilestone`:

- `title`
- `deliverable`
- `acceptanceCriteria`
- `payoutAmount`
- `dueDate`
- `submissionURI`
- `disputeReasonURI`
- `resolutionURI`
- `paidGrossAmount`
- `refundedAmount`
- `status`: `Pending`, `Submitted`, `Approved`, `Disputed`, `Resolved`

규칙:

- Agreement 생성 시 마일스톤은 1개 이상이어야 한다.
- 마일스톤 지급액 합계는 `amount`와 정확히 일치해야 한다.
- `fundAgreement` 이후 프리랜서는 마일스톤별로 제출한다.
- 클라이언트는 제출된 마일스톤만 승인할 수 있다.
- 클라이언트 또는 프리랜서는 `Pending` 또는 `Submitted` 마일스톤에 대해 분쟁을 제기할 수 있다.
- 중재자는 분쟁이 제기된 마일스톤 범위 안에서 지급액과 환불액을 정한다.
- 모든 마일스톤이 `Approved` 또는 `Resolved`가 되면 Agreement는 `Completed`가 된다.

## 5. 스마트컨트랙트 구현 계획

### 5.1 MockUSDC

- ERC-20 표준 구현
- 이름 `Mock USDC`
- 심볼 `mUSDC`
- decimals `6`
- 개발용 `mint(address to, uint256 amount)` 제공

검증:

- 이름, 심볼, decimals 확인
- mint 후 잔액 증가
- transfer 동작

### 5.2 FreelanceEscrow

핵심 함수:

- `createAgreement(title, freelancer, arbiter, amount, deadline, requirementsURI, MilestoneInput[] milestones)`
- `fundAgreement(agreementId)`
- `submitMilestone(agreementId, milestoneId, submissionURI)`
- `approveMilestone(agreementId, milestoneId)`
- `raiseMilestoneDispute(agreementId, milestoneId, reasonURI)`
- `resolveMilestoneDispute(agreementId, milestoneId, freelancerAmount, clientRefundAmount, resolutionURI)`
- `cancelAgreement(agreementId)`
- `getAgreement(agreementId)`
- `getMilestone(agreementId, milestoneId)`
- `agreementCount()`

핵심 이벤트:

- `AgreementCreated`
- `AgreementFunded`
- `MilestoneSubmitted`
- `MilestoneApproved`
- `MilestoneDisputeRaised`
- `MilestoneDisputeResolved`
- `AgreementCompleted`
- `AgreementCancelled`

수수료:

- 플랫폼 수수료는 프리랜서에게 지급 인정된 금액에만 적용한다.
- 정상 승인 시 수수료 기준은 승인된 마일스톤 지급액이다.
- 분쟁 해결 시 수수료 기준은 해당 마일스톤에서 중재자가 인정한 프리랜서 지급액이다.
- 환불액에는 수수료를 부과하지 않는다.
- 계약 생성 시점의 `feeBps`와 `feeRecipient`를 Agreement에 스냅샷으로 저장한다.

테스트:

- 마일스톤 합계가 총액과 다르면 생성 실패
- 0개 마일스톤 생성 실패
- 클라이언트 외 fund/cancel 실패
- 프리랜서 외 submit 실패
- Submitted가 아닌 마일스톤 승인 실패
- 승인 시 프리랜서 순수령액과 수수료 지갑 잔액 증가
- `Pending` 또는 `Submitted` 마일스톤만 분쟁 제기 가능
- 중재자 외 resolve 실패
- 분쟁 해결 시 `freelancerAmount + clientRefundAmount`가 해당 마일스톤 금액과 정확히 일치하지 않으면 실패
- 전액 환불 시 수수료 0
- 모든 마일스톤 종료 시 Agreement `Completed`

## 6. Cloudflare 데이터와 API 계획

### 6.1 D1 테이블

권장 테이블:

- `contract_posts`
- `contract_post_milestones`
- `chat_threads`
- `chat_messages`
- `agreement_links`
- `user_profiles`
- `file_metadata`
- `agreement_event_cache`, 선택

`agreement_links`는 `postId`, `threadId`, `agreementId`, `clientAddress`, `freelancerAddress`를 연결한다. 온체인 상태의 원본은 스마트컨트랙트이며, D1은 웹 탐색과 연결 정보를 보조한다.

### 6.2 API

필수 API:

- `GET /api/posts`
- `POST /api/posts`
- `GET /api/posts/:postId`
- `PATCH /api/posts/:postId`
- `POST /api/chats`
- `GET /api/chats/:threadId/messages`
- `POST /api/chats/:threadId/messages`
- `POST /api/agreement-links`
- `GET /api/agreement-links/:agreementId`
- `GET /api/me/posts`
- `GET /api/me/threads`
- `GET /api/me/summary`
- `GET /api/me/work`
- `GET /api/me/funding`
- `GET /api/me/approvals`
- `GET /api/me/payouts`
- `GET /api/me/disputes`
- `GET /api/me/disputes/:disputeId/evidence`
- `GET /api/me/disputes/resolutions`
- `POST /api/uploads/presign`
- `POST /api/uploads/complete`
- `GET /api/files/:fileId`
- `GET /api/profiles/:walletOrSlug`
- `PUT /api/me/profile`
- `GET /api/profiles/:walletOrSlug/posts`

권한:

- 게시글 수정과 Agreement 생성 전환은 원 게시자만 가능하다.
- 채팅 조회/전송은 게시자와 해당 프리랜서만 가능하다.
- 확정 Agreement 생성 화면은 원 게시자만 접근한다.
- 마일스톤 제출은 온체인 `freelancer`만 가능하다.
- 마일스톤 승인은 온체인 `client`만 가능하다.
- 마일스톤 분쟁 해결은 온체인 `arbiter`만 가능하다.

지갑 인증:

- MVP는 MetaMask를 기본 연결 대상으로 두고, EIP-1193 호환 지갑은 같은 provider 인터페이스로 지원한다.
- API는 SIWE 또는 nonce 기반 지갑 서명 인증을 사용한다.
- 서버는 서명된 주소와 요청 대상 리소스의 주소 권한을 비교한다.
- 주소 비교는 checksum 차이 때문에 lower-case 정규화 후 수행한다.
- 현재 구현은 `address + method + path + timestamp + nonce + bodySha256` 메시지를 지갑으로 서명하고 D1 `auth_nonces`에 nonce를 저장해 재사용을 막는 방향이다.

## 7. mock HTML 기준 프론트엔드 계획

현재 `contract/web` mock은 실제 구현의 화면 기준이다.

| Mock HTML | 실제 경로 | 구현 책임 |
| --- | --- | --- |
| `index.html` | `/` | WorkBridge 홈, 계약 탐색 진입, 최근 게시글, 신뢰 신호 |
| `contracts.html` | `/contracts` | 게시글 목록, 검색, 필터, 카테고리 |
| `contract-detail.html` | `/contracts/:postId` | 게시글 상세, 게시자 정보, 예상 마일스톤, 메시지 CTA |
| `post-contract.html` | `/post-contract` | 게시글 작성, 마일스톤 추가/삭제/합계 검증, 수수료 미리보기 |
| `messages.html` | `/messages/:threadId` | 게시자와 프리랜서의 사전 1대1 문의 |
| `agreement-new.html` | `/agreements/new` | 원 게시자 전용 Agreement 생성, 마일스톤 확정, 금액 합계 검증 |
| `agreement.html` | `/agreements/:agreementId` | 마일스톤별 제출, 승인, 분쟁, 지급 내역 |
| `me.html` | `/me` | 역할별 요약과 바로가기 |
| `me-posts.html` | `/me/posts` | 내가 올린 게시글, 문의, Agreement 전환 |
| `me-work.html` | `/me/work` | 프리랜서의 마일스톤 제출 대상 |
| `me-funding.html` | `/me/funding` | 클라이언트의 예치 대상 |
| `me-approvals.html` | `/me/approvals` | 클라이언트의 마일스톤 승인 대상 |
| `me-payouts.html` | `/me/payouts` | 지급, 수수료, 순수령액 |
| `disputes.html` | `/me/disputes` | 중재 대상과 지급/환불 분배 |
| `dispute-evidence.html` | `/me/disputes/evidence` | 중재자 증거 URI 검토 |
| `dispute-resolutions.html` | `/me/disputes/resolutions` | 해결된 분배 내역 |
| `wallet.html` | `/wallet` | 지갑 연결, 네트워크, MockUSDC, 주소 복사 |
| `profile.html` | `/profiles/:walletOrSlug` | 게시자 공개 프로필 |

상호작용 기준:

- `post-contract.html`과 `agreement-new.html`의 마일스톤 합계는 사용자가 금액을 바꿀 때 즉시 다시 계산한다.
- 합계가 예산 또는 Agreement 금액과 다르면 게시 또는 생성 버튼을 막고, 버튼 아래에 빨간 오류 문구로 금액 불일치를 표시한다.
- 수수료 미리보기는 예산 또는 Agreement 금액을 입력한 뒤 계산한다.
- `agreement.html`은 전체 계약 단위 제출/승인이 아니라 마일스톤 행별 제출, 승인, 분쟁 버튼을 제공한다.
- mock의 시스템 문구는 한국어/영어 언어 설정에 따라 바뀌어야 한다.
- 게시글 제목, 채팅 본문, 요구사항 URI, 지갑 주소, tx hash, token symbol, 온체인 이벤트명은 사용자가 입력하거나 프로토콜이 제공한 값이므로 자동 번역하지 않는다.

## 8. i18n 계획

지원 언어:

- 한국어 `ko`
- 영어 `en`

규칙:

- 언어 선택은 모든 페이지에서 동일하게 동작하고, 선택값을 저장해 페이지 이동 후에도 유지한다.
- 시스템 안내문, 버튼, 필터, 입력 label, placeholder, validation message는 선택 언어에 맞춰 번역한다.
- 사용자가 작성한 게시글 제목, 게시글 본문, 채팅 메시지, 파일명, URI는 작성된 언어 그대로 보여준다.
- 선택창에는 언어를 찾기 쉽게 국기 표시를 둘 수 있지만, 선택된 언어 label 옆에는 중복 아이콘을 넣지 않는다.
- 새 시스템 문구를 추가할 때는 i18n 키 누락 검사를 통과해야 한다.

검증:

- 한국어 설정에서 영어 시스템 문구가 남아 있지 않은지 확인한다.
- 영어 설정에서 한국어 시스템 문구가 남아 있지 않은지 확인한다.
- 사용자 콘텐츠는 번역 검사 대상에서 제외한다.

## 9. Cloudflare 배포 계획

### 9.1 Cloudflare Pages

빌드 설정:

- Framework preset: Next.js 또는 React/Vite 선택에 맞춤
- Build command: `npm run build`
- Output directory: 정적 export 결과 또는 framework adapter 결과
- Environment variables:
  - `NEXT_PUBLIC_CHAIN_ID=11155111`
  - `NEXT_PUBLIC_ESCROW_ADDRESS=0x...`
  - `NEXT_PUBLIC_MOCK_USDC_ADDRESS=0x...`
  - `NEXT_PUBLIC_EXPLORER_BASE_URL=https://sepolia.etherscan.io`

### 9.2 wrangler 설정

`wrangler.toml` 포함 항목:

- D1 binding
- R2 bucket binding
- Durable Object binding, 채팅 실시간 기능을 쓰는 경우
- KV namespace binding, nonce 또는 짧은 세션 저장이 필요한 경우

배포 순서:

1. D1 database 생성
2. R2 bucket 생성
3. Durable Object namespace 생성, 실시간 채팅 적용 시
4. `wrangler d1 migrations apply`로 스키마 반영
5. Cloudflare Pages 프로젝트 생성
6. Git 연동 또는 `wrangler pages deploy`
7. Pages 환경 변수와 bindings 등록
8. Sepolia 컨트랙트 주소 반영 후 재배포

### 9.3 운영상 주의

- Cloudflare Pages에 배포되는 프론트엔드는 공개 코드다. secret을 넣지 않는다.
- D1은 온체인 원장을 대체하지 않는다. Agreement 상태의 최종 판단은 스마트컨트랙트 조회 결과를 우선한다.
- 채팅과 게시글은 서비스 DB에 있으므로 접근 제어 테스트를 별도 검증 항목으로 둔다.
- R2에 올리는 파일은 민감정보 최소화 안내를 표시한다.

## 10. 구현 순서

1. 문서와 mock 정합성 고정
2. Foundry 프로젝트 생성
3. `MockUSDC` 구현 및 테스트
4. 다중 마일스톤 `FreelanceEscrow` 구현 및 테스트
5. Sepolia 배포 스크립트 작성
6. Cloudflare D1 schema 작성
7. Post API 구현
8. Chat API와 접근 제어 구현
9. 프론트엔드 라우팅과 i18n 기반 구조 구현
10. 게시글 목록, 상세, 작성 화면 구현
11. 사전 1대1 채팅 화면 구현
12. Agreement 생성 화면 구현
13. 지갑 연결, MockUSDC mint, approve/fund 구현
14. 마일스톤 제출, 승인, 분쟁, 해결 구현
15. My Page 역할별 화면 구현
16. Cloudflare Pages/Workers 배포
17. Sepolia 통합 검증과 문서화

## 11. 통합 검증 체크리스트

### 11.1 게시글과 사전 채팅

- [ ] 게시자가 마일스톤 1개 이상 포함한 계약 게시글을 작성할 수 있다.
- [ ] 마일스톤 합계가 예산과 다르면 게시가 막힌다.
- [ ] 프리랜서가 계약 상세에서 게시자에게 1대1 문의를 시작할 수 있다.
- [ ] 게시자와 해당 프리랜서만 thread를 읽고 쓸 수 있다.
- [ ] 제3자 지갑은 thread 접근이 거부된다.

### 11.2 Agreement 생성

- [ ] 원 게시자만 Agreement 생성 화면에 접근할 수 있다.
- [ ] 게시글의 마일스톤이 Agreement 생성 화면에 복사된다.
- [ ] 마일스톤 합계가 Agreement 금액과 다르면 생성이 막힌다.
- [ ] 중재자 주소가 client/freelancer 주소와 같으면 생성이 막힌다.
- [ ] 성공 시 `AgreementCreated` 이벤트와 `agreement_links` 레코드가 연결된다.

### 11.3 마일스톤 정상 지급

- [ ] 클라이언트가 `approve`와 `fundAgreement`를 완료한다.
- [ ] 프리랜서가 첫 번째 마일스톤을 `submitMilestone` 한다.
- [ ] 클라이언트가 `approveMilestone` 한다.
- [ ] 프리랜서 순수령액과 플랫폼 수수료가 정책대로 증가한다.
- [ ] 첫 번째 마일스톤만 `Approved`가 되고 나머지는 계속 `Pending`이다.
- [ ] 모든 마일스톤 종료 시 Agreement가 `Completed`가 된다.

### 11.4 마일스톤 분쟁

- [ ] `Pending` 또는 `Submitted` 마일스톤에 대해 클라이언트 또는 프리랜서가 분쟁을 제기할 수 있다.
- [ ] 중재자가 지급액과 환불액을 지정할 수 있고, 두 금액의 합계는 해당 마일스톤 금액과 정확히 일치해야 한다.
- [ ] 환불액에는 플랫폼 수수료가 붙지 않는다.
- [ ] 전액 환불이면 플랫폼 수수료가 0이다.
- [ ] 해결된 마일스톤은 다시 제출, 승인, 분쟁 처리할 수 없다.

### 11.5 언어와 UX

- [ ] 한국어 설정에서 시스템 문구가 한국어로 표시된다.
- [ ] 영어 설정에서 시스템 문구가 영어로 표시된다.
- [ ] 사용자 작성 게시글과 채팅은 자동 번역되지 않는다.
- [ ] 모바일과 데스크톱에서 마일스톤 행, 수수료 미리보기, 버튼 텍스트가 겹치지 않는다.
- [ ] mock HTML에서 정의한 주요 버튼은 실제 기능 또는 명확한 disabled 상태를 가진다.

## 12. PRD/SRS/mock 정합성 점검 기준

구현 전후에 다음 항목을 반복 확인한다.

- PRD의 MVP 범위가 SRS 함수명과 일치하는가
- SRS의 상태 머신이 mock HTML의 버튼과 일치하는가
- mock HTML에 확정 Agreement 액션이 게시글 목록이나 상세에 섞여 있지 않은가
- 계약 올리기 화면과 Agreement 생성 화면 모두 마일스톤 추가/삭제/합계 검증을 제공하는가
- 사전 1대1 채팅이 확정 계약용 채팅으로 오해되지 않게 분리되어 있는가
- 서비스 제공자와 중재자 역할이 문구와 권한에서 분리되어 있는가
- Cloudflare API 저장소와 온체인 원장 책임이 섞이지 않는가

## 13. 현재 mock 기준 보완 필요 사항

현재 mock HTML은 화면 기준으로는 필요한 페이지를 갖추고 있지만, 실제 구현 시 다음을 반드시 반영해야 한다.

- `agreement.html`의 마일스톤별 액션은 mock 버튼에서 끝나면 안 되고 `submitMilestone`, `approveMilestone`, `raiseMilestoneDispute`, `resolveMilestoneDispute` 호출로 연결해야 한다.
- `post-contract.html`과 `agreement-new.html`의 마일스톤 합계 검증은 mock처럼 즉시 보이고, 실제 앱에서도 클라이언트와 서버 양쪽에서 제출 차단 검증을 반복해야 한다.
- My Page의 역할별 바로가기는 같은 화면으로 모이지 않고 게시글, 마일스톤 작업 제출, 예치, 승인, 지급, 분쟁 페이지로 분리되어야 한다.
- Cloudflare D1의 게시글/채팅 데이터와 온체인 Agreement 상태가 충돌하면 온체인 상태를 우선하고, D1은 탐색과 연결 메타데이터로만 사용해야 한다.
- 언어 번역은 시스템 문구에만 적용하고 사용자 작성 콘텐츠는 그대로 둬야 한다.

## 14. 페이지별 mock 데이터 제거 체크리스트

실제 구현은 mock HTML을 한 번에 지우는 방식이 아니라, 페이지 단위로 실제 데이터 소스가 준비될 때마다 치환한다. React/Next.js 컴포넌트 안에는 발표용 예시 회사명, 예시 지갑 주소, `CP-*`, `AG-*`, `ipfs://bafy...` 같은 값이 남아 있으면 안 된다. 개발용 샘플 데이터가 필요하면 `seed.sql` 또는 `dev-fixtures`처럼 명확히 개발 전용 위치에만 둔다.

완료 기준:

- 화면 컴포넌트의 표시값은 사용자 입력, D1 API 응답, R2 업로드 결과, 지갑 상태, 또는 온체인 읽기 결과에서 온다.
- form 기본값은 원칙적으로 빈 값이다. 단, Agreement 생성처럼 이전 단계의 ContractPost/thread에서 확정적으로 넘어온 값은 실제 API 응답으로 prefill할 수 있다.
- mock 값은 production bundle에 포함하지 않는다.
- 각 페이지 구현 PR 또는 작업 단위에서 아래 표의 "제거 기준"을 체크한다.

| Mock HTML | 현재 mock 값 | 실제 데이터 소스 | 제거 기준 |
| --- | --- | --- | --- |
| `index.html` | 제품 미리보기, 최근 계약 카드, 예시 예산, `POST-1842`, 예시 회사명 | `GET /api/posts?limit=3`, 지갑 연결 상태, 정적 시스템 문구 | 최근 계약 카드가 API 응답으로 렌더링되고, 게시글이 없으면 empty state를 표시한다. |
| `contracts.html` | 계약 카드 3개, 예시 게시자, 예산, 마감일, requirementsURI 상태 | `GET /api/posts` + query filter, 공유 카테고리 상수 | 목록, 검색, 필터, 정렬이 API query로 연결되고 하드코딩 카드가 없다. |
| `contract-detail.html` | `CP-1048`, Vertex Labs, 예산, 마일스톤, 수수료 미리보기, URI | `GET /api/posts/:postId`, `GET /api/profiles/:walletOrSlug`, 수수료 정책 설정 | 상세 정보와 마일스톤이 post API에서 오고, `Message poster`는 실제 thread 생성/조회로 이동한다. |
| `profile.html` | Vertex Labs, 지갑 주소, 공개 게시글 표 | `GET /api/profiles/:walletOrSlug`, `GET /api/posts?poster=...` | 프로필과 게시글 목록이 API 응답으로 렌더링되고 MVP 밖 평판/별점은 추가하지 않는다. |
| `messages.html` | thread 목록, 예시 메시지, `TH-8801`, 예시 참여자 주소 | `GET /api/me/threads`, `GET /api/chats/:threadId/messages`, `POST /api/chats/:threadId/messages` | 메시지 전송이 D1/실시간 채널에 저장되고, 제3자 접근은 서버에서 거부된다. |
| `post-contract.html` | 계약 제목, 예산, 마일스톤, 날짜, requirementsURI, arbiter 기본값 | 사용자 입력, `POST /api/posts`, `POST /api/uploads/presign` | 입력 기본값을 제거하고, publish/save draft가 D1에 저장되며 마일스톤 합계는 클라이언트와 서버에서 모두 검증된다. |
| `agreement-new.html` | `CP-1048`, freelancer/arbiter 주소, amount, 마일스톤, URI | `GET /api/posts/:postId`, `GET /api/chats/:threadId`, 지갑 주소, `createAgreement`, `POST /api/agreement-links` | 원 게시자 권한 검증 후 실제 post/thread에서 prefill하고, 생성 성공 시 온체인 ID와 D1 link를 저장한다. |
| `agreement.html` | `AG-2041`, party 주소, 마일스톤 상태, 이벤트, 금액 breakdown | `getAgreement`, `getMilestone`, 컨트랙트 이벤트, `GET /api/agreement-links/:agreementId` | 상태와 액션 가능 여부가 온체인 값에서 계산되고 버튼은 `writeContract`로 연결된다. |
| `me.html` | 역할별 업무 수, 최근 항목 | `GET /api/me/summary`, wallet address, agreement link + on-chain reads | 연결 지갑 기준 요약만 보이고, 고정된 최근 항목이 없다. |
| `me-posts.html` | 내가 올린 계약 표, 문의 목록, 전환 상태 | `GET /api/me/posts`, `GET /api/me/threads?role=poster` | 게시글, 문의 수, Agreement 전환 상태가 D1에서 오고 `Create Agreement`는 선택 thread/post 기준으로 이동한다. |
| `me-work.html` | 프리랜서 작업 표, 예시 제출/대기/지급 상태 | `GET /api/me/work` 또는 agreement links + on-chain milestone reads | 현재 지갑이 freelancer인 Agreement만 보이고 submit 대상은 온체인 상태로 계산된다. |
| `me-funding.html` | 예치 대상, allowance 상태, 예시 금액 | `GET /api/me/funding`, ERC-20 `allowance`, `balanceOf`, `approve`, `fundAgreement` | client Agreement 중 `Created` 상태만 표시하고 approve/fund 버튼은 실제 트랜잭션을 보낸다. |
| `me-approvals.html` | 승인 대기 목록, submissionURI, 수수료 preview | `GET /api/me/approvals`, on-chain milestone status, R2/file URI | `Submitted` 마일스톤만 승인 대상으로 보이고 승인/분쟁 버튼이 실제 컨트랙트 호출로 연결된다. |
| `me-payouts.html` | 지급 영수증, gross/fee/net 예시 | 컨트랙트 이벤트, `GET /api/me/payouts` event cache | 지급 인정액, 플랫폼 수수료, 순수령액이 이벤트 또는 온체인 결과에서 계산된다. |
| `disputes.html` | 분쟁 금액 split 예시, reasonURI, resolutionURI | `GET /api/me/disputes`, R2 URI, `resolveMilestoneDispute` | arbiter 지갑에 지정된 `Disputed` 마일스톤만 보이고 split 합계가 마일스톤 금액과 정확히 일치할 때만 컨트랙트 호출한다. |
| `dispute-evidence.html` | 예시 evidence/reason/scope 링크 | `GET /api/me/disputes/:disputeId/evidence`, `GET /api/files/:fileId` | 권한 있는 arbiter만 증거 URI와 파일 메타데이터를 조회할 수 있다. |
| `dispute-resolutions.html` | 해결 내역 예시, payout/refund/fee | `GET /api/me/disputes/resolutions`, 컨트랙트 이벤트 | 해결된 분쟁만 표시하고 수수료는 freelancer gross payout 기준으로 계산한다. |
| `wallet.html` | 연결 주소, 잔액, allowance, 컨트랙트 주소 예시 | wallet provider, `balanceOf`, `allowance`, 배포 설정, 환경 변수 | 연결 지갑/네트워크/잔액/주소가 실제 값으로 표시되고, copy 값은 배포 설정에서 온다. |

## 15. Cloudflare API와 온체인 데이터 책임 분리

### 15.1 원본 데이터 원칙

| 데이터 | 원본 | 보조 저장소 | 규칙 |
| --- | --- | --- | --- |
| ContractPost | D1 | R2 requirements 파일 | 게시글은 온체인 데이터가 아니므로 D1이 원본이다. |
| Pre-contract Chat | D1 또는 Durable Object + D1 persistence | R2 첨부 파일, 필요 시 | 채팅 원문은 온체인에 저장하지 않는다. |
| Agreement 상태와 자금 이동 | `FreelanceEscrow` 컨트랙트 | D1 `agreement_links`, event cache | 상태, 금액, 권한 판단은 온체인 값을 우선한다. |
| requirements/submission/dispute/resolution 파일 | R2 또는 외부 URI | D1 file metadata | 컨트랙트에는 URI 문자열만 저장하고 파일 원본은 온체인에 올리지 않는다. |
| User profile | D1 `user_profiles` | 지갑 주소 | 공개 프로필만 저장하고 KYC/평판은 MVP 범위 밖이다. |
| Wallet balance/allowance | ERC-20 contract | 없음 | D1에 잔액이나 allowance를 원장처럼 저장하지 않는다. |

### 15.2 R2 업로드와 presigned URL API

R2는 요구사항 파일, 마일스톤 산출물, 분쟁 사유, 중재자 해결 근거 파일을 저장한다. 업로드 권한은 파일 목적과 연결 리소스 기준으로 제한한다.

필수 API:

- `POST /api/uploads/presign`
- `POST /api/uploads/complete`
- `GET /api/files/:fileId`

`POST /api/uploads/presign` 입력:

- `purpose`: `requirements`, `submission`, `dispute_reason`, `resolution`
- `relatedType`: `post`, `agreement`, `milestone`, `dispute`
- `relatedId`
- `contentType`
- `size`
- `sha256`, 선택

권한:

- `requirements`: ContractPost 작성자 또는 Agreement 생성 권한자
- `submission`: 해당 Agreement의 freelancer
- `dispute_reason`: 해당 Agreement의 client 또는 freelancer
- `resolution`: 해당 Agreement의 arbiter

규칙:

- 서버는 파일 크기와 MIME type 제한을 검사한 뒤 단기 presigned upload URL을 발급한다.
- 업로드 완료 후 `POST /api/uploads/complete`로 D1 file metadata를 기록한다.
- 온체인에 넣는 URI는 `GET /api/files/:fileId`로 해석 가능한 HTTPS URI 또는 사용자가 직접 입력한 외부 URI다.
- 민감정보를 올리지 말라는 안내를 유지한다. 온체인 URI 자체는 공개될 수 있다.

### 15.3 My Page 데이터 공급 방식

My Page 계열 화면은 D1 검색성과 온체인 상태를 조합한다.

| 화면 | API | 온체인 읽기 | 책임 |
| --- | --- | --- | --- |
| `/me` | `GET /api/me/summary` | 필요 시 agreement 상태 요약 | 역할별 카운트와 최근 업무 진입점 제공 |
| `/me/posts` | `GET /api/me/posts`, `GET /api/me/threads?role=poster` | converted Agreement 상태 확인 | 내가 올린 ContractPost와 문의 관리 |
| `/me/work` | `GET /api/me/work` | `getAgreement`, `getMilestone` | freelancer가 제출해야 할 마일스톤 계산 |
| `/me/funding` | `GET /api/me/funding` | `getAgreement`, ERC-20 `allowance`, `balanceOf` | client의 approve/fund 대상 계산 |
| `/me/approvals` | `GET /api/me/approvals` | `getMilestone` | `Submitted` 마일스톤 승인/분쟁 대상 계산 |
| `/me/payouts` | `GET /api/me/payouts` | 이벤트 또는 on-chain aggregate | 지급 인정액, 수수료, 순수령액 표시 |
| `/me/disputes` | `GET /api/me/disputes` | `getMilestone` | arbiter에게 배정된 `Disputed` 마일스톤 표시 |
| `/me/disputes/evidence` | `GET /api/me/disputes/:disputeId/evidence` | submission/reason URI 확인 | 증거와 요구사항 URI 검토 |
| `/me/disputes/resolutions` | `GET /api/me/disputes/resolutions` | `MilestoneDisputeResolved` 이벤트 | 해결된 지급/환불 분배 표시 |

서버 API는 목록 후보를 좁혀 주고, 프론트엔드는 온체인 읽기로 최종 상태를 확인한다. D1에 저장된 상태가 온체인 상태와 다르면 UI는 온체인 상태를 표시하고, D1 cache는 갱신 대상으로 표시한다.

### 15.4 user_profiles API

필수 API:

- `GET /api/profiles/:walletOrSlug`
- `PUT /api/me/profile`
- `GET /api/profiles/:walletOrSlug/posts`

D1 `user_profiles` 필드:

- `walletAddress`
- `slug`
- `displayName`
- `posterType`: `company`, `individual`
- `bio`
- `websiteUrl`
- `preferredToken`
- `createdAt`, `updatedAt`

규칙:

- 공개 프로필만 저장한다.
- 별점, 자동 평판, KYC badge는 MVP 범위에 넣지 않는다.
- 프로필이 없으면 지갑 주소 기반 기본 프로필을 보여준다.

### 15.5 Agreement 상세와 목록 조회 정책

Agreement는 온체인 컨트랙트가 원본이다. D1은 검색과 연결을 위한 보조 저장소다.

상세 화면:

- `/agreements/:agreementId`는 `getAgreement(agreementId)`와 `getMilestone(agreementId, milestoneId)`를 직접 읽는다.
- `GET /api/agreement-links/:agreementId`는 원본 post, thread, D1 profile, file metadata 연결만 제공한다.
- 버튼 활성화는 연결 지갑 주소와 온체인 `client`, `freelancer`, `arbiter`, `status`, `milestone.status`로 계산한다.

목록 화면:

- `/me/*` 목록은 `agreement_links`로 현재 지갑과 관련된 agreementId 후보를 가져온다.
- 후보 agreementId마다 온체인 상태를 읽어 실제 표시 여부를 결정한다.
- 이벤트 기반 지급/분쟁 내역은 `agreement_event_cache`를 둘 수 있지만, 금액 불일치 시 온체인 이벤트와 read 함수 결과를 우선한다.

저장 시점:

- `createAgreement` 트랜잭션 성공 후 `AgreementCreated` 이벤트에서 `agreementId`를 확인한다.
- 이후 `POST /api/agreement-links`로 `postId`, `threadId`, `agreementId`, `clientAddress`, `freelancerAddress`를 저장한다.
- 이 저장이 실패하면 자금 흐름은 영향받지 않지만, UI 탐색이 깨질 수 있으므로 retry 가능한 복구 화면을 제공한다.
