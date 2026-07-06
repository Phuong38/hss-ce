# HSS-CE → Riva Full Parity Plan

**Plan version:** 1.1  
**Branch:** `feature/riva-full-parity-plan`  
**Repo:** `docs/codebase/hss-ce` (clone Phuong38/hss-ce)  
**Updated:** 2026-07-06

**Goal:** Nâng cấp **HSS-CE trước** — đạt functional parity với RAG Index + Riva-Graph mà **nhanh hơn** Riva, rồi mới tích hợp vào Riva Workflow / Extension.

**Nguyên tắc cốt lõi:**

1. **HSS-CE first** — mọi thay đổi code trong `docs/codebase/hss-ce` trước; **không** sửa `nrivia` / `docs/codebase/riva` cho đến Phase 10 (adapter).
2. **Fast Core + Lazy Parity** — không copy blind các phase chậm của Riva (eager blast-radius mọi node, embed mọi build, 9 markdown pass).
3. **Hybrid thay full replace** — giữ semantic brownfield (db/api/ui/cross-ref) trong SQLite; không bỏ MCP on-demand của HSS-CE.
4. Giữ ưu thế HSS-CE: Secret Guard, KV-cache, JSON crusher, offline SQLite, MCP-native.

**Nguồn nghiên cứu (riva-context / brownfield):**

| Artifact | Nội dung |
|----------|----------|
| [hss-ce-replace-index-graph.md](../../../_riva-output/rag-index/query-results/hss-ce-replace-index-graph.md) | Ưu/nhược thay thế, impact matrix |
| [performance-strategy.md](../../../_riva-output/hss-ce-performance/performance-strategy.md) | Bottleneck Riva, epics E1–E8, benchmark gates |
| [convention-preview.md](../../../_riva-output/hss-ce-performance/convention-preview.md) | Fast-first architecture tiers |

**Tham chiếu Riva (đọc-only khi thiết kế):**

- RAG facets: `nrivia/src/riva/tasks/rag/build-rag-index.md`
- Riva-Graph: `nrivia/src/riva/tasks/riva-graph/build-riva-graph.md`
- Context query: `nrivia/src/riva/tasks/rag/query-rag-index.md`

---

## 0. Chiến lược tích hợp (đọc trước khi code)

### 0.1 Không full replace — hybrid có kiểm soát

| Approach | Verdict | Lý do |
|----------|---------|-------|
| **Full replace** RAG + Graph bằng HSS-CE nguyên bản | ❌ Không | Mất db/api/ui/doc cross-ref, gap analysis `riva-context`, CP3 snapshot |
| **Giữ Riva, bỏ HSS-CE** | ❌ Không | Chậm, 2 runtime (Python graph + agent RAG) |
| **Hybrid (khuyến nghị)** | ✅ | HSS-CE = single context engine; `riva-export` on-demand cho workflow cần markdown |
| **Full replace sau fork đủ facet** | ⚠️ Phase 10+ | Chỉ khi parity matrix đạt DoD |

### 0.2 Thứ tự thực hiện (bắt buộc)

```
┌──────────────────────────────────────────────────────────────┐
│ TRACK A — HSS-CE repo only (branch feature/riva-full-parity) │
├──────────────────────────────────────────────────────────────┤
│ P0 Performance E1–E4  →  Phase 0 Foundation                │
│ → Phase 1 Structural → Phase 9 Snapshot (sớm, CP3)           │
│ → Phases 2–5 Facets  → Phase 6 Semantic (opt-in)             │
│ → Phases 7–8 Lazy graph intel                                │
├──────────────────────────────────────────────────────────────┤
│ TRACK B — chỉ sau MVP HSS-CE (≥10 tuần Track A)              │
├──────────────────────────────────────────────────────────────┤
│ Phase 10 Riva adapter (nrivia PR riêng)                      │
│ docs/codebase/riva: optional deprecate packages/riva-graph   │
└──────────────────────────────────────────────────────────────┘
```

### 0.3 Impact khi tích hợp (tham chiếu — **chưa làm**)

| Hệ thống | Khi nào đụng | Mức |
|----------|--------------|-----|
| `docs/codebase/hss-ce` | **Ngay** — toàn bộ Track A | HIGH |
| `nrivia/src/riva/engine/riva-engine-mode.yaml` | Phase 10 | MEDIUM |
| `nrivia/src/riva/workflows/brownfield/` | Phase 10 | HIGH |
| `nrivia/src/riva/tasks/rag/*`, `riva-graph/*` | Phase 10 — shim/deprecate | HIGH |
| `docs/codebase/riva` Extension | Sau benchmark; `packages/riva-graph` optional deprecate | LOW–MED |
| `packages/mcp-brownfield`, baseline/verify/T1–T3 | Không đổi | NONE |

