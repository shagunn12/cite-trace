import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getServerSession } from "@/lib/server-session";

export default function ProtectedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <Suspense fallback={<main className="main-content" aria-busy="true" />}><RequireSession>{children}</RequireSession></Suspense>;
}

async function RequireSession({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  let session = null;
  try {
    session = await getServerSession();
  } catch {
    redirect("/sign-in?status=unavailable");
  }

  if (!session) redirect("/sign-in");
  return children;
}
