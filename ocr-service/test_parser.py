"""Run: python -m pytest  (or simply: python test_parser.py)"""
from receipt_parser import UNREADABLE, group_rows, join_parts, parse_parts, parse_rows, split_receipts


def _box(x0, y0, x1, y1, text):
    return ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], text, 0.9)


def test_group_rows_joins_name_and_price():
    boxes = [
        _box(300, 102, 360, 118, "6.98"),
        _box(10, 100, 200, 120, "MILO 1KG"),
        _box(10, 130, 150, 150, "ROTI GARDENIA"),
        _box(300, 131, 360, 149, "4.20"),
    ]
    assert group_rows(boxes) == ["MILO 1KG 6.98", "ROTI GARDENIA 4.20"]


def test_rows_of_a_tilted_photo():
    rows = [("GARDENIA ORIGINAL", "4.20"), ("TELUR GRED A 30S", "14.50"), ("MILO 1KG REFILL", "22.90"), ("TOTAL", "41.60")]
    for slope in (0, 0.07, -0.07):  # 4 degrees either way: 35 px across the receipt, rows are 30 px apart
        def tilted(x0, y0, x1, y1, text):
            y = lambda x, y: y + slope * x
            return ([[x0, y(x0, y0)], [x1, y(x1, y0)], [x1, y(x1, y1)], [x0, y(x0, y1)]], text, 0.9)
        boxes = [b for i, (n, p) in enumerate(rows) for b in
                 (tilted(0, i * 30, 200, i * 30 + 20, n), tilted(500, i * 30, 560, i * 30 + 20, p))]
        assert group_rows(boxes) == [" ".join(x) for x in rows], (slope, group_rows(boxes))


def test_typical_supermarket_receipt():
    rows = [
        "LOTUS'S STORES (MALAYSIA) SDN BHD",
        "Co. No 199401004484",
        "Tel: 03-1234 5678",
        "Date: 28/11/2026 18:42",
        "9555012345678 GARDENIA ORIGINAL 400G 4.20 S",
        "DUTCH LADY FULL CRM 1L 2 X 7.49 14.98 Z",
        "TELUR GRED A 30S 14.50 Z",
        "BANANA",
        "0.532 KG X 6.90 3.67 Z",
        "PROMO DISC -1.00",
        "DETERGENT DYNAMO 2.7KG",
        "28.90 S",
        "SUBTOTAL 64.25",
        "SST 6% 1.99",
        "ROUNDING ADJ -0.04",
        "TOTAL 66.20",
        "CASH 100.00",
        "CHANGE 33.80",
        "THANK YOU",
    ]
    r = parse_rows(rows)
    assert r.store_name == "LOTUS'S STORES (MALAYSIA) SDN BHD"
    assert r.purchased_at == "2026-11-28"
    assert r.total == 66.20
    got = [(l.raw_name, l.quantity, l.unit_price, l.line_total, l.is_discount) for l in r.lines]
    assert got == [
        ("GARDENIA ORIGINAL 400G", 1.0, None, 4.20, False),
        ("DUTCH LADY FULL CRM 1L", 2.0, 7.49, 14.98, False),
        ("TELUR GRED A 30S", 1.0, None, 14.50, False),
        ("BANANA", 0.532, 6.90, 3.67, False),  # weighed: unit "kg"
        ("PROMO DISC", 1.0, None, -1.00, True),
        ("DETERGENT DYNAMO 2.7KG", 1.0, None, 28.90, False),
    ], got
    assert [l.unit for l in r.lines] == [None, None, None, "kg", None, None]


def test_qty_line_after_item():
    rows = [
        "MYDIN",
        "MAGGI KARI 5S 5.80",
        "  2 @ 2.90",
        "SUGAR 1KG 2.85",
        "TOTAL RM 8.65",
    ]
    r = parse_rows(rows)
    assert [(l.raw_name, l.quantity, l.unit_price, l.line_total) for l in r.lines] == [
        ("MAGGI KARI 5S", 2.0, 2.90, 5.80),
        ("SUGAR 1KG", 1.0, None, 2.85),
    ]
    assert r.total == 8.65


def test_qty_line_before_item():
    rows = ["2 X 3.50", "COCA COLA 1.5L 7.00", "Jumlah 7.00"]
    r = parse_rows(rows)
    assert [(l.raw_name, l.quantity, l.unit_price, l.line_total) for l in r.lines] == [
        ("COCA COLA 1.5L", 2.0, 3.50, 7.00),
    ]
    assert r.total == 7.00


