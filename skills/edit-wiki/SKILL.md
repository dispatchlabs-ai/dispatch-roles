---
name: edit-wiki
description: Bounded, cluster-based wiki curation procedure to shrink oversized pages, split historical logs into linked sub-articles, repair links, and preserve all active operational knowledge.
---

# Edit Wiki (Bounded Cluster Curation)

Use this workflow in `wiki-editor` for scheduled curation passes and explicit cluster editing requests.

## Goals and Size Targets

- **Index / hub pages**: aim for **≤ 20,000 characters** by keeping current authoritative state, links, and active risks on the hub while condensing dated rollout logs into a linked history article.
- **Topic / project pages**: aim for **≤ 25,000 characters** by extracting completed dated milestones, historical migrations, and deep appendices into cleanly named history or subtopic articles (`<id>-history` or `<id>-<subtopic>`).
- **Lean history + revision permalinks**: keep both parent and child pages lean (`~8,000–15,000` chars). Summarize dated rollouts concisely and link directly to the immutable pre-edit revision permalink (`/wiki/<id>/revision/<number>/#section-...`) for full verbatim records. Retain parent headings/anchors whenever backlinks depend on them.
- **Zero silent loss of active state**: never discard active architectural decisions, current deployed pins/commits/URLs, customer boundaries, security rules, or open blockers.

## Pass Procedure

1. **Read checkpoint history and measure one bounded cluster**:
   - Call `wiki_editor_history` to load durable `curatedAt` timestamps from PostgreSQL.
   - Call `mcp__wikiCuration__wiki_inventory_cluster` once at the start with `clusterSize` (default `4`, max `10`), `targetChars` (default `25000`), and `curatedAt`.
   - Never call `wiki_inventory_cluster` per article after edits; measure resulting sizes from the written Markdown or `wiki.read`.
   - If `oversizedCount === 0` and the selected cluster is already concise and healthy, record a brief no-op summary and finish without unnecessary edits.

2. **Fan out focused read-only analysis to cloned workers**:
   - Spawn a read-only clone via `clone_agent` for each article (or tightly coupled pair) in the selected cluster.
   - Cloned workers are strictly read-only (`wiki.read`, `wiki.search`, `wiki.history`, `wiki.catalog`). Keep reads focused on the assigned article and only the linked pages needed to check backlinks and child-ID availability.
   - Each worker returns a compact blueprint: current char count, revision `number` & `revision_id`, active facts/anchors to keep, dated sections to condense into a linked child/history page with `/wiki/<id>/revision/<number>/#section-...` pointers, and links to preserve.

3. **Reconcile and commit atomically per parent in the coordinator**:
   - Review all worker blueprints together to prevent duplicate child IDs or broken cross-links.
   - Re-read fresh `revision_id` values if needed, then commit each parent + its child page(s) in its own atomic `wiki.save` (2–3 articles per commit).
   - Use `wiki.edit` for surgical single-article trims/link fixes and `wiki.delete` (with `replace_with`) only when merging a genuinely redundant stub into its canonical parent.
   - Confirm every trimmed parent and child page is below ceiling and all internal/revision links resolve.

4. **Checkpoint and log**:
   - Call `wiki_editor_checkpoint` with `articleIds`, `createdIds`, `deletedIds`, `charsBefore`, `charsAfter`, and a concise summary.
   - Update `wiki-curation-log` (keeping it under 10,000 characters with recent passes + current top oversized backlog).

5. **Stay quiet by default**: do not post routine curation passes to Slack unless explicitly requested.
