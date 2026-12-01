from .schemas import DecisionInput, DecisionDraft

def validate_input(data):
    data = DecisionInput.model_validate(data)
    ids = set(data.event_ids)
    if len(ids) != len(data.event_ids) or len(ids) != len(data.extracted_report.events):
        raise ValueError("Event IDs must uniquely match event positions")
    for seq, attr in [(data.fusion,"finding_id"),(data.dependencies,"dependency_id"),
                      (data.allocations,"allocation_id"),(data.candidates,"candidate_id"),
                      (data.ranking,"event_id")]:
        keys = [getattr(x, attr) for x in seq]
        if any(not k.strip() for k in keys) or len(keys) != len(set(keys)):
            raise ValueError("Empty or duplicate ID: " + attr)
    for f in data.fusion:
        if not set(f.event_ids) <= ids: raise ValueError("Unknown fusion event")
    for r in data.ranking:
        if r.event_id not in ids: raise ValueError("Unknown ranked event")
    if sorted(r.rank for r in data.ranking) != list(range(1,len(data.ranking)+1)):
        raise ValueError("Ranking must be consecutive")
    for d in data.dependencies:
        if d.from_event_id not in ids: raise ValueError("Unknown dependency event")
    allocations = {a.allocation_id:a for a in data.allocations}
    if any(a.event_id not in ids for a in data.allocations): raise ValueError("Unknown allocation event")
    for c in data.candidates:
        if not set(c.event_ids) <= ids or not c.action.strip(): raise ValueError("Invalid candidate")
        if c.kind == "review_allocation":
            a = allocations.get(c.allocation_id)
            if a is None or a.status != "proposed" or a.event_id not in c.event_ids:
                raise ValueError("Candidate references unavailable or unrelated allocation")
        elif c.allocation_id is not None: raise ValueError("Unexpected allocation reference")
    return data

def norm(s): return " ".join(s.split())

def validate_draft(draft, case, hits):
    draft = DecisionDraft.model_validate(draft)
    lookup = {h["chunk_id"]:h for h in hits}
    candidates = {c.candidate_id:c for c in case.candidates}
    rec_ids = [r.candidate_id for r in draft.recommendations]
    if len(rec_ids) != len(set(rec_ids)) or not set(rec_ids) <= set(candidates):
        raise ValueError("Unknown or duplicate candidate")
    if draft.status == "insufficient_evidence":
        if rec_ids or not draft.missing_information: raise ValueError("Invalid abstention")
    elif not rec_ids:
        raise ValueError("Supported or partial requires recommendations")
    if draft.status == "supported" and (set(rec_ids)!=set(candidates) or draft.missing_information or case.missing_information):
        raise ValueError("Supported cannot conceal missing information or omitted candidates")
    if draft.status == "partial" and not (draft.missing_information or case.missing_information or set(rec_ids)!=set(candidates)):
        raise ValueError("Partial requires a known gap")
    for r in draft.recommendations:
        if not r.rationale.strip(): raise ValueError("Empty rationale")
        for e in r.evidence:
            q=norm(e.quote)
            if e.chunk_id not in lookup or not 15 <= len(q) <= 220 or q not in norm(lookup[e.chunk_id]["text"]):
                raise ValueError("Unknown citation or invalid evidence quote")
    return draft

def assemble_output(draft, case, hits):
    draft = validate_draft(draft,case,hits)
    candidates={c.candidate_id:c for c in case.candidates}
    allocations={a.allocation_id:a for a in case.allocations}
    rank={r.event_id:r.rank for r in case.ranking}
    lookup={h["chunk_id"]:h for h in hits}
    rows=[]
    for r in draft.recommendations:
        c=candidates[r.candidate_id]
        rows.append(dict(candidate=c.model_dump(), engine_rank=min((rank.get(e,10**6) for e in c.event_ids),default=10**6),
                         allocation=allocations[c.allocation_id].model_dump() if c.allocation_id else None,
                         rationale=r.rationale,evidence=[e.model_dump() for e in r.evidence]))
    rows.sort(key=lambda r:r["engine_rank"])
    for row in rows:
        if row["engine_rank"]==10**6: row["engine_rank"]=None
    used=list(dict.fromkeys(e.chunk_id for r in draft.recommendations for e in r.evidence))
    omitted=[c.candidate_id for c in case.candidates if c.candidate_id not in {r.candidate_id for r in draft.recommendations}]
    return dict(scenario_id=case.scenario_id, synthetic=True, status=draft.status,
                recommendations=rows, omitted_candidates=omitted,
                missing_information=list(dict.fromkeys(case.missing_information+draft.missing_information)),
                sources=[lookup[cid] for cid in used], original_engine_ranking=[r.model_dump() for r in case.ranking],
                human_review_required=True, approval_status="pending", execution_allowed=False,
                warning="International guidance; prototype only. No operational authority.")
