"use client";
import { deliverySettings } from "@/domain/settings";
// Kitchen check-in: count the boxes first, then each line OK or Problem (photo, except short), sign.
// Works with no signal: opens from the copy kept on the phone, saves to the outbox, sends later.
import { qtyUnit } from "@/domain/words";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BigCounter } from "@/components/BigCounter";
import { BoxChain } from "@/components/BoxChain";
import { PhotoInput } from "@/components/PhotoInput";
import { ProductIcon } from "@/components/ProductIcon";
import {
  Button,
  ButtonLink,
  Card,
  Empty,
  Screen,
  Stepper,
  Title,
  cx,
} from "@/components/ui";
import { getRepo } from "@/data/repo";
import { formatDay } from "@/domain/dates";
import {
  hasColdLines,
  linesToCheck,
  readyToCheckIn,
  reasonLabel,
  validateCheckIn,
} from "@/domain/delivery";
import { usd } from "@/domain/money";
import type { CheckInLine, CheckInReason } from "@/domain/types";
import { useSession } from "@/state/stores";
import { isInlinePhoto } from "@/lib/photos";
import {
  dropWaiting,
  isNoSignal,
  listCheckInCopies,
  readCheckInCopy,
  saveForLater,
  sendWaiting,
  useOutbox,
  type CheckInCopy,
} from "@/state/offlineCheckIn";

/** Live data when there is signal; the copy kept on the phone when there isn't. */
function useCheckInData(propertyId: string, orderId: string, voId: string) {
  const [state, setState] = useState<{
    loading: boolean;
    copy?: Omit<CheckInCopy, "vendor" | "savedAt"> & {
      vendors: CheckInCopy["vendor"][];
    };
    offline: boolean;
  }>({ loading: true, offline: false });
  useEffect(() => {
    let live = true;
    const repo = getRepo();
    Promise.all([
      repo.getOrder(propertyId, orderId),
      repo.listVendors(),
      repo.listProducts(propertyId),
    ])
      .then(
        ([data, vendors, products]) =>
          live &&
          setState({
            loading: false,
            offline: false,
            copy: data ? { data, vendors, products } : undefined,
          }),
      )
      .catch(() => {
        const c = readCheckInCopy(voId);
        if (live)
          setState({
            loading: false,
            offline: true,
            copy: c
              ? { data: c.data, vendors: [c.vendor], products: c.products }
              : undefined,
          });
      });
    return () => {
      live = false;
    };
  }, [propertyId, orderId, voId]);
  return state;
}

const reasons = Object.keys(reasonLabel) as CheckInReason[];