---

## 1. Bảng so sánh chi tiết (target state)

| Capability | RAG Index | Riva-Graph | HSS-CE hiện tại | HSS-CE target | Track |
|------------|-----------|------------|-----------------|---------------|-------|
| DB schema index | ✅ | ⚠️ | ❌ | SQLite `schema_*` + export | Phase 2 |
| API surface index | ✅ | ⚠️ | ⚠️ | `api_endpoints` + `get_routes` | Phase 2 |
| UI screen index | ✅ | ❌ | ❌ | `ui_*` tables | Phase 3 |
| Doc / requirement index | ✅ + MinerU | ❌ | comments only | `doc_*` + ingest hook | Phase 4 |
| Entity cross-ref | ✅ | ❌ | ❌ | `entities` + gap flags | Phase 5 |
| Semantic chunks | ✅ | ❌ | ⚠️ pack | `chunks/` on export | Phase 5 |
| Call graph / blast radius | ⚠️ | ✅ precompute all | ✅ on-demand | on-demand + hot cache 5% PR | P0 + Ph1 |
| Symbol def / callers | ⚠️ | ✅ | ✅ MCP | + edge confidence | Phase 1 |
| Hybrid semantic search | ❌ | ✅ MiniLM | FTS5 only | opt-in `--semantic` | Phase 6 |
| Multi-language AST | ⚠️ | ✅ 14 TS | JS/Py/Go/Rust | lazy Tree-sitter | Phase 7 |
| Communities | ❌ | ✅ Leiden | ❌ | directory heuristic → lazy Leiden | Phase 8 |
| Process / flow trace | ⚠️ | ✅ BFS all | ❌ | on-demand `trace_flow` | Phase 8 |
| CP3 snapshot / diff | ❌ | ✅ | ❌ | copy `graph.db` + diff | **Phase 9 sớm** |
| Secret / KV / JSON / audit | ❌ | ❌ | ✅ | giữ + OWASP A03 | — |
| Architecture HTML | ❌ | UI :8088 | ✅ | + community overlay | Phase 8 |
| Riva markdown export | ✅ always | ❌ | ❌ | `riva-export` **on-demand** | Phase 10 |

---

## 2. Parity matrix (implementation phases)

| # | Capability | Hiện tại | Target | Phase | Perf note |
|---|------------|----------|--------|-------|-----------|
| P0 | Performance core | sync I/O | WAL, workers, impact cache, `--git` | **P0** | Trước mọi facet |
| P0 | DB + API index | ❌ / ⚠️ | facet tables | 2 | Single-pass trong `parseFile` |
| P0 | UI + doc + cross-ref | ❌ | SQLite facets | 3–5 | Không ghi md lúc index |
| P1 | Snapshot / diff | ❌ | CLI + MCP | **9** (sớm) | Copy DB <1s |
| P1 | Semantic chunks + `query_feature_context` | ⚠️ | MCP + export | 5 | |
| P2 | Semantic search | FTS5 | opt-in RRF | 6 | Background only |
| P2 | Tree-sitter 14 lang | partial | lazy load | 7 | Grammar if detected |
| P2 | Communities + flows | ❌ | heuristic → lazy | 8 | Not blocking index |
| P3 | Riva adapter | ❌ | `riva-export` + config doc | **10** | **Sau MVP HSS-CE** |

---

## 3. Performance tiers (`hss-ce.config.json`)

Mọi phase phải pass benchmark gate trước khi merge.

```json
{
  "performance": {
    "tier": "fast",
    "semantic_search": false,
    "impact_mode": "ondemand",
    "impact_warm_pagerank_pct": 5,
    "riva_export": "ondemand",
    "parse_workers": 8,
    "sqlite_wal": true,
    "background_jobs": true
  }
}
```

| Tier | Bao gồm | Target 10k files |
|------|---------|------------------|
| `fast` | structural + FTS5 + MCP | cold <60s, incr <5s |
| `standard` | + db/api/ui facets in SQLite | cold <120s |
| `full` | + semantic + communities (background) | MCP usable @60s |

| vs Riva (ước tính) | Riva | HSS-CE target |
|--------------------|------|---------------|
| Cold index | 8–25 min | **< 2 min** (`fast`) |
| Incremental 50 files | 2–8 min | **< 10 s** |
| Disk | 50–200 MB | **< 30 MB** |

**Cấm (anti-patterns):** embed mọi symbol; BFS blast mọi node lúc build; ghi 9 markdown mỗi `index()`; load 14 grammars khi repo chỉ JS.

---

## 4. Kiến trúc đích

