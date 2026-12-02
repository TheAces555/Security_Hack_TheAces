from dataclasses import dataclass

from .citations import EvidenceSpan, norm
from .schemas import Candidate, DecisionInput

VERIFY_LABEL = "לבחון ולאמת את הדיווחים והמידע החסר על "
COORDINATE_ACTION = "לבחון תיאום מידע בין הגורמים המדווחים על השירות המשותף בתרגיל"
REVIEW_ACTION = "לבחון את הצעת הקצאת המשאב בתרגיל ואת נתוני הזמינות שלה"
UNCLASSIFIED_ACTION_GAP = "נדרשת אסמכתה מקצועית ייעודית לפעולה שלא סווגה כפעולת אימות, תיאום או בחינת הקצאה כללית."
ALLOCATION_REVIEW_GAP = "נדרשת אסמכתה מקצועית ישירה לבחינת היתכנות הצעת ההקצאה."
ALLOCATION_REVIEW_RATIONALE = (
    "ההנחיה המקצועית ממליצה לבחון אם דרך הפעולה ישימה במשאבים הזמינים. "
    "את זמינות המשאב ואת התאמתו למשימה יש לבדוק מול נתוני התרגיל. כל החלטת שיבוץ טעונה אישור אנושי."
)


@dataclass(frozen=True)
class EvidencePolicy:
    passages: tuple[tuple[str, str], ...]
    gap: str
    rationale: str | None = None

    def allows(self, chunk_id: str, text: str) -> bool:
        normalized = norm(text)
        return any(chunk_id == source and passage in normalized for source, passage in self.passages)


# Reviewed exact passages in the existing approved knowledge base. Information-
# assessment guidance does not confer authority for a specific technical action.
VERIFY = EvidencePolicy((
    ("C-73120f56cb4f16e6", "Assessing the information received, using proven criteria, will establish its quality and suitability for the task in hand."),
    ("C-73120f56cb4f16e6", "Accuracy: How well does the information reflect the underlying reality?"),
    ("C-73120f56cb4f16e6", "Relevance: In the current situation, how well does the information meet the needs of the end user?"),
    ("C-878ee0968e76d198", "Credibility: Is the information supported or contradicted by other information?"),
    ("C-878ee0968e76d198", "Timeliness: How current is the information?"),
    ("C-878ee0968e76d198", "Source reliability: Does previous experience of this source indicate the likely quality of the information?"),
    ("C-878ee0968e76d198", "take steps to update, reconcile and check the information, or to seek further information,"),
), "נדרשת הנחיה מקצועית מתאימה לאימות המידע.")
COORDINATE = EvidencePolicy((
    ("C-878ee0968e76d198", "The behaviour of individuals and teams, and the effectiveness of interaction, will either enable or impede them in developing shared situational awareness."),
    ("C-878ee0968e76d198", "Freely share what they know"),
    ("C-878ee0968e76d198", "Make uncertainties and assumptions absolutely clear"),
    ("C-878ee0968e76d198", "Are critical and rigorous"),
    ("C-b9061a9037f95800", "Any commonly understood, effective system can be described as a common information sharing platform."),
), "נדרשת הנחיה מקצועית מתאימה לתיאום המידע.")
REVIEW = EvidencePolicy((
    ("C-8bd1354304aca78d", "Feasibility Can it be done with the available resources?"),
    ("C-8bd1354304aca78d", "Suitability Does it fit with the strategic direction?"),
    ("C-8bd1354304aca78d", "Acceptability Is it legal, morally defensible and justifiable?"),
    ("C-7d2c47bc3a9de5f5", "Contingency arrangements should be put in place to address reasonably foreseeable events that may occur as a result of action taken or not taken."),
), ALLOCATION_REVIEW_GAP, ALLOCATION_REVIEW_RATIONALE)


@dataclass(frozen=True)
class TechnicalActionPolicy:
    action: str
    evidence: EvidencePolicy


# A key identifies a server-reviewed action and its own approved passages. New
# technical actions stay ineligible until a review supplies such a policy.
TECHNICAL_ACTIONS: dict[str, TechnicalActionPolicy] = {}


def candidate_policies(case: DecisionInput) -> dict[str, EvidencePolicy]:
    titles = dict(zip(case.event_ids, (event.description.strip() for event in case.extracted_report.events)))
    policies = {}
    for candidate in case.candidates:
        policy = _candidate_policy(candidate, titles)
        if policy is not None:
            policies[candidate.candidate_id] = policy
    return policies


def _candidate_policy(candidate: Candidate, titles: dict[str, str]) -> EvidencePolicy | None:
    if candidate.kind == "verify" and len(candidate.event_ids) == 1:
        title = titles.get(candidate.event_ids[0])
        if title and candidate.action == VERIFY_LABEL + title:
            return VERIFY
    if candidate.kind == "coordinate" and len(set(candidate.event_ids)) > 1 and candidate.action == COORDINATE_ACTION:
        return COORDINATE
    if candidate.kind == "review_allocation" and candidate.action == REVIEW_ACTION:
        return REVIEW
    if candidate.kind == "technical" and candidate.technical_action_key:
        rule = TECHNICAL_ACTIONS.get(candidate.technical_action_key)
        if rule is not None and candidate.action == rule.action:
            return rule.evidence
    return None


def eligible_evidence(case: DecisionInput, policies: dict[str, EvidencePolicy], catalog: dict[str, EvidenceSpan]):
    allowed = {}
    gaps = []
    for candidate in case.candidates:
        policy = policies.get(candidate.candidate_id)
        ids = [evidence_id for evidence_id, span in catalog.items() if policy and policy.allows(span.chunk_id, span.quote)]
        if ids:
            allowed[candidate.candidate_id] = ids
        else:
            reason = policy.gap if policy else UNCLASSIFIED_ACTION_GAP
            gaps.append(f"{candidate.candidate_id} · {reason}")
    return allowed, gaps