def test_total_savings_not_total_and_incl_sst_wins():
    rows = [
        "AEON",
        "APPLE FUJI 9.90",
        "TOTAL SAVINGS 2.00",
        "TOTAL EXCL SST 9.90",
        "TOTAL INCL SST 10.50",
    ]
    r = parse_rows(rows)
    assert [l.raw_name for l in r.lines] == ["APPLE FUJI"]
    assert r.total == 10.50



def test_lotus_thermal_font_misreads():
    # rows as OCR reads a Lotus's receipt: misread barcodes, 0/8 inside words, W read as U/Y
    rows = [
        "LOTUSS STORES (MALAYSIA) SDN BHD",
        "O9555216592517 L0TUSS SCE 8.99",
        "04902430353229 FE8REZE AM 9.90",
        "02125600000774 BAUANG MER 0.77",
        "O9555749500010 L0TUSS CENDAYAN ENOK",
        "3.@ 0.95 2.85",  # OCR adds a stray dot after the quantity
        "TOTAL 22.51",
    ]
    r = parse_rows(rows)
    assert [(l.raw_name, l.quantity, l.line_total) for l in r.lines] == [
        ("LOTUSS SCE", 1.0, 8.99),
        ("FEBREZE AM", 1.0, 9.90),
        ("BAWANG MER", 1.0, 0.77),
        ("LOTUSS CENDAWAN ENOK", 3.0, 2.85),
    ], r.lines
    assert r.lines[-1].unit_price == 0.95



def test_qty_line_without_name_is_kept_and_not_glued_to_next_item():
    rows = ["MC- BABY T 1.10", "3 @ 0.95 2.85", "CHINA CEND 1.99", "TOTAL 5.94"]
    r = parse_rows(rows)
    assert [(l.raw_name, l.quantity, l.unit_price, l.line_total) for l in r.lines] == [
        ("MC- BABY T", 1.0, None, 1.10),
        ("UNREADABLE ITEM", 3.0, 0.95, 2.85),
        ("CHINA CEND", 1.0, None, 1.99),
    ], r.lines

def test_name_fixes_leave_real_words_alone():
    from receipt_parser import _clean_name
    for keep in ["MILO 1KG", "GARDENIA 400G", "TELUR GRED A 30S", "DYNAMO 2.7KG", "KUEY TEOW",
                 "YOGURT", "JUICE", "100PLUS", "A4 PAPER", "UBI KENTANG"]:
        assert _clean_name(keep) == keep, keep
    assert _clean_name("BERAS UANGI 5KG") == "BERAS WANGI 5KG"
    assert _clean_name("SAVI") == "SAWI"




def test_weighed_items_keep_kg():
    rows = [
        "AEON",
        "BAWANG MERAH",
        "0.385 KG X 5.99 2.31",
        "CILI MERAH 250 G X 12.00 3.00",
        "HALIA",
        "0.212 X 9.90 2.10",
        "DUTCH LADY FULL CRM 1L 2 X 7.49 14.98",
        "BAWANG PUTIH 2.30",
        "TOTAL 24.69",
    ]
    got = [(l.raw_name, l.quantity, l.unit_price, l.line_total, l.unit) for l in parse_rows(rows).lines]
    assert got == [
        ("BAWANG MERAH", 0.385, 5.99, 2.31, "kg"),
        ("CILI MERAH", 0.25, 12.00, 3.00, "kg"),
        ("HALIA", 0.212, 9.90, 2.10, "kg"),
        ("DUTCH LADY FULL CRM 1L", 2.0, 7.49, 14.98, None),
        ("BAWANG PUTIH", 1.0, None, 2.30, None),  # no weight printed: priced per item
    ], got


def test_store_line_skips_address_phone_and_tax_lines():
    # logo printed as an image: the first text lines are company / address / phone
    rows = [
        "JIMART SUPERMARKET SDN BHD (123456-A)",
        "LOT 12, JALAN MERDEKA",
        "TAMAN MAJU, 43000 KAJANG",
        "TEL: 03-8736 1234",
        "SST ID: W10-1808-32000123",
        "TAX INVOICE",
        "ROTI 4.20",
        "TOTAL 4.20",
    ]
    r = parse_rows(rows)
    # the company number is dropped, the name kept; address, phone, tax lines are passed over
    assert r.store_name == "JIMART SUPERMARKET SDN BHD", r.store_name
    assert r.header == ["JIMART SUPERMARKET SDN BHD"], r.header  # stops before the first item
    # an address first is passed over for the name below it
    r = parse_rows(["NO. 5, JALAN SS2/24", "Mydin Mohamed Holdings", "Tel 03-1234 5678", "MILO 1KG 22.90", "TOTAL 22.90"])
    assert r.store_name == "Mydin Mohamed Holdings", r.store_name


