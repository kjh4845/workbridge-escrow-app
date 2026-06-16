# SRS: Sepolia 프리랜서 에스크로 결제 dApp

## 1. 문서 목적

이 문서는 Sepolia 프리랜서 에스크로 결제 dApp의 소프트웨어 요구사항을 정의한다. PRD가 제품의 목적과 범위를 설명한다면, SRS는 실제 구현에 필요한 기능, 상태, 데이터, 인터페이스, 예외 처리, 보안, 테스트 요구사항을 구체화한다.

## 2. 시스템 범위

### 2.1 포함 범위

- Sepolia 테스트넷용 스마트컨트랙트
- 테스트용 ERC-20 토큰 `MockUSDC`
- 에스크로 컨트랙트 `FreelanceEscrow`
- Cloudflare Pages에 배포되는 React 또는 Next.js Static Export 기반 프론트엔드
- Cloudflare Workers 또는 Pages Functions 기반 오프체인 API
- Cloudflare D1 기반 계약 게시글, 사전 채팅, Agreement 연결 메타데이터 저장소
- Cloudflare R2 기반 요구사항, 산출물, 분쟁 증거 파일 저장소
- Cloudflare Durable Objects 또는 Workers WebSocket 기반 실시간 채팅, 필요 시
- 지갑 연결
- 계약 게시글 생성과 탐색
- 계약 생성, 예치, 마일스톤별 작업 제출, 승인 지급, 분쟁 제기, 분쟁 해결
- 프리랜서 지급 인정액 기준 플랫폼 수수료 정산
- 계약 진행 전 계약 게시자-프리랜서 1대1 문의 채팅
- 채팅 전용 오프체인 메시지 저장소
- Foundry 기반 테스트
- Sepolia 배포 스크립트

### 2.2 제외 범위

- 메인넷 배포
- 실제 USDC 결제
- 법적 계약서 생성
- KYC 또는 사용자 실명 인증
- 복잡한 구독형 요금제 또는 등급별 수수료 정책
- 계약 생성 후 수수료율을 소급 변경하는 기능
- 마감일 초과 시 자동 환불 또는 자동 지급
- 자동 평판 시스템
- 온체인 Agreement 상태와 자금 이동의 원본을 대체하는 중앙화 원장
- 스마트컨트랙트 대신 지급, 환불, 분쟁 결과를 결정하는 오프체인 비즈니스 로직
- 서비스 제공자가 모든 계약의 기본 중재자가 되는 운영 모델

## 3. 시스템 구성

```text
User Wallet
  |
  | EIP-1193 provider
  v
Cloudflare Pages Frontend
  |\
  | \-- Cloudflare Workers / Pages Functions API
  |       |-- D1: ContractPost, ChatThread, Agreement links
  |       |-- R2: requirements, submissions, dispute evidence
  |       \-- Durable Objects / WebSocket: realtime chat, optional
  |
  | viem / wagmi
  v
Sepolia Network
  |
  +-- MockUSDC ERC-20 Contract
  |
  +-- FreelanceEscrow Contract
```

계약 게시글과 채팅은 Cloudflare 기반 오프체인 기능이다. D1과 R2는 탐색, 대화, 파일, 온체인 Agreement 연결 정보를 보조하지만 계약 상태와 자금 이동의 최종 원본은 스마트컨트랙트다. 스마트컨트랙트는 채팅 메시지를 저장하거나 해석하지 않는다.

## 4. 액터

| 액터 | 설명 |
| --- | --- |
| Client | 계약 게시자, 계약 생성자, 계약금 예치자 |
| Freelancer | 작업 수행자이자 대금 수령자 |
| Arbiter | 계약 생성 시 지정된 분쟁 해결 권한자. 서비스 제공자와 동일한 주체가 아니다. |
| Service Provider | 웹 서비스, 스마트컨트랙트 배포 정보, 채팅 인프라를 제공하고 플랫폼 수수료를 정산받는 운영 주체 |
| Chat Service | 계약 진행 전 게시자-프리랜서 1대1 메시지를 오프체인에 저장하고 전달하는 서비스 |
| Wallet | 사용자의 서명과 트랜잭션 전송을 담당하는 외부 지갑. MVP의 기본 지원 지갑은 MetaMask이며, EIP-1193 호환 지갑은 같은 provider 인터페이스로 연동할 수 있다. |
| Frontend | 컨트랙트 읽기/쓰기와 사용자 인터페이스 제공 |
| Smart Contract | 계약 상태와 자금 흐름을 강제하는 온체인 로직 |

## 5. 핵심 도메인 모델

### 5.0 사용자 식별 원칙

MVP에서 사용자는 이메일, 아이디, 실명, 소셜 계정이 아니라 **연결된 지갑 주소**로 식별한다.

규칙:

- 사용자 기본 식별자는 lower-case로 정규화한 EVM 지갑 주소다.
- 동일 지갑 주소는 동일 사용자로 취급한다.
- 서로 다른 지갑 주소는 같은 사람이 사용하더라도 서비스 내부에서는 다른 사용자로 취급한다.
- `poster`, `client`, `freelancer`, `arbiter`, `sender`, `feeRecipient`, `owner` 같은 권한 판단은 모두 지갑 주소 기준으로 한다.
- 공개 프로필은 `wallet_address`에 부가 정보를 붙이는 선택 데이터이며, 권한의 원본이 아니다.
- KYC, 이메일 로그인, 계정 병합, 소셜 로그인은 MVP 범위 밖이다.
- 서버 API는 지갑 서명 또는 지갑 연결 세션으로 요청 주소를 검증하고, 검증된 주소와 리소스의 주소 필드를 비교해야 한다.

### 5.1 ContractPost

계약 진행 전 회사 또는 발주자가 올리는 모집 글이다. 이 데이터는 온체인 상태가 아니라 웹 서비스의 오프체인 데이터다.

필드:

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `postId` | `string` | 계약 게시글 ID |
| `poster` | `address` | 계약을 올린 지갑 주소 |
| `title` | `string` | 계약 제목 |
| `categoryGroup` | `string` | 범용 카테고리 그룹 |
| `category` | `string` | 그룹 안의 세부 카테고리 |
| `budget` | `uint256` 또는 `string` | 예상 예산 |
| `milestones` | `Milestone[]` | 범위별 산출물, 승인 기준, 지급액, 마감일로 구성된 지급 일정 |
| `deadline` | `datetime` | 희망 마감일 |
| `requirementsURI` | `string` | 요구사항 또는 계약 조건 URI |
| `status` | `enum` | `Open`, `InDiscussion`, `Converted`, `Closed` |
| `createdAt` | `datetime` | 게시 시각 |
| `convertedAgreementId` | `uint256?` | 에스크로 계약으로 전환된 경우 연결되는 Agreement ID |

