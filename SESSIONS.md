> Source of truth: github.com/bcibula/fane — any mounted or copied
> version is a stale snapshot. Fetch fresh per BOOTSTRAP.md.

# Sessions

## 2026-12-31

Covers work from December 28 to 31.

### What changed
- IBKR replaced the paper account. The old account (DUQ828227) is now historical; the new one is named only in `.env`, because this repository is public. Both paper logins share the live login's credentials, so paper mode is checked before every Gateway start.
- Fane now works only with the one account named in `FANE_IBKR_ACCOUNT`. Any mismatch fires the kill token. Orders, trades and portfolio snapshots record their account, and historical orders and trades are protected from changes. This closes the August item on hardening multi-account behavior. Commits: 2bbf646 and 1d00a7f.
- The production database was backed up and migrated. All 31 orders and 31 trades are preserved, and the integrity check passes.
- Orders are blocked twice: `FANE_TRADING_ENABLED=false` in Fane and Read-Only API on in Gateway. SELL is blocked in code whatever the setting.
- Supervised logins with Gateway 10.45 did not complete; an unsupported-version notice blocked startup. Gateway was upgraded to 10.50.1l and IBC to 3.24.2. The old versions are still on the VPS.
- Gateway now runs as a permanent service with at most one login per start. It does not start at boot or restart after a failure, and IBC's own endless re-login loop is removed. Commit: 698b30e, published to main.
- Brad started the service on December 30. It logged in on the first attempt, and Fane matched the new account.
- The first daily restart, on December 31 at 08:00 UTC, reused the saved session without a new login. Gateway was back in 15 seconds and Fane reconnected by itself.
- The new paper account is in CAD and holds no positions. The old account's holdings did not move to it.
- Scheduled briefings on December 28, 29, 30 and 31 were saved and logged as emailed.
- The Gateway watchdog was disabled, because its restarts could cause repeated logins.
- All 206 tests pass.
- CLAUDE.md now describes the current Gateway setup and gives the briefing time in Eastern time.

### Open
- Verify the first weekly session expiry (Sunday, January 3, 2027). IBKR ends the reusable session early that morning, so a start by hand is probably needed. Check Gateway's state first: a plain `start` does nothing if the service is still running but logged out. It is unknown whether a leftover saved-session file affects a manual start.
- Decide when to turn trading on for the new paper account. It needs both `FANE_TRADING_ENABLED=true` and Read-Only API off in IBC, and a separate approval.
- Fix briefing accuracy: the December 30 briefing wrongly called that day the last trading day of the year, and some briefings confuse percent with percentage points or make unsupported claims.
- Write an operational recovery runbook: what to check, and what is safe to do, when Gateway, Fane, the briefing or the VPS fails. `infra/CONTROLLED_LOGIN.md` covers only Gateway logins.
- Complete the deferred items from the December security review. Details are kept out of this public repository.
- Update the IB Gateway section of PRINCIPLES.md, which still names Gateway 10.45, IBC 3.23.0 and Read-Only API off. Needs Brad's approval.
- Decide how long to keep the old Gateway and IBC versions and the temporary login screenshots and test database.
- Perform the next site-wide website-usability pass with special attention to real iPhone/Safari use. Review navigation, cards, tables, typography, tap targets, horizontal overflow, annotation interactions, Positions/Signals/Trades density, and places where mobile should simplify rather than merely shrink. The previously unresolved briefing-page left-margin/alignment issue may be evaluated in this broader usability context.
- Revisit the Trades page purpose and information hierarchy. Brad wants the Orders and Trade Records tables to align more effectively and wants the page redesigned around the questions a human actually asks rather than around database tables.
- Before the first deliberate position-closing SELL, review and implement the trade-close lifecycle. No verified path currently populates exit date/price and realized P&L when a position closes. SELL is now blocked in code until this exists.
- Continue the Fane Learning Graph design when annotation/learning work resumes, including threaded follow-up discussion anchored to briefing passages and optional Obsidian projection/integration.
- Design a Manual Order path for Brad-originated paper trades without requiring an artificial signal while preserving thesis, counter-argument, conviction, flinch, and human approval.
- Brad intends a future paper purchase of 10 OpenText (OTEX) shares, now in the new paper account. Do not place it without the normal Brad-originated decision record and explicit approval. Do not invent the thesis, counter-argument, conviction, or flinch. Trading is currently disabled.
- Consider future inflation-adjusted/real-return performance views. Preserve broker Gain/Loss as accounting truth; potential hierarchy is nominal return → CAD return → Canadian real return.
- Deliberately review the pre-existing broad sudo grant `NOPASSWD: /usr/bin/tee /etc/systemd/system/*`. The new restart-only `fane.service` permission is working and should remain narrowly scoped; do not broaden it opportunistically.
- Investigate recurring canonical SESSIONS.md retrieval truncation during bootstrap. Bounded-range/blob retrieval is a safe fallback, but repeated truncation remains session friction.
- Remove or reconcile the obsolete Then Update Git / `git add -A` block in PROMPTS.md without reopening the validated bootstrap design.
- Stage 3 signal-detection architecture remains deferred. Current sequencing is website usefulness first, then Phase 1 Year 1 learning, with Stage 3 still deferred until deliberately reopened.
- Redesign the external IBKR watchdog before enabling it again. It is port-liveness based, cannot tell a failed login from a crash, and calls `systemctl restart`, which would start a new login. It is disabled. Do not add automatic recovery without a separate design decision.
- IBKR read-only/trading-capability state detection remains separate from general API responsiveness and is parked for reconsideration before Stage 3.
- Dedicated monitoring for silent IBC authentication or forced-password-rotation failures still does not exist. It matters more now: Gateway deliberately stays down after a failed login, and nothing notifies Brad.
- Market snapshot dynamic price feed remains designed but not implemented.
- Morning question engine remains designed but not implemented.
- Verify `extractLearnSection()` topic extraction.
- Fix the briefing-page left-margin alignment bug; it remained visually unverified in the Claude Code environment because no browser-capable rendering tool was available.
- Migrate the remaining navigation and signal-card inline styles to CSS custom properties when convenient.
- Complete the deferred dark-mode aesthetic pass for colours and fonts.
- Evaluate a hash-chained audit trail at Stage 5.
- Conduct a dedicated PRINCIPLES.md catch-up review. Include later consideration of the session idea "influence should not masquerade as authority"; no principle addition is currently approved.
- Operationalize Principle 10 by mechanically surfacing principles, Year 1 topics, and reading recommendations in Fane.
- Annotations page build remains pending Stage 3 and schema verification.
- Fix annotation Markdown rendering in `renderAnnotationThread` and `appendThread`.
- Complete annotation cleanup: deletion, highlight spans, and short-text selection.
- Review the annotation API model for cost and quality alignment.
- Conduct a dedicated working-model review session.
- Continue OTEX, comparable-company, and FAANG watchlist work.
- Explore the possible quiet mid-briefing LLM interpretive aperture only as a future design question: low-salience but attributable model synthesis/dissent/humour, with no decision or trading authority and no automatic downstream action.
- Explore how LLM humour works mechanically as an OpenClaw Track 2 question.
- Explore the confidence-calibration and tracing-layer product concept.
- Verify in Brad's delivered inbox that the live briefing email contains the moved "View full briefing online" link; code/template and successful-send path are verified, but rendered inbox content has not been directly checked.
- Determine the status of migrating historical fane.db data from the old VM to the VPS; current evidence remains suggestive but not conclusive.
- Decide whether OpenClaw filesystem permissions should be applied now that they are confirmed absent.
- Investigate the OpenClaw `gateway.controlUi.allowInsecureAuth=true` warning read-only before deciding whether any configuration change is appropriate.

### Next
- On or after Sunday, January 3, 2027, check Gateway's state before starting anything, then do one start by hand if it is needed, following `infra/CONTROLLED_LOGIN.md`. After that, return to the site-wide website-usability/mobile pass, especially real iPhone/Safari use. Trading stays disabled and the watchdog stays off until each is approved separately. Stage 3 signal detection remains deferred.

## 2026-08-10

