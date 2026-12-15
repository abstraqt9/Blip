#!/usr/bin/env python3
"""Turn a MoneyThings backup into a file Blip can import.

    python3 -I moneythings_to_blip.py <moneythings.sqlite> <out.json>

Reads the database from an unpacked MoneyThings "Local Backup" and writes one
JSON file laid out like Blip's tables (see SCHEMA.md). Nothing personal is
written into this script: names and amounts come from the database at run time.
It prints a report to check the result against MoneyThings before importing.

What it does with MoneyThings' ideas:
- Expenses and income become the same in Blip. Amounts are in the account's own currency.
- The two halves of a transfer become one transfer row.
- "Lend" expenses and their "Recovery" income become transfers to and from a person.
  A loan marked unrecoverable becomes an expense from that person (a write-off), flagged.
- "Recovery" income that is not a loan repayment becomes a refund, flagged, because
  MoneyThings does not record which expense it reverses.
- Scenes (trips) become bundles, dated from their first entry to their last. Entries on
  those days that MoneyThings kept in the everyday scene are marked as outside the bundle.
  The Needs and Wants tags become the need/want class.
- Category trees repeated per scene are merged by name into one tree.
- MoneyThings keeps a list of moments when a balance was set by hand ("at this time the
  balance is X"). The first becomes the opening balance; each later one becomes a row of type
  set. A balance is then the last figure set plus the entries dated after it, as in MoneyThings.
- Future-dated scheduled entries are left out.
"""
import hashlib
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

APPLE_EPOCH = 978307200
IST = timezone(timedelta(hours=5, minutes=30))


def local(ts):
    return datetime.fromtimestamp(ts + APPLE_EPOCH, IST)


def slug(s):
    s = re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")
    return s or "x"


def norm(name):
    """A key for matching category names across scenes: case, plurals and spacing ignored."""
    n = re.sub(r"[^a-z]", "", (name or "").lower())
    return n[:-1] if n.endswith("s") else n


PALETTE = ["#FF9153", "#7DB0FF", "#4FD1C5", "#8FD694", "#B79CFF", "#F78FB3", "#E5C852", "#6FD3F2", "#F2A6FF", "#D9B38C", "#FF7A8A", "#8B9199"]
KIND_ICON = {"bank": "🏦", "cash": "💵", "wallet": "📲", "investment": "📈"}

# Need or want, by the usual meaning of a sub-category's name. The owner's own tags override
# this where they are clear (see class_defaults). Blank means "not set".
CLASS_BY_NAME = {
    "messfood": "need", "grocerie": "need", "fruit": "need", "snack": "want", "sweet": "want", "restaurant": "want",
    "eatingout": "want", "delivery": "want", "public": "need", "taxi": "want", "train": "need", "flight": "need",
    "service": "need", "maintenance": "need", "appliance": "need", "householditem": "need", "clothing": "want",
    "digitalproduct": "want", "book": "want", "expressfee": "need", "souvenir": "want", "game": "want", "movie": "want",
    "concert": "want", "show": "want", "sportsfitnes": "want", "app": "want", "internetphone": "need", "bodycheck": "need",
    "medicine": "need", "cure": "need", "personal": "need", "essential": "need", "hobbie": "want", "socialevent": "want",
    "tripsholiday": "want", "education": "need", "activitie": "want", "charity": "want", "treat": "want", "gift": "want",
    "livingexpense": "need", "bankcharge": "need",
}