MVP 카테고리 값:

| 그룹 | 세부 카테고리 |
| --- | --- |
| 개발/IT | 웹 개발, 모바일 앱 개발, 백엔드/API 개발, 소프트웨어 유지보수, QA/테스트, DevOps/클라우드, 블록체인/스마트 컨트랙트 |
| 디자인/크리에이티브 | UI/UX 디자인, 그래픽 디자인, 브랜드 아이덴티티, 일러스트레이션, 영상/모션 그래픽, 입체 모델링/도면 설계 |
| 글쓰기/번역 | 카피라이팅, 기술 문서 작성, 번역/현지화, 편집/교정, 콘텐츠 전략 |
| 마케팅/영업 | SEO, 소셜 미디어 마케팅, 성과형 광고, 이메일 마케팅/CRM, 영업 리드 발굴 |
| 데이터/AI | 데이터 분석, 데이터 엔지니어링, AI 자동화, 머신러닝, 프롬프트 엔지니어링 |
| 비즈니스/운영 | 가상 비서, 프로젝트 관리, 비즈니스 컨설팅, 재무/회계, 법무/계약 지원 |

`ContractPost` 단계의 `Milestone` 필드:

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `title` | `string` | 마일스톤 이름 |
| `acceptanceCriteria` | `string` | 지급 전 확인할 산출물 또는 승인 기준 |
| `payoutAmount` | `uint256` 또는 `string` | 해당 범위 완료 시 지급 기준 금액 |
| `dueDate` | `datetime?` | 해당 마일스톤 희망 완료일 |

계약 게시글 단계의 마일스톤은 오프체인 합의 초안이다. 게시자와 프리랜서가 사전 1대1 문의에서 조건을 확정하면 게시자는 이 마일스톤을 수정하거나 그대로 사용해 온체인 `Agreement`를 생성한다. 확정 계약 생성 시점에는 각 마일스톤의 지급액 합계가 총 에스크로 금액과 정확히 일치해야 한다.

### 5.2 Agreement

에스크로 계약 단위다.

필드:

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `id` | `uint256` | 계약 ID |
| `title` | `string` | 계약 제목 |
| `client` | `address` | 클라이언트 주소 |
| `freelancer` | `address` | 프리랜서 주소 |
| `arbiter` | `address` | 중재자 주소 |
| `amount` | `uint256` | 전체 마일스톤 지급액 합계이자 예치 기준 총액 |
| `feeRecipient` | `address` | 계약 생성 시점에 고정된 플랫폼 수수료 수령 주소 |
| `feeBps` | `uint16` | 계약 생성 시점에 고정된 플랫폼 수수료율. basis point 단위 |
| `status` | `Status` | 현재 계약 상태 |
| `milestoneCount` | `uint256` | 계약에 포함된 마일스톤 수 |
| `paidGrossAmount` | `uint256` | 승인 또는 분쟁 해결로 프리랜서 지급이 인정된 누적 총액 |
| `refundedAmount` | `uint256` | 분쟁 해결로 클라이언트에게 환불된 누적 총액 |
| `createdAt` | `uint64` | 생성 시각 |
| `deadline` | `uint64` | 작업 마감 시각 |
| `requirementsURI` | `string` | 요구사항 또는 계약 조건 URI |

### 5.2.1 AgreementMilestone

온체인 확정 계약에 포함되는 마일스톤이다.

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `id` | `uint256` | Agreement 안에서의 마일스톤 번호 |
| `title` | `string` | 마일스톤 이름 |
| `acceptanceCriteria` | `string` | 승인 기준 또는 산출물 설명. 긴 원문은 URI로 분리할 수 있다 |
| `amount` | `uint256` | 해당 마일스톤에 배정된 에스크로 금액 |
| `dueDate` | `uint64` | 마일스톤 희망 완료 시각 |
| `status` | `MilestoneStatus` | 마일스톤 상태 |
| `submissionURI` | `string` | 해당 마일스톤 제출 증거 URI |
| `reasonURI` | `string` | 분쟁 사유 URI |
| `resolutionURI` | `string` | 분쟁 해결 근거 URI |
| `paidGrossAmount` | `uint256` | 해당 마일스톤에서 프리랜서 지급 인정액 |
| `refundedAmount` | `uint256` | 해당 마일스톤에서 클라이언트 환불액 |

### 5.3 ChatThread

계약 진행 전 1대1 문의 채팅방이다. `ContractPost`와 연결되며 온체인 상태가 아니라 오프체인 저장소의 데이터다. 목적은 계약을 확정하기 전 조건, 범위, 일정, 제출물, 지급 방식, 중재자 주소 등 궁금한 점을 게시자와 프리랜서가 직접 확인하는 것이다.

필드:

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `threadId` | `string` | 사전 대화 ID |
| `postId` | `string` | 연결된 계약 게시글 ID |
| `poster` | `address` | 계약 게시자 주소 |
| `freelancer` | `address` | 문의한 프리랜서 주소 |
| `convertedAgreementId` | `uint256?` | 이 대화에서 확정 계약이 생성된 경우 연결되는 Agreement ID |
| `createdAt` | `datetime` | 채팅방 생성 시각 |
| `lastMessageAt` | `datetime` | 마지막 메시지 시각 |

### 5.4 ChatMessage

계약 진행 전 1대1 문의 메시지다.

필드:

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `id` | `string` | 메시지 ID |
| `threadId` | `string` | 연결된 사전 대화 ID |
| `postId` | `string` | 연결된 계약 게시글 ID |
| `sender` | `address` | 메시지 작성자 주소 |
| `body` | `string` | 메시지 본문 |
| `createdAt` | `datetime` | 작성 시각 |
| `editedAt` | `datetime?` | 수정 시각. MVP에서는 선택 사항 |
| `deletedAt` | `datetime?` | 삭제 시각. MVP에서는 선택 사항 |

