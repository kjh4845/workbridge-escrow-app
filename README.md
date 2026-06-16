# WorkBridge Escrow dApp

프리랜서 외주 계약을 위한 Sepolia 테스트넷 기반 마일스톤 에스크로 dApp입니다.

클라이언트가 계약금을 스마트컨트랙트에 예치하면, 프리랜서는 마일스톤 단위로 산출물을 제출하고 클라이언트 승인 또는 중재자 분쟁 해결 결과에 따라 대금 지급, 환불, 플랫폼 수수료 정산이 자동으로 처리됩니다. 실제 USDC 대신 데모용 `MockUSDC`를 사용해 테스트넷에서 반복 검증할 수 있도록 구성했습니다.

## 프로젝트 목적

프리랜서 거래에서는 선지급 후 미납품, 작업 완료 후 미지급, 분쟁 시 자금 귀속 불명확성 같은 문제가 자주 발생합니다. 이 프로젝트는 계약 생성, 예치, 제출, 승인, 분쟁, 환불 상태를 스마트컨트랙트 상태 머신으로 관리해 거래 과정을 온체인에서 검증 가능하게 만드는 것을 목표로 합니다.

포트폴리오 관점에서는 Solidity 상태 설계, ERC-20 결제 흐름, Foundry 테스트, Sepolia 배포, 지갑 기반 프론트엔드, Cloudflare 기반 오프체인 API를 하나의 서비스 흐름으로 연결한 프로젝트입니다.

## 핵심 기능

- 클라이언트가 프리랜서, 중재자, 총 금액, 마일스톤 정보를 입력해 계약 생성
- `MockUSDC` 승인 후 계약금을 에스크로 컨트랙트에 예치
- 프리랜서가 마일스톤별 산출물 URI 제출
- 클라이언트가 산출물 승인 시 프리랜서에게 자동 지급
- 지급 인정 금액 기준 플랫폼 수수료 자동 정산
- 클라이언트 또는 프리랜서가 마일스톤 분쟁 제기
- 지정된 중재자가 지급액과 환불액을 나누어 분쟁 해결
- 마일스톤 기한 초과 시 클라이언트 환불 처리
- 계약 게시글, 사전 1:1 문의, 프로필, 증거 파일 메타데이터를 Cloudflare D1/R2로 관리
- 한국어/영어 UI, Sepolia 지갑 연결, 트랜잭션 상태 피드백 제공

## 기술 스택

### Smart Contract

- `Solidity 0.8.24`
- `Foundry`
- `OpenZeppelin Contracts`
- `SafeERC20`
- `Ownable`
- `ReentrancyGuard`
- Ethereum Sepolia 테스트넷

### Frontend

- `React 19`
- `TypeScript`
- `Vite`
- `viem`
- 반응형 CSS
- 지갑 연결 및 Sepolia 네트워크 확인

### Backend / Off-chain

- `Cloudflare Pages Functions`
- `Cloudflare D1`
- `Cloudflare R2`
- SQL migrations
- 지갑 서명 기반 세션 검증

### 검증 도구

- `forge test`
- `npm audit`
- `npm run build`
- secret pattern scan

## 저장소 구조

```text
contracts/
  src/
    MockUSDC.sol              # 데모용 ERC-20 토큰
    FreelanceEscrow.sol       # 마일스톤 에스크로 핵심 컨트랙트
  test/
    MockUSDC.t.sol
    FreelanceEscrow.t.sol     # 지급, 환불, 분쟁, 권한, 수수료 테스트
  script/
    DeploySepolia.s.sol       # Sepolia 배포 스크립트
  deployments/
    sepolia.json              # 공개 배포 주소 기록

frontend/
  src/
    app/                      # React 화면, 지갑, 계약, 채팅, 마이페이지 로직
    shared/                   # 공통 타입과 카테고리 정의
  functions/
    api/                      # Cloudflare Pages Functions API
    _shared/                  # 인증, DB, 파일, HTTP 공통 유틸
  migrations/                 # D1 테이블 스키마

docs/
  PRD.md
  SRS.md
  IMPLEMENTATION_PLAN.md
  SEPOLIA_VERIFICATION.md
```

## 온체인 계약 흐름

1. 클라이언트가 프리랜서 지갑, 중재자 지갑, 총 금액, 마감일, 요구사항 URI, 마일스톤 배열을 입력합니다.
2. `FreelanceEscrow.createAgreement`가 계약과 마일스톤 정보를 저장합니다.
3. 클라이언트가 `MockUSDC.approve`로 에스크로 컨트랙트에 토큰 사용 권한을 줍니다.
4. `fundAgreement`가 전체 계약금을 컨트랙트로 이동시키고 계약 상태를 `Funded`로 바꿉니다.
5. 프리랜서가 `submitMilestone`으로 산출물 URI를 제출합니다.
6. 클라이언트가 `approveMilestone`을 호출하면 플랫폼 수수료를 제외한 순지급액이 프리랜서에게 전송됩니다.
7. 분쟁이 생기면 클라이언트 또는 프리랜서가 `raiseDispute`를 호출합니다.
8. 중재자는 `resolveDispute`에서 프리랜서 지급 인정액과 클라이언트 환불액을 입력합니다.
9. 모든 마일스톤이 승인, 환불, 해결되면 계약 상태가 `Completed`가 됩니다.

## 프론트엔드 사용 흐름

