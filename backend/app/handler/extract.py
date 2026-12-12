"""
Deterministic indicator extraction. NO LLM, NO network.

Why regex and not the LLM: it is fast, it cannot be talked out of working by
the attacker's text, and every match is explainable in Q&A.

Rules:
  - Nothing here ever fetches or opens a URL.
  - `value`   = normalised form, used for matching against the board (Indicator.value)
  - `display` = defanged form, the only thing the UI should render
"""
import re
from urllib.parse import urlparse

# ---------------------------------------------------------------- patterns --

URL_RE = re.compile(r"""(?i)\b(?:https?://|hxxps?://|www\.)[^\s<>"')\]]+""")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
UK_MOBILE_RE = re.compile(r"(?<!\d)(?:\+44\s?7\d{3}|07\d{3})[\s\-]?\d{3}[\s\-]?\d{3}(?!\d)")
INTL_PHONE_RE = re.compile(r"(?<!\d)\+\d{1,3}[\s\-]?\d{6,12}(?!\d)")
SORT_HYPHEN_RE = re.compile(r"(?<!\d)\d{2}-\d{2}-\d{2}(?!\d)")
SORT_LABELLED_RE = re.compile(r"(?i)sort\s*code\D{0,10}(\d{2}\s?\d{2}\s?\d{2})(?!\d)")
ACCOUNT_RE = re.compile(r"(?i)account(?:\s*(?:number|no\.?|num|#))?\D{0,10}(\d{8})(?!\d)")
IBAN_RE = re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,3})?\b")
BTC_RE = re.compile(r"\b(?:bc1[a-z0-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b")
ETH_RE = re.compile(r"\b0x[a-fA-F0-9]{40}\b")
CARD_CANDIDATE_RE = re.compile(r"(?<!\d)(?:\d[ \-]?){13,19}(?!\d)")


# ---------------------------------------------------------------- helpers ---

def luhn_ok(digits: str) -> bool:
    """Luhn checksum. Used to spot (and to generate) card-shaped numbers."""
    if not digits.isdigit() or not 13 <= len(digits) <= 19:
        return False
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = int(ch)
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def iban_ok(iban: str) -> bool:
    """ISO 13616 mod-97 check. Cuts false positives on IBAN-shaped text."""
    s = re.sub(r"\s+", "", iban).upper()
    if not 15 <= len(s) <= 34:
        return False
    rearranged = s[4:] + s[:4]
    try:
        num = "".join(str(int(c, 36)) for c in rearranged)
        return int(num) % 97 == 1
    except ValueError:
        return False


def defang(s: str) -> str:
    """Make a URL / email / domain inert for display. hxxp://evil[.]com"""
    s = re.sub(r"(?i)^http", "hxxp", s)
    s = s.replace(".", "[.]")
    return s


def host_of(url: str) -> str:
    u = url if re.match(r"(?i)^(https?|hxxps?)://", url) else "http://" + url
    u = re.sub(r"(?i)^hxxp", "http", u)
    try:
        return (urlparse(u).hostname or "").lower()
    except ValueError:
        return ""


def _norm_url(raw: str) -> str:
    u = raw.strip().rstrip(".,;:!?)")
    u = re.sub(r"(?i)^hxxp", "http", u)
    u = re.sub(r"(?i)^https?://", "", u)
    u = u.replace("[.]", ".")
    return u.lower().rstrip("/")


def _norm_phone(raw: str) -> str:
    digits = re.sub(r"[^\d+]", "", raw)
    if digits.startswith("07"):
        digits = "+44" + digits[1:]
    return digits


def urls_in(text: str) -> list[str]:
    return [m.group(0).rstrip(".,;:!?)") for m in URL_RE.finditer(text)]


def find_card_numbers(text: str) -> list[str]:
    """Luhn-valid 13-19 digit numbers, digits only."""
    out = []
    for m in CARD_CANDIDATE_RE.finditer(text):
        digits = re.sub(r"\D", "", m.group(0))
        if luhn_ok(digits):
            out.append(digits)
    return out


# ------------------------------------------------------------------ main ----

def extract_all(text: str) -> list[dict]:
    """
    Return deduplicated indicators: [{"kind", "value", "display"}].
    Safe to call on hostile text: pure string processing.
    """
    found: dict[tuple[str, str], dict] = {}

    def add(kind: str, value: str, display: str) -> None:
        found.setdefault((kind, value), {"kind": kind, "value": value, "display": display})

    for raw in urls_in(text):
        val = _norm_url(raw)
        if val:
            add("url", val, defang("http://" + val))

    for m in EMAIL_RE.finditer(text):
        val = m.group(0).lower().rstrip(".")
        add("email", val, defang(val).replace("@", "[@]"))

    for m in UK_MOBILE_RE.finditer(text):
        val = _norm_phone(m.group(0))
        add("phone", val, val)
    for m in INTL_PHONE_RE.finditer(text):
        val = _norm_phone(m.group(0))
        add("phone", val, val)

    for m in SORT_HYPHEN_RE.finditer(text):
        add("sortcode", m.group(0), m.group(0))
    for m in SORT_LABELLED_RE.finditer(text):
        d = re.sub(r"\s", "", m.group(1))
        sc = f"{d[:2]}-{d[2:4]}-{d[4:]}"
        add("sortcode", sc, sc)

    for m in ACCOUNT_RE.finditer(text):
        add("account", m.group(1), m.group(1))

    for m in IBAN_RE.finditer(text):
        if iban_ok(m.group(0)):
            val = re.sub(r"\s+", "", m.group(0)).upper()
            add("iban", val, val)

    for m in BTC_RE.finditer(text):
        add("btc", m.group(0), m.group(0))
    for m in ETH_RE.finditer(text):
        add("eth", m.group(0).lower(), m.group(0).lower())

    for digits in find_card_numbers(text):
        add("card", digits, "•••• " + digits[-4:])  # never display a full card number

    return list(found.values())


if __name__ == "__main__":
    sample = (
        "Hi Mum its me, new number 07911 123456. Pay to sort code 04-00-04 account number 12345678 "
        "or see http://hsbc-secure-login.com/pay?id=9 . Email me at jack.scam@proton.me. "
        "BTC bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"
    )
    for item in extract_all(sample):
        print(item)