### 5.5 PlatformFeePolicy

플랫폼 수수료 정책이다.

규칙:

- 수수료는 프리랜서에게 지급이 인정된 금액에만 부과한다.
- 정상 승인 시 수수료 기준 금액은 승인된 각 마일스톤 지급액이다.
- 분쟁 해결 시 수수료 기준 금액은 중재자가 입력한 `freelancerAmount`다.
- 클라이언트 환불액에는 수수료를 부과하지 않는다.
- 입금 전 취소, 전액 환불, 프리랜서 지급 인정액이 0인 분쟁 해결에서는 수수료가 발생하지 않는다.
- 수수료율은 계약별 `agreement.feeBps`로 저장한다. `10000`은 100%, `200`은 2%다.
- 수수료는 `feeAmount = grossPayout * agreement.feeBps / 10000`으로 계산한다.
- 정수 나눗셈으로 버려지는 나머지는 프리랜서 순수령액에 남긴다.
- 프리랜서 순수령액은 `netPayout = grossPayout - feeAmount`다.
- 계약 생성 시점의 `feeRecipient`와 `feeBps`를 계약에 스냅샷으로 저장한다.
- 이후 전역 수수료 설정이 바뀌더라도 기존 계약의 수수료율과 수수료 수령 주소는 변경되지 않는다.

### 5.5 Status

```solidity
enum Status {
    Created,
    Funded,
    Completed,
    Cancelled
}

enum MilestoneStatus {
    Pending,
    Submitted,
    Approved,
    Disputed,
    Resolved
}
```

상태 의미:

| 상태 | 의미 |
| --- | --- |
| `Created` | 계약 생성됨, 아직 입금 전 |
| `Funded` | 계약금 예치 완료. 마일스톤별 제출, 승인, 분쟁 처리가 가능한 상태 |
| `Completed` | 모든 마일스톤이 `Approved` 또는 `Resolved`로 종료됨 |
| `Cancelled` | 입금 전 취소 완료 |

마일스톤 상태 의미:

| 상태 | 의미 |
| --- | --- |
| `Pending` | 아직 제출되지 않은 마일스톤 |
| `Submitted` | 프리랜서가 해당 마일스톤 산출물을 제출함 |
| `Approved` | 클라이언트가 승인했고 해당 마일스톤 지급이 완료됨 |
| `Disputed` | 해당 마일스톤에 대한 분쟁이 발생함 |
| `Resolved` | 중재자가 해당 마일스톤 지급/환불을 결정하고 자금 이동이 완료됨 |

## 6. 상태 전이 규칙

허용되는 상태 전이는 다음과 같다.

```text
Created -> Funded
Created -> Cancelled
Funded -> Completed
```

마일스톤 상태 전이는 다음과 같다.

```text
Pending -> Submitted
Pending -> Disputed
Submitted -> Approved
Submitted -> Disputed
Disputed -> Resolved
```

허용되지 않는 예:

- `Completed` 이후 다른 상태로 변경 불가
- `Cancelled` 이후 다른 상태로 변경 불가
- `Created` 상태에서 마일스톤 작업 제출 불가
- `Approved` 또는 `Resolved` 마일스톤은 다시 제출, 승인, 분쟁 처리할 수 없음

## 7. 스마트컨트랙트 요구사항

### 7.1 MockUSDC

요구사항:

- ERC-20 표준을 따른다.
- 이름은 `Mock USDC`로 한다.
- 심볼은 `mUSDC`로 한다.
- decimals는 `6`으로 한다.
- 테스트와 Sepolia 개발을 위해 mint 기능을 제공한다.

권장 구현:

- OpenZeppelin `ERC20`
- `decimals()` override
- 개발 편의를 위한 `mint(address to, uint256 amount)`
- 프론트엔드 개발 환경에서 사용할 수 있는 테스트 토큰 mint 플로우

### 7.2 FreelanceEscrow 생성자

요구사항:

- 생성자에서 결제 토큰 주소를 입력받는다.
- 결제 토큰 주소가 `address(0)`이면 배포가 실패해야 한다.
- 결제 토큰은 immutable 또는 변경 불가능한 상태로 저장한다.
- 생성자에서 초기 플랫폼 수수료 수령 주소를 입력받는다.
- 초기 플랫폼 수수료 수령 주소가 `address(0)`이면 배포가 실패해야 한다.
- 생성자에서 초기 플랫폼 수수료율 `initialFeeBps`를 입력받는다.
- `initialFeeBps`는 `MAX_FEE_BPS`보다 클 수 없다.
- `MAX_FEE_BPS`는 과도한 수수료 변경을 막기 위해 `1000` 이하로 둔다. `1000`은 10%다.
- 배포자는 MVP에서 컨트랙트 `owner`가 된다.

예상 인터페이스:

```solidity
constructor(IERC20 paymentToken, address initialFeeRecipient, uint16 initialFeeBps)
```

### 7.2.1 플랫폼 수수료 설정

목적:

- 서비스 제공자 owner가 향후 생성될 계약에 적용할 전역 플랫폼 수수료 설정을 변경한다.

예상 인터페이스:

```solidity
function setFeeConfig(address newFeeRecipient, uint16 newFeeBps) external
```

요구사항:

- 호출자는 컨트랙트 `owner`여야 한다.
- `newFeeRecipient`가 `address(0)`이면 실패해야 한다.
- `newFeeBps`는 `MAX_FEE_BPS`보다 클 수 없다.
- 변경된 설정은 이후 생성되는 계약에만 적용된다.
- 이미 생성된 계약의 `feeRecipient`와 `feeBps`는 변경되지 않아야 한다.
- 전역 설정 변수는 계약별 스냅샷 필드와 혼동되지 않도록 `currentFeeRecipient`, `currentFeeBps` 같은 이름을 사용한다.
- `FeeConfigUpdated` 이벤트를 발행해야 한다.

### 7.3 createAgreement

목적:

- 클라이언트가 새 에스크로 계약을 생성한다.

입력:

```solidity
function createAgreement(
    string calldata title,
    address freelancer,
    address arbiter,
    uint256 amount,
    uint64 deadline,
    string calldata requirementsURI,
    MilestoneInput[] calldata milestones
) external returns (uint256 agreementId)
```

요구사항:

- 호출자는 자동으로 `client`가 된다.
- `title`은 빈 문자열이면 안 된다.
- `freelancer`는 `address(0)`이면 안 된다.
- `arbiter`는 `address(0)`이면 안 된다.
- `freelancer`는 `client`와 달라야 한다.
- `arbiter`는 `client` 및 `freelancer`와 달라야 한다.
- `amount`는 0보다 커야 한다.
- `milestones.length`는 1 이상이어야 한다.
- 각 마일스톤 제목은 빈 문자열이면 안 된다.
- 각 마일스톤 금액은 0보다 커야 한다.
- 각 마일스톤 마감일은 현재 블록 타임스탬프보다 커야 한다.
- 마일스톤 금액 합계는 `amount`와 정확히 같아야 한다.
- `deadline`은 현재 블록 타임스탬프보다 커야 한다.
- 현재 플랫폼 수수료 수령 주소와 수수료율을 계약에 스냅샷으로 저장해야 한다.
- 계약 상태는 `Created`로 저장되어야 한다.
- 계약 ID는 중복되지 않아야 하며 `1`부터 시작한다.
- `AgreementCreated` 이벤트를 발행해야 한다.

### 7.4 fundAgreement

목적:

- 클라이언트가 계약금을 에스크로 컨트랙트에 예치한다.

입력:

```solidity
function fundAgreement(uint256 agreementId) external
```

요구사항:

- 존재하는 계약이어야 한다.
- 호출자는 해당 계약의 `client`여야 한다.
- 상태는 `Created`여야 한다.
- 사용자는 사전에 `approve`를 완료해야 한다.
- 상태를 먼저 `Funded`로 변경한 뒤 `amount`만큼 `paymentToken.safeTransferFrom(client, address(this), amount)`를 수행해야 한다.
- 토큰 전송이 실패하면 전체 트랜잭션이 revert되어 상태 변경도 롤백되어야 한다.
- `AgreementFunded` 이벤트를 발행해야 한다.

### 7.5 submitMilestone

목적:

- 프리랜서가 특정 마일스톤 완료와 증거 URI를 제출한다.

입력:

```solidity
function submitMilestone(uint256 agreementId, uint256 milestoneId, string calldata submissionURI) external
```

요구사항:

- 존재하는 계약이어야 한다.
- 호출자는 해당 계약의 `freelancer`여야 한다.
- Agreement 상태는 `Funded`여야 한다.
- 해당 마일스톤 상태는 `Pending`이어야 한다.
- `submissionURI`는 빈 문자열이면 안 된다.
- 해당 마일스톤 제출 URI를 저장해야 한다.
- 해당 마일스톤 상태는 `Submitted`가 되어야 한다.
- `MilestoneSubmitted` 이벤트를 발행해야 한다.

### 7.6 approveMilestone

목적:

- 클라이언트가 특정 마일스톤 제출물을 승인하고 해당 마일스톤 대금을 지급한다.

입력:

```solidity
function approveMilestone(uint256 agreementId, uint256 milestoneId) external
```

요구사항:

- 존재하는 계약이어야 한다.
- 호출자는 해당 계약의 `client`여야 한다.
- Agreement 상태는 `Funded`여야 한다.
- 해당 마일스톤 상태는 `Submitted`여야 한다.
- 해당 마일스톤 상태를 먼저 `Approved`로 변경한 뒤 토큰을 전송해야 한다.
- `grossPayout`은 해당 마일스톤 `amount`다.
- `feeAmount`는 `grossPayout * agreement.feeBps / 10000`으로 계산한다.
- `netPayout`은 `grossPayout - feeAmount`다.
- `feeAmount`가 0보다 크면 계약에 저장된 `feeRecipient`에게 전송한다.
- 프리랜서에게 `netPayout`을 전송해야 한다.
- 계약의 `paidGrossAmount`를 증가시켜야 한다.
- 모든 마일스톤이 `Approved` 또는 `Resolved`이면 Agreement 상태를 `Completed`로 변경해야 한다.
- `MilestoneApproved` 이벤트를 발행해야 한다.
- `feeAmount`가 0보다 크면 `PlatformFeeCollected` 이벤트를 발행해야 한다.

### 7.7 raiseMilestoneDispute

목적:

- 클라이언트 또는 프리랜서가 특정 마일스톤에 대해 분쟁을 제기한다.

입력:

```solidity
function raiseMilestoneDispute(uint256 agreementId, uint256 milestoneId, string calldata reasonURI) external
```

요구사항:

- 존재하는 계약이어야 한다.
- 호출자는 해당 계약의 `client` 또는 `freelancer`여야 한다.
- Agreement 상태는 `Funded`여야 한다.
- 해당 마일스톤 상태는 `Pending` 또는 `Submitted`여야 한다.
- 해당 마일스톤 상태는 `Disputed`가 되어야 한다.
- `reasonURI`가 제공되면 이벤트에 포함해야 한다.
- `MilestoneDisputeRaised` 이벤트를 발행해야 한다.

### 7.8 resolveMilestoneDispute

목적:

- 중재자가 특정 마일스톤 분쟁을 해결하고 지급/환불 금액을 결정한다.

입력:

```solidity
function resolveMilestoneDispute(
    uint256 agreementId,
    uint256 milestoneId,
    uint256 freelancerAmount,
    uint256 clientRefundAmount,
    string calldata resolutionURI
) external
```

요구사항:

- 존재하는 계약이어야 한다.
- 호출자는 해당 계약의 `arbiter`여야 한다.
- Agreement 상태는 `Funded`여야 한다.
- 해당 마일스톤 상태는 `Disputed`여야 한다.
- `freelancerAmount`는 수수료 차감 전 프리랜서 총 지급 인정액이다.
- `freelancerAmount + clientRefundAmount`는 해당 마일스톤 `amount`와 같아야 한다.
- `feeAmount`는 `freelancerAmount * agreement.feeBps / 10000`으로 계산한다.
- `netPayout`은 `freelancerAmount - feeAmount`다.
- 해당 마일스톤 상태를 먼저 `Resolved`로 변경한 뒤 토큰을 전송해야 한다.
- 해당 마일스톤에 `paidGrossAmount`, `refundedAmount`, `resolutionURI`를 저장해야 한다.
- Agreement의 `paidGrossAmount`, `refundedAmount`를 증가시켜야 한다.
- `feeAmount`가 0보다 크면 계약에 저장된 `feeRecipient`에게 전송한다.
- `netPayout`이 0보다 크면 프리랜서에게 전송한다.
- `clientRefundAmount`가 0보다 크면 클라이언트에게 전송한다.
- 모든 마일스톤이 `Approved` 또는 `Resolved`이면 Agreement 상태를 `Completed`로 변경해야 한다.
- `MilestoneDisputeResolved` 이벤트를 발행해야 한다.
- `feeAmount`가 0보다 크면 `PlatformFeeCollected` 이벤트를 발행해야 한다.