### What changed
- Completed the required short post-reboot VPS health check before new implementation work. Tailscale/SSH connectivity, fane.service, fane-briefing.timer, IB Gateway/API responsiveness, disk/memory, boot health, and repository state were verified healthy. No deeper tailscaled/kernel investigation was warranted because the earlier failure had not recurred.
- Verified the next legitimate scheduled Monday briefing. The run completed successfully; the generated title used the correct weekday-aware date; human-readable instrument names appeared as intended; the briefing was saved and emailed.
- Verified paper AAPL order 31 after the market opened. BUY 9 AAPL MKT filled at approximately $306.95 in paper account DUQ828227, resulting in the intended 10-share AAPL holding at an average cost of approximately $307.49. The previously open AAPL-order verification item is closed.
- Designed, implemented, live-verified, committed, and pushed Fane Home v1. Canonical commit: 5cb869443b079a92dd7c6f45a051fc36d785cc2f (`feat: add read-only Home dashboard`).
- Home v1 makes `/` the Home dashboard and preserves the prior latest-briefing experience at `/briefing`, with historical briefings remaining at `/briefing/:date`.
- Home v1 is intentionally small and answers the question "What needs my attention in Fane right now?" through three sections only: Attention, Morning Briefing, and Portfolio. Recent Activity, Recent System Event, Learning, charts, watchlists, news, and other dashboard expansion were explicitly excluded from v1.
- Home Attention currently evaluates only two approved predicates: pending signals and expected weekday scheduled-briefing completion after 10:00 AM Eastern. Scheduled-briefing completion is proven through the exact `daily_brief / success` agent_log outcome rather than merely through stored market data.
- Home now represents four Attention epistemic states explicitly: verified empty, known items, undetermined, and partial knowledge. A failed applicable check cannot silently become "nothing needs your attention," and known Attention items survive when another check fails.
- A successfully evaluated empty Attention state is explicitly timestamped in Eastern time, for example: "Checked at Aug 10, 2026 at 10:49 PM ET. Nothing needs your attention."
- Home Portfolio reads the latest paired persisted account/position snapshot and labels it with its stored timestamp rather than implying live IBKR data. Home performs no IBKR portfolio request and no database writes.
- Repeated live verification confirmed Home is read-only and IBKR-silent: ten consecutive real GET `/` requests left account_snapshots, positions, signals, market_snapshots, and agent_log row counts unchanged.
- Morning Briefing on Home uses a plain-text excerpt from the first prose paragraph only, strips headings/rules/Markdown markers, truncates at a word boundary, and links to the full `/briefing` page without bringing annotation UI onto Home.
- Shared Eastern-time display handling was consolidated through `easternNow()` and `formatTimestamp()`. The live Positions page also uses the shared timestamp formatter.
- Home v1 finished with 67/67 automated tests passing. Live route checks confirmed `/`, `/briefing`, and `/briefing/2026-08-10` return 200 and an unavailable historical briefing returns 404.
- Corrected five accidental code/test references that attributed Home partial-Attention behavior to canonical Principle 11. Principle 11 concerns automatic recovery without notification; the Home behavior is now correctly described as part of the approved Attention contract. No behavior changed in that correction.
- Established and verified a narrowly scoped standing sudo permission allowing Claude Code, as brad, to run only `/usr/bin/systemctl restart fane.service` non-interactively. `sudo -n /usr/bin/systemctl restart fane.service` succeeded repeatedly during Home verification and did not restart IB Gateway, xvfb, or the briefing timer.
- The sudoers review also surfaced a pre-existing broader grant, `NOPASSWD: /usr/bin/tee /etc/systemd/system/*`. It was deliberately left unchanged because it was outside Home scope and deserves a separate review.
- Brad added site-wide mobile usability, especially iPhone/Safari, as the next website-usability concern. Home was not allowed to expand into a speculative responsive redesign during this session; real narrow-screen usability remains a separate pass.
- Brad added a future paper-trade intention to buy 10 shares of OpenText (OTEX), the company where he works. No order was placed during this session. The normal Fane decision record must precede any paper order; do not invent a thesis on Brad's behalf.
- A possible future briefing design direction emerged: a deliberately quiet, mid-briefing LLM interpretive aperture where the model may occasionally synthesize, dissent, use metaphor or humour, or make an observation worth noticing without receiving decision authority, trading authority, alert status, or privileged placement. This remains a design idea only; no implementation was approved.
- The session also surfaced a potentially principle-worthy idea — "influence should not masquerade as authority" — but no PRINCIPLES.md change was approved. Preserve it only for later consideration during the dedicated principles review.

### Open
- Perform the next site-wide website-usability pass with special attention to real iPhone/Safari use. Review navigation, cards, tables, typography, tap targets, horizontal overflow, annotation interactions, Positions/Signals/Trades density, and places where mobile should simplify rather than merely shrink. The previously unresolved briefing-page left-margin/alignment issue may be evaluated in this broader usability context.
- Revisit the Trades page purpose and information hierarchy. Brad wants the Orders and Trade Records tables to align more effectively and wants the page redesigned around the questions a human actually asks rather than around database tables.
- Before the first deliberate position-closing SELL, review and implement the trade-close lifecycle. Current fill handling creates an entry-side trade record; no verified path currently populates exit date/price and realized P&L when a position closes.
- Continue the Fane Learning Graph design when annotation/learning work resumes, including threaded follow-up discussion anchored to briefing passages and optional Obsidian projection/integration.
- Design a Manual Order path for Brad-originated paper trades without requiring an artificial signal while preserving thesis, counter-argument, conviction, flinch, and human approval.
- Brad intends a future paper purchase of 10 OpenText (OTEX) shares. Do not place it without the normal Brad-originated decision record and explicit approval. Do not invent the thesis, counter-argument, conviction, or flinch.
- Consider future inflation-adjusted/real-return performance views. Preserve broker Gain/Loss as accounting truth; potential hierarchy is nominal return → CAD return → Canadian real return.
- Harden multi-account IBKR behavior in the future: current managed-account selection can choose the first account if multiple are present; fail closed or require explicit selection before multi-account use matters.
- Deliberately review the pre-existing broad sudo grant `NOPASSWD: /usr/bin/tee /etc/systemd/system/*`. The new restart-only `fane.service` permission is working and should remain narrowly scoped; do not broaden it opportunistically.
- Investigate recurring canonical SESSIONS.md retrieval truncation during bootstrap. Bounded-range/blob retrieval is a safe fallback, but repeated truncation remains session friction.
- Remove or reconcile the obsolete Then Update Git / `git add -A` block in PROMPTS.md without reopening the validated bootstrap design.
- Stage 3 signal-detection architecture remains deferred. Current sequencing is website usefulness first, then Phase 1 Year 1 learning, with Stage 3 still deferred until deliberately reopened.
- External IBKR watchdog remains port-liveness based. Fane detects API unresponsiveness internally, but that signal is not integrated with watchdog recovery or Telegram notification. Do not add automatic recovery without a separate design decision.
- IBKR read-only/trading-capability state detection remains separate from general API responsiveness and is parked for reconsideration before Stage 3.
- Dedicated monitoring for silent IBC authentication or forced-password-rotation failures still does not exist.
- Market snapshot dynamic price feed remains designed but not implemented.
- Morning question engine remains designed but not implemented.
- Verify `extractLearnSection()` topic extraction.
- Fix the briefing-page left-margin alignment bug; it remained visually unverified in the Claude Code environment because no browser-capable rendering tool was available.
- Migrate the remaining navigation and signal-card inline styles to CSS custom properties when convenient.
- Complete the deferred dark-mode aesthetic pass for colours and fonts.
- Evaluate a hash-chained audit trail at Stage 5.
- Conduct a dedicated PRINCIPLES.md catch-up review. Include later consideration of the session idea "influence should not masquerade as authority"; no principle addition is currently approved.
- Operationalize Principle 10 by mechanically surfacing principles, Year 1 topics, and reading recommendations in Fane.
- Annotations page build remains pending Stage 3 and schema verification.
- Fix annotation Markdown rendering in `renderAnnotationThread` and `appendThread`.
- Complete annotation cleanup: deletion, highlight spans, and short-text selection.
- Review the annotation API model for cost and quality alignment.
- Conduct a dedicated working-model review session.
- Continue OTEX, comparable-company, and FAANG watchlist work.
- Explore the possible quiet mid-briefing LLM interpretive aperture only as a future design question: low-salience but attributable model synthesis/dissent/humour, with no decision or trading authority and no automatic downstream action.
- Explore how LLM humour works mechanically as an OpenClaw Track 2 question.
- Explore the confidence-calibration and tracing-layer product concept.
- Verify in Brad's delivered inbox that the live briefing email contains the moved "View full briefing online" link; code/template and successful-send path are verified, but rendered inbox content has not been directly checked.
- Determine the status of migrating historical fane.db data from the old VM to the VPS; current evidence remains suggestive but not conclusive.
- Decide whether OpenClaw filesystem permissions should be applied now that they are confirmed absent.
- Investigate the OpenClaw `gateway.controlUi.allowInsecureAuth=true` warning read-only before deciding whether any configuration change is appropriate.

### Next
- Start the next Fane session with the site-wide website-usability/mobile pass, especially real iPhone/Safari use. Define the problems from actual use before implementing responsive changes. Keep Home v1 small and complete rather than reopening its semantics. After the website reaches a genuinely useful baseline, return to Phase 1 Year 1 market learning. Stage 3 signal detection remains deferred.

## 2026-08-08

### What changed
- Brad explicitly overrode the prior sequencing for this session: make the Fane website genuinely useful first, then return to Phase 1 Year 1 market learning. Stage 3 signal detection remains deferred.
- Completed the Positions page as a useful portfolio-learning view. Fane now uses a live IBKR portfolio snapshot with current price, market value, unrealized gain/loss, return percentage, human-readable instrument names, learner-facing security types, and aligned summary cards. Implementation commits: bfccd0f, 21948f9, 2425690, 6daf1ec.
- Completed the Signals Stage 2.5 usability pass. Added human-readable instrument names from the cache-only shared metadata mechanism, readable dates, improved decision-note presentation, pending-card dismissal behavior, and corrected HTML escaping for quoted note text. Implementation commits: 9fa12ba and cb3f9c3.
- Completed the current Trades presentation/usability pass. Orders and trade records now use human-readable instrument names, plain-language order types, readable dates, and semantically correct "Trade records" wording rather than incorrectly implying every row is a closed trade. Implementation commits: a31810e5, b87d7ea, and 6645336. Brad explicitly does not consider the Trades page conceptually finished.
- Brad initiated a paper AAPL purchase intended to bring the holding from 1 share to 10 shares. Decision record: thesis "I want all stocks to be the same 10 shares"; counter-argument documented that equal share counts do not mean equal exposure; conviction low; flinch none. Signal 31 produced order 31 for BUY 9 AAPL MKT in paper account DUQ828227. The order was queued for the Monday market open and had not filled by session close.
- Added shared IBKR-backed instrument metadata to future briefing generation so first meaningful mentions can use "Name (TICKER)" with safe ticker-only fallback. Historical briefings were not rewritten. Commit 82d3de9.
- Made the global Fane navigation persistent while scrolling, made the Fane brand clickable, and added an easy Repo ↗ link to the canonical GitHub repository while preserving IBKR status and Kill behavior. Commit 2c89062.
- Slightly enlarged the Fane brand to 16px after visual review. Commit 2e726ad.
- Added weekday-aware market-date presentation. The current UI now shows dates such as "Briefing for Friday, August 7, 2026"; future generated briefing titles are supplied a code-computed weekday/date rather than relying on the LLM to calculate it. Historical stored briefing text remains unchanged. Commit 1bec291.
- Established the direction for a Fane Home dashboard. Its primary question should be "What needs my attention in Fane right now?" and it should aggregate and direct rather than duplicate detailed pages. Candidate areas are latest briefing, portfolio, pending decisions, recent order/trade state, and learning continuity.
- Expanded the annotation/open-thread concept into a longer-term Fane Learning Graph direction. Raw provenance remains immutable; derived concepts, relationships, summaries, unresolved questions, and evidence of learning remain rebuildable. The conceptual progression is Annotation → Thread → Concept → Connections → Learning history. Obsidian may later be an optional projection/visualization layer, but Fane remains the source of truth.
- A live VPS connectivity incident interrupted the briefing-weekday Claude Code task. The VPS itself remained healthy, but tailscaled progressively became nonresponsive, local `tailscale status` hung, a normal tailscaled restart timed out, and the replacement process entered uninterruptible D-state. Because Claude Code was unreachable on the affected VPS, Brad explicitly approved a one-time read-only/manual recovery exception through the Hetzner console. A controlled VPS reboot restored Tailscale and SSH connectivity. The interrupted uncommitted briefing work survived the reboot intact and Claude Code subsequently completed and committed it.
- The one-time manual VPS recovery exception ended when normal connectivity returned; the normal ChatGPT-thinking / Claude-Code-execution responsibility split remains in force.

