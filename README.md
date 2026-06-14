# Rand Gallery Withdraw

Reclaim NFTs locked in your [Rand Gallery](https://www.randgallery.com) listings.

## What it does

Each Rand Gallery listing is its own on-chain sale contract that escrows your NFT. This dApp scans the
applications **you created**, detects the ones that are standard Rand listings (they reference the Rand
marketplace app `829144306` in their global state), and lets you withdraw each one.

Withdrawing **deletes** the listing contract: the escrowed NFT is returned to you and the listing's escrow
ALGO is refunded. A standard listing's delete handler requires the seller to already be opted into the NFT
**and** requires the delete to be a solo transaction (`GroupSize == 1`), so these can't be bundled. If you're
not opted into the NFT, withdrawal takes two signatures: a separate opt-in first, then the solo delete.

**Not all Rand listings are supported.** Only standard per-listing sale contracts you created are detected —
auctions, other contract versions, and listings created through other tooling may not appear.

## Wallets

Pera, Defly, Lute, Exodus

## Dev

```sh
pnpm install
pnpm dev
```

## Deploy

```sh
pnpm deploy
```

Deploys to Cloudflare Pages via Wrangler. First run will prompt you to create/link the Pages project.