### 7.9 cancelAgreement

목적:

- 입금 전 계약을 취소한다.

입력:

```solidity
function cancelAgreement(uint256 agreementId) external
```

요구사항:

- 존재하는 계약이어야 한다.
- 호출자는 해당 계약의 `client`여야 한다.
- 상태는 `Created`여야 한다.
- 상태는 `Cancelled`가 되어야 한다.
- 토큰 전송은 발생하지 않아야 한다.
- 플랫폼 수수료는 발생하지 않아야 한다.
- `AgreementCancelled` 이벤트를 발행해야 한다.

### 7.10 조회 함수

요구사항:

- ID로 계약을 조회할 수 있어야 한다.
- 전체 계약 수를 조회할 수 있어야 한다.
- 프론트엔드가 이벤트 없이도 최소한 특정 계약 상세를 읽을 수 있어야 한다.

예상 인터페이스:

```solidity
function getAgreement(uint256 agreementId) external view returns (Agreement memory)
function agreementCount() external view returns (uint256)
```

## 8. 이벤트 요구사항

```solidity
event AgreementCreated(
    uint256 indexed agreementId,
    address indexed client,
    address indexed freelancer,
    address arbiter,
    uint256 amount,
    uint256 milestoneCount,
    address feeRecipient,
    uint16 feeBps,
    string title
);

event AgreementFunded(uint256 indexed agreementId, uint256 amount);

event MilestoneSubmitted(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    string submissionURI
);

event MilestoneApproved(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    uint256 grossPayout,
    uint256 feeAmount,
    uint256 netPayout
);

event MilestoneDisputeRaised(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    address indexed raisedBy,
    string reasonURI
);

event MilestoneDisputeResolved(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    uint256 freelancerGrossAmount,
    uint256 feeAmount,
    uint256 freelancerNetAmount,
    uint256 clientRefundAmount,
    string resolutionURI
);

event AgreementCancelled(uint256 indexed agreementId);

event AgreementCompleted(uint256 indexed agreementId);

event FeeConfigUpdated(
    address indexed feeRecipient,
    uint16 feeBps
);

event PlatformFeeCollected(
    uint256 indexed agreementId,
    address indexed feeRecipient,
    uint256 feeAmount
);
```

채팅 메시지는 위 이벤트에 포함하지 않는다. 채팅 내용이 분쟁 증거로 필요한 경우, 사용자가 메시지와 파일 링크를 별도 문서 또는 해시 가능한 리소스로 정리한 뒤 `reasonURI`, `submissionURI`, `resolutionURI`에 연결한다.

## 9. 오류 처리 요구사항

커스텀 에러를 사용한다.

예상 에러:

```solidity
error InvalidAddress();
error InvalidAmount();
error InvalidDeadline();
error AgreementNotFound();
error Unauthorized();
error InvalidStatus();
error EmptyTitle();
error EmptyURI();
error InvalidResolutionAmounts();
error InvalidFeeRecipient();
error InvalidFeeBps();
```

프론트엔드는 가능한 경우 커스텀 에러를 사용자 친화적 메시지로 변환한다.

예:

| 컨트랙트 에러 | 사용자 메시지 |
| --- | --- |
| `Unauthorized` | 이 작업을 실행할 권한이 없습니다. |
| `InvalidStatus` | 현재 계약 상태에서는 이 작업을 실행할 수 없습니다. |
| `InvalidAmount` | 금액은 0보다 커야 합니다. |
| `InvalidDeadline` | 마감일은 현재 시각 이후여야 합니다. |
| `EmptyTitle` | 계약 제목을 입력해야 합니다. |
| `EmptyURI` | 제출 URI를 입력해야 합니다. |
| `AgreementNotFound` | 존재하지 않는 계약입니다. |
| `InvalidFeeRecipient` | 수수료 수령 주소가 올바르지 않습니다. |
| `InvalidFeeBps` | 수수료율이 허용 범위를 초과했습니다. |

## 10. 프론트엔드 요구사항

### 10.1 기술 요구사항

- Next.js
- TypeScript
- viem 또는 wagmi
- MetaMask 기본 지원
- EIP-1193 호환 지갑 연결
- viem 또는 wagmi 기반 지갑 연결 라이브러리
- 컨트랙트 ABI 기반 읽기/쓰기
- Sepolia 네트워크 체크

### 10.2 공통 UI 요구사항

- 연결된 지갑 주소를 축약해서 표시한다.
- 현재 네트워크가 Sepolia가 아니면 네트워크 변경 안내를 표시한다.
- 트랜잭션 대기 중 상태를 표시한다.
- 트랜잭션 성공 시 Sepolia Etherscan 링크를 제공한다.
- 트랜잭션 실패 시 실패 메시지를 표시한다.

### 10.2.1 계약 게시글 탐색 및 상세 요구사항

- 사용자는 계약 게시글 목록을 볼 수 있어야 한다.
- 계약 게시글 목록에는 제목, 게시자, 예산, 마감일, 요구사항 URI 여부, 상태가 표시되어야 한다.
- 사용자는 계약 게시글 상세 화면에서 게시자 정보와 `게시자에게 메시지` 액션을 볼 수 있어야 한다.
- 계약 게시글 상세 화면의 `게시자에게 메시지` 액션은 계약 진행 전 1대1 문의 채팅을 시작하거나 기존 thread로 이동해야 한다.
- 계약 게시글 목록에서는 approve, fund, approveMilestone 같은 확정 Agreement 액션을 실행하지 않아야 한다.
- 계약 게시글에서 조건이 합의된 후에만 별도 Agreement 생성 화면으로 이동해야 한다.

### 10.3 계약 생성 요구사항

