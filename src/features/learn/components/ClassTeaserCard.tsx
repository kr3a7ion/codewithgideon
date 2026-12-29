import React from "react";
import { CalendarDays } from "lucide-react";
import { useStudent } from "../StudentDataContext";
import { dayLabel, timeFmt } from "../time";
import { EmptyCard } from "../ui";

/** What the next class is, for students who haven't paid yet. */
export const ClassTeaserCard: React.FC<{ action?: React.ReactNode }> = ({ action }) => {
  const s = useStudent();
  const c = s.classTeaser;
  if (!c) return null;
  return (
    <EmptyCard icon={CalendarDays} title={`Next class: ${c.title}`} action={action}>
      Week {c.week} · {dayLabel(c.startsAtMs)} · {c.timeTba ? "time to be confirmed" : timeFmt(c.startsAtMs)}.{" "}
      {s.paymentState === "pending" ? "Finish your payment to join live." : "It opens once your payment is confirmed."}
    </EmptyCard>
  );
};
