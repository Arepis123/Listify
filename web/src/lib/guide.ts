// Settings → How Listify works: what each feature does and how to use it. Text only, so it can be
// checked by guide.test.ts, which also makes sure every button named here exists in the app.
//
// In steps and tips, **Start shopping** is a button or label exactly as the app writes it, and
// {plus} is one of the ICONS below.
import { KEEP_DAYS } from "./export-period";

/** Icon buttons the guide mentions, with what a screen reader says for them */
export const ICONS = {
  plus: "the plus button", minus: "the minus button", more: "the three dots", tag: "the tag",
  remove: "the cross", weight: "the weight button", pencil: "the pencil", grip: "the handle",
  trash: "the bin", back: "the left arrow", next: "the right arrow",
} as const;

export interface HowTo {
  id: string;
  title: string;
  steps: string[];
  tip?: string;
  /** what you type -> what Listify makes of it */
  examples?: [string, string][];
  /** something to try or look at, below the steps */
  demo?: "plan" | "shop" | "receipt-line";
  /** the screen it's about */
  link?: { href: string; label: string };
  /** other words people may search for, in English and Malay */
  words?: string;
}

export interface Topic {
  id: string;
  group: string;
  title: string;
  summary: string;
  howTos: HowTo[];
}

const LISTS = { href: "/", label: "Open Lists" };
const SPENDING = { href: "/spending", label: "Open Spending" };
const PRICES = { href: "/prices", label: "Open Prices" };