- 사용자가 프리랜서 주소, 중재자 주소, 금액, 마감일, 요구사항 URI를 입력할 수 있어야 한다.
- 사용자가 계약 제목을 입력할 수 있어야 한다.
- 사용자가 마일스톤을 1개 이상 직접 추가, 수정, 삭제할 수 있어야 한다.
- 각 마일스톤에는 이름, 승인 기준, 지급액, 마감일이 있어야 한다.
- 마일스톤 지급액 합계는 계약 금액과 같아야 하며, 다르면 생성 버튼을 비활성화하거나 명확한 오류를 표시해야 한다.
- 현재 플랫폼 수수료율, 예상 플랫폼 수수료, 프리랜서 예상 순수령액을 표시해야 한다.
- 제출 전 주소와 금액을 검증해야 한다.
- 제목은 빈 문자열이면 제출할 수 없어야 한다.
- 계약 생성 성공 후 계약 상세 화면으로 이동하거나 목록을 갱신해야 한다.

### 10.4 테스트 토큰 mint 요구사항

- 사용자는 개발용 `MockUSDC`를 받을 수 있어야 한다.
- mint 기능은 Sepolia 개발 환경에서만 제공되어야 한다.
- mint 성공 후 잔액이 갱신되어야 한다.
- UI는 테스트 토큰이 실제 금전 가치가 없음을 표시해야 한다.

### 10.5 입금 요구사항

- 클라이언트에게 `approve`와 `fund` 두 단계를 명확히 보여줘야 한다.
- 현재 allowance가 부족하면 먼저 approve 버튼을 보여준다.
- allowance가 충분하면 fund 버튼을 보여준다.
- 입금 성공 후 상태는 `Funded`로 표시되어야 한다.

### 10.6 마일스톤 작업 제출 요구사항

- 프리랜서만 마일스톤 제출 버튼을 볼 수 있어야 한다.
- 제출 대상 마일스톤을 명확히 표시해야 한다.
- 마일스톤별 `submissionURI`를 입력받는다.
- 제출 성공 후 해당 마일스톤 상태는 `Submitted`로 표시되어야 한다.

### 10.7 승인 요구사항

- 클라이언트만 마일스톤 승인 버튼을 볼 수 있어야 한다.
- 해당 마일스톤 상태가 `Submitted`일 때만 승인 가능해야 한다.
- 승인 전 해당 마일스톤 지급액 기준 플랫폼 수수료와 프리랜서 순수령액을 표시해야 한다.
- 승인 성공 후 해당 마일스톤 상태는 `Approved`로 표시되어야 한다.
- 승인 성공 후 해당 마일스톤의 프리랜서 순수령액과 플랫폼 수수료 정산액을 표시해야 한다.

### 10.8 분쟁 요구사항

- 클라이언트 또는 프리랜서가 마일스톤별 분쟁 제기 버튼을 볼 수 있어야 한다.
- 해당 마일스톤 상태가 `Pending` 또는 `Submitted`일 때만 분쟁 가능해야 한다.
- 마일스톤별 분쟁 사유 URI를 입력받는다.
- 분쟁 성공 후 해당 마일스톤 상태는 `Disputed`로 표시되어야 한다.

### 10.9 분쟁 해결 요구사항

- 중재자만 분쟁 해결 폼을 볼 수 있어야 한다.
- 분쟁 대상 마일스톤의 프리랜서 총 지급 인정액과 클라이언트 환불액을 입력받는다.
- 두 금액의 합이 해당 마일스톤 지급액과 같아야 한다.
- 프리랜서 총 지급 인정액 기준 플랫폼 수수료와 프리랜서 순수령액을 미리 계산해 표시해야 한다.
- 클라이언트 환불액에는 수수료가 붙지 않는다는 점을 표시해야 한다.
- 해결 성공 후 해당 마일스톤 상태는 `Resolved`로 표시되어야 한다.

### 10.9.1 플랫폼 수수료 표시 요구사항

- 계약 목록과 상세 화면에는 사용자가 부담하거나 차감될 플랫폼 수수료 금액을 이해할 수 있어야 한다.
- 일반 사용자 화면에는 관리자/서비스 운영 지갑인 `feeRecipient`를 별도 정보로 노출하지 않는다.
- 지급 완료 후에는 총 지급 인정액, 플랫폼 수수료, 프리랜서 순수령액, 클라이언트 환불액을 구분해 표시해야 한다.
- 입금 전 취소 또는 프리랜서 지급 인정액 0인 분쟁 해결에서는 플랫폼 수수료가 0으로 표시되어야 한다.

### 10.10 계약 진행 전 1대1 문의 채팅 요구사항

- 계약 게시글 상세 화면에는 `게시자에게 메시지` 액션이 있어야 한다.
- 채팅방은 계약 게시글 `postId`와 문의한 프리랜서 주소 기준으로 생성된다.
- 채팅 참여자는 해당 계약 게시글의 `poster`와 문의한 `freelancer`로 제한한다.
- 연결된 지갑 주소가 `poster` 또는 해당 `freelancer`가 아니면 채팅 메시지를 조회하거나 전송할 수 없어야 한다.
- 메시지 작성자는 연결 지갑 주소와 일치해야 한다.
- 메시지 본문은 빈 문자열이면 전송할 수 없어야 한다.
- 메시지 목록은 작성 시각 오름차순으로 표시한다.
- 새 메시지를 보내면 채팅 목록이 갱신되어야 한다.
- 사전 채팅은 계약 조건을 확정하기 전 질문, 범위 확인, 일정 확인, 제출물 링크 확인, 중재자 주소 합의에 사용한다.
- 사전 채팅은 스마트컨트랙트 상태 전이에 직접 영향을 주지 않는다.
- 사전 채팅 후 조건이 합의되면 게시자는 선택한 프리랜서 주소로 `Agreement` 생성 화면으로 이동할 수 있어야 한다.
- `Agreement`가 생성되더라도 채팅 원문은 온체인에 저장하지 않는다.
- 분쟁이 발생해도 서비스 제공자가 자동으로 채팅 전체를 중재 자료로 열람하는 구조는 MVP 범위가 아니다.
- 분쟁 당사자는 필요한 채팅 내용이나 파일 링크를 선별해 증거 URI로 제출할 수 있어야 한다.
- 중재자는 기본적으로 컨트랙트에 기록된 계약 정보와 제출된 증거 URI를 확인한다.

### 10.11 언어 선택 요구사항