export default function CheckInPage() {
  const { id, vo: voId } = useParams<{ id: string; vo: string }>();
  const router = useRouter();
  const session = useSession((s) => s.session)!;
  const propertyId = session.propertyId!;
  const { loading, copy, offline } = useCheckInData(propertyId, id, voId);
  const data = copy?.data;
  const vendors = (copy?.vendors ?? []).filter(Boolean) as NonNullable<
    CheckInCopy["vendor"]
  >[];
  const products = copy?.products ?? [];
  const waiting = useOutbox((s) => s.items.find((i) => i.voId === voId));
  const outbox = useOutbox((s) => s.items);
  // Other deliveries on this order still to check in (their screens are kept on the phone too), so a second
  // vendor arriving at the same time can be checked in with no signal straight from here.
  // Also deliveries of the kitchen's other orders on this phone (a second order on the same boat).
  const nameOf = (v: { id: string; vendorId: string }) =>
    vendors.find((x) => x.id === v.vendorId)?.name ?? readCheckInCopy(v.id)?.vendor?.name ?? "the next vendor";
  const [kept] = useState(() => (typeof window === "undefined" ? [] : listCheckInCopies()));
  const others = [
    ...(data?.vendorOrders ?? []).filter((v) => v.id !== voId && readyToCheckIn(v)).map((v) => ({ voId: v.id, orderId: id, name: nameOf(v) })),
    ...kept.filter((k) => k.orderId !== id && k.vo.propertyId === data?.order.propertyId && readyToCheckIn(k.vo)).map((k) => ({ voId: k.voId, orderId: k.orderId, name: `${k.vendorName} (${k.orderId})` })),
  ].filter((o) => !outbox.some((i) => i.voId === o.voId));
  const nextUp = others.length > 0 && (
    <div className="mt-4">
      {others.map((o) => (
        <ButtonLink key={o.voId} full className="mt-2" href={`/buyer/orders/${o.orderId}/check-in/${o.voId}`}>
          Check in {o.name} next
        </ButtonLink>
      ))}
    </div>
  );
  const [savedHere, setSavedHere] = useState(false);
  const [boxes, setBoxes] = useState(0);
  const [tempF, setTempF] = useState<string>("");
  const [lines, setLines] = useState<Record<string, CheckInLine>>({});
  // Whoever actually received the boxes signs (not necessarily the signed-in person).
  const [signedBy, setSignedBy] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (loading)
    return (
      <Screen>
        <p className="mt-8 text-center text-mist">Opening check-in…</p>
      </Screen>
    );
  const back = (
    <Link
      href={`/buyer/orders/${id}`}
      className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"
    >
      <Icon name="back" size={20} /> Order
    </Link>
  );
  if (savedHere && !waiting)
    return (
      <Screen>
        {back}
        <Empty title="Checked in ✓">
          The check-in was sent.
          {nextUp || (
            <ButtonLink full className="mt-4" href={`/buyer/orders/${id}`}>
              Back to the order
            </ButtonLink>
          )}
        </Empty>
      </Screen>
    );
  if (waiting)
    return (
      <Screen>
        {back}
        {waiting.failed ? (
          <Empty title="This check-in wasn't accepted">
            {waiting.failed}
            <Button full className="mt-4" onClick={() => dropWaiting(voId)}>
              Check in again
            </Button>
          </Empty>
        ) : (
          <Empty title="Saved on this phone">
            Your check-in of {waiting.vendorName} is saved. It sends by itself
            when there is signal — keep the app on this phone until then.
            {nextUp}
          </Empty>
        )}
      </Screen>
    );
  const vo = data?.vendorOrders.find((v) => v.id === voId);
  if (!data || !vo)
    return (
      <Screen>
        {back}
        <Empty title={offline ? "No signal" : "Delivery not found"}>
          {offline
            ? "This delivery wasn't kept on this phone. Open the order once with signal (before the boxes arrive) and check-in will work without signal."
            : undefined}
        </Empty>
      </Screen>
    );
  const vendor = vendors.find((v) => v.id === vo.vendorId);
  if (!readyToCheckIn(vo)) {
    return (
      <Screen>
        <Link
          href={`/buyer/orders/${id}`}
          className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"
        >
          <Icon name="back" size={20} /> Order
        </Link>
        <Empty title={vo.checkIn ? "Already checked in" : "Not here yet"}>
          {vo.checkIn
            ? `By ${vo.checkIn.signedBy}.`
            : "Check-in opens when the boxes reach you."}
        </Empty>
      </Screen>
    );
  }

  const toCheck = linesToCheck(vo);
  const packed = vo.boxesPacked ?? 0;
  const cold = hasColdLines(vo, products);
  const input = {
    boxes,
    tempF: tempF.trim() === "" ? undefined : Number(tempF),
    signedBy,
    lines: toCheck.map(({ line }) => lines[line.id]).filter(Boolean),
  };
  const errors = validateCheckIn(vo, input);
  const set = (lineId: string, patch: Partial<CheckInLine>) =>
    setLines((s) => ({
      ...s,
      [lineId]: {
        ...(s[lineId] ?? { lineId, result: "ok" }),
        ...patch,
        lineId,
      } as CheckInLine,
    }));
  const handedTo = vo.checkpoints.find(
    (c) => c.stage === "handed_over",
  )?.receiver;

  async function save() {
    setTried(true);
    if (errors.length) return;
    setSaving(true);
    setError(null);
    const later = () => {
      saveForLater({
        voId: vo!.id,
        orderId: id,
        propertyId,
        vendorName: vendor?.name ?? "this delivery",
        input,
        who: session.userName,
      });
      setSaving(false);
    };
    // No signal, or a photo that couldn't upload yet: save on the phone and let the outbox send it.
    if (offline || input.lines.some((l) => l.photo && isInlinePhoto(l.photo))) {
      later();
      setSavedHere(true);
      await sendWaiting();
      if (!useOutbox.getState().items.some((i) => i.voId === vo!.id))
        router.push(`/buyer/orders/${id}`);
      return;
    }
    try {
      await getRepo().checkIn(propertyId, vo!.id, input, {
        who: session.userName,
      });
      sendWaiting();
      router.push(`/buyer/orders/${id}`);
    } catch (e) {
      if (isNoSignal(e)) return later();
      setError(e instanceof Error ? e.message : "Something went wrong");
      setSaving(false);
    }
  }

  return (
    <Screen className="pb-44">
      <Link
        href={`/buyer/orders/${id}`}
        className="mt-3.5 inline-flex min-h-11 items-center gap-1 font-semibold text-palm"
      >
        <Icon name="back" size={20} /> Order
      </Link>
      <Title kicker={`${vo.id} · ${formatDay(vo.shipment.deliveryDate)}`}>
        Check in {vendor?.name}
      </Title>
      {offline && (
        <div className="mb-3 rounded-2xl bg-sand px-4 py-3 text-[14.5px]">
          <b>No signal.</b> Check in as usual — it&rsquo;s saved on this phone
          and sent when signal is back.
        </div>
      )}
      <Card>
        <p className="text-[15px] text-mist">
          {handedTo
            ? `Handed to ${handedTo} at Gun Creek.`
            : `At ${vo.shipment.arrivesAt}.`}{" "}
          Count the boxes before you open them.
        </p>
        <BoxChain vo={vo} />
      </Card>

      <Card className="mt-3">
        <h2 className="text-lg font-bold">1 · How many boxes?</h2>
        <div className="mt-3 flex justify-center">
          <BigCounter value={boxes} onChange={setBoxes} expected={packed} />
        </div>
        {boxes > 0 && boxes !== packed && (
          <p className="mt-2 text-center text-sm font-semibold text-coral">
            {packed} were packed. Check again — if it&rsquo;s right, the order
            desk will trace it.
          </p>
        )}
        {cold && (
          <label className="mt-4 flex items-center justify-between gap-3 text-[15px]">
            <span>
              <span className="font-semibold">Cooler temperature</span>
              <span className="block text-xs text-mist">
                Chilled and frozen boxes, °F (optional)
              </span>
            </span>
            <input
              value={tempF}
              onChange={(e) => setTempF(e.target.value)}
              inputMode="decimal"
              placeholder="°F"
              className="h-11 w-20 rounded-xl bg-sea px-2 text-right"
            />
          </label>
        )}
        {cold && Number(tempF) > deliverySettings.coolerMaxF && (
          <p className="mt-2 text-[14px] font-semibold text-coral">
            Above {deliverySettings.coolerMaxF}°F. If chilled items arrived warm, mark them Problem → Too warm, with a photo of the thermometer.
          </p>
        )}
      </Card>

      <Card className="mt-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">2 · Each line</h2>
          <button
            onClick={() =>
              setLines(
                Object.fromEntries(
                  toCheck.map(({ line }) => [
                    line.id,
                    { lineId: line.id, result: "ok" as const },
                  ]),
                ),
              )
            }
            className="min-h-10 rounded-xl bg-palm-soft px-3 text-sm font-semibold text-palm"
          >
            All good
          </button>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {toCheck.map(({ line, send }) => {
            const r = lines[line.id];
            const product = products.find(
              (p) =>
                p.id ===
                (line.change?.kind === "swap"
                  ? line.change.productId
                  : line.productId),
            );
            return (
              <li key={line.id} className="py-3">
                <div className="flex items-center gap-3">
                  {product && (
                    <ProductIcon
                      category={product.category}
                      name={product.name}
                      size={38}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="leading-snug font-semibold">{send.name}</p>
                    <p className="text-sm text-mist">
                      {qtyUnit(send.qty, send.unit)} · {usd(send.price)}/{send.unit}
                    </p>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    onClick={() =>
                      set(line.id, {
                        result: "ok",
                        reason: undefined,
                        qty: undefined,
                      })
                    }
                    className={cx(
                      "min-h-11 rounded-xl text-sm font-semibold",
                      r?.result === "ok"
                        ? "bg-palm text-white"
                        : "border text-palm",
                    )}
                  >
                    OK
                  </button>
                  <button
                    onClick={() =>
                      set(line.id, {
                        result: "problem",
                        // start at 1: the receiver says how many were affected
                        qty: r?.qty ?? Math.min(1, send.qty),
                      })
                    }
                    className={cx(
                      "min-h-11 rounded-xl text-sm font-semibold",
                      r?.result === "problem"
                        ? "bg-coral text-white"
                        : "border text-coral",
                    )}
                  >
                    Problem
                  </button>
                </div>
                {r?.result === "problem" && (
                  <div className="mt-2 space-y-3 rounded-xl bg-sea p-3">
                    <div className="flex flex-wrap gap-2">
                      {reasons.map((k) => (
                        <button
                          key={k}
                          onClick={() => set(line.id, { reason: k })}
                          className={cx(
                            "min-h-10 rounded-full px-3 text-sm font-semibold",
                            r.reason === k ? "bg-ink text-white" : "bg-white",
                          )}
                        >
                          {reasonLabel[k]}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm">How many?</span>
                      <Stepper
                        zeroAsAdd={false}
                        value={r.qty ?? 0}
                        max={send.qty}
                        unit={send.unit}
                        onChange={(q) => set(line.id, { qty: q })}
                      />
                    </div>
                    <input
                      value={r.note ?? ""}
                      onChange={(e) =>
                        set(line.id, { note: e.target.value || undefined })
                      }
                      placeholder="Note (optional)"
                      className="h-11 w-full rounded-2xl bg-white px-3 text-sm"
                    />
                    <PhotoInput
                      keepOffline
                      value={r.photo}
                      onChange={(photo) => set(line.id, { photo })}
                      label={
                        r.reason === "short"
                          ? "Photo (optional)"
                          : "Photo (required)"
                      }
                    />
                    {r.qty ? (
                      <p className="text-[15px] font-bold text-coral">
                        Credit requested: {qtyUnit(r.qty, send.unit)} ={" "}
                        {usd(r.qty * send.price)}
                      </p>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="mt-3">
        <h2 className="text-lg font-bold">3 · Sign</h2>
        <input
          value={signedBy}
          onChange={(e) => setSignedBy(e.target.value)}
          placeholder="Name of the person who checked the boxes"
          className="mt-2 h-12 w-full rounded-[14px] bg-sea px-3.5 outline-mango text-[16px]"
        />
      </Card>

      {tried && (errors.length > 0 || error) && (
        <div className="mt-3 rounded-2xl bg-white px-3 py-2 text-sm text-coral">
          {[...errors, ...(error ? [error] : [])].map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-10 bg-gradient-to-t from-sea via-sea/95 to-transparent px-5 pt-5 pb-3">
        <div className="mx-auto max-w-md">
          <Button
            full
            className="h-14 text-base"
            disabled={saving}
            onClick={save}
          >
            {saving
              ? "Saving…"
              : input.lines.some((l) => l.result === "problem")
                ? "Check in and request credits"
                : "Check in"}
          </Button>
        </div>
      </div>
    </Screen>
  );
}