export const GUIDE: Topic[] = [
  {
    id: "plan", group: "Every trip", title: "Plan a list", summary: "Items, amounts, notes and cost",
    howTos: [
      {
        id: "new-list", title: "Start a new list", link: LISTS, words: "create make senarai baru buat kedai",
        steps: [
          "On **Lists**, tap {plus} at the top, then **New list**.",
          "Give it a name, or leave it empty to use today's date.",
          "Pick the store and the shopping day if you know them, then tap **Create list**.",
        ],
        tip: "With a store chosen, items are grouped in that store's aisle order, and the cost is worked out from its prices first.",
      },
      {
        id: "shopping-day", title: "Set a shopping day and get a reminder", link: LISTS,
        words: "date when plan schedule calendar remind alert hari tarikh bila peringatan ingatkan",
        steps: [
          "Open the list, tap {more}, then **Set shopping day**. You can also pick it when you start a new list.",
          "Tap a day in the coming week, or **Another day** for the calendar, then **Save**.",
          "At about 8 am that day, everyone in the household gets a notification with the list.",
        ],
        tip: "Lists with a day come first on **Lists**, soonest on top. To remove the day, tap it again, then **Save**. The reminder needs **Shopping day** to be on: see “Turn on notifications”.",
      },
      {
        id: "add-items", title: "Add items and amounts", link: LISTS, words: "quantity kg type tambah barang kuantiti",
        steps: [
          "Type in the box at the top of the list, then tap **Add**.",
          "Names you've used before come up as you type. Tap one to fill it in.",
          "Write the amount together with the name, like this:",
        ],
        examples: [["2 milk", "Milk ×2"], ["1.5 kg chicken", "Chicken ×1.5 kg"], ["roti x3", "Roti ×3"]],
        tip: "An item that's already on the list never gets a second line. If you type an amount, it's added to what's there.",
      },
      {
        id: "running-low", title: "Add what's running low", link: LISTS,
        words: "suggest suggestion usual regular due again predict habis nak habis cadangan biasa beli",
        steps: [
          "Open a list you're planning. If something you often buy has probably run out, it says **Running low?**",
          "Tap that line to see what, when you last bought it and how long it usually lasts.",
          "Tap {plus} to add one to the list, or {remove} if you don't need it.",
        ],
        tip: "It learns from finished trips, and needs an item to be bought at least twice. With a shopping day set, it looks at what will have run out by then. One thing under two names, such as Eggs and Telur, counts as two: see “Merge one item saved under two names”.",
      },
      {
        id: "paste-list", title: "Paste a whole list", link: LISTS, words: "whatsapp copy message chat import tampal salin",
        steps: [
          "Copy the message, for example from WhatsApp.",
          "Open the list, tap {more}, then **Paste a list**.",
          "Paste it in. Listify shows the items it found; untick any you don't want.",
          "Tap the button below to add them.",
        ],
        examples: [
          ["- 2 susu (yang biru)", "Susu ×2, note: yang biru"],
          ["ayam 1kg", "Ayam ×1 kg"],
          ["Sayur: bayam, kangkung", "Bayam and Kangkung"],
        ],
        tip: "One item per line, or separated by commas. Bullets, and the names and times from a chat, are left out.",
      },
      {
        id: "change-items", title: "Change, move or delete an item", demo: "plan",
        words: "edit rename note quantity category swipe drag hold reorder remove undo ubah nota padam buang",
        steps: [
          "Tap {minus} or {plus} beside an item to change its amount.",
          "Tap its name to rename it or add a note, such as “the blue packet”.",
          "Press and hold it, then drag to move it. Drop it among another category's items to put it there. {tag} changes the category too.",
          "Swipe it left to delete it. On a computer, click {remove}.",
        ],
        tip: "Names, notes and amounts can only be changed while planning. If you've started shopping, tap {more}, then **Back to planning**.",
      },
      {
        id: "estimate", title: "See what a list will cost", link: LISTS, words: "estimate price total budget about anggaran harga kos",
        steps: [
          "Add items you've bought before. The list shows about how much they'll cost, from the last price you paid.",
          "Tap {more}, then **Choose store**, to use that store's prices first.",
          "If you've set a monthly budget, what's left of it is shown next to the cost.",
        ],
        tip: "An item you've never bought with a receipt has no price yet, so it isn't counted. The list says how many there are.",
      },
      {
        id: "reuse", title: "Use an old list again", link: LISTS, words: "duplicate copy repeat past ulang salin lama",
        steps: [
          "Open a trip under **Past trips**.",
          "Tap {more}, then **Duplicate**.",
          "A new list opens with what you bought that time, ready to change.",
        ],
        tip: "The old trip stays as it was. To find one, use the search button at the top of **Lists**: it looks at list names.",
      },
      {
        id: "rename-delete", title: "Rename or delete a list", link: LISTS, words: "remove name nama padam buang",
        steps: ["Open the list and tap {more}.", "Tap **Rename list** or **Delete list**."],
        tip: "Deleting a list also removes its receipts and the prices from them, for everyone in the household. This can't be undone.",
      },
    ],
  },
  {
    id: "shop", group: "Every trip", title: "Shop with a list", summary: "Tick items, shop together, no signal",
    howTos: [
      {
        id: "tick", title: "Tick items as you shop", demo: "shop", words: "start shopping trolley cart check beli belanja tanda",
        steps: [
          "Open the list and tap **Start shopping**.",
          "Tap an item when it goes in the trolley. It moves down to **In trolley**.",
          "Ticked the wrong one? Tap it again.",
        ],
      },
      {
        id: "together", title: "Shop with someone else", link: LISTS, words: "family live share partner bersama keluarga",
        steps: [
          "Both open the same list on your own phones.",
          "Tick what each of you picks up. The other phone updates by itself, with the name of who ticked it.",
        ],
        tip: "They need to be in your household first: see “Invite your family”.",
      },
      {
        id: "forgot", title: "Add something you forgot", link: LISTS, words: "add while shopping extra lupa tambah",
        steps: [
          "While shopping, type it in the **Forgot something?** box and tap **Add**.",
          "It joins the list for you and everyone else. Tap it once it's in the trolley.",
        ],
      },
      {
        id: "no-signal", title: "Shop with no signal", words: "offline internet connection wifi data sync tiada line talian",
        steps: [
          "Open the list once before you go in, while you still have signal.",
          "Keep ticking and adding items as usual. They're saved on your phone.",
          "They're sent to everyone when the signal is back. If you closed Listify meanwhile, open the list again.",
        ],
        tip: "Finishing the trip and reading a receipt need a connection, so do those once you're out of the store.",
      },
      {
        id: "finish", title: "Finish the trip", link: LISTS, words: "done complete past trips selesai siap",
        steps: [
          "Tap **Finish & scan receipt**. The trip moves to **Past trips**.",
          "Scan the receipt now, or go back and do it later: open the trip and tap **Scan receipt**.",
          "Paid in two goes? Add both receipts to the same trip: see “Add two receipts for one trip”.",
        ],
        tip: "Finished too early? Tap {more}, then **Back to planning**.",
      },
      {
        id: "not-bought", title: "Keep what you didn't buy for next time", link: LISTS,
        words: "unticked left over future move out of stock baki tak beli tangguh",
        steps: [
          "After you confirm the receipt, Listify asks about the items you didn't tick.",
          "Untick any you no longer need.",
          "Under **Move to**, choose a new list or one you're already planning.",
          "Are they on a receipt you haven't scanned yet? Tap **On another receipt? Add that one first**.",
        ],
        tip: "Skipped it? Open the trip under **Past trips** and tap **Move to a list**.",
      },
    ],
  },
  {
    id: "receipts", group: "Every trip", title: "Scan a receipt", summary: "One or more receipts, checked and saved",
    howTos: [
      {
        id: "scan", title: "Scan a receipt", link: LISTS, words: "photo camera read ocr resit gambar imbas",
        steps: [
          "Finish your trip, or open a past one, and tap **Scan receipt**.",
          "Tap **Take photo**, or **Choose from library** if you have the photo already.",
          "Got more than one receipt for this trip? Tap **Add another receipt** and take that one too.",
          "Tap **Read receipt**, and keep the page open until reading starts.",
          "Now you can leave. The list shows **Receipt ready** when it's time to check it.",
        ],
        tip: "Reading takes a few minutes. After a quiet spell the reader has to wake up first, which can add a minute or two.",
      },
      {
        id: "good-photo", title: "Take a photo that reads well", words: "clear blurry light quality wrong kabur jelas gambar",
        steps: [
          "Lay the receipt flat, on a plain dark surface if you can.",
          "Use good light, without your phone's shadow across it.",
          "Fill the photo with the receipt, with all four edges showing.",
          "Check that you can read the small print yourself before sending it.",
        ],
        tip: "A slight slant is fine. Receipts fade, so take the photo on the day, even if you check it later.",
      },
      {
        id: "long-receipt", title: "Scan a long receipt", words: "parts several photos next part panjang bahagian",
        steps: [
          "Take a photo of the top part.",
          "Tap **Add next part** and take the part below, repeating the last few lines of the photo before.",
          "Go on to the bottom, up to 4 photos, then tap **Read receipt**.",
        ],
        tip: "The lines that appear twice are only counted once. This is for one long receipt: if you have two, see “Add two receipts for one trip”.",
      },
      {
        id: "two-receipts", title: "Add two receipts for one trip", link: LISTS,
        words: "second another separate split several more paid twice combine dua resit asing berasingan gabung bayar",
        steps: [
          "Take the photo of the first receipt, then tap **Add another receipt** and take the other one.",
          "Tap the button at the bottom to read them together. Each one gets its own tab.",
          "Check a receipt against its own total and tap **Confirm & save prices**. Listify then opens the next one.",
          "What they come to together is shown under the tabs.",
        ],
        tip: "An item on both receipts gets both prices added up. Use **Add next part** only when one receipt is too long for one photo.",
      },
      {
        id: "add-receipt-later", title: "Add a receipt to a saved trip", link: LISTS,
        words: "second forgot missing found later past lupa tertinggal kemudian tambah resit",
        steps: [
          "Open the trip under **Past trips**.",
          "Tap {more}, then **Add another receipt**.",
          "Take the photo, tap **Read receipt**, and check it as usual.",
        ],
        tip: "The prices you saved before stay as they are. The trip and Spending add the new receipt to them.",
      },
      {
        id: "remove-receipt", title: "Remove a receipt added by mistake", link: LISTS,
        words: "delete twice double same duplicate wrong buang padam dua kali silap",
        steps: [
          "Open the trip and tap **View receipts**.",
          "Tap the tab of the receipt you don't want.",
          "Scroll to the bottom, tap the remove button, then **Remove**.",
        ],
        tip: "Its prices and spending go, and the items stay on the list. Listify warns you when two receipts look the same.",
      },
      {
        id: "no-list", title: "Scan without a list", link: { href: "/scan", label: "Scan a receipt" }, words: "bought without list tanpa senarai terus",
        steps: [
          "On **Lists**, tap {plus}, then **Scan a receipt**.",
          "Take the photo, add another receipt if there is one, and check it as usual.",
          "What you bought is saved as a trip under **Past trips**.",
        ],
      },
      {
        id: "check-receipt", title: "Check it and save the prices", demo: "receipt-line",
        words: "review confirm match wrong unsure total semak sahkan harga",
        steps: [
          "Check the store, date and total at the top. Listify tells you if the items don't add up to the total.",
          "For each line, check which item on your list it is. Choose **+ Not on list — add as new** if it isn't there.",
          "Look at lines marked **Unsure match — please check**, and fix any wrong price.",
          "Untick a line to leave it out.",
          "Tap **Confirm & save prices**.",
        ],
        tip: "**Show receipt photo** lets you compare it with the paper. Listify remembers what you match, so the next receipt needs less checking.",
      },
      {
        id: "by-weight", title: "Enter the weight of loose items", words: "kg gram sticker vegetables fruit meat fish timbang berat sayur ikan ayam",
        steps: [
          "While checking the receipt, tap {weight} on the item's line.",
          "Type the weight from the price sticker, for example 0.385 or 385g.",
          "Listify works out the price per kg.",
        ],
        tip: "If the receipt prints the weight, it's filled in for you. After the first time, that item asks for its weight on its own.",
      },
      {
        id: "fix-receipt", title: "Correct a saved receipt", link: LISTS, words: "edit change mistake wrong betul ubah silap",
        steps: [
          "Open the trip and tap **View receipt**. You can also get there from **Receipts** under Spending.",
          "If the trip has several, tap the tab of the one to correct.",
          "Tap **Edit** and change what's wrong.",
          "Tap **Confirm & save prices** again. Prices and spending are corrected too.",
        ],
      },
      {
        id: "receipt-photos", title: "Keep or delete receipt photos", link: { href: "/settings/household", label: "Open Household" },
        words: "storage privacy image gambar simpan padam",
        steps: [
          "Go to **Settings**, then **Household**.",
          "Turn **Keep receipt photos** on or off, then tap **Save**.",
        ],
        tip: "When it's off, each photo is deleted once you've confirmed the receipt. Items and prices are kept.",
      },
    ],
  },
  {
    id: "spending", group: "Money", title: "Spending and budget", summary: "Where the money goes, and what's left",
    howTos: [
      {
        id: "month", title: "See what you spent", link: SPENDING, words: "month category store chart total summary bulan belanja perbelanjaan ringkasan",
        steps: [
          "Open **Spending**. It starts with this month.",
          "Use {back} and {next}, or tap a column in the chart, to see another month.",
          "Tap a category to see the items in it.",
          "Further down, tap a receipt to open it.",
        ],
        tip: "Only receipts you've confirmed are counted, and two from the same trip are shown as one row. On the 1st, a notification tells you what last month came to. It's also at the top of **Lists** for the first week, until you open or close it.",
      },
      {
        id: "budget", title: "Set a monthly budget", link: SPENDING, words: "limit amount left over warning bajet had",
        steps: [
          "On **Spending**, tap **Set a monthly budget**.",
          "Type an amount, or use what you usually spend if it's offered, then tap **Save**.",
          "To change or remove it later, tap {pencil} beside what's left.",
        ],
        tip: "The bar turns amber at 80% and red when you're over. The budget is shared by the household and used every month until you change it. Earlier months keep the one they had.",
      },
      {
        id: "without-receipt", title: "Add spending without a receipt", link: SPENDING, words: "cash manual expense lost pasar malam tunai tanpa resit",
        steps: [
          "On **Spending**, tap **Add spending without a receipt**.",
          "Fill in the amount, the date and where it was, such as Pasar malam.",
          "Choose a category if you like, then tap **Add**.",
        ],
        tip: "Tap it in the list at the bottom of the month to change or delete it.",
      },
    ],
  },
  {
    id: "prices", group: "Money", title: "Price history", summary: "What you paid, when and where",
    howTos: [
      {
        id: "find-price", title: "Look up what you paid", link: PRICES, words: "search compare cheaper last history harga cari banding",
        steps: [
          "Open **Prices** and search for the item, or scroll to it.",
          "The latest price is on the right. The lowest and highest are under the name.",
          "Tap the item to see each time you bought it, and at which store.",
        ],
        tip: "Prices come from confirmed receipts. The search also looks at the words printed on the receipt.",
      },
      {
        id: "per-kg", title: "Compare prices per kg", link: PRICES, words: "weight kilo loose timbang berat sekilo",
        steps: [
          "Enter the weight when you check a receipt (see “Enter the weight of loose items”).",
          "On **Prices**, that item is then shown per kg, so different amounts can be compared.",
        ],
      },
      {
        id: "merge-items", title: "Merge one item saved under two names", link: { href: "/prices/merge", label: "Open Merge items" },
        words: "duplicate double same combine join rename wrong name separate undo gabung sama dua nama pendua",
        steps: [
          "On **Prices**, tap **Merge items**.",
          "Tick the names that are the same item, such as “Susu formula” and “Susu aydan”.",
          "Tap the merge button at the bottom and choose the name to keep, then tap **Merge**.",
          "Lists, prices and spending from both are now under that name. Typing the old name adds the one you kept.",
        ],
        tip: "Merged the wrong ones? Open **Merged names** on the same page and tap **Separate**.",
      },
    ],
  },
  {
    id: "export", group: "Money", title: "Export to Excel", summary: "Your spending, items and lists as a file",
    howTos: [
      {
        id: "export-file", title: "Save your data as a spreadsheet", link: { href: "/settings/export", label: "Open Export" },
        words: "excel numbers google sheets download backup xlsx muat turun eksport fail",
        steps: [
          "Go to **Settings**, then **Export**.",
          "Choose the year and month, or everything, and tap the export button.",
          "You can leave while the file is being made. With **Notifications** on, you're told when it's ready.",
          "Tap **Save** beside the file.",
        ],
        tip: `Files stay there for ${KEEP_DAYS} days, so save the ones you want to keep. Only you can see the files you made.`,
      },
      {
        id: "in-the-file", title: "What's in the file", words: "sheets columns contents photos isi kandungan",
        steps: [
          "**Spending**: every receipt, and what you added without one.",
          "**Items bought**: each item with its price, store and category.",
          "**Lists**: every list with its items, amounts and notes.",
        ],
        tip: "Receipt photos aren't included, and the file can't be loaded back into Listify.",
      },
    ],
  },
  {
    id: "household", group: "Your household", title: "Family and households", summary: "Invite people, or keep lists to yourself",
    howTos: [
      {
        id: "invite", title: "Invite your family", link: { href: "/settings/members", label: "Open Members & invite" },
        words: "share code join member add person jemput kod kongsi ahli",
        steps: [
          "Go to **Settings**, then **Members & invite**.",
          "Tap **Copy** and send them the code.",
          "If they're new, they sign up and choose **Join with code**. If they use Listify already, they go to Settings, then **Switch or join**.",
        ],
        tip: "Everyone in a household shares its lists, receipts, spending and prices.",
      },
      {
        id: "switch", title: "Use more than one household", link: { href: "/settings/households", label: "Open Switch or join" },
        words: "change another home parents switch tukar rumah",
        steps: [
          "Go to **Settings**, then **Switch or join**.",
          "Type the other household's code and tap **Join**.",
          "To change between them, tap the household's name at the top of **Lists**.",
        ],
        tip: "Lists, spending, prices and settings are always those of the household being shown.",
      },
      {
        id: "personal", title: "Keep lists only you can see", link: LISTS, words: "private personal space secret own peribadi sendiri",
        steps: [
          "Tap the household's name at the top of **Lists**.",
          "Choose **Personal space**.",
          "Tap the name again to go back to your household.",
        ],
        tip: "It has its own spending, budget and prices too. Nobody can be invited to it.",
      },
      {
        id: "remove-member", title: "Remove someone, or leave", link: { href: "/settings/members", label: "Open Members & invite" },
        words: "owner delete household kick keluar buang ahli pemilik",
        steps: [
          "Go to **Settings**, then **Members & invite**.",
          "The owner can tap {pencil} beside a person to choose **Make owner** or **Remove**.",
          "To leave, tap {pencil} beside your own name, then **Leave household**.",
        ],
        tip: "After removing someone, also make a new invite code there, so the old one stops working. If the last person leaves, the household and everything in it is deleted.",
      },
    ],
  },
  {
    id: "categories", group: "Your household", title: "Categories and aisles", summary: "Group items the way you walk the store",
    howTos: [
      {
        id: "edit-categories", title: "Change the categories", link: { href: "/settings/categories", label: "Open Categories" },
        words: "add rename delete order group kategori susun",
        steps: [
          "Go to **Settings**, then **Categories**.",
          "Drag {grip} to change the order, tap a name to rename it, or tap {trash} to delete it.",
          "To add one, type it in the box at the bottom and tap **Add**.",
        ],
        tip: "Items in a deleted category aren't lost: they move to “No category”.",
      },
      {
        id: "store-order", title: "Follow a store's aisles", link: { href: "/settings/categories", label: "Open Categories" },
        words: "aisle layout walk supermarket lorong susunan kedai",
        steps: [
          "In **Categories**, tap **Add store** and choose the store.",
          "Drag the categories into the order you walk that store.",
          "On a list, tap {more}, then **Choose store**. Its items now follow that order.",
        ],
        tip: "Lists without a store use the order under **Default**.",
      },
    ],
  },
  {
    id: "phone", group: "Your phone", title: "Set up your phone", summary: "Home Screen, notifications, text size",
    howTos: [
      {
        id: "home-screen", title: "Put Listify on your Home Screen", words: "install app icon iphone android safari chrome pasang skrin",
        steps: [
          "On iPhone, open Listify in Safari and tap Share.",
          "Tap **Add to Home Screen**, then Add.",
          "Open Listify from its new icon from now on.",
        ],
        tip: "On Android, open it in Chrome and choose “Add to Home screen” from the menu.",
      },
      {
        id: "notifications", title: "Turn on notifications", link: { href: "/settings/notifications", label: "Open Notifications" },
        words: "alert push message bell pemberitahuan notifikasi",
        steps: [
          "Go to **Settings**, then **Notifications**.",
          "**Household lists**: someone made a list, or added or changed items.",
          "**Shopping day**: in the morning, when there's a list for that day.",
          "**Receipts**: a receipt is ready to check, or couldn't be read.",
          "**Spending & budget**: 80% of the month's budget is used, or all of it; and on the 1st, what last month came to.",
          "**New features**: something was added to Listify.",
        ],
        tip: "On iPhone this only works in the Home Screen app. Each phone has its own choices, and you're never told about your own changes.",
      },
      {
        id: "display", title: "Dark mode and bigger text", link: { href: "/settings/display", label: "Open Display" },
        words: "theme light size large compact gelap besar tulisan",
        steps: [
          "Go to **Settings**, then **Display**.",
          "Under **Appearance**, choose **Light**, **Dark**, or **System** to follow your phone.",
          "Under **List size**, choose **Large** for bigger items, or **Compact** to fit more on the screen.",
        ],
        tip: "This only changes the phone you're using.",
      },
      {
        id: "account", title: "Change your name or password", link: { href: "/settings/account", label: "Open Account" },
        words: "profile email sign out log out akaun nama kata laluan keluar",
        steps: [
          "Go to **Settings** and tap your name at the top.",
          "Change **Your name**, which others see on items you tick, or tap **Change password**.",
        ],
        tip: "**Sign out** is there too.",
      },
    ],
  },
  {
    id: "help", group: "Your phone", title: "When something isn't right", summary: "Receipts, syncing, notifications",
    howTos: [
      {
        id: "receipt-stuck", title: "A receipt takes too long, or can't be read", words: "sleeping slow waiting failed error reader lambat gagal tidur",
        steps: [
          "Give it a few minutes, longer if nobody has scanned for a while. You don't need to stay on the page.",
          "If the page says it's taking unusually long, tap **Send again**. Your photo isn't lost.",
          "If it couldn't be read, tap **Try again**, or take a clearer photo.",
          "If the photo couldn't be sent, check your connection and tap **Read receipt** again. The photo is still there.",
          "Still no luck? Use **Add spending without a receipt** so the month adds up.",
        ],
      },
      {
        id: "looks-old", title: "A change or new feature isn't showing", words: "reload refresh update missing sync old muat semula kemas kini hilang",
        steps: [
          "Check that you have signal. A list says so when there's none.",
          "Close Listify completely and open it again. In a browser, reload the page.",
          "Check you're looking at the right household: its name is at the top of **Lists**.",
        ],
      },
      {
        id: "no-notifications", title: "Notifications don't arrive", link: { href: "/settings/notifications", label: "Open Notifications" },
        words: "push alert blocked not working tak masuk pemberitahuan",
        steps: [
          "On iPhone, open Listify from its Home Screen icon, not from Safari.",
          "Go to **Settings**, then **Notifications**, and check that the ones you want are on.",
          "If it says they're blocked, allow Listify in your phone's own Settings, under Notifications.",
        ],
        tip: "Changes to a list are gathered into one message after a short pause, so they don't arrive straight away.",
      },
    ],
  },
];