1. 사용자가 Sepolia 지갑을 연결합니다.
2. 계약 게시글 목록에서 프로젝트를 탐색합니다.
3. 프리랜서는 게시자에게 1:1 사전 문의를 보낼 수 있습니다.
4. 게시자는 합의된 프리랜서와 마일스톤 조건으로 온체인 Agreement를 생성합니다.
5. 클라이언트는 지갑에서 `MockUSDC` 승인 후 에스크로를 펀딩합니다.
6. 프리랜서는 마일스톤별 산출물 URI를 제출합니다.
7. 클라이언트는 승인, 수정 요청, 분쟁 제기 중 하나를 선택합니다.
8. 중재자는 분쟁 목록에서 증거 URI를 확인하고 지급/환불 비율을 확정합니다.

## 로컬 실행

### 1. 사전 준비

- Node.js
- npm
- Foundry
- Sepolia RPC URL
- 테스트용 지갑 private key

### 2. 컨트랙트 테스트

```bash
cd contracts
forge test
```

### 3. 프론트엔드 설치 및 빌드

```bash
cd frontend
npm install
npm run build
```

### 4. 프론트엔드 개발 서버

```bash
cd frontend
cp .env.example .env
npm run dev
```

기본 개발 서버는 `http://127.0.0.1:5173`에서 실행됩니다.

## 환경 변수

실제 실행 시 예시 파일을 복사해 로컬 `.env`를 만듭니다.

```bash
cp contracts/.env.example contracts/.env
cp frontend/.env.example frontend/.env
```

`contracts/.env` 예시:

```bash
SEPOLIA_RPC_URL=https://sepolia.example-rpc.invalid
PRIVATE_KEY=0xreplace_with_deployer_private_key
ETHERSCAN_API_KEY=replace_with_etherscan_api_key
FEE_RECIPIENT=0x0000000000000000000000000000000000000000
FEE_BPS=250
```

`frontend/.env` 예시:

```bash
VITE_CHAIN_ID=11155111
VITE_MOCK_USDC_ADDRESS=0xb55D15851f0a4DFA3C0639bb9d2b7fDf2a989197
VITE_ESCROW_ADDRESS=0x1b46719836731029C92e6edAD070800B94A82a97
VITE_EXPLORER_BASE_URL=https://sepolia.etherscan.io
```

`.env`, private key, RPC secret, Cloudflare 계정 리소스 ID는 커밋하지 않습니다.

## Sepolia 배포

현재 공개 배포 주소는 `contracts/deployments/sepolia.json`에 기록되어 있습니다.

```text
Network:          Sepolia
MockUSDC:         0xb55D15851f0a4DFA3C0639bb9d2b7fDf2a989197
FreelanceEscrow: 0x1b46719836731029C92e6edAD070800B94A82a97
Fee:              2.5%
```

재배포 명령:

```bash
cd contracts
source .env
forge script script/DeploySepolia.s.sol:DeploySepolia \
  --rpc-url "$SEPOLIA_RPC_URL" \
  --broadcast \
  --verify
```

배포 후 새 컨트랙트 주소를 `contracts/deployments/sepolia.json`과 `frontend/.env`의 `VITE_MOCK_USDC_ADDRESS`, `VITE_ESCROW_ADDRESS`에 반영합니다.

## Cloudflare 구성

프론트엔드는 Cloudflare Pages Functions를 통해 게시글, 채팅, 프로필, 파일 업로드 intent 같은 오프체인 데이터를 다룹니다.

구성 요소:

- `frontend/functions`: Pages Functions API
- `frontend/migrations`: D1 테이블 생성 스크립트
- `frontend/wrangler.toml`: Cloudflare 바인딩 예시
- `DB`: 계약 게시글, 마일스톤, 채팅, 프로필, 세션 저장
- `FILES`: 증거 파일 업로드용 R2 bucket

실제 Cloudflare 계정에서는 `wrangler.toml`의 D1 database id와 R2 bucket 이름을 본인 리소스로 교체해야 합니다.

## 테스트 결과

업로드 전 로컬 검증:

```text
forge test
29 tests passed, 0 failed

npm audit --audit-level=high
0 vulnerabilities

npm run build
Vite production build passed
```

## 보안 설계 포인트

- ERC-20 전송은 `SafeERC20` 사용
- 지급/환불 함수는 `ReentrancyGuard` 적용
- 계약 생성 시점의 `feeRecipient`, `feeBps`를 Agreement별로 스냅샷 저장
- 클라이언트, 프리랜서, 중재자 권한을 함수별로 분리
- 중재자는 계약 생성 시 지정된 주소만 가능
- 환불액에는 플랫폼 수수료를 부과하지 않음
- `.env`, private key, Cloudflare local state는 `.gitignore`로 제외

## 한계와 주의사항

- 이 프로젝트는 테스트넷 데모 및 포트폴리오 목적입니다.
- 실제 메인넷 자금 보관용으로 사용하려면 별도 보안 감사가 필요합니다.
- `MockUSDC`는 테스트용 토큰이며 실제 USDC가 아닙니다.
- 오프체인 채팅/파일 데이터는 온체인 상태를 직접 변경하지 않고, 분쟁 시 증거 URI로 참조하는 구조입니다.

## 문서

- `docs/PRD.md`: 제품 요구사항
- `docs/SRS.md`: 시스템 요구사항
- `docs/IMPLEMENTATION_PLAN.md`: 구현 계획
- `docs/SEPOLIA_VERIFICATION.md`: Sepolia 검증 기록
