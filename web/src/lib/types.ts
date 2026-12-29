export type ListStatus = "planning" | "shopping" | "done";
export type ReceiptStatus = "uploaded" | "processing" | "review" | "confirmed" | "failed";

export interface Household {
  id: string;
  name: string;
  invite_code: string;
  keep_receipt_images: boolean;
  /** set on someone's private space (whose it is); null for shared households */
  personal_of: string | null;
}

export interface Member {
  household_id: string;
  user_id: string;
  display_name: string;
  role: "owner" | "member";
}

export interface List {
  id: string;
  household_id: string;
  title: string;
  status: ListStatus;
  store_name: string | null;
  /** the day it's for, yyyy-mm-dd: everyone is reminded that morning */
  shop_on: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface Category {
  id: string;
  household_id: string;
  name: string;
  /** built-in key for keyword auto-guessing; null for user-made categories */
  slug: string | null;
  position: number;
}

export interface ListItem {
  id: string;
  list_id: string;
  household_id: string;
  name: string;
  quantity: number;
  unit: string | null;
  note: string | null;
  /** household category (aisle); null = uncategorised */
  category_id: string | null;
  checked: boolean;
  checked_by: string | null;
  checked_at: string | null;
  unit_price: number | null;
  line_total: number | null;
  position: number;
  created_at: string;
}

export interface Receipt {
  id: string;
  household_id: string;
  list_id: string | null;
  storage_path: string | null;
  status: ReceiptStatus;
  store_name: string | null;
  /** the store line as the reader saw it (what a correction is learned against) */
  store_raw: string | null;
  /** a long receipt's other photos, after storage_path (top to bottom) */
  extra_paths: string[];
  purchased_at: string | null;
  total: number | null;
  error: string | null;
  /** when the photo was handed to the (slow, background) OCR service */
  ocr_queued_at: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export interface ReceiptLine {
  id: string;
  receipt_id: string;
  household_id: string;
  position: number;
  raw_name: string;
  item_name: string | null;
  quantity: number;
  unit_price: number | null;
  line_total: number;
  is_discount: boolean;
  /** "kg" when sold by weight: quantity is the weight and unit_price the price per kg */
  unit: WeightUnit | null;
  matched_item_id: string | null;
  match_score: number | null;
  excluded: boolean;
}

export type WeightUnit = "kg";

/** Shape returned by the Python OCR service */
export interface OcrResult {
  store_name: string | null;
  /** the receipt's top lines as printed (newer readers), to recognise a known store anywhere in them */
  header?: string[];
  purchased_at: string | null;
  total: number | null;
  items_sum: number;
  raw_text: string;
  lines: {
    raw_name: string;
    quantity: number;
    unit_price: number | null;
    line_total: number;
    is_discount: boolean;
    unit?: WeightUnit | null; // older OCR builds don't send it
  }[];
}
