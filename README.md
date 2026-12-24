# Nine Men's Morris (九子直棋)

Play online: https://peterkuo.github.io/nine-mens-morris/

More apps by TaiOne: https://peterkuo.github.io/webApps/

A calm, minimal, 100% static offline **Nine Men's Morris** web app (MIT License) with a 6-level 24-bit Bitboard AI engine, move evaluation, classic study library, endgame setup, notation save/load, and zero-server WebRTC P2P online rooms.

## Features

- **Classic & Variant Rules**: 24 intersections, 9 stones per side, 3 phases (Placement → Movement → 3-stone Flying), Mill capture with non-mill protection (and all-in-mill break exception), threefold repetition & 50-ply / 100-ply no-capture draw rules. Both **3-stone flying** and **50/100-ply draw limit** are toggleable in `☰ Modes` and synced across board codes, notation exports, share links, and P2P rooms.
- **6-Level 24-bit Bitboard AI**: Iterative-deepening PVS + Zobrist Transposition Table. Lv.1–2 for beginners; Lv.3–6 zero 1-move mill/block blunders; Lv.4–6 100% deterministic.
- **Move Evaluation (`◎ Evaluate`)**: Shows top moves and expected win rate (adjusted by opponent level in single-player mode, objective strongest in 2-player/study/setup).
- **Classic Study Library & Endgame Setup**: Curated openings, Windmill tactics, blockades, and flying endgames with auto-play, guess-move mode, takeover, and custom board setup with QR Code sharing.
- **Online P2P & Same-Device 2-Player**: 4-digit room codes + QR Code join (`?room=XXXX`), up to 8 read-only spectators, optional AI assist with mutual consent.
- **18 Languages & Offline Ready**: Works completely offline as a PWA (Add to Home Screen on iOS/Android) or as a single portable `offline.html` file (`Ctrl+S` / `⌘S`).

## Privacy

- All game state, settings, and AI calculations stay locally in your browser (`localStorage`).
- When opened online on the official GitHub Pages URL, a single privacy-friendly anonymous page view is sent to GoatCounter (`taione.goatcounter.com`) with no personal data, cookies, or URL parameters. Offline and local previews send nothing.
- P2P online matches use PeerJS WebRTC signaling only when you explicitly create or join a room.

## Development & Verification

```powershell
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/audit-differential.mjs tests/audit-invariants.mjs tests/audit-tactics.mjs tests/audit-p2p.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs
```

## License

MIT License — © 2026 TaiOne.
