"""Turn OCR text boxes from a supermarket receipt into structured lines.

Kept free of OCR dependencies so it can be unit-tested on its own.
Tuned for Malaysian receipts (RM, SST, rounding adjustment, English/Malay).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field, asdict
from datetime import date
from statistics import median
from typing import Iterable, List, Optional, Sequence, Tuple

# A box is (points, text, confidence); points = 4 x [x, y]
Box = Tuple[Sequence[Sequence[float]], str, float]

# --------------------------------------------------------------------------
# Row reconstruction
# --------------------------------------------------------------------------


@dataclass
class _Frag:
    x0: float
    x1: float
    y0: float
    y1: float
    text: str

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def h(self) -> float:
        return self.y1 - self.y0


def group_rows(boxes: Iterable[Box]) -> List[str]:
    """Merge OCR boxes that sit on the same visual line, left to right.

    OCR engines usually return the item name and its price as separate boxes,
    so we need to stitch them back together by vertical position.
    """
    frags: List[_Frag] = []
    for pts, text, _conf in boxes:
        text = (text or "").strip()
        if not text:
            continue
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        frags.append(_Frag(min(xs), max(xs), min(ys), max(ys), text))
    if not frags:
        return []

    tol = median(f.h for f in frags) * 0.5
    frags.sort(key=lambda f: f.cy)

    rows: List[List[_Frag]] = []
    for f in frags:
        if rows:
            row = rows[-1]
            row_cy = sum(r.cy for r in row) / len(row)
            if abs(f.cy - row_cy) <= tol:
                row.append(f)
                continue
        rows.append([f])

    return [" ".join(f.text for f in sorted(r, key=lambda f: f.x0)) for r in rows]


# --------------------------------------------------------------------------
# Line parsing
# --------------------------------------------------------------------------

MONEY = r"-?\d{1,5}[.,]\d{2}"
# price at end of line, optionally followed by a tax code (S, Z, SR, T, *, ...)
_TRAILING_PRICE = re.compile(
    rf"^(?P<body>.*?)\s*(?:RM\s*)?(?P<price>{MONEY})\s*(?P<neg>-)?\s*(?:[A-Z*]{{1,2}})?\s*$",
    re.IGNORECASE,
)
# "2 X 3.49", "2 @ 3.49", "2x RM3.49", "0.532 KG X 12.90", and OCR's stray dot: "3.@ 0.95"
_QTY = re.compile(
    rf"(?P<qty>\d+(?:[.,]\d{{1,3}})?)[.,]?\s*(?P<unit>KG|G|PCS|PC|EA|UNIT)?\s*[X@*]\s*(?:RM\s*)?(?P<unit_price>{MONEY})",
    re.IGNORECASE,
)
_BARCODE = re.compile(r"\b\d{8,14}\b")

_SKIP_WORDS = [
    "subtotal", "sub total", "sub-total", "total", "jumlah", "cash", "tunai",
    "change", "baki", "rounding", "pelarasan", "round adj", "sst", "gst",
    "service tax", "cukai", "tax", "tender", "visa", "master", "mastercard",
    "debit", "credit", "card", "kad", "e-wallet", "ewallet", "tng", "touch n go",
    "grabpay", "boost", "shopeepay", "duitnow", "balance", "amount due",
    "amt due", "paid", "bayar", "item count", "no of item", "qty total",
    "total qty", "bilangan", "savings", "you saved", "jimat", "points",
    "mata ganjaran", "member", "invoice", "receipt", "resit", "cashier",
    "juruwang", "terminal", "pos ", "tel", "fax", "gst id", "sst id",
    "reg no", "co no", "thank", "terima kasih", "excl", "incl",
]
_DISCOUNT_WORDS = ["disc", "diskaun", "discount", "promo", "less", "potongan", "voucher", "coupon", "baucar"]
_TOTAL_RE = re.compile(
    rf"^(?!.*(?:sub|saving|jimat|qty|item|disc))(?:grand\s+|net\s+)?(?:total|jumlah)(?:\s+(?:amount|rm|incl\.?\s*sst|due|bayaran))*\b.*?(?P<amt>{MONEY})",
    re.IGNORECASE,
)
_DATE_RES = [
    (re.compile(r"\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})\b"), "dmy4"),
    (re.compile(r"\b(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})\b"), "ymd"),
    (re.compile(r"\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2})\b"), "dmy2"),
]


def _money(s: str) -> float:
    return round(float(s.replace(",", ".")), 2)


_SKIP_RE = re.compile(
    r"(?<![a-z])(?:" + "|".join(re.escape(w.strip()) for w in _SKIP_WORDS) + r")(?![a-z])",
    re.IGNORECASE,
)


def _is_skip(text: str) -> bool:
    return bool(_SKIP_RE.search(text))


# Barcodes where OCR read a few digits as look-alike letters: "O9555216592517", "Q4902430353229"
_NOISY_BARCODE = re.compile(r"(?<![A-Za-z0-9])(?=(?:[^\s]*\d){7})[0-9OQDIlSB]{8,14}(?![A-Za-z0-9])")
# a digit squeezed between letters is almost always a misread letter: L0TUSS, FE8REZE, M1LO
_DIGIT_AS_LETTER = {"0": "O", "8": "B", "1": "I", "5": "S"}
_DIGIT_IN_WORD = re.compile(r"(?<=[A-Za-z])[0815](?=[A-Za-z])")

# Thermal-printer fonts draw a narrow "W" that OCR reads as U / V / Y / VV ("BAUANG", "CENDAYAN").
# Words containing W that turn up on Malaysian grocery receipts; a token that becomes one of these
# by swapping a single U/V/Y/VV for W is corrected. Unknown words (brands) are left alone.
_W_WORDS = {
    "BAWANG", "CENDAWAN", "SAWI", "WANGI", "TEOW", "WAJIK", "WAP",
    "SWEET", "WATER", "WHITE", "WHOLE", "WHEAT", "WINGS", "WING", "BROWN", "FLOWER", "POWDER", "SNOW",
    "WASH", "WIPES", "WIPE", "WAFER", "WAFERS", "KIWI", "WALLS", "WONDER", "WOOL", "WAX", "WRAP",
    "STRAWBERRY", "STRAWB", "SWISS", "WORCESTER", "WATERMELON", "WEDGES", "WHIP", "WHIPPING",
    "WALNUT", "CASHEW", "SANDWICH", "NEW", "TWIN", "TWIST", "WINE", "WARM", "SWEETCORN", "SOW",
    "DOWNY", "SOFTWASH", "WAREHOUSE", "WEIGHT", "WGT", "WT", "SWAN", "SWALLOW", "WARNA", "WONTON",
    "WOK", "WORLD", "WOW", "WIN", "WEDANG", "WAJAN",
}
_KNOWN = _W_WORDS | {"UBI", "KENTANG", "MERAH", "PUTIH", "PISANG", "CAVENDISH", "LOTUSS", "AYAM", "DAGING",
                    "TELUR", "SUSU", "ROTI", "BERAS", "GULA", "GARAM", "MINYAK", "SAYUR", "BUAH", "IKAN",
                    "KUEY", "KUAY", "YOGURT", "JUICE", "VANILLA", "VINEGAR", "UHT"}


def _fix_w(token: str) -> str:
    up = token.upper()
    if len(up) < 3 or up in _KNOWN or not up.isalpha():
        return token
    candidates = set()
    for i, ch in enumerate(up):
        if ch in "UVY":
            candidates.add(up[:i] + "W" + up[i + 1:])
        if up[i:i + 2] == "VV":
            candidates.add(up[:i] + "W" + up[i + 2:])
    hits = candidates & _W_WORDS
    if len(hits) != 1:
        return token
    fixed = hits.pop()
    return fixed if token.isupper() else fixed.capitalize()


def _clean_name(name: str) -> str:
    name = _BARCODE.sub(" ", name)
    name = _NOISY_BARCODE.sub(" ", name)
    name = re.sub(r"^\s*\d{1,3}\s+(?=[A-Za-z])", "", name)  # leading line number
    name = _DIGIT_IN_WORD.sub(lambda m: _DIGIT_AS_LETTER[m.group(0)], name)
    name = re.sub(r"[A-Za-z]+", lambda m: _fix_w(m.group(0)), name)
    name = re.sub(r"\s+", " ", name).strip(" -:.*")
    return name


# name used for a priced line whose item name OCR couldn't read
UNREADABLE = "UNREADABLE ITEM"


@dataclass
class ReceiptLine:
    raw_name: str
    quantity: float
    unit_price: Optional[float]
    line_total: float
    is_discount: bool = False
    unit: Optional[str] = None  # "kg" when sold by weight (quantity = kg, unit_price = per kg)


@dataclass
class ParsedReceipt:
    store_name: Optional[str] = None
    purchased_at: Optional[str] = None
    total: Optional[float] = None
    lines: List[ReceiptLine] = field(default_factory=list)
    raw_text: str = ""

    def to_dict(self) -> dict:
        d = asdict(self)
        d["items_sum"] = round(sum(l.line_total for l in self.lines), 2)
        return d


def _find_date(rows: List[str]) -> Optional[str]:
    for row in rows:
        for rx, kind in _DATE_RES:
            m = rx.search(row)
            if not m:
                continue
            a, b, c = (int(x) for x in m.groups())
            try:
                if kind == "ymd":
                    d = date(a, b, c)
                elif kind == "dmy4":
                    d = date(c, b, a)
                else:
                    d = date(2000 + c, b, a)
            except ValueError:
                continue
            if 2000 <= d.year <= 2100:
                return d.isoformat()
    return None


def _find_store(rows: List[str]) -> Optional[str]:
    for row in rows[:5]:
        letters = sum(ch.isalpha() for ch in row)
        if letters >= 3 and not re.search(r"\d{5,}", row) and not _DATE_RES[0][0].search(row):
            return row.strip()[:80]
    return None


def _weighed(qty: float, unit: Optional[str], unit_price: float) -> Tuple[float, float, Optional[str]]:
    """Weights are kept in kg: "385 G X 5.99" -> 0.385 kg (scales print the price per kg).
    A fractional count with no unit ("0.532 X 6.90") can only be a weight."""
    u = (unit or "").upper()
    if u == "G":
        return round(qty / 1000, 3), unit_price, "kg"
    if u == "KG" or (not u and qty != int(qty)):
        return qty, unit_price, "kg"
    return qty, unit_price, None


def parse_rows(rows: List[str]) -> ParsedReceipt:
    out = ParsedReceipt(raw_text="\n".join(rows))
    out.store_name = _find_store(rows)
    out.purchased_at = _find_date(rows)

    pending_qty: Optional[Tuple[float, float, Optional[str]]] = None  # qty line seen before its item
    pending_name: Optional[str] = None  # name line seen before its price line
    reached_total = False

    for row in rows:
        text = row.strip()
        if not text:
            continue

        tm = _TOTAL_RE.search(text)
        if tm:
            # receipts may print several totals (excl./incl. SST, after
            # rounding); the largest one is what was actually charged
            amt = _money(tm.group("amt"))
            out.total = amt if out.total is None else max(out.total, amt)
            reached_total = True
            continue
        if reached_total:
            # everything after TOTAL is payment / change / footer
            continue
        if _is_skip(text):
            pending_name = None
            continue

        qm = _QTY.search(text)
        pm = _TRAILING_PRICE.match(text)

        # Row that is only a quantity spec, e.g. "2 X 3.49    6.98" or "2 @ 3.49"
        if qm:
            before = _clean_name(text[: qm.start()])
            qty = round(float(qm.group("qty").replace(",", ".")), 3)
            unit_price = _money(qm.group("unit_price"))
            qty, unit_price, unit = _weighed(qty, qm.group("unit"), unit_price)
            tail = text[qm.end():]
            tail_price = re.search(rf"({MONEY})\s*-?\s*[A-Z*]{{0,2}}\s*$", tail, re.IGNORECASE)
            if not re.search(r"[A-Za-z]{2,}", before.replace("RM", "")):
                total = _money(tail_price.group(1)) if tail_price else round(qty * unit_price, 2)
                if pending_name:
                    out.lines.append(ReceiptLine(pending_name, qty, unit_price, total, unit=unit))
                    pending_name = None
                elif out.lines and out.lines[-1].quantity == 1 and abs(out.lines[-1].line_total - total) < 0.011:
                    # qty line printed after the item: refine it
                    out.lines[-1].quantity = qty
                    out.lines[-1].unit_price = unit_price
                    out.lines[-1].unit = unit
                elif out.lines and out.lines[-1].unit_price is None and not tail_price:
                    out.lines[-1].quantity = qty
                    out.lines[-1].unit_price = unit_price
                    out.lines[-1].unit = unit
                elif tail_price:
                    # complete qty line whose item name wasn't readable (OCR missed that row):
                    # keep it so the money isn't lost; the name is filled in later or by the user
                    out.lines.append(ReceiptLine(UNREADABLE, qty, unit_price, total, unit=unit))
                else:
                    pending_qty = (qty, unit_price, unit)
                continue
            # name + qty on same row
            total = _money(tail_price.group(1)) if tail_price else round(qty * unit_price, 2)
            out.lines.append(ReceiptLine(before, qty, unit_price, total, unit=unit))
            pending_name = None
            continue

        if pm:
            name = _clean_name(pm.group("body"))
            price = _money(pm.group("price"))
            is_neg = price < 0 or bool(pm.group("neg"))
            if not re.search(r"[A-Za-z]{2,}", name):
                # bare price on its own row -> belongs to a name we saw before
                if pending_name:
                    name = pending_name
                else:
                    continue
            pending_name = None
            is_discount = is_neg or any(w in name.lower() for w in _DISCOUNT_WORDS)
            if is_discount:
                price = -abs(price)
            qty, unit_price, unit = 1.0, None, None
            if pending_qty and not is_discount:
                # only if the numbers agree (3 x 0.95 = 2.85); otherwise it belonged to something else
                if abs(round(pending_qty[0] * pending_qty[1], 2) - price) < 0.011:
                    qty, unit_price, unit = pending_qty
                pending_qty = None
            out.lines.append(ReceiptLine(name, qty, unit_price, price, is_discount, unit))
            continue

        # text-only row: maybe an item name whose price is on the next row
        cleaned = _clean_name(text)
        if re.search(r"[A-Za-z]{2,}", cleaned) and len(cleaned) <= 60:
            pending_name = cleaned

    return out


def parse_boxes(boxes: Iterable[Box]) -> ParsedReceipt:
    return parse_rows(group_rows(boxes))
