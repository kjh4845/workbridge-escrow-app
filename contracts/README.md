# WorkBridge Contracts

Foundry project for the WorkBridge milestone escrow MVP.

## Contracts

- `MockUSDC`: Sepolia demo ERC-20 token with USDC-like `6` decimals and public `mint`.
- `FreelanceEscrow`: milestone escrow contract for client, freelancer, arbiter, platform fee, payout, refund, and dispute resolution.

## Commands

```bash
forge fmt
forge test
```

## Sepolia Deployment

Copy `.env.example` to `.env`, fill values, then run:

```bash
source .env
forge script script/DeploySepolia.s.sol:DeploySepolia \
  --rpc-url "$SEPOLIA_RPC_URL" \
  --broadcast \
  --verify
```

`FEE_RECIPIENT` is the WorkBridge administrator/service wallet that receives platform fees. The deploy script passes it into `FreelanceEscrow`, and each Agreement snapshots that address as `feeRecipient` at creation time. Use an address controlled by the service, not an arbiter or user wallet.

After deployment, copy the printed `MockUSDC` and `FreelanceEscrow` addresses into `contract/frontend/.env` as `VITE_MOCK_USDC_ADDRESS` and `VITE_ESCROW_ADDRESS`.

The MVP defaults to `MockUSDC` for repeatable demos. The escrow contract accepts any ERC-20 address in the constructor, so official Sepolia USDC can be used later by deploying `FreelanceEscrow` with that token address instead of `MockUSDC`.