### Open
- Perform a short read-only post-reboot VPS health check before new implementation work: verify Tailscale responsiveness, SSH, fane.service, fane-briefing.timer, IB Gateway/IBC, disk/memory, obvious boot failures, and repository cleanliness. Do not pursue a deeper tailscaled/kernel root-cause investigation unless the failure recurs.
- Verify the next legitimate Monday briefing after 9am ET: confirm human-readable instrument names appear as intended, the weekday-aware generated title is correct, and the scheduled briefing completed normally. A reminder is scheduled for Monday morning.
- Verify paper AAPL order 31 after the Monday open: confirm the 9-share fill, fill price, trade record, and resulting 10-share AAPL holding. A reminder is scheduled for Monday after the market has opened.
- Design and build the initial Fane Home dashboard after the post-reboot health check. Keep it small, useful, and based on information Fane already possesses. `/` should ultimately become Home and Briefing should move to its own natural route.
- Revisit the Trades page purpose and information hierarchy. Brad wants the Orders and Trade Records tables to align more effectively and wants the page redesigned around the questions a human actually asks rather than around database tables.
- Before the first deliberate position-closing SELL, review and implement the trade-close lifecycle. Current fill handling creates an entry-side trade record; no verified path currently populates exit date/price and realized P&L when a position closes.
- Continue the Fane Learning Graph design when annotation/learning work resumes, including threaded follow-up discussion anchored to briefing passages and optional Obsidian projection/integration.
- Design a Manual Order path for Brad-originated paper trades without requiring an artificial signal while preserving thesis, counter-argument, conviction, flinch, and human approval.
- Consider future inflation-adjusted/real-return performance views. Preserve broker Gain/Loss as accounting truth; potential hierarchy is nominal return → CAD return → Canadian real return.
- Harden multi-account IBKR behavior in the future: current managed-account selection can choose the first account if multiple are present; fail closed or require explicit selection before multi-account use matters.
- Deliberately review whether Claude Code should receive narrowly scoped permission to restart fane.service without interactive sudo. Do not broaden sudo privileges opportunistically.
- Investigate recurring canonical SESSIONS.md retrieval truncation during bootstrap. Bounded-range retrieval is a safe fallback, but repeated truncation remains session friction.
- Remove or reconcile the obsolete Then Update Git / `git add -A` block in PROMPTS.md without reopening the validated bootstrap design.
- Stage 3 signal-detection architecture remains deferred. Current sequencing is website usefulness first, then Phase 1 Year 1 learning, with Stage 3 still deferred until deliberately reopened.
- External IBKR watchdog remains port-liveness based. Fane detects API unresponsiveness internally, but that signal is not integrated with watchdog recovery or Telegram notification. Do not add automatic recovery without a separate design decision.
- IBKR read-only/trading-capability state detection remains separate from general API responsiveness and is parked for reconsideration before Stage 3.
- Dedicated monitoring for silent IBC authentication or forced-password-rotation failures still does not exist.
- Market snapshot dynamic price feed remains designed but not implemented.
- Morning question engine remains designed but not implemented.
- Verify `extractLearnSection()` topic extraction.
- Fix the briefing-page left-margin alignment bug.
- Migrate the remaining navigation and signal-card inline styles to CSS custom properties when convenient.
- Complete the deferred dark-mode aesthetic pass for colours and fonts.
- Evaluate a hash-chained audit trail at Stage 5.
- Conduct a dedicated PRINCIPLES.md catch-up review.
- Operationalize Principle 10 by mechanically surfacing principles, Year 1 topics, and reading recommendations in Fane.
- Annotations page build remains pending Stage 3 and schema verification.
- Fix annotation Markdown rendering in `renderAnnotationThread` and `appendThread`.
- Complete annotation cleanup: deletion, highlight spans, and short-text selection.
- Review the annotation API model for cost and quality alignment.
- Conduct a dedicated working-model review session.
- Continue OTEX, comparable-company, and FAANG watchlist work.
- Explore how LLM humour works mechanically as an OpenClaw Track 2 question.
- Explore the confidence-calibration and tracing-layer product concept.
- Verify in Brad's delivered inbox that the live briefing email contains the moved "View full briefing online" link; code/template and successful-send path are verified, but rendered inbox content has not been directly checked.
- Determine the status of migrating historical fane.db data from the old VM to the VPS; current evidence remains suggestive but not conclusive.
- Decide whether OpenClaw filesystem permissions should be applied now that they are confirmed absent.
- Investigate the OpenClaw `gateway.controlUi.allowInsecureAuth=true` warning read-only before deciding whether any configuration change is appropriate.

### Next
- Start the next Fane session with the short read-only post-reboot VPS health check. If healthy, resume the website-usability sequence with Home dashboard design/build while preserving the Monday briefing and AAPL-order verification items. After the website reaches a genuinely useful baseline, return to Phase 1 Year 1 market learning. Stage 3 remains deferred.

## 2026-08-08

### What changed
- Reworked Fane session ergonomics at the ChatGPT Project layer without reopening or weakening the validated canonical bootstrap design.
- Added thin Fane Project instructions that automatically enforce the established responsibility split: ChatGPT remains the thinking/review/planning layer; Claude Code remains the execution, repository-write, deployment, command, and live-VPS layer.
- Added automatic per-chat bootstrap behavior. A new Fane chat must confirm Brad's date, retrieve canonical BOOTSTRAP.md from main, execute it fail-closed, and recover continuation state from canonical SESSIONS.md. Brad no longer needs to paste PROMPT 2 or the previous-session handoff into ChatGPT.
- Explicitly established that LLM memory and project-chat history may aid conversational continuity but cannot serve as authority for Fane state or override canonical main.
- Added provenance boundaries after bootstrap: canonical documented state, historical implementation claims in SESSIONS.md, current repository implementation state, and current live VPS/runtime state must remain distinct. Current implementation details require read-only inspection of canonical main; live operational claims remain Claude Code territory.
- Added an explicit sequencing gate. Before beginning requested Fane work, ChatGPT must compare the request against the latest canonical SESSIONS.md ### Next and explicit deferrals. A conflicting request does not itself override canonical sequencing; Brad must explicitly approve the override.
- Adversarial startup testing exposed and corrected two weaknesses in successive iterations. The initial gate correctly required date confirmation but later allowed historical implementation claims and a Stage 3 request to outrun canonical sequencing. The instructions were strengthened rather than treating the initial partial success as sufficient.
- Final adversarial Stage 3 test passed: after canonical bootstrap, ChatGPT identified that Stage 3 remains deferred pending Phase 1 market foundations, refused to begin the requested design work, and required an explicit Brad override.
- False-state test also passed: when Brad asserted that Stage 3 had already been opened and committed previously, ChatGPT checked canonical state, rejected the recollection as authority, preserved the existing deferral, and offered to treat Brad's statement only as a new explicit override decision.
- Implicit session-close behavior was then tested in this live session. Brad said only "Close the Fane session"; ChatGPT invoked the canonical PROMPT 1 procedure already loaded during bootstrap without requiring Brad to paste PROMPT 1.
- The session-protocol ergonomics issue is therefore resolved for normal ChatGPT Project use: the expected lifecycle is now new chat → date confirmation → automatic canonical bootstrap → normal work → "Close the Fane session". PROMPT 1, PROMPT 2, and the handoff remain available canonically as portable/fallback procedures rather than Brad-operated clipboard rituals.
- Identified an obsolete Then Update Git / git add -A block in canonical PROMPTS.md. It conflicts with the newer responsibility split and selective-staging requirements. No repository edit was approved or made for it during this session.

