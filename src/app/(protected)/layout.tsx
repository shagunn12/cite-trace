import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getServerSession } from "@/lib/server-session";
import { WorkspaceLoadingSkeleton } from "@/components/loading-skeletons";

export default function ProtectedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <Suspense fallback={<WorkspaceLoadingSkeleton />}><RequireSession>{children}</RequireSession></Suspense>;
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