def test_photo_cut_off_at_the_top_has_no_store():
    # no store printed in what was photographed: never take an item or the column titles for it
    for rows in (
        ["GARDENIA ORIGINAL 400G 4.20", "TELUR GRED A 30S 14.50", "TOTAL 18.70"],
        ["BAWANG MERAH", "0.385 KG X 5.99 2.31", "ROTI 4.20", "TOTAL 6.51"],
        ["QTY DESCRIPTION AMOUNT", "ROTI 4.20", "TOTAL 4.20"],
        ["DETERGENT DYNAMO 2.7KG", "28.90 S", "TOTAL 28.90"],
    ):
        r = parse_rows(rows)
        assert r.store_name is None and r.header == [], (rows[0], r.store_name, r.header)
        assert r.lines, rows[0]  # the items are still read
    # a real header still works when the first item is a 2-line one
    r = parse_rows(["MYDIN", "Tel 03-1234 5678", "BAWANG MERAH", "0.385 KG X 5.99 2.31", "TOTAL 2.31"])
    assert r.store_name == "MYDIN" and r.header == ["MYDIN"], (r.store_name, r.header)


def test_long_receipt_in_two_overlapping_photos():
    whole = [
        "LOTUS'S", "Date: 28/11/2026 18:42",
        "GARDENIA ORIGINAL 400G 4.20", "TELUR GRED A 30S 14.50", "DUTCH LADY FULL CRM 1L 2 X 7.49 14.98",
        "BANANA", "0.532 KG X 6.90 3.67", "MILO 1KG 22.90", "MAGGI KARI 5S 5.80", "SUGAR 1KG 2.85",
        "TOTAL 68.90",
    ]
    # two photos sharing three lines; the second reads one of them slightly differently
    top = whole[:8]
    bottom = ["DUTCH LADY FULL CRM 1L 2 X 7.49 14.98", "BANANA", "0.532 KG X 6.90 3.67", "MIL0 1KG 22.90",
              "MAGGI KARI 5S 5.80", "SUGAR 1KG 2.85", "TOTAL 68.90"]
    joined = join_parts([top, bottom])
    assert joined == whole, joined
    r = parse_rows(joined)
    assert r.store_name == "LOTUS'S" and r.total == 68.90
    assert abs(sum(l.line_total for l in r.lines) - 68.90) < 0.01, [(l.raw_name, l.line_total) for l in r.lines]

    # a line sliced in half at the bottom edge of the first photo is skipped
    assert join_parts([top + ["MILO 1K"], bottom[1:]]) == whole

    # no overlap at all (photos taken edge to edge): one after the other
    assert join_parts([whole[:5], whole[5:]]) == whole
    # a short, common line isn't taken for an overlap on its own
    assert join_parts([["A 2.90", "1 X 2.90"], ["1 X 2.90", "B 3.10"]]) == ["A 2.90", "1 X 2.90", "1 X 2.90", "B 3.10"]
    # three parts
    assert join_parts([whole[:5], whole[3:9], whole[7:]]) == whole


ECONSAVE_1 = [
    "ECONSAVE", "ECONSAVE CASH & CARRY (XX) SDN.", "BHD.", "Date : 14/11/2026 10:02",
    "Description Qty Amt(RM)",
    "ITEM # 9551000000017 1 31.90 ^", "BERAS WANGI 5KG(",
    "ITEM # 9551000000024 6.40", "ROTI PUTIH",  # the lone 1 wasn't read
    "ITEM #078000000031 2 9.80^", "KICAP MANIS 340G",
    "ITEM # 93000048", "MASTER FOODS PAPRIKA 11.20",  # tilted: the price is on the name's row
    "ITEM # 2000050000000 1 8.75", "SEEDLESS GRAPES",
    "TOTAL : 68.05", "Payment :-", "MASTER 68.05", "CARD NO.: 000000XXXXXX0000 68.05",
]
ECONSAVE_2 = [
    "ECONSAVE CASH & CARRY (XX) SDN.", "BHD.", "Date 14/11/2026 10:04", "Description Qty Amt(RM)",
    "ITEM # 9551000000062 1 12.30^", "SOS CILI 500G",
    "ITEM # 2000070000000 1 18.41", "AYAM SEGAR",
    "SUBTOTAL : 30.71", "ROUNDING ADJ : -0.01", "TOTAL : 30.70", "Payment :-", "VISA 30.70",
]


