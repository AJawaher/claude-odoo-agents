"""Normalisation helpers. Each returns (value, note) where note is None when the
value was used unchanged, or a short description of what was done / flagged."""
import datetime
import re
import unicodedata

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")
LEGAL_FORMS = {"sarl", "suarl", "sa", "sas", "sasu", "eurl", "ste", "societe", "sté", "ets", "etablissements"}
MOJIBAKE_MARKERS = ("Ã", "Â", "Ø§", "Ù", "â€")


def text(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return re.sub(r"\s+", " ", str(v).replace(" ", " ")).strip()


def strip_accents(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))


def key(s):
    """Accent/case/space-insensitive comparison key."""
    return re.sub(r"\s+", " ", strip_accents(text(s)).casefold()).strip()


def fix_mojibake(s):
    """UTF-8 text that was decoded as cp1252 (e.g. 'Ã‰ta' -> 'Éta'). Only applied when the
    round trip decodes cleanly, so legitimate characters like 'Ø20' are left alone."""
    if not any(m in s for m in MOJIBAKE_MARKERS):
        return s, None
    try:
        fixed = s.encode("cp1252").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return s, "possible encoding artifact, left as is"
    return (fixed, f"encoding artifact repaired ({s!r} -> {fixed!r})") if fixed != s else (s, None)


def name_case(s):
    """All-lowercase names are title-cased; caseless scripts (Arabic) untouched."""
    if s and s == s.lower() and s != s.upper():
        return s.title(), "all-lowercase name title-cased"
    return s, None


def city_case(s):
    if s and s == s.upper() and s != s.lower():
        return s.title(), "all-caps city title-cased"
    return s, None


def company_name_key(s):
    words = re.sub(r"[^\w\s]", " ", key(s)).split()
    return " ".join(w for w in words if w not in LEGAL_FORMS)


def email(v):
    s = text(v)
    if not s:
        return "", None
    low = s.lower()
    if not EMAIL_RE.match(low):
        return "", f"invalid email {mask_email(s)!r}: not imported, kept in Notes"
    return low, ("trimmed/lower-cased" if low != str(v) else None)


def phone(v, country_code):
    raw = text(v)
    if not raw:
        return "", None
    digits = re.sub(r"\D", "", raw)
    plus = raw.startswith("+") or raw.startswith("(+") or raw.startswith("00")
    local = None
    if digits.startswith("00216") and len(digits) == 13:
        local = digits[5:]
    elif digits.startswith("216") and len(digits) == 11:
        local = digits[3:]
    elif len(digits) == 8 and country_code == "TN" and not plus:
        local = digits
    if local:
        out = f"+216 {local[:2]} {local[2:5]} {local[5:]}"
        return out, (None if out == raw else "normalised to +216 XX XXX XXX")
    if plus:
        out = "+" + re.sub(r"[()]", "", raw).lstrip("+").strip()
        return out, (None if out == raw else "brackets removed")
    return raw, "unrecognised phone format, kept as is"


def number(v):
    """Parse '5 000,000', '3,500.00', '89,500', '12.750', '1 200', 43831 ...
    Rule: when both ',' and '.' appear, the last one is the decimal separator;
    a single ',' is a decimal comma (French export); spaces are thousands separators."""
    if v is None or (isinstance(v, str) and not v.strip()):
        return None, None
    if isinstance(v, (int, float)):
        return float(v), None
    s = text(v).replace(" ", "")
    note = None
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
        note = "thousands separator removed"
    elif "," in s:
        if s.count(",") > 1:
            return None, f"unparseable number {v!r}"
        s = s.replace(",", ".")
        note = "decimal comma"
    elif re.fullmatch(r"-?\d{1,3}\.\d{3}", s):
        note = "'.' followed by 3 digits read as decimal point (TND millimes), not as thousands separator"
    if " " in text(v):
        note = (note + ", " if note else "") + "space thousands separator"
    try:
        return float(s), note
    except ValueError:
        return None, f"unparseable number {v!r}"


def date(v):
    """Returns (iso_or_None, status, note). status: ok | ambiguous | invalid | empty.
    dd/mm/yyyy is the export's dominant format; a value that only fits mm/dd is
    converted but flagged; a value that fits both (and differs) is AMBIGUOUS and not guessed."""
    if v is None or (isinstance(v, str) and not v.strip()):
        return None, "empty", None
    if isinstance(v, datetime.datetime):
        return v.date().isoformat(), "ok", "Excel date cell"
    if isinstance(v, (int, float)):
        d = datetime.date(1899, 12, 30) + datetime.timedelta(days=int(v))
        return d.isoformat(), "ok", f"Excel serial number {int(v)} converted"
    s = text(v)
    m = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", s)
    if m:
        y, mo, d = map(int, m.groups())
        return datetime.date(y, mo, d).isoformat(), "ok", "ISO format"
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if not m:
        return None, "invalid", f"unrecognised date {s!r}"
    a, b, y = map(int, m.groups())
    if a > 12 and b <= 12:
        return datetime.date(y, b, a).isoformat(), "ok", None
    if b > 12 and a <= 12:
        return datetime.date(y, a, b).isoformat(), "ok", f"{s} only valid as mm/dd/yyyy (US format), read as month/day"
    if a == b:
        return datetime.date(y, b, a).isoformat(), "ok", None
    return None, "ambiguous", f"{s} is valid as dd/mm and mm/dd: not interpreted"


# ---------- masking for reports (personal data stays local) ----------
def mask_text(s, keep=2):
    s = text(s)
    return " ".join(w[:keep] + "*" * max(len(w) - keep, 1) for w in s.split()) if s else ""


def mask_email(s):
    s = text(s)
    if "@" not in s:
        return s[:2] + "***"
    local, _, dom = s.partition("@")
    return local[:1] + "***@" + dom.lstrip("@")


def mask_phone(s):
    d = re.sub(r"\D", "", text(s))
    return ("*" * max(len(d) - 3, 0) + d[-3:]) if d else ""


def mask_id(s):
    s = text(s)
    return s[:2] + "*" * max(len(s) - 4, 1) + s[-2:] if s else ""
