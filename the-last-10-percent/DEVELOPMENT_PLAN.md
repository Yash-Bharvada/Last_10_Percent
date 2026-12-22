# Same-day execution plan
Four bounded Codex tasks, one repository. Start with the strongest available model at medium effort; use high only for blocking architecture/debugging. Actual Plus quota is unknown; prompt count is not a usage guarantee. Suggested effort allocation 35% world, 30% gameplay, 15% polish, 20% reserve. Use ordinary ChatGPT for copy and demo planning.
## Timeboxes (relative to start)
1. World 60 min: Vite/TS/Three.js, compact district, movement, collisions, interaction anchors, build.
2. Gameplay 60 min: state, phone, route, NPCs, costs, endings, restart. Must be fully playable before polish.
3. Graphics 60 min: licensed assets, hero street, materials, lighting, audio, presets. If time/usage low, do only textures and lighting.
4. Release 30 min: test, fix blockers, build, README, credits, deployment instructions.
5. Submission 45 min: owner deploys, verifies public link, records demo, submits. Total 4h15m estimate; reserve remaining time before 18:00 IST. If late, compress graphics phase first. Stop feature work at least 45 min before deadline.
## Owner workflow
Create a new public GitHub repository after 11:45 IST Dec 22, 2026. Extract starter files into repository root. Open in Codex. Run prompts sequentially, review status and play each phase. Keep git checkpoints. If Codex limit approaches, skip phase 3 extras and prioritize release. Do not spend remaining quota on README prose or speculative refactors.
## Release gate
npm install / npm ci, npm run build, npm run preview; test fresh load, controls, online/offline routes, zero cash, timeout, pause, restart, missing assets and low preset. Use browser tests if available; otherwise owner manually verifies. No broken console errors or missing local assets. Deploy static dist to Cloudflare Pages (build npm run build, output dist); owner authorizes connection/publish. Test public URL in private browser. GitHub repo public and timestamp compliant. Include licenses and actual limitations.
## Demo (75–85 seconds)
0–10s real problem and starting resources; 10–25s cinematic street and map usage; 25–40s blocked route and shopkeeper; 40–60s phone dies, offline landmark navigation; 60–75s reach home and result; final seconds show title/link. Capture actual gameplay, not concept renders.
## Devpost (two sentences; confirm personal relevance)
THE LAST 10% recreates the everyday problem of relying on a smartphone for navigation by placing players in an unfamiliar city at night with only 10% battery and limited cash. Players manage their remaining power, ask for directions and navigate using physical landmarks to reach home even when their phone dies.
## Submission checklist
Playable browser URL; public GitHub repository created after 11:45 AM IST today; 60–90 second demo (aim ~85–90 seconds to align with PDF); two sentences; submit by 6 PM IST. No claim of measured performance or AAA quality unless verified.
