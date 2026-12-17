import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { BackButton } from "@/components/back-button";
import { PageHeader } from "@/components/page-header";
import { ScreenSkeleton } from "@/components/skeleton";
import { BillForm } from "../bill-form";

export const metadata: Metadata = { title: "Nova conta a pagar" };

export default function NovaContaAPagarPage() {
  return (
    <Suspense fallback={<ScreenSkeleton />}>
      <NovaContaAPagar />
    </Suspense>
  );
}

async function NovaContaAPagar() {
  await requireUser();
  const setting = await db.setting.findUnique({ where: { id: 1 }, select: { defaultRemindDaysBefore: true } });
  return (
    <>
      <BackButton fallback="/contas" />
      <PageHeader title="Nova conta" />
      <BillForm defaultRemindDays={setting?.defaultRemindDaysBefore ?? 1} />
    </>
  );
}
