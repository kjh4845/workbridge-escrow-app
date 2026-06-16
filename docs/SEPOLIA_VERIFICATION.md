# WorkBridge Sepolia Verification Checklist

This checklist verifies the deployed WorkBridge MVP with MetaMask on Sepolia.

## Required Wallets

The role wallets below are not hardcoded in the application. They are selected by whichever MetaMask accounts are connected and entered during testing.

Use four separate Sepolia accounts for the cleanest verification:

| Role | Purpose | Needs Sepolia ETH | Needs MockUSDC |
| --- | --- | --- | --- |
| Admin / fee recipient | Receives platform fees via `FEE_RECIPIENT` | Optional, unless also deployer | No |
| Client / company | Posts contract, creates Agreement, approves token, funds escrow, approves work | Yes | Yes |
| Freelancer | Starts 1:1 inquiry, submits milestone, receives payout | Yes | No |
| Arbiter | Resolves disputed milestones | Yes | No |

`FEE_RECIPIENT` can be the deployer/admin wallet. It must not be shown as a normal user-facing wallet control.

## Local Environment

Create `contract/contracts/.env`:

```bash
SEPOLIA_RPC_URL=https://...
PRIVATE_KEY=0x...
FEE_RECIPIENT=0x...
FEE_BPS=250
```

Rules:

- Do not paste `PRIVATE_KEY` in chat.
- `PRIVATE_KEY` should belong to the deployer wallet with Sepolia ETH.
- `FEE_RECIPIENT` should be the WorkBridge admin/service wallet.
- `FEE_BPS=250` means 2.5%.

After deploy, create `contract/frontend/.env`:

```bash
VITE_CHAIN_ID=11155111
VITE_MOCK_USDC_ADDRESS=0x...
VITE_ESCROW_ADDRESS=0x...
VITE_EXPLORER_BASE_URL=https://sepolia.etherscan.io
```

## Deploy

```bash
cd /Users/kjh/blockchain/contract/contracts
source .env
forge script script/DeploySepolia.s.sol:DeploySepolia \
  --rpc-url "$SEPOLIA_RPC_URL" \
  --broadcast
```

Record:

- MockUSDC address
- FreelanceEscrow address
- Fee recipient address
- Fee bps
- Deployer wallet
- Deployment tx hashes

Current deployment:

The contract addresses are the active Sepolia deployment. The role addresses are only the accounts used in our manual verification run. A grader can replace them with their own MetaMask accounts.

| Item | Value |
| --- | --- |
| Network | Ethereum Sepolia |
| Chain ID | `11155111` |
| MockUSDC | `0x156bc6e6260b2ba21EfA135163A11FC788FE28F1` |
| FreelanceEscrow | `0xd3F0816158c22eCe623ce706D118612f414200f5` |
| Fee recipient | `0x9E932C17ad01fd740ED61e653721831c4CEDb719` |
| Fee bps | `250` |
| Escrow deployment tx | `0x5616f6c7be057b027c665746fdd6dadc97d207db6047e0d98cf1bd943d0eb3a5` |
| Client / company used in verification | `0x6B00148187058bbca269468643C5B2264F414285` |
| Freelancer used in verification | `0x5C3871De9146E54a751388196B74172cd1853055` |
| Arbiter used in verification | `0x072272FFD57926F7b09f09bC3dB84a3F86581CbB` |

## Browser Verification Flow

### 1. Public contract browsing

- Disconnect MetaMask.
- Open `/contracts`.
- Confirm contract posts are visible without wallet login.
- Open one contract detail page.
- Confirm only inquiry/action buttons require wallet.

### 2. Client creates post

- Switch MetaMask to `Client / company`.
- Open `/post-contract`.
- Create a post with at least one milestone.
- Confirm mismatched milestone total blocks publish.
- Publish with exact milestone total.

### 3. Freelancer starts 1:1 inquiry

- Switch MetaMask to `Freelancer`.
- Open the contract detail page.
- Click `Message poster`.
- Send a pre-contract inquiry message.

### 4. Client creates Agreement

- Switch MetaMask to `Client / company`.
- Open `/me/posts`.
- Load my data.
- Choose the freelancer thread.
- Create Agreement with:
  - freelancer wallet = `Freelancer`
  - arbiter wallet = `Arbiter`
  - exact milestone total
- Confirm `AgreementCreated` transaction succeeds.
- Confirm app navigates to `/agreements/:agreementId`.

### 5. Client funds Agreement

- Open `/wallet`.
- Mint MockUSDC to the client wallet.
- Approve at least the Agreement amount.
- Open `/agreements/:agreementId`.
- Load Agreement.
- Fund Agreement.

### 6. Freelancer submits milestone

- Switch MetaMask to `Freelancer`.
- Open `/agreements/:agreementId`.
- Load Agreement.
- Upload or enter submission URI.
- Submit milestone.
- Confirm milestone status becomes `Submitted`.

### 7. Client approves milestone

- Switch MetaMask to `Client / company`.
- Open `/agreements/:agreementId`.
- Load Agreement.
- Approve submitted milestone.
- Confirm:
  - freelancer receives net payout
  - admin `FEE_RECIPIENT` receives platform fee
  - milestone becomes `Approved`

### 8. Dispute path

Use a second milestone or a new Agreement.

- Client or freelancer raises dispute on `Pending` or `Submitted` milestone.
- Switch MetaMask to `Arbiter`.
- Enter freelancer payout and client refund.
- Confirm the two amounts exactly equal the milestone amount.
- Resolve dispute.
- Confirm:
  - fee applies only to freelancer payout
  - client refund has no fee
  - full refund creates zero platform fee

## Pass Criteria

- Public browsing works without wallet login.
- Wallet-only actions reject unauthenticated users.
- Only client can create/fund/approve.
- Only freelancer can submit.
- Only arbiter can resolve disputes.
- Platform fee reaches `FEE_RECIPIENT`.
- User-facing screens do not expose admin fee-recipient controls.
- Korean/English system text remains language-specific.
