import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getEditableWordSetItem } from "@/db/wordSetRepo";

const identifiers = z.object({ id: z.uuid(), itemId: z.uuid() });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; itemId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  const input = identifiers.safeParse(await params);
  if (!input.success)
    return NextResponse.json(
      { errorCode: "errors.invalidInput" },
      { status: 400 },
    );

  const { id, itemId } = input.data;
  const item = await getEditableWordSetItem(session.user.id, id, itemId);
  if (!item)
    return NextResponse.json(
      { errorCode: "errors.itemNotFound" },
      { status: 404 },
    );
  return NextResponse.json(
    { item },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