def main(db_path, out_path):
    db = sqlite3.connect(db_path)
    db.row_factory = sqlite3.Row
    q = lambda sql, *a: db.execute(sql, a).fetchall()
    now = datetime.now(IST)
    report = []
    say = report.append

    # ---- accounts ---------------------------------------------------------
    groups = {r["Z_PK"]: r for r in q("select Z_PK, ZACCOUNTNAME, ZASSETTYPE, ZNOLONGERUSED from ZMTACCOUNT")}
    subs = q("select Z_PK, ZACCOUNT, ZSUBACCOUNTID, ZSUBACCOUNTNAME, ZCURRENCYCODE, ZCURRENCYAMOUNT, ZPARENTSUBACCOUNTID, ZREMARK, ZTRANSACTIONID, ZUNRECOVERABLE, ZNOLONGERUSED, ZACTIVATIONTIME from ZMTSUBACCOUNT")
    accounts, acc_of, unused, sub_of = [], {}, [], {}
    lend_groups = {pk for pk, g in groups.items() if (g["ZASSETTYPE"] or "").startswith(("Recoverable", "Repayable"))}
    for s in subs:
        if s["ZACCOUNT"] in lend_groups or not s["ZSUBACCOUNTNAME"]:
            continue
        g = groups[s["ZACCOUNT"]]
        name = s["ZSUBACCOUNTNAME"].strip()
        low = name.lower()
        kind = "investment" if "Investment" in (g["ZASSETTYPE"] or "") else "cash" if low == "cash" else "wallet" if any(w in low for w in ("wallet", "splitwise", "upwork", "paytm")) else "bank"
        aid = slug(name)
        while any(a["id"] == aid for a in accounts):
            aid += "-2"
        accounts.append({"id": aid, "name": name, "kind": kind, "currency": s["ZCURRENCYCODE"] or "INR", "opening": 0, "archived": False, "icon": KIND_ICON[kind]})
        acc_of[s["ZSUBACCOUNTID"]] = aid
        sub_of[aid] = s
        if s["ZNOLONGERUSED"] or g["ZNOLONGERUSED"]:
            unused.append(aid)
    acc = {a["id"]: a for a in accounts}

    # ---- categories -------------------------------------------------------
    cats = {r["Z_PK"]: r for r in q("select Z_PK, ZCATEGORYID, ZCATEGORYNAME, ZTYPE, ZSCENE, ZPRIMARYCATEGORY, ZEMOJI, ZORDER from ZMTCATEGORY")}
    by_uuid = {r["ZCATEGORYID"]: r for r in cats.values()}
    home = min((r["ZSCENE"] for r in cats.values() if r["ZSCENE"] is not None), default=1)   # the everyday scene
    primary_type = lambda r: (r["ZTYPE"] if r["ZPRIMARYCATEGORY"] is None else cats[r["ZPRIMARYCATEGORY"]]["ZTYPE"]) or ""
    # In the everyday tree: which parent does each sub-category name sit under?
    home_parent = {}
    for r in cats.values():
        if r["ZPRIMARYCATEGORY"] is not None and cats[r["ZPRIMARYCATEGORY"]]["ZSCENE"] == home:
            home_parent.setdefault((primary_type(r), norm(r["ZCATEGORYNAME"])), (cats[r["ZPRIMARYCATEGORY"]], r))
    home_primary = {(r["ZTYPE"], norm(r["ZCATEGORYNAME"])): r for r in cats.values() if r["ZPRIMARYCATEGORY"] is None and r["ZSCENE"] == home}

    out_cats, cat_ids = [], {}

    def ensure(type_, name, emoji, parent=""):
        key = (type_, parent, norm(name))
        if key in cat_ids:
            return cat_ids[key]
        cid = slug(name)
        taken = {c["id"] for c in out_cats if c["parent"] == parent}
        while cid in taken:
            cid += "-2"
        n_top = sum(1 for c in out_cats if not c["parent"])
        out_cats.append({"id": cid, "name": name.strip(), "parent": parent, "type": type_, "color": "" if parent else PALETTE[n_top % len(PALETTE)], "icon": emoji or "", "class": ""})
        cat_ids[key] = cid
        return cid

    def resolve(r):
        """(blip type, category id, sub-category id) for a MoneyThings category row."""
        t = primary_type(r)
        type_ = "income" if t == "Income" else "expense"
        if r["ZPRIMARYCATEGORY"] is None:
            hit = home_parent.get((t, norm(r["ZCATEGORYNAME"])))
            if hit and (t, norm(r["ZCATEGORYNAME"])) not in home_primary:
                p, s = hit
                top = ensure(type_, p["ZCATEGORYNAME"], p["ZEMOJI"])
                return type_, top, ensure(type_, s["ZCATEGORYNAME"], s["ZEMOJI"], top)
            p = home_primary.get((t, norm(r["ZCATEGORYNAME"])), r)
            return type_, ensure(type_, p["ZCATEGORYNAME"], p["ZEMOJI"]), ""
        hit = home_parent.get((t, norm(r["ZCATEGORYNAME"])))
        p, s = hit if hit else (cats[r["ZPRIMARYCATEGORY"]], r)
        p = home_primary.get((t, norm(p["ZCATEGORYNAME"])), p)
        top = ensure(type_, p["ZCATEGORYNAME"], p["ZEMOJI"])
        return type_, top, ensure(type_, s["ZCATEGORYNAME"], s["ZEMOJI"], top)

    # Keep the everyday tree's order: parents first, each followed by its sub-categories.
    for r in sorted((r for r in cats.values() if r["ZSCENE"] == home and r["ZTYPE"] in ("Expenditure", "Income") and r["ZPRIMARYCATEGORY"] is None), key=lambda r: (r["ZTYPE"] != "Expenditure", r["ZORDER"] or 0, r["Z_PK"])):
        if norm(r["ZCATEGORYNAME"]) in ("lend", "borrow", "recovery"):
            continue
        resolve(r)
        for k in sorted((k for k in cats.values() if k["ZPRIMARYCATEGORY"] == r["Z_PK"]), key=lambda k: (k["ZORDER"] or 0, k["Z_PK"])):
            if norm(k["ZCATEGORYNAME"]) != "repayment":
                resolve(k)

    # ---- tags, scenes -----------------------------------------------------
    tag_name = {r["ZTAGID"]: re.sub(r"[^a-z]", "", (r["ZTAGNAME"] or "").lower()) for r in q("select ZTAGID, ZTAGNAME from ZMTTAG")}
    scene_name = {r["Z_PK"]: (r["ZSCENENAME"] or "").strip() for r in q("select Z_PK, ZSCENENAME from ZMTSCENE")}
    scene_id = {pk: slug(re.sub(r"[^\x00-\x7f]", "", name)) for pk, name in scene_name.items()}

    # ---- lending ----------------------------------------------------------
    tx_rows = q("""select Z_PK, ZTRANSACTIONID, ZTRANSACTIONTYPE, ZPENDING, ZFLOWTIME, ZINSERTTIME, ZSUBACCOUNTID, ZCATEGORYID, ZSCENE,
                          ZACCOUNTCURRENCYAMOUNT, ZAMOUNT, ZCURRENCYCODE, ZPRIMARYCURRENCYEXCHANGERATE, ZREMARK, ZTAGIDS, ZTRANSFERTRANSACTIONID
                   from ZMTTRANSACTION order by ZFLOWTIME""")
    tx_by_id = {t["ZTRANSACTIONID"]: t for t in tx_rows}
    loans = defaultdict(list)
    for s in subs:
        if s["ZACCOUNT"] in lend_groups:
            loans[s["ZPARENTSUBACCOUNTID"]].append(s)
    generic = {"return", "returned", "reimburse", "refund", "repaid", "paid", "back", "for", "lent", "to", "from", "the"}
    people, person_of_tx, writeoffs = {}, {}, []
    for parent_id, rows in loans.items():
        head = next((s for s in rows if s["ZSUBACCOUNTID"] == parent_id), rows[0])
        payable = "Repayable" in (groups[head["ZACCOUNT"]]["ZASSETTYPE"] or "")
        notes = [(tx_by_id[s["ZTRANSACTIONID"]]["ZREMARK"] or "") for s in rows if s["ZTRANSACTIONID"] in tx_by_id]
        remark = (head["ZREMARK"] or "").strip()
        name = None
        m = re.match(r"^(\w+) for ", remark)
        if m:
            name = m.group(1)
        if not name and remark and len(remark.split()) == 1:
            name = remark
        for n in notes:
            m = re.search(r"(?:[Ll]ent to|[Bb]orrowed from)\s+(\w+)", n)
            if not name and m:
                name = m.group(1)
        for n in notes:
            w = n.strip().split()
            if not name and w and w[0].lower() not in generic and w[0][0].isupper() and len(w) <= 2:
                name = w[0]
        name = (name or remark or "Someone").strip()
        pid = "p-" + slug(name)
        if pid not in people:
            people[pid] = {"id": pid, "name": name[:1].upper() + name[1:], "kind": "payable" if payable else "receivable", "currency": head["ZCURRENCYCODE"] or "INR", "opening": 0, "archived": False, "icon": ""}
        for s in rows:
            if s["ZTRANSACTIONID"] in tx_by_id:
                person_of_tx[s["ZTRANSACTIONID"]] = pid
            elif s["ZUNRECOVERABLE"] and abs(s["ZCURRENCYAMOUNT"] or 0) > 0.004:
                writeoffs.append((pid, s, head, remark))

    # ---- ledger -----------------------------------------------------------
    ledger, ids, skipped = [], set(), Counter()
    tagged = defaultdict(Counter)   # (category, sub) -> Counter of need/want from the owner's tags

    def new_id(uuid):
        base = re.sub(r"[^0-9a-f]", "", (uuid or "").lower())
        for width in range(8, 33):
            if base[:width] not in ids and len(base[:width]) >= 8:
                ids.add(base[:width])
                return base[:width]
        raise SystemExit("could not make a unique id for " + str(uuid))

    def row(t, type_, amount, account, **extra):
        when = local(t["ZFLOWTIME"])
        written = local(t["ZINSERTTIME"] or t["ZFLOWTIME"])
        tags = []
        tag_ids = [x for x in (t["ZTAGIDS"] or "").split(",") if x]
        names = [tag_name.get(x, "") for x in tag_ids]
        if "monthly" in names:
            tags.append("monthly")
        r = {"id": new_id(t["ZTRANSACTIONID"]), "ts": when.strftime("%Y-%m-%dT%H:%M"), "type": type_, "amount": round(abs(amount), 2), "currency": acc.get(account, people.get(account))["currency"],
             "account": account, "to_account": "", "to_amount": "", "category": "", "subcategory": "", "note": (t["ZREMARK"] or "").strip(), "tags": ",".join(tags),
             "source": "import", "updated_at": written.strftime("%Y-%m-%dT%H:%M:%S"), "deleted": False, "place": "", "flag": "", "class": "", "bundle": ""}
        r.update(extra)
        r["_scene"] = t["ZSCENE"]
        r["_tagclass"] = "want" if "wants" in names else "need" if "needs" in names else ""
        ledger.append(r)
        return r

    done_transfer = set()
    for t in tx_rows:
        if t["ZPENDING"] or local(t["ZFLOWTIME"]) > now:
            skipped["scheduled for the future"] += 1
            continue
        account = acc_of.get(t["ZSUBACCOUNTID"])
        if not account:
            skipped["on an account that was not found"] += 1
            continue
        kind, cat = t["ZTRANSACTIONTYPE"], by_uuid.get(t["ZCATEGORYID"])
        cname = norm(cat["ZCATEGORYNAME"]) if cat else ""
        amount = t["ZACCOUNTCURRENCYAMOUNT"] or 0
        if kind in (3, 4):
            if t["ZTRANSACTIONID"] in done_transfer:
                continue
            other = tx_by_id.get(t["ZTRANSFERTRANSACTIONID"])
            if not other or not acc_of.get(other["ZSUBACCOUNTID"]):
                skipped["half of a transfer whose other half is missing"] += 1
                continue
            out, into = (t, other) if kind == 3 else (other, t)
            a, b = acc_of[out["ZSUBACCOUNTID"]], acc_of[into["ZSUBACCOUNTID"]]
            done_transfer.update((t["ZTRANSACTIONID"], other["ZTRANSACTIONID"]))
            if a == b:
                skipped["transfer from an account to itself"] += 1
                continue
            cross = acc[a]["currency"] != acc[b]["currency"]
            extra_tag = {"investment": "investment", "demandfixeddeposit": "deposit"}.get(cname)
            r = row(out, "transfer", out["ZACCOUNTCURRENCYAMOUNT"], a, to_account=b, to_amount=round(abs(into["ZACCOUNTCURRENCYAMOUNT"]), 2) if cross else "")
            r["note"] = r["note"] or (into["ZREMARK"] or "").strip()
            if extra_tag:
                r["tags"] = ",".join(filter(None, [r["tags"], extra_tag]))
        elif kind == 1 and cname == "lend":
            person = person_of_tx.get(t["ZTRANSACTIONID"])
            if person:
                row(t, "transfer", amount, account, to_account=person)
            else:
                type_, c, s = resolve(cat)
                row(t, "expense", amount, account, category=c, subcategory=s, flag="was a loan in MoneyThings with no person attached")
        elif kind == 2 and cname == "recovery":
            person = person_of_tx.get(t["ZTRANSACTIONID"])
            if person:
                r = row(t, "transfer", amount, person, to_account=account)
                r["currency"] = people[person]["currency"]
            else:
                top = ensure("expense", "Others", "🔔")
                row(t, "refund", amount, account, category=top, subcategory=ensure("expense", "Refunds", "↩️", top), flag="refund: MoneyThings does not say which category it was for")
        elif kind in (1, 2) and cat:
            type_, c, s = resolve(cat)
            want = "income" if kind == 2 else "expense"
            if type_ != want:   # an expense filed under an income category, or the reverse
                top = ensure(want, "Others", "🔔")
                c, s = top, ""
            r = row(t, want, amount, account, category=c, subcategory=s)
            if want == "expense" and r["_tagclass"]:
                tagged[(c, s)][r["_tagclass"]] += 1
        else:
            skipped["of a kind this script does not know"] += 1

    # Loans written off: an expense from the person, so what they owe returns to zero and it counts as spent.
    for pid, s, head, remark in writeoffs:
        lend = tx_by_id.get(head["ZTRANSACTIONID"])
        when = local(lend["ZFLOWTIME"]) + timedelta(minutes=1) if lend else now
        top = ensure("expense", "Others", "🔔")
        ledger.append({"id": new_id(s["ZSUBACCOUNTID"]), "ts": when.strftime("%Y-%m-%dT%H:%M"), "type": "expense", "amount": round(abs(s["ZCURRENCYAMOUNT"]), 2), "currency": people[pid]["currency"],
                       "account": pid, "to_account": "", "to_amount": "", "category": top, "subcategory": ensure("expense", "Written off", "🕊️", top), "note": ("Written off: " + remark).strip(": "),
                       "tags": "", "source": "import", "updated_at": when.strftime("%Y-%m-%dT%H:%M:%S"), "deleted": False, "place": "", "flag": "written off in MoneyThings: the date is assumed", "class": "", "bundle": "", "_tagclass": "", "_scene": home})

    # ---- need or want -----------------------------------------------------
    by_id = {(c["parent"], c["id"]): c for c in out_cats}
    for c in out_cats:
        if c["type"] != "expense" or not c["parent"]:
            continue
        votes = tagged[(c["parent"], c["id"])]
        total = sum(votes.values())
        guess = CLASS_BY_NAME.get(norm(c["name"]), "")
        if total >= 5 and max(votes.values()) / total >= 0.7:
            guess = votes.most_common(1)[0][0]
        c["class"] = guess
    for r in ledger:
        tagclass = r.pop("_tagclass")
        if r["type"] == "expense" and tagclass:
            default = (by_id.get((r["category"], r["subcategory"])) or {}).get("class", "")
            if tagclass != default:
                r["class"] = tagclass

    # ---- balances: the moments a balance was set by hand -------------------
    # MoneyThings: balance = the figure last set + entries dated after the moment it was set.
    START = -900000000          # "since the beginning" is stored as the year 1970
    sets = defaultdict(dict)    # account -> { moment: figure }
    pk_to_acc = {s["Z_PK"]: aid for aid, s in sub_of.items()}
    for l in q("select ZSUBACCOUNT, ZACTIVATIONTIME, ZCURRENCYAMOUNT from ZMTSUBACCOUNTMODIFYAMOUNTLOG"):
        if l["ZSUBACCOUNT"] in pk_to_acc:
            sets[pk_to_acc[l["ZSUBACCOUNT"]]][l["ZACTIVATIONTIME"] if l["ZACTIVATIONTIME"] is not None else START] = l["ZCURRENCYAMOUNT"] or 0
    for aid, sub in sub_of.items():   # the figure in force now, and when it was set
        sets[aid][sub["ZACTIVATIONTIME"] if sub["ZACTIVATIONTIME"] is not None else START] = sub["ZCURRENCYAMOUNT"] or 0
    mt_now = {}
    for a in accounts:
        moments = sorted(sets[a["id"]].items())
        a["opening"] = round(next((v for t, v in moments if t <= START), 0), 2)
        for t, v in moments:
            if t <= START:
                continue
            when = local(t)
            ledger.append({"id": new_id("5e7" + hashlib.md5(f"{a['id']}|{round(t)}".encode()).hexdigest()[:12]), "ts": when.strftime("%Y-%m-%dT%H:%M"), "type": "set", "amount": round(v, 2), "currency": a["currency"],
                           "account": a["id"], "to_account": "", "to_amount": "", "category": "", "subcategory": "", "note": "Balance set in MoneyThings", "tags": "", "source": "import",
                           "updated_at": when.strftime("%Y-%m-%dT%H:%M:%S"), "deleted": False, "place": "", "flag": "", "class": "", "bundle": "", "_tagclass": "", "_at": t})
        last_t, last_v = moments[-1] if moments else (START, 0)
        sub_id = sub_of[a["id"]]["ZSUBACCOUNTID"]
        mt_now[a["id"]] = last_v + sum((t["ZACCOUNTCURRENCYAMOUNT"] or 0) for t in tx_rows if t["ZSUBACCOUNTID"] == sub_id and not t["ZPENDING"] and local(t["ZFLOWTIME"]) <= now and t["ZFLOWTIME"] > last_t)

    # ---- bundles: one for each scene other than the everyday one ------------
    bundles = []
    spending = [r for r in ledger if r["type"] in ("expense", "refund")]
    for pk, name in scene_name.items():
        mine = [r for r in spending if r.get("_scene") == pk]
        if pk == home or not mine or not scene_id[pk]:
            continue
        lead = re.match(r"^[^\x00-\x7f\s]+", name)
        bundles.append({"id": scene_id[pk], "name": re.sub(r"^[^\x00-\x7f\s]+\s*", "", name) or name, "icon": lead.group(0) if lead else "🧳",
                        "from": min(r["ts"] for r in mine)[:10], "to": max(r["ts"] for r in mine)[:10], "archived": False})
        for r in mine:
            r["bundle"] = scene_id[pk]
    for r in spending:   # everyday entries that fall on a trip's days stay out of it, as they were in MoneyThings
        if not r["bundle"] and any(b["from"] <= r["ts"][:10] <= b["to"] for b in bundles):
            r["bundle"] = "-"

    # What Blip will show: rows in time order; within one minute a set comes after the other entries.
    for r in ledger:
        r.pop("_tagclass", None)
        r.pop("_at", None)
        r.pop("_scene", None)
    blip_now = {a["id"]: a["opening"] for a in accounts}
    blip_now.update({p: 0 for p in people})
    for r in sorted(ledger, key=lambda r: (r["ts"], r["type"] == "set")):
        if r["type"] == "expense":
            blip_now[r["account"]] -= r["amount"]
        elif r["type"] in ("income", "refund"):
            blip_now[r["account"]] += r["amount"]
        elif r["type"] == "set":
            blip_now[r["account"]] = r["amount"]
        else:
            blip_now[r["account"]] -= r["amount"]
            blip_now[r["to_account"]] += r["to_amount"] if r["to_amount"] != "" else r["amount"]
    for a in accounts:
        if a["id"] in unused and abs(blip_now[a["id"]]) < 0.005:
            a["archived"] = True

    # ---- exchange rates ---------------------------------------------------
    rates = {}
    for t in tx_rows:
        if t["ZCURRENCYCODE"] == "USD" and (t["ZPRIMARYCURRENCYEXCHANGERATE"] or 0) > 1 and not t["ZPENDING"]:
            rates[local(t["ZFLOWTIME"]).strftime("%Y-%m-%d")] = round(t["ZPRIMARYCURRENCYEXCHANGERATE"], 2)
    latest = q("select ZPRICE, ZUPDATETIME from ZMTCURRENCYEXCHANGERATE where ZSYMBOL = 'USD/INR' order by ZUPDATETIME desc limit 1")
    if latest and rates and local(latest[0]["ZUPDATETIME"]).strftime("%Y-%m-%d") > max(rates):
        rates[local(latest[0]["ZUPDATETIME"]).strftime("%Y-%m-%d")] = round(latest[0]["ZPRICE"], 2)
    rate_rows = [{"date": d, "usd_inr": v} for d, v in sorted(rates.items())]
    rate_now = rate_rows[-1]["usd_inr"] if rate_rows else 0

    ledger.sort(key=lambda r: r["ts"])
    out = {"blip_import": 1, "made": now.strftime("%Y-%m-%dT%H:%M"), "accounts": accounts + list(people.values()), "categories": out_cats, "budgets": [], "rates": rate_rows,
           "goals": [], "pots": [], "bundles": bundles, "notes": [], "ledger": ledger}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)

    # ---- report -----------------------------------------------------------
    kinds = Counter(r["type"] for r in ledger)
    say(f"Read {len(tx_rows)} MoneyThings entries; wrote {len(ledger)} Blip rows: " + ", ".join(f"{n} {k}" for k, n in kinds.most_common()))
    say(f"(the two halves of each transfer become one row). First {ledger[0]['ts'][:10]}, last {ledger[-1]['ts'][:10]}.")
    for why, n in skipped.items():
        say(f"Left out: {n} {why}.")
    say(f"Accounts: {len(accounts)}; people: {len(people)}; categories: {sum(1 for c in out_cats if not c['parent'])} with {sum(1 for c in out_cats if c['parent'])} sub-categories.")
    say("")
    say("Balances today: what Blip will show, beside MoneyThings' own rule (last figure set + entries dated after it):")
    worth = 0
    for a in accounts:
        bal = blip_now[a["id"]]
        worth += bal * (rate_now if a["currency"] == "USD" else 1)
        off = "" if abs(bal - mt_now[a["id"]]) < 0.005 else f"   DIFFERS from MoneyThings' rule: {mt_now[a['id']]:,.2f}"
        say(f"  {a['name']:<16} {a['currency']} {bal:>12,.2f}   set by hand {len(sets[a['id']]) - 1} times{'   (unused in MoneyThings' + ('; archived' if a['archived'] else '') + ')' if a['id'] in unused else ''}{off}")
    for p in people.values():
        say(f"  {p['name']:<16} owes {blip_now[p['id']]:>10,.2f}  (should be 0 if settled)")
        worth += blip_now[p["id"]]
    say(f"  Net worth at {rate_now} per dollar: {worth:,.0f}")
    say("")
    say("Spending by month (expenses minus refunds, rupees at each entry's own rate where known):")
    by_month = defaultdict(lambda: [0, 0.0])
    for r in ledger:
        if r["type"] in ("expense", "refund") and not r["account"].startswith("p-"):
            v = r["amount"] * (rates.get(r["ts"][:10], rate_now) if r["currency"] == "USD" else 1)
            by_month[r["ts"][:7]][0] += r["type"] == "expense"
            by_month[r["ts"][:7]][1] += v if r["type"] == "expense" else -v
    for m in sorted(by_month):
        say(f"  {m}  {by_month[m][0]:>4} expenses  {by_month[m][1]:>12,.0f}")
    say("")
    say("Bundles (from MoneyThings scenes):")
    for b in bundles:
        inside = [r for r in ledger if r.get("bundle") == b["id"]]
        say(f"  {b['icon']} {b['name']:<28} {b['from']} to {b['to']}  {len(inside):>3} entries  {sum(r['amount'] if r['type'] == 'expense' else -r['amount'] for r in inside):>10,.0f}")
    say(f"  Everyday entries on those days, kept out: {sum(1 for r in ledger if r.get('bundle') == '-')}")
    say("")
    say(f"Flagged for the owner to check: {sum(1 for r in ledger if r['flag'])}")
    for r in ledger:
        if r["flag"]:
            say(f"  {r['ts'][:10]}  {r['type']:<8} {r['amount']:>10,.2f}  {r['note'][:28]:<28}  {r['flag']}")
    say("")
    say("Need or want defaults: " + ", ".join(f"{c['name']}={c['class'] or '-'}" for c in out_cats if c["parent"] and c["type"] == "expense"))
    say(f"Entries whose own Needs/Wants tag differs from the default: {sum(1 for r in ledger if r['class'])}")
    say(f"Entries with no time of day (exactly midnight): {sum(1 for r in ledger if r['ts'].endswith('T00:00'))}")
    print("\n".join(report))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
