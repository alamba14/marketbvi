// Design B vertical timeline for one order: follows the shipment that is furthest behind.
import { friendlyTime } from "@/domain/dates";
import type { VendorOrder } from "@/domain/types";
import { mapLeg } from "./IslandMap";
import { cx } from "./ui";

const order = ["packed", "dropped", "departed", "collected", "handed_over", "checked_in"] as const;

function steps(route: VendorOrder["shipment"]["route"], eta: string, sailing: string | null) {
  if (route === "speedys_gun_creek")
    return [
      ["Sent to vendors", null],
      ["Confirmed and packed in Road Town", "packed"],
      ["Dropped at Speedy's, Road Town", "dropped"],
      [`On the ${sailing ?? "10:40"} ferry to Spanish Town`, "departed"],
      ["With our driver to Gun Creek", "collected"],
      [`Handed to your boat at Gun Creek, around ${friendlyTime(eta)}`, "handed_over"],
      ["Checked in", "checked_in"],
    ] as const;
  if (route === "vendor_delivers")
    return [
      ["Sent to vendors", null],
      ["Confirmed and packed on Virgin Gorda", "packed"],
      [`Delivered by the vendor, around ${friendlyTime(eta)}`, "dropped"],
      ["Checked in", "checked_in"],
    ] as const;
  if (route === "speedys_spanish_town")
    return [
      ["Sent to vendors", null],
      ["Confirmed and packed in Road Town", "packed"],
      ["Dropped at Speedy's, Road Town", "dropped"],
      [`On the ferry. Collect it at Speedy's, Spanish Town, around ${friendlyTime(eta)}`, "departed"],
      ["Collected and checked in", "checked_in"],
    ] as const;
  return [
    ["Sent to vendors", null],
    ["Confirmed and packed in Road Town", "packed"],
    ["Dropped at Trellis Bay", "dropped"],
    ["On the barge to your dock", "departed"],
    ["Checked in", "checked_in"],
  ] as const;
}

export function OrderTimeline({ vendorOrders }: { vendorOrders: VendorOrder[] }) {
  const live = vendorOrders.filter((v) => v.status !== "removed");
  if (!live.length) return null;
  const pos = (v: VendorOrder) => {
    const at = mapLeg(v).at;
    return at ? order.indexOf(at) : v.status === "sent" ? -2 : -1;
  };
  const behind = [...live].sort((a, b) => pos(a) - pos(b))[0];
  const list = steps(behind.shipment.route, behind.shipment.eta, behind.shipment.sailing);
  const at = mapLeg(behind).at;
  const confirmed = behind.status !== "sent";
  // index of the last step done
  let done = 0;
  list.forEach(([, st], i) => {
    if (st === null) return;
    if ((st === "packed" && confirmed) || (at && order.indexOf(at) >= order.indexOf(st))) done = i;
  });
  const allDone = behind.status === "checked_in";
  const cur = allDone ? list.length : done;

  return (
    <ol className="mt-[18px] mb-1.5 ml-1.5">
      {list.map(([label], i) => {
        const isDone = i < cur || (allDone && i === list.length - 1);
        const isNow = i === cur;
        return (
          <li key={label} className={cx("relative pb-[18px] pl-[26px] last:pb-0", isDone || isNow ? "text-ink" : "text-mist", isNow && "font-bold")}>
            <span
              className={cx(
                "absolute top-[5px] left-0 h-3 w-3 rounded-full",
                isDone ? "bg-palm" : isNow ? "bg-mango shadow-[0_0_0_5px_rgba(242,163,58,0.25)]" : "bg-sea shadow-[inset_0_0_0_2px_var(--color-line)]",
              )}
            />
            {i < list.length - 1 && <span className={cx("absolute top-5 -bottom-0.5 left-[5px] w-0.5", i < cur ? "bg-palm" : "bg-line")} />}
            {label}
          </li>
        );
      })}
    </ol>
  );
}