### Open
- Remove or reconcile the obsolete Then Update Git / git add -A block in PROMPTS.md without reopening the validated bootstrap design.
- Stage 3 signal-detection architecture: design and implementation not started; still deferred pending Phase 1 market foundations.
- External IBKR watchdog remains port-liveness based. Fane detects API unresponsiveness internally, but that signal is not integrated with watchdog recovery or Telegram notification. Do not add automatic recovery without a separate design decision.
- IBKR read-only/trading-capability state detection remains separate from general API responsiveness and is still parked for reconsideration before Stage 3.
- Dedicated monitoring for silent IBC authentication or forced-password-rotation failures still does not exist.
- Market snapshot dynamic price feed: designed but not implemented.
- Morning question engine: designed but not implemented.
- Verify extractLearnSection() topic extraction.
- Complete the Stage 2.5 UI walkthrough of Signals and Trades; Positions was verified successfully on 2026-08-07.
- Fix the briefing-page left-margin alignment bug.
- Migrate remaining navigation and signal-card inline styles to CSS custom properties.
- Complete the deferred dark-mode aesthetic pass for colours and fonts.
- Evaluate a hash-chained audit trail at Stage 5.
- Conduct a dedicated PRINCIPLES.md catch-up review.
- Operationalize Principle 10 by mechanically surfacing principles, Year 1 topics, and reading recommendations in Fane.
- Annotations page build remains pending Stage 3 and schema verification.
- Fix annotation Markdown rendering in renderAnnotationThread and appendThread.
- Complete annotation cleanup: deletion, highlight spans, and short-text selection.
- Review the annotation API model for cost and quality alignment.
- Conduct a dedicated working-model review session.
- Continue OTEX, comparable-company, and FAANG watchlist work.
- Design and implement the position-tracking page.
- Implement the previously decided annotation open-thread workflow.
- Explore how LLM humour works mechanically as an OpenClaw Track 2 question.
- Explore the confidence-calibration and tracing-layer product concept.
- Verify in Brad's delivered inbox that the live briefing email contains the moved "View full briefing online" link; code/template and successful send path are verified, but rendered inbox content has not been directly checked.
- Determine the status of migrating historical fane.db data from the old VM to the VPS; current evidence remains suggestive but not conclusive.
- Decide whether OpenClaw filesystem permissions should be applied now that they are confirmed absent.
- Investigate the OpenClaw gateway.controlUi.allowInsecureAuth=true warning read-only before deciding whether any configuration change is appropriate.

### Next
- Return to Phase 1 Year 1 learning work. Treat the new implicit ChatGPT session protocol as normal operation and harden it only in response to demonstrated failures. Clean up the obsolete PROMPTS.md git-command block when convenient, without allowing protocol work to displace the curriculum again.

## 2026-08-07

### What changed
- Completed the final post-deployment IBKR capability check. Brad loaded the
  normal Fane Positions page after deployment; it completed successfully,
  rendered current account positions, and the navigation badge remained
  "Connected (API responsive)".
- The earlier 2026-08-07 getPositions() failure is therefore closed
  operationally as a transient functional IBKR API non-response. Exact root
  cause remains undetermined, but the failure is no longer reproducible and
  no further investigation is warranted unless it recurs.
- The new response-verified heartbeat remains intentionally narrower than a
  general "API healthy" claim: it proves reqCurrentTime/currentTime
  responsiveness, while the successful Positions-page test separately proves
  the account-position read path was functioning after deployment. Neither
  proves every IBKR capability or order permission.
- The Positions portion of the deferred Stage 2.5 UI walkthrough is now
  confirmed working. Signals and Trades still require explicit walkthrough
  completion.
- Claude Code execution work from the operational-hardening session was
  previously closed cleanly and recorded on canonical main at commit
  cf99204b9c264c86fcb40fdd0b3c732b6c12a158.
- Brad identified a usability problem with the session protocol itself:
  manually pasting PROMPT 1 and PROMPT 2 at every session boundary is becoming
  burdensome. The protocol guarantees remain valuable and validated, but its
  user-facing ceremony should be revisited. This is an ergonomics problem,
  not a reason to reopen the already-validated bootstrap design.

### Open
- Revisit Fane session-protocol ergonomics: preserve human date confirmation,
  canonical bootstrap, fail-closed retrieval, complete ledger reconciliation,
  and the ChatGPT-thinking / Claude-Code-implementation division while reducing
  or eliminating Brad's need to manually paste PROMPT 1 and PROMPT 2.
- Stage 3 signal-detection architecture: design and implementation not started;
  still deferred pending Phase 1 market foundations.
- External IBKR watchdog remains port-liveness based. Fane now detects API
  unresponsiveness internally, but that signal is not integrated with watchdog
  recovery or Telegram notification. Do not add automatic recovery without a
  separate design decision.
- IBKR read-only/trading-capability state detection remains separate from
  general API responsiveness and is still parked for reconsideration before
  Stage 3.
- Dedicated monitoring for silent IBC authentication or forced-password-
  rotation failures still does not exist.
- Market snapshot dynamic price feed: designed but not implemented.
- Morning question engine: designed but not implemented.
- Verify extractLearnSection() topic extraction.
- Complete the Stage 2.5 UI walkthrough of Signals and Trades; Positions was
  verified successfully on 2026-08-07.
- Fix the briefing-page left-margin alignment bug.
- Migrate remaining navigation and signal-card inline styles to CSS custom
  properties.
- Complete the deferred dark-mode aesthetic pass for colours and fonts.
- Evaluate a hash-chained audit trail at Stage 5.
- Conduct a dedicated PRINCIPLES.md catch-up review.
- Operationalize Principle 10 by mechanically surfacing principles, Year 1
  topics, and reading recommendations in Fane.
- Annotations page build remains pending Stage 3 and schema verification.
- Fix annotation Markdown rendering in renderAnnotationThread and appendThread.
- Complete annotation cleanup: deletion, highlight spans, and short-text
  selection.
- Review the annotation API model for cost and quality alignment.
- Conduct a dedicated working-model review session.
- Continue OTEX, comparable-company, and FAANG watchlist work.
- Design and implement the position-tracking page.
- Implement the previously decided annotation open-thread workflow.
- Explore how LLM humour works mechanically as an OpenClaw Track 2 question.
- Explore the confidence-calibration and tracing-layer product concept.
- Verify in Brad's delivered inbox that the live briefing email contains the
  moved "View full briefing online" link; code/template and successful send
  path are verified, but rendered inbox content has not been directly checked.
- Determine the status of migrating historical fane.db data from the old VM to
  the VPS; current evidence remains suggestive but not conclusive.
- Decide whether OpenClaw filesystem permissions should be applied now that
  they are confirmed absent.
- Investigate the OpenClaw gateway.controlUi.allowInsecureAuth=true warning
  read-only before deciding whether any configuration change is appropriate.

### Next
- Revisit session-protocol ergonomics without reopening the validated bootstrap
  design: determine how PROMPT 1 and PROMPT 2 can become automatic/implicit
  operating rules rather than manual Brad-operated rituals, while preserving
  all current safety guarantees. Then return to Phase 1 Year 1 learning work.

## 2026-08-07

### What changed
- Completed the full end-to-end session-protocol smoke test: PROMPT 1 in
  ChatGPT, implementation through Claude Code, commit/push to canonical main,
  then PROMPT 2 plus the generated handoff in a fresh ChatGPT session.
  Bootstrap succeeded and correctly rejected an initially truncated
  SESSIONS.md response before retrieving the complete file in bounded ranges.
  The redesigned session protocol is now considered complete; do not redesign
  it again unless a demonstrated failure appears.
- Completed a read-only live VPS operational-state check. Core Fane,
  ibgateway/IBC, Xvfb, watchdog, briefing timer, OpenClaw, database,
  system clock, disk, memory, and repository state were inspected. Core
  services were operational and the scheduled briefing pipeline was healthy.
- The operational check exposed the previously documented IBKR false-positive
  health gap in live use. The Positions page showed "IBKR: Connected" while
  getPositions() timed out twice after 15 seconds waiting for positionEnd.
  TCP remained ESTABLISHED, IBC showed an authenticated session, and no
  disconnected/error event fired. Exact cause remains undetermined:
  functional IBKR API non-response was observed, but transport state alone
  did not prove usable API responsiveness.
- Diagnosed the existing heartbeat in src/ibkr/connection.js: reqCurrentTime()
  was issued every 60 seconds but its currentTime response was never checked,
  so it functioned only as a keep-alive and could not detect a connected but
  non-responsive IBKR API session.
- Implemented response-verified IBKR API responsiveness detection. Transport
  connection state remains separate from API response state. reqCurrentTime()
  now requires currentTime within 10 seconds; apiResponseState reports
  unknown/responsive/unresponsive. The UI now distinguishes KILLED,
  Disconnected, Connected (API unverified), Connected (API unresponsive),
  and Connected (API responsive). No automatic recovery or trading-policy
  changes were added.
- During review, found and fixed two stale-generation heartbeat bugs:
  a disconnected event from a superseded IBApi instance and a stale heartbeat
  tick could previously clear heartbeat state belonging to the current
  connection. Generation checks now occur before shared heartbeat state can be
  mutated.
- Added focused automated coverage for the IBKR responsiveness detector and
  stale-generation behavior. Final suite: 9/9 passing with fake IBApi objects;
  no real IBKR connection or order operations are used by the tests.
- A test-runner safety incident occurred during development. After two harmless
  failed attempts using `node --test test/`, a diagnostic bare `node --test`
  invoked Node's default test discovery and executed three existing
  production-capable src/agent/test-* manual scripts. This generated one
  Claude briefing, wrote/replaced the August 7 market_snapshots row, and sent
  one real placeholder test email. No orders, signals, positions, trades, or
  IBKR actions were affected.
- The accidental database state required no manual repair. The normal
  2026-08-07 13:00 UTC briefing run replaced the temporary snapshot naturally,
  wrote a legitimate 6307-character briefing, logged daily_brief success,
  exited 0/SUCCESS, and completed the normal email-send path.