def test_name_under_the_item_code():
    r = parse_rows(ECONSAVE_1)
    assert [(l.raw_name, l.quantity, l.unit_price, l.line_total, l.is_discount) for l in r.lines] == [
        ("BERAS WANGI 5KG", 1, None, 31.90, False), ("ROTI PUTIH", 1, None, 6.40, False),
        ("KICAP MANIS 340G", 2, 4.90, 9.80, False), ("MASTER FOODS PAPRIKA", 1, None, 11.20, False),
        ("SEEDLESS GRAPES", 1, None, 8.75, False),
    ], r.lines
    assert (r.store_name, r.purchased_at, r.total) == ("ECONSAVE", "2026-11-14", 68.05)

    # names that couldn't be read: the money is kept, and nothing else becomes the name
    r = parse_rows(["ITEM # 9551000000017 1 5.00", "ITEM # 9551000000024 1 6.00", "GULA 1KG",
                    "ITEM # 9551000000031 1 7.00", "SUBTOTAL : 18.00", "TOTAL : 18.00"])
    assert [(l.raw_name, l.line_total) for l in r.lines] == [(UNREADABLE, 5), ("GULA 1KG", 6), (UNREADABLE, 7)], r.lines
    assert r.total == 18

    # tilted further: quantity and price both on the name's row; or on a row of their own
    r = parse_rows(["ITEM # 9551000000017", "GULA 1KG 1 2.85", "ITEM # 9551000000024", "TELUR", "12.60", "TOTAL 15.45"])
    assert [(l.raw_name, l.quantity, l.line_total) for l in r.lines] == [("GULA 1KG", 1, 2.85), ("TELUR", 1, 12.60)], r.lines

    # a letter missed
    r = parse_rows(["TEM # 9551000000017 5.90^", "GULA 1KG", "TOTAL 5.90"])
    assert [(l.raw_name, l.line_total) for l in r.lines] == [("GULA 1KG", 5.90)], r.lines

    # returned item
    r = parse_rows(["ITEM # 9551000000017 -1 -5.00", "GULA 1KG", "TOTAL 0.00"])
    assert [(l.quantity, l.line_total, l.is_discount) for l in r.lines] == [(1, -5, True)], r.lines


def test_two_receipts_sent_as_parts_are_added_up():
    r = parse_parts([ECONSAVE_1, ECONSAVE_2])
    assert r.total == 98.75 and len(r.lines) == 7, r
    assert abs(sum(l.line_total for l in r.lines) - r.total) < 0.02
    assert (r.store_name, r.purchased_at) == ("ECONSAVE", "2026-11-14")
    # the second one in two photos itself; and three receipts
    assert [len(x) for x in split_receipts([ECONSAVE_1, ECONSAVE_2[:6], ECONSAVE_2[4:]])] == [1, 2]
    assert parse_parts([ECONSAVE_1, ECONSAVE_2[:6], ECONSAVE_2[4:]]).total == 98.75
    assert len(split_receipts([ECONSAVE_1, ECONSAVE_2, ["KEDAI ALI", "GULA 2.85", "TOTAL 2.85"]])) == 3

    # still one receipt: parts with and without an overlap, only the footer on the second photo,
    # and the bottom photographed twice
    one = lambda *parts: len(split_receipts(list(parts))) == 1
    assert one(ECONSAVE_1[:9], ECONSAVE_1[7:]) and parse_parts([ECONSAVE_1[:9], ECONSAVE_1[7:]]).total == 68.05
    assert one(ECONSAVE_1[:9], ECONSAVE_1[9:])
    assert one(ECONSAVE_1, ["Payment :-", "MASTER 68.05", "THANK YOU"])
    assert one(ECONSAVE_1, ["R0TI PUTlH", "SEEDLES GRAPE", "ITEM # 2000050000000 1 8.75", "GRAPES", "TOTAL : 68.05"])
    assert parse_parts([ECONSAVE_1]).total == 68.05


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
