import json
from pathlib import Path
from crisismind_ai import CrisisMindAI

if __name__ == "__main__":
    # Only enable after authorization to send synthetic data and approved excerpts.
    ai = CrisisMindAI(authorized_api_use=True)
    print(json.dumps(ai.extract("מוקד עירוני דיווח על הפסקת חשמל במתחם הדגמה."), ensure_ascii=False, indent=2))
    case = json.loads(Path(__file__).with_name("decision_input.json").read_text(encoding="utf-8"))
    print(json.dumps(ai.decide(case), ensure_ascii=False, indent=2))