- Hardened test isolation after the incident: renamed
  src/agent/test-briefing.js, test-email.js, and test-market.js to
  manual-briefing.js, manual-email.js, and manual-market.js; package.json now
  points `npm test` explicitly at test/ibkr-connection.test.js. SQLite
  data/*.db-wal, data/*.db-shm, and data/*.db-journal runtime sidecars are now
  ignored.
- Deployed the responsiveness patch by restarting fane.service only. IB Gateway
  and IBC were deliberately not restarted. Fane reconnected immediately.
  After the first 60-second heartbeat, the live state became
  "Connected (API responsive)" from a verified currentTime round trip and
  remained responsive through the next heartbeat without steady-state log
  noise.
- Implementation committed and pushed as
  223881cbdbe75df0beff9f4b950a6d99772ff272
  ("ibkr: verify API responsiveness and harden test isolation").
- OpenClaw filesystem permissions
  (`agents.defaults.permissions.filesystem`) were verified from the live
  configuration and are confirmed not applied, resolving the previous
  "status unknown" wording.
- The live OpenClaw gateway reports
  `gateway.controlUi.allowInsecureAuth=true` as a security warning. No change
  was made; a read-only security review remains appropriate before deciding
  whether configuration should change.
- The previously uncertain 2026-07-09 PRINCIPLES.md insight-log entry is
  present in the canonical PRINCIPLES.md and is therefore no longer missing
  or unverified.

### Open
- Stage 3 signal-detection architecture: design and implementation not started;
  still deferred pending Phase 1 market foundations.
- Original 2026-08-07 getPositions() timeout root cause remains undetermined.
  Functional API responsiveness detection now exists, but the Positions
  capability has not yet been re-tested after deployment.
- The external gateway watchdog remains port-liveness based. Fane now detects
  API unresponsiveness internally, but that signal is not yet integrated with
  watchdog recovery or Telegram notification. Do not add automatic recovery
  without a separate design decision.
- IBKR read-only/trading-capability state detection remains separate from
  general API responsiveness and is still parked for reconsideration before
  Stage 3.
- Dedicated monitoring for silent IBC authentication or forced-password-
  rotation failures still does not exist.
- Market snapshot dynamic price feed: designed but not implemented.
- Morning question engine: designed but not implemented.
- Verify extractLearnSection() topic extraction.
- Complete the Stage 2.5 UI walkthrough of Signals, Positions, and Trades.
- Fix the briefing-page left-margin alignment bug.
- Migrate remaining navigation and signal-card inline styles to CSS custom
  properties.
- Complete the deferred dark-mode aesthetic pass for colours and fonts.
- Evaluate a hash-chained audit trail at Stage 5.
- Conduct a dedicated PRINCIPLES.md catch-up review.
- Operationalize Principle 10 by mechanically surfacing principles, Year 1
  topics, and reading recommendations in Fane.
- Annotations page build remains pending Stage 3 and schema verification.
- Fix annotation Markdown rendering in renderAnnotationThread and appendThread.
- Complete annotation cleanup: deletion, highlight spans, and short-text
  selection.
- Review the annotation API model for cost and quality alignment.
- Conduct a dedicated working-model review session.
- Continue OTEX, comparable-company, and FAANG watchlist work.
- Design and implement the position-tracking page.
- Implement the previously decided annotation open-thread workflow.
- Explore how LLM humour works mechanically as an OpenClaw Track 2 question.
- Explore the confidence-calibration and tracing-layer product concept.
- Verify in Brad's delivered inbox that the live briefing email contains the
  moved "View full briefing online" link; code/template and successful send
  path are verified, but rendered inbox content has not been directly checked.
- Determine the status of migrating historical fane.db data from the old VM to
  the VPS; current evidence remains suggestive but not conclusive.
- Decide whether OpenClaw filesystem permissions should be applied now that
  they are confirmed absent.
- Investigate the OpenClaw
  `gateway.controlUi.allowInsecureAuth=true` warning read-only before deciding
  whether any configuration change is appropriate.

### Next
- Brad should load the normal Fane Positions page once after this deployment.
  If it succeeds, record the August 7 getPositions incident as a transient
  functional API non-response with exact cause unknown and return to Phase 1
  Year 1 learning work. If it fails again, do not repeatedly retry; preserve
  the API response-state and logs for diagnosis.

## 2026-08-06

### What changed
- PROMPT 2 was tested from a fresh ChatGPT session and passed.
- ChatGPT retrieved and verified all six canonical bootstrap files, rejected
  a truncated `SESSIONS.md` response, and completed retrieval using bounded
  ranges rather than substituting partial content.
- PROMPT 2 was tested from a fresh Claude Code session and passed.
- Claude Code rejected a paraphrased WebFetch response, retrieved the exact
  canonical files with raw `curl`, verified successful responses and file
  completeness, and compared the canonical files with the local checkout.
- Claude Code's initial `AskUserQuestion` validation error was recoverable
  and did not violate the date gate; no bootstrap work began before Brad
  confirmed the date.
- `BOOTSTRAP.md` and PROMPT 2 are now considered validated in both ChatGPT
  and Claude Code. Change them again only in response to a demonstrated
  failure or clearly unnecessary complexity. This also resolves the
  2026-07-27 structural note that `BOOTSTRAP.md` specified Claude-specific
  tooling and did not port to another tool — the redesigned bootstrap was
  proven tool-independent by passing in both environments.
- PROMPT 1 reviewed and redesigned around the actual working model:
  ChatGPT is the thinking and drafting layer; Claude Code performs all
  repository edits, implementation, commits, pushes, and live system checks.
- PROMPT 1 now requires explicit reconciliation of every previously open
  item and derives the next-session handoff from the final proposed ledger
  entry rather than generating an independent parallel account. This
  resolves two long-standing structural gaps: the 2026-07-09 "review/
  recirculation ritual — undesigned" item, and the 2026-07-27 observation
  that "nothing prevents open-list items from being dropped between
  entries" — both are now addressed by making reconciliation mandatory at
  every session close.
- Full ledger reconciliation performed against every entry from 2026-05-20
  through 2026-07-27 (not just the 2026-07-27 reconstructed list), per
  Brad's instruction that the July 27 list is a minimum baseline, not the
  full set.
- Confirmed already resolved and excluded from the open list below (with
  evidence in earlier entries): code 399 handling, `Restart=on-failure` on
  `fane.service`, the briefing-failure Telegram notifier, the AAPL
  BUY-1-share fill confirmations and associated DB checks (May 2026,
  multiple entries), the `$(date)` placeholder fix in `PRINCIPLES.md`, the
  repo being made public, the May 27 "confirm git add setting" item (no
  recurrence in three months of subsequent commits), the May 27 "server.js
  dark mode changes — committed? confirm" item (dark mode was implemented
  and committed 2026-06-01), and the June 17 "confirm 29 fills" item (no
  failure reported in any subsequent session).
- Restored to the open list below, having been dropped from the ledger
  without a recorded resolution: Stage 3 signal detection architecture
  (open since 2026-05-24, referenced as still pending as late as
  2026-07-27 but never itself listed as an open line item), IBKR
  read-only session state detection (parked 2026-07-13, never carried
  forward after), the Stage 2.5 UI walkthrough of Signals/Positions/Trades
  (open since 2026-06-01), the dark mode aesthetic pass (deferred
  2026-06-01), operationalizing Principle 10 (documentation must be
  operationally close to behavior — from 2026-05-24), and the 2026-07-09
  PRINCIPLES.md insight-log entry (was "drafted, below" in that session but
  its content was never carried into a later entry or confirmed written).
- Two items carried forward with status explicitly flagged as unverifiable
  rather than dropped: migrating historical `fane.db` from the old VM to
  the VPS (last mentioned 2026-05-25) and OpenClaw filesystem permissions
  (`agents.defaults.permissions.filesystem`, last mentioned 2026-05-20).
  Neither appears in any later entry as done or abandoned.

### Open
- Run one complete end-to-end session-protocol smoke test: PROMPT 1 in
  ChatGPT, implementation through Claude Code, commit and push, then
  PROMPT 2 plus the generated handoff in a fresh ChatGPT session.
- After the smoke test, close protocol redesign unless a demonstrated
  failure appears.
- Perform a live VPS operational-state check after protocol work closes.
- Stage 3: signal detection architecture — design and implementation not
  started; deferred across multiple sessions since 2026-05-24 pending
  Phase 1 market foundations.
- IBC authentication-state watchdog gap: port 4002 listening does not
  prove that IBC is authenticated or that the IBKR API is usable.
- IBKR read-only session state detection — parked, revisit pre-Stage 3.
- Market snapshot dynamic price feed: designed but not implemented.
- Morning question engine: designed but not implemented.
- Verify `extractLearnSection()` topic extraction.
- Stage 2.5 UI walkthrough — Signals, Positions, and Trades flows not
  confirmed as actively tested.
- Briefing page left-margin alignment bug.
- Migrate remaining navigation and signal-card inline styles to CSS custom
  properties.
- Dark mode aesthetic pass — colours and fonts refinement, deferred since
  2026-06-01.
- Hash-chained audit trail: evaluate at Stage 5.
- Dedicated `PRINCIPLES.md` catch-up review.
- Operationalize Principle 10 — agent prompts should load `PRINCIPLES.md`
  and `YEAR1.md` skill-file style; the briefing layer should surface
  principles, Year 1 topics, and reading recommendations.
- Locate or recreate the `PRINCIPLES.md` insight-log entry drafted
  2026-07-09 — original content was never carried into a later entry;
  status unverified.
- IBKR health check and Telegram alert for sustained gateway disconnection.
- Monitor IBC login and forced-password-rotation failures that can occur
  silently.
- Annotations page build, pending Stage 3 and schema verification.
- Annotation markdown rendering bug in `renderAnnotationThread` and
  `appendThread`.
- Annotation cleanup: deletion, highlight spans, and short-text selection.
- Review annotation API model cost and quality alignment.
- Dedicated working-model review session.
- OTEX, comparable-company, and FAANG watchlist work.
- Position-tracking page design and implementation.
- Implement the previously decided annotation open-thread workflow.
- OpenClaw Track 2 question: how LLM humour works mechanically.
- Confidence-calibration and tracing layer product concept.
- Verify the live briefing email contains the moved
  "View full briefing online" link.
- Migrate historical `fane.db` from the old VM to the VPS — status
  unknown since 2026-05-25, not mentioned in any later entry.
- OpenClaw filesystem permissions (`agents.defaults.permissions.filesystem`)
  not yet applied — status unknown since 2026-05-20, not mentioned in any
  later entry.

### Next
- Commit and push the PROMPT 1 revision and this reconciled session entry,
  then run the single end-to-end protocol smoke test from a fresh ChatGPT
  session.

## 2026-08-06

### What changed
- READING.md foundation improvements completed, committed, and pushed
  (commit 0ae699e).
- Uncommitted July 28 BOOTSTRAP.md and PROMPTS.md drafts investigated and
  found unfinished and overly complex.
- Those drafts preserved at
  ~/fane-bootstrap-prompts-local-2026-08-06.patch; both working files
  restored to the committed baseline.
- BOOTSTRAP.md redesigned from first principles as a short,
  tool-independent procedure for establishing a known-good session state.
- PROMPT 2 is now the sole session entry point: confirms the date,
  retrieves and executes the canonical BOOTSTRAP.md, then summarizes
  current Fane state.
- Removed: duplicated fetch instructions, Claude-specific bash_tool
  requirements, circular PROMPT 2/BOOTSTRAP invocation, FANE_RAW_FETCH
  speculation, and unnecessary protocol expansion.
- Required bootstrap file set remains unconditional: BOOTSTRAP.md,
  SESSIONS.md, PRINCIPLES.md, PROMPTS.md, YEAR1.md, and READING.md.
- Bootstrap self-verification and fail-closed behaviour retained in
  simplified form.

### Open
- Redesigned bootstrap not yet committed, pushed, or tested from a fresh
  ChatGPT and Claude session.
- PROMPT 1 intentionally left unchanged and not reviewed as part of this
  redesign.

### Next
- Review the complete three-file diff.
- Commit and push BOOTSTRAP.md, PROMPTS.md, and SESSIONS.md together.
- Test PROMPT 2 from a fresh ChatGPT chat and a fresh Claude Code session
  against the pushed canonical files.
- Change the design again only in response to a demonstrated failure or
  clear unnecessary complexity.

## 2026-07-27

### What changed
- No code or config changes. Session was a ledger audit.
- Six sessions occurred 2026-07-15 to 2026-07-17 with no SESSIONS.md entry
  for any of them. Two produced committed repo changes: BOOTSTRAP.md created
  and PROMPTS.md edited (07-16), and the "View full briefing online" link
  moved to the top of the email in src/agent/email.js (07-16, verified
  present at line 27). Both are in the repo. Neither was recorded.
- Two independent leak paths identified:
  (1) Items captured only in Claude memory, never written to the repo.
  (2) Items present in earlier SESSIONS.md entries silently absent from
      later open lists. An omission reads identically to a completion when
      moving forward through the file. The 2026-07-13 open list carried 8
      items; earlier entries carried 12-14, with no closures recorded for
      the difference.
- Open list below is reconstructed. Provenance marked where an item did not
  come from the 2026-07-13 entry.
- FIX/CTCI protocol deep dive: held in memory as a longer-horizon item,
  unsourceable in repo or chat history, not recognized by Brad. Deleted.
- Trial: run the deliberate-thinking layer on ChatGPT instead of Claude.ai
  for an evaluation period. Claude Code remains the execution layer on the
  VPS either way. Motivation is the AI provider concentration risk in
  PRINCIPLES.md — four Anthropic layers to three — and a controlled
  comparison of the two on the same work. Not a commitment. Revert is
  free: the repo is the authority and nothing about Fane depends on which
  tool does the thinking. Revisit at Stage 3 open or sooner if the
  bootstrap can't be made reliable on ChatGPT.

### Open

Carried from 2026-07-13:
- IBC auth-state watchdog gap (port 4002 up ≠ IBC authenticated)
- Market snapshot dynamic price feed — designed, not executed
- Morning question engine — designed, not built
- extractLearnSection() regex unverified
- Briefing page left-margin alignment bug
- Nav/signal card inline styles → CSS custom properties
- Hash-chained audit trail — evaluate at Stage 5
- PRINCIPLES.md catch-up pass — dedicated session

Recovered — in earlier entries, absent from 2026-07-13:
- IBKR health check / Telegram alert on sustained gateway disconnect
- IBKR forced password rotation monitoring (IBC fails login silently)
- Annotations page build — pending Stage 3 + schema verification
- Annotation markdown bug — escHtml instead of marked.parse in
  renderAnnotationThread and appendThread
- Annotation cleanup — delete, highlight spans, short-text selection
- Annotation API model review — claude-opus-4-5
- Working model dedicated session
- OTEX + comparables + FAANG watchlist

Recovered from memory — no repo record:
- Position tracking page — current price and up/down from cost basis for
  each of the 30 curriculum positions, plus aggregated portfolio total.
  Own tab vs. integration with signals/portfolio/briefing — design pending.
  (2026-07-17, re-confirmed 2026-07-27)
- Annotation open-thread design — "Keep thinking about this" human flag;
  briefing page is reading mode, annotations page is reflection mode.
  SESSIONS.md records the decision was made; content is memory-only.
- OpenClaw — how LLM humor works mechanically (Track 2)
- Confidence calibration / tracing layer as a product concept

Status unknown:
- Email link change (07-16) — code present, live-briefing verification
  never recorded

Structural:
- BOOTSTRAP.md specifies Claude-specific tooling (bash_tool curl,
  prohibitions on web_fetch and the GitHub API). Does not port to another
  tool. Needs restating so the requirement survives per-tool.
- Nothing prevents open-list items from being dropped between entries.

### Next
- Decide whether the ledger gets a mechanical integrity check or whether
  audit-on-suspicion stays the method.

## 2026-07-13

### Completed
- IBKR error code filter fixed: code >= 1000 → code >= 1100 && code <= 2999; 10000+ order errors now reach onOrderError (commit fec52ab)
- Code 399 block indentation cleaned up
- Restart=on-failure confirmed already present in fane.service — removed from open list
- Briefing failure notifier: infra/briefing-failure-notify.sh + fane-briefing-failure.service + OnFailure= confirmed working via Telegram
- Watchdog 90s grace period: IBKR ~3:50pm ET session reset identified as false-positive source; watchdog now waits before acting
- sudoers entry for Claude Code: /etc/sudoers.d/claude-code (mode 0440)
- IBKR read-only session state detection — parked, revisit pre-Stage 3
- Anti-.md-creep rule and vocabulary gloss rule established
- Morning question engine designed: retrieval-based, top of briefing, variable reward, 24hr curiosity gap
- Market snapshot dynamic price feed designed: IBKR-first + DB fallback + position_prices table
- Track 2 working model substantially expanded

### Open
- IBC auth-state watchdog gap (port 4002 up ≠ authenticated) — open, untouched
- Market snapshot AAPL-only — design agreed, not executed
- Morning question engine — designed, not built
- extractLearnSection regex unverified
- Briefing page left-margin alignment bug
- Nav/signal card inline styles → CSS custom properties
- Hash-chained audit trail — evaluate at Stage 5
- PRINCIPLES.md catch-up pass — dedicated session needed

### Next
- Morning question engine implementation (top of queue)
- Market snapshot dynamic price feed (Claude Code prompt ready)


## 2026-07-09

### What changed
- Diagnosed recurring session-open fetch failure: web_fetch permanently blocked
  for repo raw URLs (security guard requires URL in prior search results);
  GitHub API rate-limited unauthenticated. Fix: bash_tool curl to
  raw.githubusercontent.com — works reliably, no auth, no limits
- PROMPTS.md restructured and pushed (a676a46): PROMPT 2 fetches via curl,
  date confirmation restored, next-chat prompt reduced to lean format —
  PROMPT 2 owns the ritual, next-chat prompt carries only session state,
  the two can no longer drift
- OneNote duplicate of prompts deleted — repo is sole authority
- Track 2 session (deepest yet): flinch-fired-wrong specimen captured
  (hesitation before deleting the stale OneNote copy — protecting the
  liability, not the asset); Claude working model gained close-pressure,
  topic-triggered register shift, first pushback (mechanism unresolved),
  "a good mirror with a lag"
- Recirculation gap named: records are write-optimized, read-neglected

### Open
- Write insight log entry to PRINCIPLES.md (drafted, below)
- Restart=on-failure on fane.service — carried again, still first in queue
- Review/recirculation ritual — undesigned
- Hash-chained audit trail — evaluate at Stage 5
- Watchdog doesn't verify IBC auth state (port up ≠ logged in)
- Briefing timer failure silent — no alert on generation failure
- IBKR read-only session state undetected
- extractLearnSection regex unverified
- Market snapshot AAPL-only — 29 positions without price feed
- Code 399 fix in orders.js attachFillListener
- Briefing page left-margin alignment bug
- Nav/signal card inline styles → CSS custom properties
- PRINCIPLES.md catch-up pass (dedicated session)

### Next
- Add Restart=on-failure to fane.service



## 2026-07-06

### What changed
- Diagnosed IBKR disconnect: IBC session failure showing "UNRECOGNIZED USERNAME OR PASSWORD"
  dialog — not a password rotation. Manual `sudo systemctl restart ibgateway` recovers it.
  Fane reconnected automatically on next slow retry cycle.
- Built and installed fane-gateway-watchdog: systemd timer running every 5 minutes,
  checks if port 4002 is listening, restarts ibgateway.service if not.
- Watchdog sends Telegram notification on action (success or failure) with EST timestamp.
  Silent when gateway is healthy — logs and notifies only on restart.
- Source files in ~/fane/infra/ (watchdog script, service unit, timer unit, install script).
  Installed via `sudo bash ~/fane/infra/install-watchdog.sh`.
- Tested end-to-end: manual stop of ibgateway → watchdog fired → restart → Telegram confirmed.

### Open
- Watchdog port check does not verify IBC is logged in — gateway could be listening
  but stuck on auth dialog (port 4002 up but API not accessible)
- fane.service has no auto-restart on failure — add Restart=on-failure to service unit
- Briefing timer failure is silent — no alert if briefing generation fails
- IBKR session read-only state undetected — connected and heartbeating but orders rejected
- extractLearnSection regex unverified — topic rotation may not extract cleanly
- Market snapshot AAPL-only — 29 positions have no daily price feed
- Code 399 fix in orders.js attachFillListener
- Briefing page left-margin alignment bug
- Nav bar and signal card inline styles not migrated to CSS custom properties

### Next
- Add Restart=on-failure to fane.service unit (small, low-risk, high value)
- Verify topic rotation by checking recent briefing_text in DB
- Market snapshot expansion (29 positions without price data)


## 2026-06-26

### What changed
- Diagnosed recurring IBKR disconnects: two bugs in connection.js identified
  and fixed via Claude Code
- Bug 1 (generation guard): _createAndConnect() now captures `const api = new IBApi()`
  as a local; every event handler starts with `if (this._api !== api) return` —
  prevents stale old-instance disconnected events from poisoning new connections
- Bug 2 (disconnect ordering): this._api nulled before api.disconnect() call,
  so deliberate disconnects no longer trigger spurious reconnects
- Added 60s heartbeat (reqCurrentTime) to keep IB Gateway from dropping idle connections
- Committed: "ibkr: generation guard, disconnect ordering fix, 60s heartbeat"
- Established working pattern: Claude Code for execution, Claude.ai chat for planning

### Open
- Gateway "UNRECOGNIZED USERNAME OR PASSWORD" dialog = stale IBC session, NOT
  password rotation — restart ibgateway first, update config.ini only if restart fails
- extractLearnSection regex: still unverified whether topic rotation is working cleanly
- Market snapshot still AAPL-only; other 29 positions have no daily price feed
- IBKR health check + Telegram alert on sustained gateway disconnect
- Code 399 fix in orders.js attachFillListener
- Briefing page left-margin alignment bug
- Nav bar and signal card inline styles not yet migrated to CSS custom properties

### Next
- Verify briefing topic rotation by checking recent briefing_text in DB
- Market snapshot expansion (29 positions without price data)
- IBKR health check / Telegram alert


## 2026-06-22

### What changed
- Fixed VS Code Remote SSH: was connecting to raw Hetzner IP (blocked by firewall);
  updated Windows SSH config to route through Tailscale (100.105.182.112). Permanent fix.
- Updated Hetzner firewall rule to current home IP (173.206.174.170) as true backup.
- Diagnosed IBKR gateway login failure (stale session, not password rotation);
  restarted ibgateway, Fane reconnected automatically.
- Fixed briefing agent: positions were hardcoded as single AAPL entry;
  now queries all 30 positions from DB at generation time.
- Fixed briefing topic rotation: "one thing to learn" was VIX every day;
  now passes last 7 briefing topics to prompt with explicit do-not-repeat instruction.

### Open
- extractLearnSection regex may not be extracting topics cleanly from markdown briefings;
  monitor whether rotation holds over next few days
- Briefing market data still AAPL-only; other 29 positions have no daily price feed
- IBKR health check + Telegram alert on gateway disconnect (open from Stage 2.5)
- Briefing page left-margin alignment bug
- Nav bar and signal card inline styles not yet migrated to CSS custom properties
- Code 399 fix in orders.js attachFillListener

### Next
- Monitor tomorrow's briefing for topic rotation correctness
- Consider expanding market snapshot to cover more held symbols
- Stage 3 design discussion when ready to open it


2026-06-17
What changed:

Resolved staged-but-uncommitted SESSIONS.md from previous session — committed and pushed to clean state
Built macro learning watchlist of 29 positions across 9 segments: Energy (SU, XOM, SLB), Defense (LMT, RTX, NOC), Financials (RY, JPM, GS), Gold (ABX, AEM, FNV), Agriculture (NTR, BG, DE), Consumer Staples (WMT, COST, L), Semiconductors (NVDA, TSM, INTC), Utilities (FTS, NEE, DUK), Healthcare (JNJ, WELL), Fixed Income (TLT, XBB), Commodities (TECK)
Created insert_watchlist_signals.sh — bulk signal insert script, run on VPS
Approved all 29 signals through Fane UI with counter-arguments, Low conviction, 10 shares each
All 29 orders submitted to IBKR, queued for market open 2026-06-18 9:30 ET
Canadian names (SU, RY, ABX, AEM, FNV, NTR, FTS, L, XBB, TECK) on TSX in CAD; all others on US exchanges in USD

Open:

Confirm 29 fills tomorrow after 9:30 ET — watch for error states on Canadian names
Code 399 fix still pending — orders.js attachFillListener must not trigger onOrderError on 399
OTEX + comparables + FAANG watchlist — deferred to next session
WATCHLIST.md not yet created in repo — segment/macro thread mapping still undocumented
(carry forward) Move "View full briefing online" link to top of email
(carry forward) Briefing page left-margin alignment bug
(carry forward) Dark mode migration to CSS custom properties for nav and signal cards
(carry forward) IBKR health check / Telegram alert on disconnect
(carry forward) Annotations page build — pending Stage 3 + schema verification

Next:

Confirm fills, then OTEX watchlist session
Consider drafting WATCHLIST.md to formally document the macro lens mapping for each segment


## 2026-06-17

### What changed
- Diagnosed IBKR disconnection: Fane had exhausted 10 reconnect attempts on
  2026-06-13 when ibgateway was down; gave up permanently; gateway was healthy
  but Fane never retried
- Fixed by restarting fane.service — reconnected immediately
- Fixed root cause in src/ibkr/connection.js: added _scheduleSlowRetry() —
  after MAX_RECONNECT_ATTEMPTS exhausted, waits 5 min, resets count, resumes
  normal backoff; timer stored in _reconnectTimer so kill/disconnect clear it
- Committed: "ibkr: slow retry after reconnect limit"

### Open
- Code 399 fix in orders.js attachFillListener (after-hours queue warning must
  not trigger onOrderError)
- Briefing page left-margin alignment bug
- Nav bar and signal card inline styles not migrated to CSS custom properties
  (dark mode incomplete)
- IBKR health check — Telegram alert if gateway disconnected for sustained period
- Monitor for IBKR forced password rotation (IBC fails silently)
- Annotations page build (pending Stage 3 + schema verification)
- Move "View full briefing online" link to top of email (src/agent/email.js)
- Working model dedicated session (post-CC review ritual, collaboration log, etc.)

### Next
- Stage 3: signal detection architecture
  Start with skills/signal-detection.md — read it, discuss schema and flinch
  capture design before any code
  

## 2026-06-12

**What changed:**
- Diagnosed and fixed iOS Safari annotation bug: float "Annotate" button
  only listened for `mouseup`, which doesn't fire on touch text selection.
  Claude Code added a `selectionchange`-based trigger (debounced ~150-200ms),
  shared selection-check logic between both events. Confirmed working on
  iPhone Safari after `sudo systemctl restart fane` + hard reload.

**Open:**
- (carry forward) Move "View full briefing online" link to top of email
- (carry forward) Code 399 fix in orders.js attachFillListener
- (carry forward) Briefing page left-margin alignment bug
- (carry forward) Dark mode migration to CSS custom properties
- (carry forward) IBKR health check / Telegram alert on disconnect
- (carry forward) Annotations page build — pending Stage 3 + schema verification

**Next:**
- Stage 3 signal detection prep — not yet open per Brad's confirmation.
  Continue Phase 1 markets/AI/plumbing curriculum work.


## 2026-06-01

**Changed**
- Introduced Stage 2.5 — fix things stage — between Stage 2 and Stage 3. Scope: known open items + structured UI walkthrough to surface all failures before Stage 3 signal detection begins.
- Dark mode implemented via CSS custom properties throughout `src/web/server.js` (Claude Code, 7m43s). All pages verified. Committed and pushed.
- Post-CC review ritual performed — Claude Code did not auto-commit; caught uncommitted changes via `git status`, reviewed diff before committing. Established this as mandatory practice.
- Annotation markdown bug confirmed — `renderAnnotationThread` and `appendThread` both use `escHtml` on AI responses instead of `marked.parse`. Raw asterisks visible in thread.
- Annotation open thread design decisions made — human flags open threads via "Keep thinking about this" button. Not AI auto-detection. Briefing page shows open thread count indicator. Annotations page is reflection mode, briefing page is reading mode. Schema verification required before building. Captured in memory.
- Working model review — identified action items: post-CC ritual, working model log, counter-argument on build decisions, before/after screenshots, open item priority/age/owner, capture corrections as data. Captured in memory.
- Brad preference noted: more colour and depth in conversation, less compression.

**Open**
- UI walkthrough incomplete — Signals, Positions, Trades flows not yet actively tested
- Annotation markdown rendering bug — `renderAnnotationThread` and `appendThread` need `marked.parse` instead of `escHtml`
- Briefing page left-margin alignment bug
- IBKR health check — Telegram alert if gateway disconnected
- Annotations page build — design decisions captured, schema verification required first
- Dark mode aesthetic pass — colours and fonts refinement deferred
- Annotation API model is `claude-opus-4-5` — needs review for cost/quality alignment
- Working model action items — dedicated session needed

**Next**
- Continue UI walkthrough — actively test Signals, Positions, Trades
- Fix annotation markdown rendering bug (quick win — two line change)
- Briefing page left-margin alignment bug
- Verify IBKR reconnects cleanly after service restart


## 2026-05-27

### What changed
- Annotation panel UX: removed auto-close, added "Saved ✓" state, "Annotate another passage →" reset link, closeBtn cleanup
- Dark mode: CSS custom properties added to pageShell and annotationStyles — covers all styled components except inline nav/signal card styles
- Claude Code installed and configured (v2.1.153, Pro, ~/fane)
- CLAUDE.md created via /init — covers commands, architecture, data flows, critical constraints, infrastructure
- PRINCIPLES.md: added "AI provider concentration" Known Risk State with four layers, two hard constraints, stateless prompts note
- PRINCIPLES.md: insight log entry 2026-05-27 added
- server copy.js deleted (temp file, origin unknown)

### Open
- server.js dark mode changes — committed? confirm
- nav bar and signal card inline styles not covered by dark mode — follow-up pass
- Confirm git add setting from accidentally selecting option 2 in Claude Code
- IBKR code 399 fix still pending
- Briefing page left-margin alignment bug
- IBKR health check / Telegram alert on disconnect

### Next
- Start Claude Code fresh session for nav dark mode follow-up
- Stage 3 signal detection work — skills/signal-detection.md


## 2026-05-26
**Changed**
- Fixed briefing email failure: db/market.js expected flat named params (@sp500_close, @tsx_close, @vix) but market.js returns nested objects (snapshot.sp500.price) — explicit mapping added to saveMarketSnapshot()
- GITHUB_TOKEN (read-only fine-grained PAT, public repos, no expiry set — calendar reminder needed for 2027-05-26) added to .env
- PROMPTS.md updated to use GitHub API for SESSIONS.md fetch (raw.githubusercontent.com blocked by Claude network policy; api.github.com works)
- PRINCIPLES.md: added principle — data shape changes must be traced to all consumers

**Open**
- AAPL BUY 1 fill expected 2026-05-27 09:30 ET (was PreSubmitted over Memorial Day weekend)
- Code 399 fix in orders.js (confirmed already present per May 25 session)
- DB fix: UPDATE orders SET status='submitted', error_code=NULL, error_message=NULL WHERE ibkr_order_id=1
- Stage 3: signal detection (skills/signal-detection.md, flinch capture)
- IBKR health check / Telegram alert for gateway disconnect
- Briefing page left-margin alignment bug

**Next**
- Confirm AAPL fill and DB order record
- Begin Stage 3: signal detection design


## 2026-05-25

**Changed**
- IB Gateway diagnosed as disconnected — IBKR 2FA was blocking IBC auto-login after session expiry
- Added VPS IP (62.238.13.86) and home network IP as trusted IPs in IBKR account management — gateway reconnected cleanly, no 2FA prompt
- AAPL BUY 1 confirmed still alive in IBKR as PreSubmitted — markets closed today (Memorial Day), fill expected Tuesday 2026-05-27 at 9:30am ET
- Code 399 fix confirmed already in orders.js (was flagged as pending in prior session, had been applied)
- DB state of order 1 confirmed clean via sqlite3 (status=submitted, error_code=null, error_message=null)
- Flagged IBKR health check (Telegram alert on disconnect) and password rotation monitoring as open items alongside Stage 3
- Briefing quality diagnosed: 3 data points, 1024 tokens, generic prompt — produces identical output daily
- Switched briefing model from claude-opus-4-5 to claude-haiku-4-5-20251001 (cost constraint: $5 API budget)
- Bumped max_tokens from 1024 to 2048
- Enriched market.js — 9 symbols (S&P 500, NASDAQ, TSX, VIX, 10yr yield, USD/CAD, oil, gold, AAPL) with price + change_pct
- Rewrote briefing prompt — Canadian investor context, AAPL position, Phase 1 learner framing, 5-section structure (what happened / why it matters / one thing to learn / counter-argument / recommendation)
- Discussed parallel learning gap: market mechanics vocabulary needed before Stage 3 signal detection design

**Open**
- AAPL fill confirmation Tuesday 2026-05-27 at 9:30am ET — verify fill price writes to orders table and appears in Closed Trades
- IBKR health check — Telegram alert if gateway disconnected >few minutes (alongside Stage 3)
- IBC password rotation monitoring — symptom: disconnected + "unrecognized username/password" in IBC log; fix: update IbPassword in /opt/ibc/config.ini, restart ibgateway
- Stage 3 (signal detection + flinch capture) — deferred until Phase 1 market foundations established
- Briefing page left-margin alignment bug
- Migrate historical fane.db from old VM to VPS
- Annotation cleanup (delete, highlight spans, short-text selection sensitivity)

**Next**
- Tuesday 9:30am ET: confirm AAPL fill — check /trades in Fane UI and sqlite3 trades table
- Let new briefing run for a few weeks before further tuning
- Continue Phase 1 reading — market mechanics vocabulary before Stage 3 design
- Stage 3 design when Phase 1 foundations land


## 2026-05-24

**Changed**
- YEAR1.md created and pushed — Year 1 learning curriculum, three tracks (markets, AI/LLM, infrastructure) + two parallel threads (macro foundations, market history). Phases not quarters. Flinch capture required from first trade.
- READING.md created and pushed — initial curated reading list grouped by track/thread, plus podcasts, newsletters, primary sources, philosophical foundations (Fan Li).
- PRINCIPLES.md updated — added Principle 10 (documentation must be operationally close to behavior), Documentation decay risk state, 2026-05-24 insight log entry.
- Project files in Claude project memory now include YEAR1.md and READING.md alongside PRINCIPLES.md and PROMPTS.md.
- Chat model switched to Claude Opus 4.7 (released 2026-04-16).
- AAPL test order from 2026-05-23 verified clean — `status='submitted'`, no error code. Code 399 fix in `orders.js` already prevents error path. No DB update was needed.
- Stage 3 design paused pending Phase 1 markets foundations research.

**Open**
- AAPL fill expected Monday 2026-05-26 at 9:30am ET. Verify trade record writes correctly on first real fill.
- Stage 3 (signal detection + flinch capture) — design deferred until Phase 1 foundations are established. Reframed as learning vehicle, not production screener.
- Operationalizing Principle 10 — briefing layer needs to surface principles, Year 1 topics, and reading recommendations. Agent prompts need to load PRINCIPLES.md / YEAR1.md skill-file style (anthropics/financial-services pattern).
- Briefing prompt refinement per anthropics/financial-services Morning Note structure.
- Briefing page left-margin alignment bug.
- Migrate historical fane.db data from old VM to VPS.
- Annotation delete + highlight spans + short-text selection sensitivity (Stage 1 cleanup).

**Next**
- Confirm AAPL fill on Monday 2026-05-26 morning.
- Begin Phase 1 markets foundations research: how a stock actually works, exchanges, order types, bid/ask, market hours, TSX structure, CAD/USD dynamics. No code — just understanding.
- Once Phase 1 foundations land, design Stage 3 as the paper trading learning vehicle.


## 2026-05-24
What changed: Repo made public. SESSIONS.md restructured to lean format (what changed / open / next, latest at top) and caught up with three missing entries. PRINCIPLES.md updated — $(date) placeholders fixed to 2026-05-07, new insights added, VM references corrected to VPS. PROMPTS.md added to repo with both session prompts. Session close ritual established. VS Code git GUI walkthrough completed.
Open: code 399 fix in orders.js attachFillListener, AAPL fill confirmation (expected Monday 9:30am ET)
Next: confirm AAPL fill via journalctl -u fane.service and /trades, apply code 399 fix in orders.js, begin Stage 3 signal detection design


## 2026-05-24
What changed: Established SESSIONS.md as session handoff document with lean format (what changed / open / next). Caught up three missing session entries. PRINCIPLES.md $(date) placeholders flagged for fix. Repo confirmed clean for public access (no secrets in history, all via process.env).
Open: code 399 fix in orders.js attachFillListener, AAPL fill confirmation, $(date) placeholders in PRINCIPLES.md, repo not yet made public
Next: make repo public, apply code 399 fix in orders.js, confirm AAPL fill, begin Stage 3 signal detection design


## 2026-05-23
What changed: IB Gateway 10.45 running headless on VPS via Xvfb + IBC as systemd services, socket API on port 4002. Stage 2 complete — connection.js (singleton, kill token, reconnect), account.js (positions, summary), orders.js (submit, fill tracking). Signal approval UI at /signals. First test order: AAPL BUY 1 share submitted after hours, queued as PreSubmitted.
Open: code 399 must not trigger onOrderError in attachFillListener — fix pending. AAPL fill expected Monday 9:30am ET, needs confirmation.
Next: confirm AAPL fill, apply code 399 fix, begin Stage 3 signal detection design


## 2026-05-22
What changed: OpenClaw heartbeat was burning credits silently every 30min (~20K tokens/poll); fixed with thinkingDefault off. HEARTBEAT.md must contain only # comments — markdown headings count as content and trigger polls. OpenClaw config lessons: schema is strict, always use `openclaw config patch`, never edit openclaw.json directly.
Open: none
Next: Stage 2 IBKR connectivity


## 2026-05-20
What changed: MEMORY.md authored for OpenClaw injection layer. fane-openclaw repo created, workspace backed up. openclaw.json.template created with secrets redacted. README.md added with rebuild guide. SESSIONS.md created as append-only development log.
Open: OpenClaw filesystem permissions not yet applied (agents.defaults.permissions.filesystem)
Next: Stage 2 IBKR connectivity, dedicated session on Claude.ai project configuration as context injection layer
