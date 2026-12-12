"""
Admiralty (NATO) grading for intel: source reliability A-F x information credibility 1-6.

Simple rules you can explain in Q&A:

  RELIABILITY (how good is the SOURCE?)
    A  our own instrumentation (a canary hit we logged ourselves)
    E  the impostor: a deceptive source by definition
    (we never use B, C, D or F here: we don't pretend to more precision than we have)

  CREDIBILITY (how likely is the INFORMATION to be true?)
    1  confirmed by an independent signal: our canary, or the same indicator
       appearing in 3+ reports on the Threat Board from different operations
    2  probably true: appears in 1-2 other board reports
    3  possibly true: the impostor repeated it within this operation
    4  doubtful: a single unconfirmed claim from the impostor
"""

RELIABILITY_LABELS = {
    "A": "completely reliable", "B": "usually reliable", "C": "fairly reliable",
    "D": "not usually reliable", "E": "unreliable", "F": "reliability cannot be judged",
}
CREDIBILITY_LABELS = {
    "1": "confirmed", "2": "probably true", "3": "possibly true",
    "4": "doubtful", "5": "improbable", "6": "truth cannot be judged",
}


def grade(source: str, count: int = 1, board_reports: int = 0) -> tuple[str, str]:
    """Return (reliability, credibility) for one piece of intel."""
    if source == "canary":
        return "A", "1"
    reliability = "E"
    if board_reports >= 3:
        credibility = "1"
    elif board_reports >= 1:
        credibility = "2"
    elif count >= 2:
        credibility = "3"
    else:
        credibility = "4"
    return reliability, credibility


def label(reliability: str, credibility: str) -> str:
    return f"{reliability}{credibility}: {RELIABILITY_LABELS.get(reliability, '?')}, {CREDIBILITY_LABELS.get(credibility, '?')}"
