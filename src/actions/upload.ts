"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/db";
import { documents } from "@/db/schema";
import {
  type ActionResult,
  titleFromFilename,
  validateUpload,
} from "@/lib/validation";
import { fileTextToDoc } from "@/lib/import";

/**
 * File import. Parsing (validateUpload + fileTextToDoc) runs to completion
 * before the insert, so a failed parse never leaves a half-created row.
 */
export async function importFile(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { ok: false, error: "No file received." };
  }

  const uploadCheck = validateUpload({ name: file.name, size: file.size });
  if (!uploadCheck.ok) return uploadCheck;
  const { ext } = uploadCheck.data;

  const text = await file.text();
  const parsed = fileTextToDoc(ext, text);
  if (!parsed.ok) return parsed;

  let newId: string;
  try {
    const [row] = await getDb()
      .insert(documents)
      .values({
        ownerId: user.id,
        title: titleFromFilename(file.name),
        content: parsed.data,
      })
      .returning({ id: documents.id });
    newId = row.id;
  } catch {
    return { ok: false, error: "Couldn't import that file. Try again." };
  }

  revalidatePath("/docs");
  redirect(`/docs/${newId}`);
}