- 프론트엔드는 한국어와 영어 언어 선택을 제공해야 한다.
- 언어 선택기는 모든 주요 웹 화면의 상단 내비게이션에서 접근 가능해야 한다.
- 사용자가 선택한 언어는 브라우저 로컬 저장소 또는 동등한 클라이언트 저장 방식으로 유지되어야 한다.
- MVP 기준 언어 전환 대상은 내비게이션, 페이지 제목, 주요 설명, CTA, 폼 라벨, 상태 라벨, 수수료/환불 안내 문구다.
- 지갑 주소, ContractPost ID, Agreement ID, URI, 토큰 심볼, 온체인 이벤트명은 번역하지 않아야 한다.

## 11. 보안 요구사항

### 11.1 스마트컨트랙트 보안

- OpenZeppelin `SafeERC20`을 사용한다.
- 수수료 설정 변경 권한에는 OpenZeppelin `Ownable` 또는 동등한 관리자 권한 제어를 사용한다.
- 외부 토큰 전송 전에 상태를 먼저 변경한다.
- 필요한 경우 `ReentrancyGuard`를 적용한다.
- 권한 검사를 모든 상태 변경 함수에 적용한다.
- 상태 검사를 모든 상태 변경 함수에 적용한다.
- `address(0)` 입력을 금지한다.
- 금액이 0인 계약을 금지한다.
- 터미널 상태에서 추가 상태 변경을 금지한다.
- `fundAgreement`는 상태를 `Funded`로 먼저 변경한 뒤 `safeTransferFrom`을 호출한다.
- 플랫폼 수수료율은 상한선을 둔다.
- 계약 생성 시점의 수수료율과 수수료 수령 주소를 계약에 저장해 이후 설정 변경이 기존 계약에 영향을 주지 않게 한다.
- 플랫폼 수수료는 프리랜서 지급 인정액에만 적용하고 클라이언트 환불액에는 적용하지 않는다.
- 지급 함수는 상태를 먼저 변경한 뒤 수수료 수령 주소, 프리랜서, 클라이언트로 토큰을 전송한다.

### 11.2 데이터 보안

- 개인정보를 온체인에 저장하지 않는다.
- 계약서 원문, 파일 원본, 민감한 대화 내용은 온체인 저장 대상이 아니다.
- 계약 제목은 온체인에 저장되므로 실명, 고객사명, 기밀 프로젝트명 등 민감정보를 넣지 않도록 안내한다.
- URI에는 공개되어도 되는 정보만 넣는 것을 전제로 한다.
- 사전 채팅 메시지는 오프체인 저장소에 저장한다.
- 사전 채팅 조회와 전송은 해당 계약 게시글의 `poster`와 문의한 `freelancer`에게만 허용한다.
- 서비스 제공자는 기본 중재자가 아니며, 운영자 권한으로 사전 채팅을 임의로 분쟁 판정에 사용하는 것을 MVP 범위에 포함하지 않는다.
- 수수료 수령 주소는 온체인 데이터이므로 블록 익스플로러에서 확인될 수 있다.
- 일반 사용자 화면은 수수료 수령 주소 대신 플랫폼 수수료 금액, 프리랜서 순수령액, 클라이언트 환불액을 중심으로 표시한다.

### 11.3 프론트엔드 보안

- 사용자가 연결한 체인이 Sepolia인지 확인한다.
- 컨트랙트 주소는 환경 변수 또는 배포 설정 파일에서 관리한다.
- 사용자 입력 주소는 전송 전 검증한다.
- 표시용 주소와 실제 트랜잭션 대상 주소를 혼동하지 않도록 한다.
- 채팅 API는 요청자의 지갑 주소가 사전 대화의 `poster` 또는 `freelancer`인지 검증해야 한다.
- 채팅 전송 시 서명 기반 인증 또는 지갑 연결 세션을 사용해 작성자 주소를 검증해야 한다.

## 12. 비기능 요구사항

### 12.1 사용성

- 핵심 플로우는 지갑 연결 후 3분 안에 테스트 가능해야 한다.
- 사용자는 현재 계약 상태와 가능한 다음 액션을 즉시 이해할 수 있어야 한다.
- approve와 fund의 차이를 UI에서 명확히 표현해야 한다.
- 사용자는 총 계약금, 플랫폼 수수료, 프리랜서 순수령액, 클라이언트 환불액의 차이를 즉시 구분할 수 있어야 한다.
- 계약 게시글 상세 화면에서 게시자 정보와 1대1 문의 진입점을 확인할 수 있어야 한다.
- 확정된 Agreement 상세 화면은 계약 정보, 액션, 지급/환불 금액, 온체인 이벤트에 집중해야 한다.

### 12.2 신뢰성

- 잘못된 권한, 잘못된 상태, 잘못된 금액은 컨트랙트 레벨에서 실패해야 한다.
- 프론트엔드 검증은 보조 수단이며 컨트랙트 검증을 대체하지 않는다.

### 12.3 유지보수성

- 컨트랙트, 테스트, 배포 스크립트, 프론트엔드는 분리된 디렉터리에 둔다.
- ABI와 배포 주소는 프론트엔드에서 추적 가능한 위치에 둔다.
- 상태 이름과 UI 표시 문구는 중앙에서 관리한다.

### 12.4 성능

- MVP에서는 별도 인덱서를 사용하지 않는다.
- 계약 수가 적다는 가정하에 `agreementCount`를 기반으로 목록을 구성할 수 있다.
- 계약 수가 많아지는 경우 이벤트 인덱싱 또는 백엔드 인덱서가 필요하다.
- 채팅 메시지는 온체인 조회와 분리해 페이지 단위로 조회할 수 있어야 한다.

### 12.5 마감일 정책

- MVP에서 `deadline`은 표시와 사용자 판단을 위한 정보다.
- `deadline`이 지났다는 이유만으로 컨트랙트가 자동 지급, 자동 환불, 자동 분쟁 전환을 수행하지 않는다.
- `deadline` 기반 자동 처리 기능은 후속 버전에서 별도 요구사항으로 정의한다.

## 13. 테스트 요구사항

### 13.1 컨트랙트 테스트

필수 테스트:

- `MockUSDC` decimals가 6인지 확인
- `MockUSDC` mint 후 잔액 증가 확인
- 잘못된 수수료 수령 주소로 배포 실패
- 허용 상한을 초과한 수수료율로 배포 실패
- 수수료 설정 변경은 관리자만 가능
- 수수료 설정 변경은 기존 계약에 소급 적용되지 않음
- 계약 생성 성공
- 빈 제목 계약 생성 실패
- 잘못된 주소로 계약 생성 실패
- 0 금액 계약 생성 실패
- 과거 마감일 계약 생성 실패
- 클라이언트의 입금 성공
- 클라이언트가 아닌 사용자의 입금 실패
- approve 부족 시 입금 실패
- 프리랜서의 마일스톤 작업 제출 성공
- 프리랜서가 아닌 사용자의 마일스톤 작업 제출 실패
- 빈 제출 URI 실패
- 클라이언트의 마일스톤 승인 시 플랫폼 수수료 수령 주소와 프리랜서 잔액이 정책대로 증가
- 승인 후 재승인 실패
- 클라이언트 또는 프리랜서의 분쟁 제기 성공
- 제3자의 분쟁 제기 실패
- 중재자의 분쟁 해결 성공
- 부분 지급 분쟁 해결 시 프리랜서 총 지급 인정액에만 수수료 부과
- 전액 환불 분쟁 해결 시 플랫폼 수수료 0
- 중재자가 아닌 사용자의 분쟁 해결 실패
- 지급액과 환불액 합이 해당 마일스톤 금액과 다르면 실패
- 입금 전 취소 성공
- 입금 전 취소 시 플랫폼 수수료 0
- 입금 후 취소 실패
- 계약 ID가 1부터 시작하는지 확인
- 존재하지 않는 계약 ID 조회 또는 상태 변경 실패

### 13.2 프론트엔드 테스트

가능하면 다음을 검증한다.

- 지갑 미연결 상태 표시
- Sepolia가 아닌 네트워크에서 경고 표시
- 계약 생성 폼 검증
- 계약 생성 전 플랫폼 수수료와 예상 순수령액 표시
- 테스트 토큰 mint 후 잔액 갱신
- 역할별 액션 버튼 표시 여부
- 마일스톤 승인 전후 플랫폼 수수료와 프리랜서 순수령액 표시
- 분쟁 해결 폼에서 프리랜서 총 지급 인정액, 수수료, 순수령액, 클라이언트 환불액 표시
- 트랜잭션 성공 후 상태 갱신
- 트랜잭션 실패 메시지 표시
- 사전 대화의 게시자와 문의한 프리랜서만 채팅 조회와 메시지 전송 가능
- 제3자는 사전 채팅 접근 불가

### 13.3 수동 검증

Sepolia에서 다음 플로우를 검증한다.

- 정상 지급 플로우: 생성 -> 입금 -> 마일스톤 제출 -> 마일스톤 승인
- 분쟁 해결 플로우: 생성 -> 입금 -> 마일스톤 제출 -> 마일스톤 분쟁 -> 해결
- 입금 전 취소 플로우: 생성 -> 취소
- 수수료 플로우: 정상 승인 수수료 정산, 부분 지급 수수료 정산, 전액 환불 수수료 0, 입금 전 취소 수수료 0
- 사전 채팅 플로우: 계약 게시글 상세 -> 프리랜서가 게시자에게 메시지 전송 -> 게시자 조회 및 답장 -> 제3자 접근 실패

각 플로우는 트랜잭션 해시와 컨트랙트 이벤트로 확인한다.

## 14. 수용 기준

MVP는 다음 기준을 모두 만족해야 한다.

- `forge test`가 통과한다.
- `MockUSDC`와 `FreelanceEscrow`가 Sepolia에 배포된다.
- 프론트엔드가 배포된 컨트랙트 주소를 사용한다.
- 사용자가 개발용 `MockUSDC`를 mint할 수 있다.
- 지갑 연결 후 계약 생성이 가능하다.
- 클라이언트가 테스트 토큰을 approve하고 입금할 수 있다.
- 프리랜서가 마일스톤 작업 제출을 할 수 있다.
- 클라이언트가 마일스톤 승인 후 프리랜서에게 플랫폼 수수료 차감 후 순수령액을 지급할 수 있다.
- 마일스톤별 분쟁 제기와 중재자 해결이 가능하다.
- 정상 승인 시 플랫폼 수수료가 수수료 수령 주소로 정산되고 프리랜서는 순수령액을 받는다.
- 분쟁 해결 시 프리랜서 총 지급 인정액에만 플랫폼 수수료가 적용된다.
- 입금 전 취소와 전액 환불에서는 플랫폼 수수료가 발생하지 않는다.
- 계약 진행 전 게시자와 관심 있는 프리랜서가 1대1 문의 채팅을 사용할 수 있다.
- 해당 사전 대화와 무관한 제3자는 채팅을 조회하거나 전송할 수 없다.
- 잘못된 권한과 상태에서 실행한 트랜잭션은 실패한다.
- 배포 주소와 실행 방법이 문서화되어 있다.

## 15. 추적 매트릭스

| PRD 요구 | SRS 요구 | 검증 방법 |
| --- | --- | --- |
| 테스트 토큰 확보 | `MockUSDC.mint` | 프론트엔드 수동 검증 |
| 계약금 예치 | `fundAgreement` | Foundry 테스트, Sepolia 수동 검증 |
| 마일스톤 작업 제출 | `submitMilestone` | Foundry 테스트, 프론트엔드 수동 검증 |
| 승인 지급 | `approveMilestone` | 잔액 변화 테스트, 이벤트 확인 |
| 플랫폼 수수료 | `feeBps`, `feeRecipient`, `PlatformFeeCollected` | 정상 승인, 부분 지급, 전액 환불, 취소 테스트 |
| 분쟁 제기 | `raiseMilestoneDispute` | 권한 및 상태 테스트 |
| 분쟁 해결 | `resolveMilestoneDispute` | 지급/환불 금액 테스트 |
| 입금 전 취소 | `cancelAgreement` | 상태 전이 테스트 |
| 거래 기록 추적 | 이벤트 요구사항 | Etherscan 이벤트 확인 |
| 사용자 UI | 프론트엔드 요구사항 | 브라우저 수동 검증 |
| 사전 1대1 채팅 | 계약 게시글 기반 채팅 API와 접근 제어 | 브라우저 수동 검증, API 권한 테스트 |