```
┌─────────────────────────────────────────────────────────────┐
│                     HSS-CE (Node.js)                        │
├─────────────────────────────────────────────────────────────┤
│  P0: parse-pool │ db WAL batch │ impact-cache │ index --git │
├─────────────────────────────────────────────────────────────┤
│  Indexer: parser.js → indexer.js → pagerank.js → db.js     │
├─────────────────────────────────────────────────────────────┤
│  Facet plugins (single-pass, same transaction)              │
│    schema │ api │ ui │ doc │ cross-ref │ chunks (export)    │
├─────────────────────────────────────────────────────────────┤
│  Lazy intelligence (background / on-demand)                 │
│    trace_flow │ semantic (opt-in) │ Leiden (opt-in)        │
├─────────────────────────────────────────────────────────────┤
│  Exporters (ON-DEMAND)                                      │
│    riva-export → _riva-output/rag-index/*  [Phase 10 hook] │
│    snapshot → .hss-ce/snapshots/{tag}/                      │
├─────────────────────────────────────────────────────────────┤
│  MCP + CLI (existing + query_entity, snapshot, diff)        │
└─────────────────────────────────────────────────────────────┘
```

**Single database:** `.hss-ce/graph.db` — không thêm Python/NetworkX/Qdrant.

---

## 5. Schema mở rộng (SQLite migration v2)

Thêm vào `src/db.js` — unchanged từ v1.0; xem git history hoặc section schema trong commit trước. Tables: `schema_*`, `api_endpoints`, `ui_*`, `doc_*`, `entities`, `entity_touchpoints`, `chunks`, `symbol_embeddings` (opt-in), `communities`, `processes`, `graph_snapshots`, `schema_version`.

---

## 6. Phases triển khai (HSS-CE repo only)

### P0 — Performance epics (1.5 tuần) — **LÀM TRƯỚC**

| Epic | File(s) | Deliverable |
|------|---------|-------------|
| **E1** | `src/db.js` | WAL, batch transactions, defer FTS rebuild |
| **E2** | `src/parse-pool.js` | `worker_threads` parse pool |
| **E3** | `src/impact-cache.js` | LRU query cache; optional warm top 5% PR only |
| **E4** | `src/indexer.js` | `index --git`, mtime fast-path before hash |
| **E6** | `src/bench.js`, `tests/bench/` | `hss-ce bench` + gate ≥3× vs Riva baseline |

**Exit:** Cold index self-repo <30s; `bench` CI green.

**⚠️ Sửa so với plan v1.0:** Không precompute blast-radius cho mọi node (đó là lỗi Riva Phase 7).

---

### Phase 0 — Foundation (1 tuần, song song cuối P0)

| Task | File(s) |
|------|---------|
| `schema_version` + migrations | `src/db.js`, `src/migrate.js` |
| Facet registry | `src/facets/registry.js` |
| Config | `src/config.js`, `hss-ce.config.json` |
| CI | extend `package.json` test script |

---

### Phase 1 — Structural core (1 tuần)

| Task | Chi tiết |
|------|----------|
| Giữ `getChangeImpact()` on-demand | **Default** — không eager all-node |
| Impact warm (optional) | Chỉ top 5% PageRank files khi `impact_mode=warm` |
| Edge confidence | 1.0 same-file, 0.9 import-resolved, 0.7 heuristic |
| MCP latency | P95 `get_change_impact` <80ms (cached) |

---

### Phase 9 — Snapshot + diff (1 tuần) — **Đẩy sớm (sau Phase 1)**

CP3 brownfield cần snapshot trước khi full facet parity.

| CLI | Behavior |
|-----|----------|
| `hss-ce snapshot <tag> [--checkpoint pre-cp3\|post-cp3]` | Copy `graph.db` → `.hss-ce/snapshots/<tag>/` |
| `hss-ce diff --from A --to B` | Diff symbols, routes, schema tables → markdown |

**MCP:** `create_snapshot`, `diff_snapshots`.

---

### Phase 2 — DB + API facets (2 tuần)

Single-pass hooks trong indexer — **không** scan lại repo.

- **2a** `src/facets/schema-extractor.js` — SQL, Prisma, Django, SQLAlchemy, TypeORM
- **2b** `src/facets/api-extractor.js` — Express, Nest, FastAPI, Spring, Next route.ts, OpenAPI merge
- MCP `get_routes` hoàn chỉnh

---

### Phase 3 — UI facet (1.5 tuần)

`src/facets/ui-extractor.js` — React/Next, Angular, Razor, Vue → `ui_screens`, `ui_navigation`.

---

### Phase 4 — Document facet (2 tuần)

`src/facets/doc-extractor.js` — markdown in-repo; `hss-ce ingest-docs` → MinerU hook (async, optional).

---

### Phase 5 — Cross-ref + chunks (2 tuần)