export const topicById = (id: string) => GUIDE.find((t) => t.id === id);

/** Straight to one how-to: `show` has it opened, the # scrolls to it */
export const howToHref = (topic: Topic, h: HowTo) => `/settings/guide/${topic.id}?show=${h.id}#${h.id}`;

/** The address of a how-to by its id */
export function howToLink(id: string): string | undefined {
  for (const topic of GUIDE) for (const h of topic.howTos) if (h.id === id) return howToHref(topic, h);
}

/** Step text without its markup */
export const plain = (s: string) => s.replace(/\*\*/g, "").replace(/\{(\w+)\}/g, (_, i: keyof typeof ICONS) => ICONS[i]);

const SKIP = new Set(("a an the to of on in my your i we it is are do does how can what when where for with and or at "
  + "macam mana bagaimana cara nak untuk di dan yang saya").split(" "));
const words = (s: string) => s.toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * How-tos that have every word typed, leaving out "how do I" and "macam mana". Best first: words
 * in the title, then in its search words, then anywhere in the text.
 */
export function searchGuide(query: string): { topic: Topic; howTo: HowTo }[] {
  const typed = words(query);
  const wanted = typed.filter((w) => !SKIP.has(w));
  if (!wanted.length) return [];
  const found = GUIDE.flatMap((topic) => topic.howTos.map((howTo) => {
    const fields = [howTo.title, `${howTo.words ?? ""} ${topic.title}`, plain([...howTo.steps, howTo.tip ?? ""].join(" "))].map(words);
    let score = 0;
    for (const w of wanted) {
      // "receipts" also finds "receipt"
      const stem = w.length > 3 ? w.replace(/s$/, "") : w;
      const at = fields.findIndex((f) => f.some((x) => x.startsWith(stem)));
      if (at < 0) return null;
      score += at;
    }
    return { topic, howTo, score };
  })).filter((r) => r !== null);
  return found.sort((a, b) => a.score - b.score).map(({ topic, howTo }) => ({ topic, howTo }));
}
