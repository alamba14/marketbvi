import { formatTimestamp } from "@/domain/dates";
import type { OrderEvent } from "@/domain/types";
import { Card } from "./ui";

export function OrderMessages({ events }: { events: OrderEvent[] }) {
  return (
    <Card className="mt-3">
      <h2 className="mb-2 font-bold">Order messages</h2>
      <ul className="space-y-2">
        {events.map((e, i) => (
          <li key={i} className="text-[15px]">
            <p>{e.text}</p>
            <p className="text-xs text-ink/50">
              {e.who}
              {e.onBehalfOf && ` for ${e.onBehalfOf}`} · {formatTimestamp(e.at)}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