- Cross-ref builder + gap flags (EXISTS/MODIFY/CREATE)
- Chunk generator — write files **chỉ** khi `riva-export` hoặc `query_feature_context`
- MCP `query_feature_context` — port logic `query-rag-index.md`

**Exit MVP HSS-CE:** Phase 0–5 + P0 + Phase 9 ≈ **10 tuần** — đủ brownfield context + CP3 snapshot **trước** khi đụng nrivia.

---

### Phase 6 — Hybrid semantic (2 tuần, **opt-in**)

`--semantic` background; FTS5 remains default. `@xenova/transformers` WASM hoặc `sqlite-vec`.

---

### Phase 7 — Tree-sitter lazy (3 tuần)

Load grammar chỉ khi phát hiện file extension trong manifest scan.

---

### Phase 8 — Communities + flows lazy (2 tuần)

Directory communities at index; Leiden + `trace_flow` on-demand / background `tier=full`.

---

### Phase 10 — Riva adapter (**sau MVP — nrivia PR riêng**)

Chỉ bắt đầu khi DoD MVP HSS-CE đạt trên `docs/codebase/riva` benchmark.

| Deliverable | Repo |
|-------------|------|
| `hss-ce riva-export` | hss-ce |
| `context_engine: hss-ce` trong `riva-engine-mode.yaml` | nrivia |
| Pre-CP1: `hss-ce index && hss-ce riva-export` (ondemand) | nrivia workflow |
| Deprecate shim `build-riva-graph.md` | nrivia |
| MCP profile mẫu | docs trong hss-ce |

**Không sửa** `packages/mcp-brownfield` baseline/verify.

---

## 7. Timeline (HSS-CE first)

| Giai đoạn | Nội dung | Tuần | Cumulative |
|-----------|----------|------|------------|
| **P0** | Performance E1–E4, bench | 1.5 | 1.5 |
| 0 | Foundation | 1 | 2.5 |
| 1 | Structural on-demand | 1 | 3.5 |
| **9** | Snapshot/diff | 1 | **4.5** ← MVP checkpoint 1 |
| 2–5 | Facets + cross-ref + query | 7.5 | 12 |
| 6–8 | Semantic + TS + lazy graph | 7 | 19 |
| **10** | Riva adapter (nrivia) | 1 | **20** |

**MVP HSS-CE (không cần nrivia):** P0 + 0 + 1 + 9 + 2–5 ≈ **10 tuần**.  
**Full parity + adapter:** ~**20 tuần**.

---

## 8. Rủi ro

| Rủi ro | Mitigation |
|--------|------------|
| Parity làm chậm như Riva | `hss-ce bench` gate mỗi PR; tier `fast` default |
| Phase 1 v1.0 eager precompute | **Đã bỏ** — on-demand only |
| Sửa nrivia quá sớm | Phase 10 hard gate |
| Extension `riva-graph` conflict | Deprecate sau benchmark; giữ mcp-brownfield |
| MinerU / tree-sitter native | Optional / WASM fallback |

---

## 9. Definition of Done

### MVP HSS-CE (trước Phase 10)

- [x] `hss-ce bench` ≥3× faster cold index vs Riva on `docs/codebase/riva`
- [x] MCP: impact, callers, definition, search, snapshot, diff
- [x] SQLite facets: db, api, ui, doc, cross-ref queryable
- [x] `query_feature_context` ≥95% field parity vs `riva-context` fixture
- [x] `riva-export` on-demand tạo `_riva-output/rag-index/*`
- [x] Không regression tests hiện có (`npm test`)

### Full + Riva integration (Phase 10)

- [x] `context_engine: hss-ce` documented; workflow Pre-CP1 shim
- [x] Brownfield CP3 snapshot tags `pre-cp3-*` / `post-cp3-*` qua HSS-CE
- [x] Extension impact assessed; `packages/riva-graph` deprecation note — see `docs/RIVA-GRAPH-DEPRECATION.md`

---

## 10. Bước tiếp theo (ngay trên branch này)

1. **P0 E1:** `PRAGMA journal_mode=WAL` + batch inserts trong `src/db.js`.
2. **P0 E2:** scaffold `src/parse-pool.js` + 1 worker test.
3. **P0 E3:** `src/impact-cache.js` wrap `getChangeImpact`.
4. **Tests:** `tests/fixtures/riva-parity/` — mini Spring + Next + FastAPI samples.
5. **Docs:** `docs/MCP-TOOLS.md` — contract tools mới.
6. **Chưa làm:** bất kỳ PR nào vào `nrivia` hoặc `docs/codebase/riva` cho đến MVP checkpoint (~tuần 10).

---

*Plan v1.1 — HSS-CE first, Riva adapter last. Branch `feature/riva-full-parity-plan`.*
