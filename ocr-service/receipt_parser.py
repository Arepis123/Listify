"""Turn OCR text boxes from a supermarket receipt into structured lines.

Kept free of OCR dependencies so it can be unit-tested on its own.
Tuned for Malaysian receipts (RM, SST, rounding adjustment, English/Malay).
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher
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


def _slope(boxes: Sequence[Box]) -> float:
    """How much the lines of text climb or fall across the photo (0 when it's straight), going by
    the boxes long enough to tell."""
    slopes = []
    for pts, _text, _conf in boxes:
        (x0, y0), (x1, y1), (_, y2) = pts[0], pts[1], pts[2]
        if x1 - x0 >= 4 * abs(y2 - y1) > 0:
            slopes.append((y1 - y0) / (x1 - x0))
    return median(slopes) if len(slopes) >= 3 else 0.0


def group_rows(boxes: Iterable[Box]) -> List[str]:
    """Merge OCR boxes that sit on the same visual line, left to right.

    OCR engines usually return the item name and its price as separate boxes,
    so we need to stitch them back together by vertical position.
    """
    frags: List[_Frag] = []
    boxes = [b for b in boxes if (b[1] or "").strip()]
    slope = _slope(boxes)
    for pts, text, _conf in boxes:
        text = text.strip()
        xs = [p[0] for p in pts]
        # as if the photo had been taken straight: a price would otherwise drift to the row below
        mid = slope * sum(xs) / len(xs)
        ys = [p[1] - mid for p in pts]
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
# printed after a price: a tax code (S, Z, SR, T, *) or Econsave's "^"
_TAX_CODE = r"[A-Z*^~'\"]{1,2}"
# price at end of line, optionally followed by a tax code
_TRAILING_PRICE = re.compile(
    rf"^(?P<body>.*?)\s*(?:RM\s*)?(?P<price>{MONEY})\s*(?P<neg>-)?\s*(?:{_TAX_CODE})?\s*$",
    re.IGNORECASE,
)
# "2 X 3.49", "2 @ 3.49", "2x RM3.49", "0.532 KG X 12.90", and OCR's stray dot: "3.@ 0.95"
_QTY = re.compile(
    rf"(?P<qty>\d+(?:[.,]\d{{1,3}})?)[.,]?\s*(?P<unit>KG|G|PCS|PC|EA|UNIT)?\s*[X@*]\s*(?:RM\s*)?(?P<unit_price>{MONEY})",
    re.IGNORECASE,
)
_BARCODE = re.compile(r"\b\d{8,14}\b")
# Econsave prints two rows per item, the name under its code: "ITEM # 9551234567890  1  12.50 ^"
# then "BERAS WANGI 5KG". The lone "1" is often missed, and on a tilted photo the price can land on
# the name's row instead.
_ITEM_CODE_ROW = re.compile(
    rf"^\W*(?:[I1L|]\s?)?TEM\s*[#*]?\s*[0-9OQDIlSB]{{5,14}}(?![0-9])\s*(?:(?P<qty>-?\d{{1,3}})(?=\s|$))?\s*(?:(?P<price>{MONEY})\s*(?P<neg>-)?\s*(?:{_TAX_CODE})?)?\s*$",
    re.IGNORECASE,
)
# the end of the items: never the name of the item above it
_SUMMARY_ROW = re.compile(r"^\W*(?:sub[\s-]*total|(?:grand|net)\s+total|total\b|jumlah|rounding|round\s+adj|pelarasan|payment|bayaran)", re.IGNORECASE)

_SKIP_WORDS = [
    "subtotal", "sub total", "sub-total", "total", "jumlah", "cash", "tunai",
    "change", "baki", "rounding", "pelarasan", "round adj", "sst", "gst",
    "service tax", "cukai", "tax", "tender", "visa", "master", "mastercard",
    "debit", "credit", "card", "kad", "e-wallet", "ewallet", "tng", "touch n go",
    "grabpay", "boost", "shopeepay", "duitnow", "balance", "amount due",
    "amt due", "paid", "payment", "bayar", "item count", "no of item", "qty total",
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
    name = re.sub(r"\s+", " ", name).strip(" -:.*").rstrip(" (")  # cut off by the printer: "MILK 3 BIB 6("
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
    header: List[str] = field(default_factory=list)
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


# How many lines at the top of a receipt can hold the store's name (logo text, company, branch).
HEADER_ROWS = 8

# Top-of-receipt lines that are never the store: address, phone, tax / company numbers, titles.
_NOT_STORE = re.compile(
    r"\b(lot|jalan|jln|taman|tmn|lorong|lrg|persiaran|psn|bandar|bdr|kampung|kg|seksyen|section|"
    r"no\.|level|aras|tingkat|blok|block|tel|telefon|phone|fax|hp|gst|sst|tin|reg|co\.?\s*no|"
    r"company\s*no|roc|tax\s+invoice|invoice|receipt|resit|cashier|kaunter|counter|welcome|"
    r"selamat|www\.|https?:|@|\.com)\b"
    r"|\d{2,}-\d{3,}",  # phone numbers: 03-1234 5678
    re.IGNORECASE,
)
# a company number printed after the name: "JIMART SDN BHD (123456-A)", "(201801012345)"
_REG_NO = re.compile(r"\(\s*\d[\d\s-]*[A-Z]?\s*\)", re.IGNORECASE)


# column titles above the items ("QTY DESCRIPTION AMOUNT"): never a store's name
_COLUMN_WORDS = {"qty", "kuantiti", "kuantity", "description", "desc", "item", "items", "price", "harga",
                 "amount", "amt", "jumlah", "rm", "unit", "perkara", "barang", "total", "no", "sku", "code"}


def _is_column_titles(row: str) -> bool:
    words = re.findall(r"[a-z]+", row.lower())
    return bool(words) and all(w in _COLUMN_WORDS for w in words)


def _header_rows(rows: List[str]) -> List[str]:
    """The lines above the first priced item (at most HEADER_ROWS): where the store's name is.
    On a photo cut off at the top this can be empty, or start with an item: a line followed by a
    price row with no name of its own ("BAWANG MERAH" / "0.385 KG X 5.99 2.31") is that item's
    name, not the store's."""
    out = []
    for row in rows[:HEADER_ROWS]:
        text = row.strip()
        if _TRAILING_PRICE.match(text) or _QTY.search(text):
            qm = _QTY.search(text)
            pm = _TRAILING_PRICE.match(text)
            before = text[: qm.start()] if qm else (pm.group("body") if pm else text)
            if out and not re.search(r"[A-Za-z]{2,}", before.replace("RM", "")):
                out.pop()  # the line above was this row's item name
            break
        if not _is_column_titles(text):
            out.append(row)
    return out


def _store_candidate(row: str) -> Optional[str]:
    """The line without a company number, if it can be a store's name (else None)."""
    text = _REG_NO.sub("", row).strip()
    letters = sum(ch.isalpha() for ch in text)
    if letters >= 3 and not re.search(r"\d{5,}", text) and not _DATE_RES[0][0].search(text) \
            and not _NOT_STORE.search(text):
        return text[:80]
    return None


def _find_store(rows: List[str]) -> Optional[str]:
    """The first line near the top that looks like a name, not an address / phone / tax line.
    Returned as printed; the web app tidies it and matches it to the household's stores."""
    for row in _header_rows(rows):
        name = _store_candidate(row)
        if name:
            return name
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
    # the top lines as printed, so the app can recognise a store it knows anywhere in the header
    out.header = [n for n in (_store_candidate(r) for r in _header_rows(rows)) if n]
    out.purchased_at = _find_date(rows)

    pending_qty: Optional[Tuple[float, float, Optional[str]]] = None  # qty line seen before its item
    pending_name: Optional[str] = None  # name line seen before its price line
    # "ITEM # code" row seen: (quantity, price if it was on that row). Its name is on the next row
    pending_item: Optional[Tuple[float, Optional[float]]] = None
    reached_total = False

    def add_item(name: str, qty: float, price: float) -> None:
        # it has a product code, so only a minus makes it a discount ("SEEDLESS GRAPES" isn't one)
        unit_price = round(price / qty, 2) if qty > 1 and price > 0 else None
        out.lines.append(ReceiptLine(name, qty, unit_price, price, price < 0))

    def item_without_name() -> None:
        """The row under an item's code couldn't be read: keep the item so its money isn't lost."""
        nonlocal pending_item
        if pending_item and pending_item[1] is not None:
            add_item(UNREADABLE, pending_item[0], pending_item[1])
        pending_item = None

    for row in rows:
        text = row.strip()
        if not text:
            continue

        if not reached_total:
            im = _ITEM_CODE_ROW.match(text)
            if im or _SUMMARY_ROW.match(text):
                item_without_name()
            if im:
                price = _money(im.group("price")) if im.group("price") else None
                if price is not None and im.group("neg"):
                    price = -abs(price)
                pending_item = (float(abs(int(im.group("qty") or 1)) or 1), price)
                pending_name = pending_qty = None
                continue
            if pending_item:
                # a name whatever words are in it: "MASTER FOODS CAYENNE" isn't a card payment
                qty, price = pending_item
                pm = _TRAILING_PRICE.match(text)
                if pm:
                    text = pm.group("body")
                    if price is None:
                        price = _money(pm.group("price"))
                        text = re.sub(r"\s1$", "", text)  # the quantity came down with the price
                name = _clean_name(text)
                if price is not None:
                    add_item(name if re.search(r"[A-Za-z]{2,}", name) else UNREADABLE, qty, price)
                    pending_item = None
                elif re.search(r"[A-Za-z]{2,}", name):
                    pending_item, pending_name = None, name  # its price may still be on the next row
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
            tail_price = re.search(rf"({MONEY})\s*-?\s*(?:{_TAX_CODE})?\s*$", tail, re.IGNORECASE)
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


# ---------------------------------------------------------------- long receipts in parts

def _norm(row: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", row.upper())


def _same_row(a: str, b: str) -> bool:
    """The same printed line, read twice (once per photo): tolerate small OCR differences."""
    na, nb = _norm(a), _norm(b)
    if not na or not nb:
        return False
    return na == nb or (min(len(na), len(nb)) >= 6 and SequenceMatcher(None, na, nb).ratio() >= 0.85)


def _distinctive(row: str) -> bool:
    """A single overlapping line is only trusted if it can't easily occur twice."""
    return len(_norm(row)) >= 10 and bool(re.search(MONEY, row))


def _overlap(a: List[str], b: List[str]) -> int:
    """How many lines at the end of a are repeated at the start of b."""
    for k in range(min(len(a), len(b), 20), 0, -1):
        if all(_same_row(a[len(a) - k + i], b[i]) for i in range(k)) and (k >= 2 or _distinctive(b[0])):
            return k
    return 0


def split_receipts(parts: List[List[str]]) -> List[List[List[str]]]:
    """The photos of each receipt. They're meant to be parts of one long receipt, but people also
    add a second receipt this way (one trip paid in two goes). Nothing is sold after the TOTAL, so
    items on the next photo that don't overlap with this one are another receipt's, unless it ends
    in the same total (the bottom photographed twice)."""
    receipts: List[List[List[str]]] = []
    for part in parts:
        if receipts:
            before = join_parts(receipts[-1])
            done, new = parse_rows(before), parse_rows(part)
            if done.total is not None and done.lines and new.lines and new.total != done.total \
                    and not _best_overlap(before, part)[0]:
                receipts.append([part])
                continue
            receipts[-1].append(part)
        else:
            receipts.append([part])
    return receipts


def parse_parts(parts: List[List[str]]) -> ParsedReceipt:
    """Read photos as one receipt. If they turn out to be several, their items and totals are added up."""
    read = [parse_rows(join_parts(p)) for p in split_receipts(parts)]
    if not read:
        return ParsedReceipt()
    out = read[0]
    for more in read[1:]:
        out.lines += more.lines
        out.raw_text += "\n" + more.raw_text
        out.purchased_at = out.purchased_at or more.purchased_at
        out.store_name = out.store_name or more.store_name
        # one total missing: the sum would look right but be too low, so say there's none
        out.total = round(out.total + more.total, 2) if out.total is not None and more.total is not None else None
    return out


def _best_overlap(rows: List[str], part: List[str]) -> Tuple[int, int, int]:
    """(lines both show, lines dropped from the end of rows, lines dropped from the start of part)"""
    best = (0, 0, 0)
    for cut_a in (0, 1):
        for cut_b in (0, 1):
            if cut_a >= len(rows) or cut_b >= len(part):
                continue
            k = _overlap(rows[: len(rows) - cut_a], part[cut_b:])
            if k > best[0]:
                best = (k, cut_a, cut_b)
    return best


def join_parts(parts: List[List[str]]) -> List[str]:
    """Rows of a long receipt photographed in parts (top to bottom), as one receipt: the lines
    both photos show where they overlap are kept once. A line cut in half at a photo's edge may be
    skipped to find the overlap. Without an overlap, the parts simply follow each other."""
    rows: List[str] = []
    for part in parts:
        if not rows:
            rows = list(part)
            continue
        k, cut_a, cut_b = _best_overlap(rows, part)
        if k:
            rows = rows[: len(rows) - cut_a] + part[cut_b + k:]
        else:
            rows = rows + list(part)
    return rows

